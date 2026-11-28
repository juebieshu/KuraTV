import 'server-only';

import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import type { DeploymentMode } from '@/server/env';

import { classifyAddress } from './ip-ranges';

export type { DeploymentMode };
export type DnsLookup = (hostname: string) => Promise<readonly string[]>;

export interface SsrfPolicy {
  deploymentMode?: DeploymentMode;
  trustedLanHosts?: readonly string[];
  lookup?: DnsLookup;
}

export interface ResolvedSafeUrl {
  url: URL;
  addresses: readonly string[];
}

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfError';
  }
}

const defaultLookup: DnsLookup = async (hostname) => {
  const records = await dnsLookup(hostname, { all: true });
  return records.map((record) => record.address);
};

export function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

function parseTrustedHost(entry: string): { hostname: string; port?: number } | null {
  const value = entry.trim();
  if (!value || value.includes('/') || value.includes('@') || value.includes('://')) return null;

  if (value.startsWith('[')) {
    const match = /^\[([^\]]+)\](?::(\d+))?$/.exec(value);
    if (!match?.[1]) return null;
    const port = match[2] ? Number(match[2]) : undefined;
    if (port !== undefined && (port < 1 || port > 65535)) return null;
    return { hostname: normalizeHostname(match[1]), port };
  }

  const colonCount = value.split(':').length - 1;
  if (colonCount > 1) return { hostname: normalizeHostname(value) };
  const [hostname, portValue] = value.split(':');
  if (!hostname) return null;
  const port = portValue ? Number(portValue) : undefined;
  if (portValue && (!/^\d+$/.test(portValue) || port === undefined || port < 1 || port > 65535)) {
    return null;
  }
  return { hostname: normalizeHostname(hostname), port };
}

function isTrustedLanUrl(url: URL, entries: readonly string[]): boolean {
  const hostname = normalizeHostname(url.hostname);
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));

  return entries.some((entry) => {
    const trusted = parseTrustedHost(entry);
    return trusted?.hostname === hostname && (trusted.port === undefined || trusted.port === port);
  });
}

export async function resolveSafeUrl(
  input: string,
  policy: SsrfPolicy = {},
): Promise<ResolvedSafeUrl> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new SsrfError('Invalid URL');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SsrfError('Only HTTP and HTTPS URLs are allowed');
  }
  if (url.username || url.password) {
    throw new SsrfError('URL credentials are not allowed');
  }

  const hostname = normalizeHostname(url.hostname);
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw new SsrfError('Hostname is not allowed');
  }

  let addresses: readonly string[];
  if (isIP(hostname)) {
    addresses = [hostname];
  } else {
    try {
      addresses = await (policy.lookup ?? defaultLookup)(hostname);
    } catch {
      throw new SsrfError('Unable to resolve URL hostname');
    }
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new SsrfError('Hostname did not resolve to an IP address');
  }

  const trusted =
    policy.deploymentMode === 'self-hosted' && isTrustedLanUrl(url, policy.trustedLanHosts ?? []);

  for (const address of addresses) {
    if (typeof address !== 'string') {
      throw new SsrfError('Hostname returned an invalid IP address');
    }
    const classification = classifyAddress(address);
    if (classification === 'public') continue;
    if (classification === 'private' && trusted) continue;
    throw new SsrfError('URL resolves to a disallowed network address');
  }

  return { url, addresses: [...addresses] };
}

export async function assertSafeUrl(input: string, policy: SsrfPolicy = {}): Promise<URL> {
  return (await resolveSafeUrl(input, policy)).url;
}
