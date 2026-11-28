import 'server-only';

import { isIP, type LookupFunction } from 'node:net';
import {
  Agent,
  fetch as undiciFetch,
  Headers,
  type Dispatcher,
  type RequestInit,
  type Response as UndiciResponse,
} from 'undici';

import { normalizeHostname, resolveSafeUrl, type SsrfPolicy } from './url-guard';

export interface SafeFetchPolicy extends SsrfPolicy {
  fetchImpl?: typeof undiciFetch;
  createAgent?: (hostname: string, addresses: readonly string[]) => Dispatcher;
}

export class SafeFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SafeFetchError';
  }
}

export function createPinnedLookup(hostname: string, addresses: readonly string[]): LookupFunction {
  return (requestedHostname, options, callback) => {
    if (normalizeHostname(requestedHostname) !== hostname || addresses.length === 0) {
      callback(Object.assign(new Error('Unexpected DNS hostname'), { code: 'ENOTFOUND' }), '');
      return;
    }

    const records = addresses.map((address) => ({ address, family: isIP(address) }));
    if (options.all) {
      callback(null, records);
      return;
    }

    const first = records[0];
    if (!first) {
      callback(Object.assign(new Error('No validated IP address'), { code: 'ENOTFOUND' }), '');
      return;
    }
    callback(null, first.address, first.family);
  };
}

function createPinnedAgent(hostname: string, addresses: readonly string[]): Agent {
  return new Agent({ connect: { lookup: createPinnedLookup(hostname, addresses) } });
}

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

// Best-effort resource cleanup must never mask the primary fetch or stream error.
function runCleanup(operation: Promise<unknown>): Promise<void> {
  return operation.then(
    () => undefined,
    () => undefined,
  );
}

async function disposeResponse(response: UndiciResponse, agent: Dispatcher): Promise<void> {
  if (response.body) await runCleanup(response.body.cancel());
  await runCleanup(agent.close());
}

function wrapResponse(response: UndiciResponse, agent: Dispatcher): globalThis.Response {
  const headers = new globalThis.Headers();
  response.headers.forEach((value, key) => headers.set(key, value));
  const init: ResponseInit = { status: response.status, statusText: response.statusText, headers };

  if (!response.body) {
    void runCleanup(agent.close());
    return new globalThis.Response(null, init);
  }

  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          void runCleanup(agent.close());
        } else {
          controller.enqueue(value);
        }
      } catch (error) {
        controller.error(error);
        void runCleanup(agent.destroy());
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } finally {
        await runCleanup(agent.destroy());
      }
    },
  });

  return new globalThis.Response(body, init);
}

export async function safeFetch(
  input: string | URL,
  init: RequestInit = {},
  policy: SafeFetchPolicy = {},
): Promise<globalThis.Response> {
  const fetchImpl = policy.fetchImpl ?? undiciFetch;
  const createAgent = policy.createAgent ?? createPinnedAgent;
  let currentUrl = input;
  let method = (init.method ?? 'GET').toUpperCase();
  let body = init.body ?? null;
  const headers = new Headers(init.headers);

  for (let redirectCount = 0; ; redirectCount += 1) {
    const resolved = await resolveSafeUrl(currentUrl.toString(), policy);
    const hostname = normalizeHostname(resolved.url.hostname);
    const agent = createAgent(hostname, resolved.addresses);

    let response: UndiciResponse;
    try {
      response = await fetchImpl(resolved.url, {
        ...init,
        method,
        body,
        headers,
        redirect: 'manual',
        dispatcher: agent,
      });
    } catch (error) {
      await runCleanup(agent.destroy());
      throw error;
    }

    const location = response.headers.get('location');
    if (!isRedirectStatus(response.status) || !location) {
      return wrapResponse(response, agent);
    }

    if (redirectCount >= 5) {
      await disposeResponse(response, agent);
      throw new SafeFetchError('Too many redirects');
    }

    let nextUrl: URL;
    try {
      nextUrl = new URL(location, resolved.url);
    } catch {
      await disposeResponse(response, agent);
      throw new SafeFetchError('Invalid redirect URL');
    }

    await disposeResponse(response, agent);

    if (nextUrl.origin !== resolved.url.origin) {
      headers.delete('authorization');
      headers.delete('cookie');
      headers.delete('proxy-authorization');
    }

    if (
      (response.status === 303 && method !== 'GET' && method !== 'HEAD') ||
      ((response.status === 301 || response.status === 302) && method === 'POST')
    ) {
      method = 'GET';
      body = null;
      headers.delete('content-length');
      headers.delete('content-type');
      headers.delete('transfer-encoding');
    }

    currentUrl = nextUrl;
  }
}
