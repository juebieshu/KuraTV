import type { LookupAddress } from 'node:dns';
import { Agent, Headers, Response, fetch as undiciFetch } from 'undici';
import { describe, expect, it, vi } from 'vitest';

import { createPinnedLookup } from '@/server/security/safe-fetch';
import { safeFetch } from '@/server/security/ssrf';

const publicLookup = async () => ['93.184.216.34'];

function createTrackedAgent() {
  const agent = new Agent();
  return {
    agent,
    closeSpy: vi.spyOn(agent, 'close').mockImplementation(() => Promise.resolve()),
    destroySpy: vi.spyOn(agent, 'destroy').mockImplementation(() => Promise.resolve()),
  };
}

describe('safeFetch', () => {
  it('resolves DNS once per hop, forces manual redirects, and passes validated IPs to the agent factory', async () => {
    let lookupCount = 0;
    const requests: Array<{ redirect: string | undefined; dispatcher: unknown }> = [];
    const agents: Array<{ hostname: string; addresses: readonly string[] }> = [];
    const fetchImpl: typeof undiciFetch = async (_input, init) => {
      requests.push({ redirect: init?.redirect, dispatcher: init?.dispatcher });
      return new Response('ok');
    };

    const createdAgent = new Agent();
    const response = await safeFetch(
      'https://example.com/',
      { redirect: 'follow' },
      {
        lookup: async () => {
          lookupCount += 1;
          return ['93.184.216.34'];
        },
        fetchImpl,
        createAgent: (hostname, addresses) => {
          agents.push({ hostname, addresses: [...addresses] });
          return createdAgent;
        },
      },
    );

    expect(await response.text()).toBe('ok');
    expect(lookupCount).toBe(1);
    expect(requests[0]?.redirect).toBe('manual');
    expect(requests[0]?.dispatcher).toBe(createdAgent);
    expect(agents).toEqual([{ hostname: 'example.com', addresses: ['93.184.216.34'] }]);
  });

  it('re-validates each redirect hop and strips sensitive headers across origins', async () => {
    const lookups: string[] = [];
    const requests: Array<{
      url: string;
      authorization: string | null;
      cookie: string | null;
      proxyAuthorization: string | null;
    }> = [];
    const fetchImpl: typeof undiciFetch = async (input, init) => {
      const reqHeaders = new Headers(init?.headers);
      requests.push({
        url: input.toString(),
        authorization: reqHeaders.get('authorization'),
        cookie: reqHeaders.get('cookie'),
        proxyAuthorization: reqHeaders.get('proxy-authorization'),
      });
      if (requests.length === 1) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://next.example.invalid/resource' },
        });
      }
      return new Response('done');
    };

    const response = await safeFetch(
      'https://example.com/start',
      {
        headers: {
          authorization: 'Bearer test-token',
          cookie: 'sid=secret',
          'proxy-authorization': 'Basic proxy-secret',
        },
      },
      {
        lookup: async (hostname) => {
          lookups.push(hostname);
          return ['93.184.216.34'];
        },
        fetchImpl,
        createAgent: () => new Agent(),
      },
    );

    expect(await response.text()).toBe('done');
    expect(lookups).toEqual(['example.com', 'next.example.invalid']);
    expect(requests).toEqual([
      {
        url: 'https://example.com/start',
        authorization: 'Bearer test-token',
        cookie: 'sid=secret',
        proxyAuthorization: 'Basic proxy-secret',
      },
      {
        url: 'https://next.example.invalid/resource',
        authorization: null,
        cookie: null,
        proxyAuthorization: null,
      },
    ]);
  });

  it('blocks a public URL that redirects to a disallowed network address', async () => {
    let requestCount = 0;
    const fetchImpl: typeof undiciFetch = async () => {
      requestCount += 1;
      return new Response(null, {
        status: 302,
        headers: { location: 'http://192.168.1.10/admin' },
      });
    };

    await expect(
      safeFetch(
        'https://example.com/',
        {},
        { fetchImpl, lookup: publicLookup, createAgent: () => new Agent() },
      ),
    ).rejects.toThrow('disallowed network address');
    expect(requestCount).toBe(1);
  });

  it('stops after five redirects', async () => {
    let requestCount = 0;
    const fetchImpl: typeof undiciFetch = async () => {
      requestCount += 1;
      return new Response(null, {
        status: 302,
        headers: { location: '/next' },
      });
    };

    await expect(
      safeFetch(
        'https://example.com/start',
        {},
        { fetchImpl, lookup: publicLookup, createAgent: () => new Agent() },
      ),
    ).rejects.toThrow('Too many redirects');
    expect(requestCount).toBe(6);
  });

  it.each([302, 303])(
    'rewrites POST to GET and drops the body on %i redirects',
    async (status) => {
      const requests: Array<{ method: string | undefined; body: unknown; contentType: string | null }> = [];
      const fetchImpl: typeof undiciFetch = async (_input, init) => {
        requests.push({
          method: init?.method,
          body: init?.body,
          contentType: new Headers(init?.headers).get('content-type'),
        });
        return requests.length === 1
          ? new Response(null, { status, headers: { location: '/done' } })
          : new Response('done');
      };

      await safeFetch(
        'https://example.com/start',
        { method: 'POST', body: 'payload', headers: { 'content-type': 'text/plain' } },
        { fetchImpl, lookup: publicLookup, createAgent: () => new Agent() },
      );

      expect(requests).toEqual([
        { method: 'POST', body: 'payload', contentType: 'text/plain' },
        { method: 'GET', body: null, contentType: null },
      ]);
    },
  );

  it('closes the agent when streaming completes and destroys it on stream cancel or error', async () => {
    const completedTracker = createTrackedAgent();
    const completed = await safeFetch(
      'https://example.com/complete',
      {},
      {
        lookup: publicLookup,
        createAgent: () => completedTracker.agent,
        fetchImpl: async () => new Response('stream-ok'),
      },
    );
    expect(await completed.text()).toBe('stream-ok');
    await vi.waitFor(() => expect(completedTracker.closeSpy).toHaveBeenCalled());
    expect(completedTracker.destroySpy).not.toHaveBeenCalled();

    let upstreamCancelled = false;
    const cancelTracker = createTrackedAgent();
    const cancellable = await safeFetch(
      'https://example.com/cancel',
      {},
      {
        lookup: publicLookup,
        createAgent: () => cancelTracker.agent,
        fetchImpl: async () =>
          new Response(
            new ReadableStream<Uint8Array>({
              pull(controller) {
                controller.enqueue(new TextEncoder().encode('chunk'));
              },
              cancel() {
                upstreamCancelled = true;
              },
            }),
          ),
      },
    );
    await cancellable.body?.cancel('client-aborted');
    expect(upstreamCancelled).toBe(true);
    expect(cancelTracker.destroySpy).toHaveBeenCalled();

    const errorTracker = createTrackedAgent();
    const failing = await safeFetch(
      'https://example.com/fail',
      {},
      {
        lookup: publicLookup,
        createAgent: () => errorTracker.agent,
        fetchImpl: async () =>
          new Response(
            new ReadableStream<Uint8Array>({
              pull() {
                throw new Error('upstream reset');
              },
            }),
          ),
      },
    );
    await expect(failing.text()).rejects.toThrow('upstream reset');
    await vi.waitFor(() => expect(errorTracker.destroySpy).toHaveBeenCalled());
  });
});

describe('createPinnedLookup', () => {
  it('returns only validated IPv4/IPv6 addresses without re-querying DNS', async () => {
    const pinned = createPinnedLookup('rebind.example.invalid', [
      '93.184.216.34',
      '2606:4700:4700::1111',
    ]);

    const single = await new Promise<{ address: string; family: number }>((resolve, reject) => {
      pinned('REBIND.EXAMPLE.INVALID.', {}, (error, address, family) => {
        if (error) reject(error);
        else resolve({ address: String(address), family: family ?? 0 });
      });
    });
    expect(single).toEqual({ address: '93.184.216.34', family: 4 });

    const all = await new Promise<readonly LookupAddress[]>((resolve, reject) => {
      pinned('rebind.example.invalid', { all: true }, (error, addresses) => {
        if (error) reject(error);
        else resolve(addresses as readonly LookupAddress[]);
      });
    });
    expect(all).toEqual([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
    ]);
  });

  it('rejects lookups for unexpected hostnames or empty pinned address lists', async () => {
    const pinned = createPinnedLookup('example.com', ['93.184.216.34']);

    await expect(
      new Promise((resolve, reject) => {
        pinned('evil.example.invalid', {}, (error, address) => {
          if (error) reject(error);
          else resolve(address);
        });
      }),
    ).rejects.toMatchObject({ code: 'ENOTFOUND' });

    const emptyPinned = createPinnedLookup('example.com', []);
    await expect(
      new Promise((resolve, reject) => {
        emptyPinned('example.com', {}, (error, address) => {
          if (error) reject(error);
          else resolve(address);
        });
      }),
    ).rejects.toMatchObject({ code: 'ENOTFOUND' });
  });
});
