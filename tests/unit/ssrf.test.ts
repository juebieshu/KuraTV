import { describe, expect, it } from 'vitest';

import { assertSafeUrl } from '@/server/security/ssrf';

describe('assertSafeUrl', () => {
  it.each([
    ['https://example.com/path', ['93.184.216.34']],
    ['https://ipv6.example.invalid/', ['2606:4700:4700::1111']],
  ])('allows public URL %s after DNS resolution', async (url, addresses) => {
    const result = await assertSafeUrl(url, { lookup: async () => addresses });
    expect(result.href).toBe(url);
  });

  it.each([
    ['not a url', 'Invalid URL'],
    ['file:///etc/passwd', 'Only HTTP and HTTPS'],
    ['https://user:pass@example.com/', 'URL credentials are not allowed'],
  ])('rejects malformed or disallowed URL %s', async (input, expectedMessage) => {
    await expect(assertSafeUrl(input)).rejects.toThrow(expectedMessage);
  });

  it.each(['localhost', 'localhost.', 'app.localhost'])(
    'blocks localhost hostname %s before DNS resolution',
    async (hostname) => {
      await expect(
        assertSafeUrl(`http://${hostname}/`, {
          lookup: async () => {
            throw new Error('localhost must not use DNS');
          },
        }),
      ).rejects.toThrow('Hostname is not allowed');
    },
  );

  it.each([
    '2130706433',
    '0x7f000001',
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '[::1]',
    '[::]',
    '[::ffff:127.0.0.1]',
    '[::ffff:10.0.0.1]',
    '[fe80::1]',
    '[fc00::1]',
    '0.0.0.0',
    '100.64.0.1',
    '224.0.0.1',
  ])('blocks disallowed literal or obfuscated address %s without DNS', async (host) => {
    await expect(
      assertSafeUrl(`http://${host}/`, {
        lookup: async () => {
          throw new Error('literal addresses must not use DNS');
        },
      }),
    ).rejects.toThrow('disallowed network address');
  });

  it('rejects DNS failures without leaking internal resolver details', async () => {
    const assertion = assertSafeUrl('https://failure.example.invalid/', {
      lookup: async () => {
        throw new Error('private resolver detail');
      },
    });

    await expect(assertion).rejects.toThrow('Unable to resolve URL hostname');
    await expect(assertion).rejects.not.toThrow('private resolver detail');
  });

  it.each([
    ['empty answer', [] as readonly string[], 'did not resolve'],
    ['private IP', ['10.0.0.8'], 'disallowed network address'],
    ['mixed public and private IPs', ['93.184.216.34', '192.168.1.20'], 'disallowed network address'],
  ])('rejects a hostname whose DNS returns %s', async (_label, records, message) => {
    await expect(
      assertSafeUrl('https://rebind.example.invalid/', { lookup: async () => records }),
    ).rejects.toThrow(message);
  });

  it.each([
    ['http://nas.local:3000/files', ['nas.local:3000'], ['192.168.1.20']],
    ['http://[fd00::1]:3000/files', ['[fd00::1]:3000'], []],
  ])(
    'allows exact trusted LAN host %s in self-hosted mode',
    async (url, trustedLanHosts, records) => {
      await expect(
        assertSafeUrl(url, {
          deploymentMode: 'self-hosted',
          trustedLanHosts,
          lookup: async () => records,
        }),
      ).resolves.toBeInstanceOf(URL);
    },
  );

  it.each([
    [
      'cloud mode ignores trustedLanHosts',
      'http://nas.local:3000/files',
      { deploymentMode: 'cloud' as const, trustedLanHosts: ['nas.local:3000'] },
    ],
    [
      'mismatched port is blocked',
      'http://nas.local:3000/files',
      { deploymentMode: 'self-hosted' as const, trustedLanHosts: ['nas.local:8080'] },
    ],
    [
      'loopback is never trusted even if listed',
      'http://127.0.0.1:3000/',
      { deploymentMode: 'self-hosted' as const, trustedLanHosts: ['127.0.0.1:3000'] },
    ],
  ])('enforces trusted LAN restriction: %s', async (_reason, url, policy) => {
    await expect(
      assertSafeUrl(url, { ...policy, lookup: async () => ['192.168.1.20'] }),
    ).rejects.toThrow('disallowed network address');
  });
});
