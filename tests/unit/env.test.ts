import { describe, expect, it } from 'vitest';

import { loadEnv } from '@/server/env';

describe('loadEnv', () => {
  it('derives self-hosted L0 defaults and treats blank optional variables as unset', () => {
    expect(
      loadEnv({
        DATABASE_URL: '   ',
        SITE_PASSCODE: '',
        APP_ENCRYPTION_KEY: ' ',
        TMDB_SEARCH_TIMEOUT_MS: '',
        UPSTASH_REDIS_REST_URL: '',
        UPSTASH_REDIS_REST_TOKEN: '',
        TMDB_API_BASE: '',
        TMDB_IMAGE_BASE: '',
        CUSTOM_PROXY_URL: '',
      }),
    ).toEqual({
      deploymentMode: 'self-hosted',
      storageTier: 'L0',
      databaseUrl: undefined,
      authMode: 'none',
      sitePasscode: undefined,
      tmdbSearchTimeoutMs: 2000,
      trustedLanHosts: [],
      appEncryptionKey: undefined,
      tmdb: undefined,
      customProxyUrl: undefined,
      upstash: undefined,
      capabilities: {
        localFileSystem: true,
        trustedLan: true,
        rangeMediaProxy: true,
        m3u8Proxy: true,
        sharedCache: false,
      },
    });
  });

  it('derives cloud L1 capabilities from a Turso database URL', () => {
    expect(
      loadEnv({
        DEPLOYMENT_MODE: 'cloud',
        DATABASE_URL: 'libsql://db.example.invalid',
      }),
    ).toMatchObject({
      deploymentMode: 'cloud',
      storageTier: 'L1',
      databaseUrl: 'libsql://db.example.invalid',
      capabilities: {
        localFileSystem: false,
        trustedLan: false,
        rangeMediaProxy: false,
        m3u8Proxy: true,
        sharedCache: false,
      },
    });
  });

  it('deduplicates trusted LAN hosts and enables sharedCache when Upstash is paired', () => {
    expect(
      loadEnv({
        TRUSTED_LAN_HOSTS: ' nas.local:3000, 192.168.1.10:8080, nas.local:3000 ',
        UPSTASH_REDIS_REST_URL: 'https://redis.example.invalid',
        UPSTASH_REDIS_REST_TOKEN: 'test-token',
      }),
    ).toMatchObject({
      trustedLanHosts: ['nas.local:3000', '192.168.1.10:8080'],
      upstash: {
        url: 'https://redis.example.invalid',
        token: 'test-token',
      },
      capabilities: { sharedCache: true },
    });
  });

  it('supports passcode and multi-user modes when their required secrets/DB are provided', () => {
    expect(loadEnv({ AUTH_MODE: 'passcode', SITE_PASSCODE: '  secret-pass  ' })).toMatchObject({
      authMode: 'passcode',
      sitePasscode: 'secret-pass',
    });

    expect(
      loadEnv({ AUTH_MODE: 'multi-user', DATABASE_URL: 'file:./data/kuratv.db' }),
    ).toMatchObject({
      authMode: 'multi-user',
      storageTier: 'L1',
    });
  });

  it.each<[string, Record<string, string | undefined>, RegExp]>([
    [
      'local SQLite file in cloud mode',
      { DEPLOYMENT_MODE: 'cloud', DATABASE_URL: 'file:./data/kuratv.db' },
      /DATABASE_URL/,
    ],
    [
      'unsupported database URL scheme',
      { DATABASE_URL: 'postgres://db.example.invalid/app' },
      /DATABASE_URL/,
    ],
    [
      'trusted LAN hosts in cloud mode',
      { DEPLOYMENT_MODE: 'cloud', TRUSTED_LAN_HOSTS: 'nas.local:3000' },
      /TRUSTED_LAN_HOSTS/,
    ],
    [
      'Upstash URL without token',
      { UPSTASH_REDIS_REST_URL: 'https://redis.example.invalid' },
      /UPSTASH_REDIS_REST_TOKEN/,
    ],
    [
      'Upstash token without URL',
      { UPSTASH_REDIS_REST_TOKEN: 'test-token' },
      /UPSTASH_REDIS_REST_URL/,
    ],
    [
      'non-HTTPS endpoint URL',
      { UPSTASH_REDIS_REST_URL: 'http://redis.example.invalid', UPSTASH_REDIS_REST_TOKEN: 'token' },
      /UPSTASH_REDIS_REST_URL/,
    ],
    ['passcode mode with blank passcode', { AUTH_MODE: 'passcode', SITE_PASSCODE: '   ' }, /SITE_PASSCODE/],
    ['multi-user mode without DATABASE_URL', { AUTH_MODE: 'multi-user' }, /DATABASE_URL/],
  ])('rejects invalid cross-field or custom URL rule: %s', (_reason, source, pattern) => {
    expect(() => loadEnv(source)).toThrow(pattern);
  });
});
