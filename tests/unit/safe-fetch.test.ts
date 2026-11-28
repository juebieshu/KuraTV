import type { LookupAddress } from 'node:dns';
import { Agent, Headers, Response, fetch as undiciFetch } from 'undici';
import { describe, expect, it } from 'vitest';

import { createPinnedLookup } from '@/server/security/safe-fetch';
import { safeFetch } from '@/server/security/ssrf';

const publicLookup = async () => ['93.184.216.34'];

describe('safeFetch', () => {
  it('forces manual redirects and passes only validated addresses to the agent factory', async () => {
    const requests: Array<{ redirect: string | undefined; dispatcher: unknown }> = [];
    const agents: Array<{ hostname: string; addresses: readonly string[] }> = [];
    const fetchImpl: typeof undiciFetch = async (_input, init) => {
      requests.push({ redirect: init?.redirect, dispatcher: init?.dispatcher });
      return new Response('ok');
    };

    const response = await safeFetch(
      'https://example.com/',
      { redirect: 'follow' },
      {
        lookup: publicLookup,
        fetchImpl,
        createAgent: (hostname, addresses) => {
          agents.push({ hostname, addresses });
          return new Agent();
        },
      },
    );

    expect(await response.text()).toBe('ok');
    expect(requests[0]?.redirect).toBe('manual');
    expect(requests[0]?.dispatcher).toBeInstanceOf(Agent);
    expect(agents).toEqual([{ hostname: 'example.com', addresses: ['93.184.216.34'] }]);
  });

  it('uses an IP-pinned undici Agent by default', async () => {
    let dispatcher: unknown;
    const fetchImpl: typeof undiciFetch = async (_input, init) => {
      dispatcher = init?.dispatcher;
      return new Response('ok');
    };

    await safeFetch('https://example.com/', {}, { lookup: publicLookup, fetchImpl });

    expect(dispatcher).toBeInstanceOf(Agent);
  });

  it('does not re-resolve DNS after validating the pinned address', async () => {
    let lookupCount = 0;
    const agentAddresses: string[][] = [];
    const fetchImpl: typeof undiciFetch = async () => new Response('ok');

    await safeFetch(
      'https://rebind.example.invalid/',
      {},
      {
        lookup: async () => {
          lookupCount += 1;
          return lookupCount === 1 ? ['93.184.216.34'] : ['10.0.0.8'];
        },
        fetchImpl,
        createAgent: (_hostname, addresses) => {
          agentAddresses.push([...addresses]);
          return new Agent();
        },
      },
    );

    expect(lookupCount).toBe(1);
    expect(agentAddresses).toEqual([['93.184.216.34']]);
  });

  it('validates each redirect and strips credentials across origins', async () => {
    const lookups: string[] = [];
    const requests: Array<{ url: string; authorization: string | null }> = [];
    const fetchImpl: typeof undiciFetch = async (input, init) => {
      requests.push({
        url: input.toString(),
        authorization: new Headers(init?.headers).get('authorization'),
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
      { headers: { authorization: 'Bearer test-token' } },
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
      { url: 'https://example.com/start', authorization: 'Bearer test-token' },
      { url: 'https://next.example.invalid/resource', authorization: null },
    ]);
  });

  it.each(['192.168.1.10', '127.0.0.1'])(
    'blocks a public URL that redirects to %s',
    async (target) => {
      let requestCount = 0;
      const fetchImpl: typeof undiciFetch = async () => {
        requestCount += 1;
        return new Response(null, {
          status: 302,
          headers: { location: `http://${target}/admin` },
        });
      };

      await expect(
        safeFetch(
          'https://example.com/',
          {},
          {
            fetchImpl,
            lookup: publicLookup,
            createAgent: () => new Agent(),
          },
        ),
      ).rejects.toThrow('disallowed network address');
      expect(requestCount).toBe(1);
    },
  );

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
        {
          fetchImpl,
          lookup: publicLookup,
          createAgent: () => new Agent(),
        },
      ),
    ).rejects.toThrow('Too many redirects');
    expect(requestCount).toBe(6);
  });

  it('rewrites POST to GET on 303 and drops the body', async () => {
    const requests: Array<{ method: string | undefined; body: unknown }> = [];
    const fetchImpl: typeof undiciFetch = async (_input, init) => {
      requests.push({ method: init?.method, body: init?.body });
      return requests.length === 1
        ? new Response(null, { status: 303, headers: { location: '/done' } })
        : new Response('done');
    };

    await safeFetch(
      'https://example.com/start',
      { method: 'POST', body: 'payload' },
      { fetchImpl, lookup: publicLookup, createAgent: () => new Agent() },
    );

    expect(requests).toEqual([
      { method: 'POST', body: 'payload' },
      { method: 'GET', body: null },
    ]);
  });
});

describe('createPinnedLookup', () => {
  it('always returns the validated IPv4/IPv6 addresses without re-querying DNS', async () => {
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
