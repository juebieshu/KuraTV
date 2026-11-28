import { describe, expect, it } from 'vitest';

import { assertSafeUrl } from '@/server/security/ssrf';

describe('assertSafeUrl', () => {
  it('allows a public HTTPS URL after DNS resolution', async () => {
    const result = await assertSafeUrl('https://example.com/path', {
      lookup: async () => ['93.184.216.34'],
    });

    expect(result.href).toBe('https://example.com/path');
  });

  it.each(['file:///etc/passwd', 'ftp://example.com/file', 'gopher://example.com/']) (
    'rejects the %s protocol',
    async (url) => {
      await expect(assertSafeUrl(url)).rejects.toThrow('Only HTTP and HTTPS');
    },
  );

  it('rejects URL credentials', async () => {
    await expect(assertSafeUrl('https://user:pass@example.com/')).rejects.toThrow(
      'URL credentials are not allowed',
    );
  });

  it('rejects an invalid URL', async () => {
    await expect(assertSafeUrl('not a url')).rejects.toThrow('Invalid URL');
  });

  it('rejects DNS failures without exposing resolver details', async () => {
    await expect(
      assertSafeUrl('https://failure.example.invalid/', {
        lookup: async () => {
          throw new Error('private resolver detail');
        },
      }),
    ).rejects.toThrow('Unable to resolve URL hostname');
  });

  it.each(['localhost.', 'app.localhost'])('blocks the hostname %s', async (hostname) => {
    await expect(assertSafeUrl(`http://${hostname}/`)).rejects.toThrow('Hostname is not allowed');
  });

  it.each(['2130706433', '0x7f000001'])('blocks obfuscated loopback input %s', async (host) => {
    await expect(assertSafeUrl(`http://${host}/`)).rejects.toThrow(
      'disallowed network address',
    );
  });

  it.each([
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
  ])('blocks the disallowed address %s', async (host) => {
    await expect(
      assertSafeUrl(`http://${host}/`, {
        lookup: async () => {
          throw new Error('literal addresses must not use DNS');
        },
      }),
    ).rejects.toThrow('disallowed network address');
  });

  it('blocks localhost hostnames before DNS resolution', async () => {
    await expect(
      assertSafeUrl('http://localhost/', {
        lookup: async () => {
          throw new Error('localhost must not use DNS');
        },
      }),
    ).rejects.toThrow('Hostname is not allowed');
  });

  it('blocks a hostname whose DNS answer is a private address', async () => {
    await expect(
      assertSafeUrl('https://rebind.example.invalid/', {
        lookup: async () => ['10.0.0.8'],
      }),
    ).rejects.toThrow('disallowed network address');
  });

  it('blocks mixed public and private DNS answers', async () => {
    await expect(
      assertSafeUrl('https://mixed.example.invalid/', {
        lookup: async () => ['93.184.216.34', '192.168.1.20'],
      }),
    ).rejects.toThrow('disallowed network address');
  });

  it('rejects an empty DNS answer', async () => {
    await expect(
      assertSafeUrl('https://empty.example.invalid/', { lookup: async () => [] }),
    ).rejects.toThrow('did not resolve');
  });

  it('allows a public IPv6 address', async () => {
    await expect(
      assertSafeUrl('https://ipv6.example.invalid/', {
        lookup: async () => ['2606:4700:4700::1111'],
      }),
    ).resolves.toBeInstanceOf(URL);
  });

  it('allows an exact trusted LAN host in self-hosted mode', async () => {
    await expect(
      assertSafeUrl('http://nas.local:3000/files', {
        deploymentMode: 'self-hosted',
        trustedLanHosts: ['nas.local:3000'],
        lookup: async () => ['192.168.1.20'],
      }),
    ).resolves.toBeInstanceOf(URL);
  });

  it('does not honor trusted LAN hosts in cloud mode', async () => {
    await expect(
      assertSafeUrl('http://nas.local:3000/files', {
        deploymentMode: 'cloud',
        trustedLanHosts: ['nas.local:3000'],
        lookup: async () => ['192.168.1.20'],
      }),
    ).rejects.toThrow('disallowed network address');
  });

  it('requires the trusted LAN port to match', async () => {
    await expect(
      assertSafeUrl('http://nas.local:3000/files', {
        deploymentMode: 'self-hosted',
        trustedLanHosts: ['nas.local:8080'],
        lookup: async () => ['192.168.1.20'],
      }),
    ).rejects.toThrow('disallowed network address');
  });

  it('does not allow trusted loopback addresses', async () => {
    await expect(
      assertSafeUrl('http://127.0.0.1:3000/', {
        deploymentMode: 'self-hosted',
        trustedLanHosts: ['127.0.0.1:3000'],
      }),
    ).rejects.toThrow('disallowed network address');
  });

  it('allows an exact trusted IPv6 LAN address in self-hosted mode', async () => {
    await expect(
      assertSafeUrl('http://[fd00::1]:3000/files', {
        deploymentMode: 'self-hosted',
        trustedLanHosts: ['[fd00::1]:3000'],
      }),
    ).resolves.toBeInstanceOf(URL);
  });
});
