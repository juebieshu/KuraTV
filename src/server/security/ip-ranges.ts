import 'server-only';

import { isIP } from 'node:net';

export type AddressClassification = 'public' | 'private' | 'blocked';

type IPv4Cidr = readonly [readonly [number, number, number, number], number];

const IPV4_PRIVATE_RANGES: readonly IPv4Cidr[] = [
  [[10, 0, 0, 0], 8],
  [[172, 16, 0, 0], 12],
  [[192, 168, 0, 0], 16],
];

const IPV4_BLOCKED_RANGES: readonly IPv4Cidr[] = [
  [[0, 0, 0, 0], 8],
  [[100, 64, 0, 0], 10],
  [[127, 0, 0, 0], 8],
  [[169, 254, 0, 0], 16],
  [[192, 0, 0, 0], 24],
  [[192, 0, 2, 0], 24],
  [[192, 88, 99, 0], 24],
  [[198, 18, 0, 0], 15],
  [[198, 51, 100, 0], 24],
  [[203, 0, 113, 0], 24],
  [[224, 0, 0, 0], 4],
  [[240, 0, 0, 0], 4],
];

function parseIPv4(address: string): number[] | null {
  if (isIP(address) !== 4) return null;
  return address.split('.').map(Number);
}

function matchesIPv4(bytes: readonly number[], base: readonly number[], prefix: number): boolean {
  const fullBytes = Math.floor(prefix / 8);
  const remainingBits = prefix % 8;

  for (let index = 0; index < fullBytes; index += 1) {
    if (bytes[index] !== base[index]) return false;
  }

  if (remainingBits === 0) return true;
  const mask = 0xff << (8 - remainingBits);
  return ((bytes[fullBytes] ?? 0) & mask) === ((base[fullBytes] ?? 0) & mask);
}

function classifyIPv4(bytes: readonly number[]): AddressClassification {
  if (IPV4_PRIVATE_RANGES.some(([base, prefix]) => matchesIPv4(bytes, base, prefix))) {
    return 'private';
  }
  return IPV4_BLOCKED_RANGES.some(([base, prefix]) => matchesIPv4(bytes, base, prefix))
    ? 'blocked'
    : 'public';
}

function parseIPv6(address: string): bigint | null {
  if (isIP(address) !== 6 || address.includes('%')) return null;

  let normalized = address.toLowerCase();
  if (normalized.includes('.')) {
    const lastColon = normalized.lastIndexOf(':');
    const ipv4 = parseIPv4(normalized.slice(lastColon + 1));
    if (!ipv4) return null;
    const high = ((ipv4[0] ?? 0) << 8) | (ipv4[1] ?? 0);
    const low = ((ipv4[2] ?? 0) << 8) | (ipv4[3] ?? 0);
    normalized = `${normalized.slice(0, lastColon + 1)}${high.toString(16)}:${low.toString(16)}`;
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves[1] ? halves[1].split(':') : [];
  const missingGroups = halves.length === 1 ? 0 : 8 - head.length - tail.length;
  if (missingGroups < 0) return null;
  const groups = [...head, ...Array<string>(missingGroups).fill('0'), ...tail];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;

  return groups.reduce((value, group) => (value << 16n) | BigInt(`0x${group}`), 0n);
}

function matchesIPv6(value: bigint, base: bigint, prefix: number): boolean {
  if (prefix === 0) return true;
  const shift = BigInt(128 - prefix);
  return value >> shift === base >> shift;
}

function classifyIPv6(value: bigint): AddressClassification {
  const mappedPrefix = 0xffffn << 32n;
  if (matchesIPv6(value, mappedPrefix, 96)) {
    const ipv4 = Number(value & 0xffffffffn);
    return classifyIPv4([
      (ipv4 >>> 24) & 0xff,
      (ipv4 >>> 16) & 0xff,
      (ipv4 >>> 8) & 0xff,
      ipv4 & 0xff,
    ]);
  }

  if (
    matchesIPv6(value, 0n, 96) ||
    matchesIPv6(value, 0x100n << 120n, 64) ||
    matchesIPv6(value, 0x20010db8n << 96n, 32) ||
    matchesIPv6(value, 0x20010002n << 80n, 48) ||
    matchesIPv6(value, 0x2001n << 112n, 32) ||
    matchesIPv6(value, 0x2002n << 112n, 16) ||
    matchesIPv6(value, 0x3fffn << 108n, 20) ||
    matchesIPv6(value, 0xfe80n << 112n, 10) ||
    matchesIPv6(value, 0xff00n << 112n, 8)
  ) {
    return 'blocked';
  }

  if (matchesIPv6(value, 0xfc00n << 112n, 7)) return 'private';
  if (matchesIPv6(value, 0x2000n << 112n, 3)) return 'public';
  return 'blocked';
}

export function classifyAddress(address: string): AddressClassification {
  const ipv4 = parseIPv4(address);
  if (ipv4) return classifyIPv4(ipv4);

  const ipv6 = parseIPv6(address);
  if (ipv6 !== null) return classifyIPv6(ipv6);
  return 'blocked';
}
