import { describe, expect, it } from 'vitest';

import { loadEnv } from '@/server/env';

describe('loadEnv', () => {
  it('defaults to self-hosted L0 with self-hosted capabilities', () => {
    expect(loadEnv({})).toMatchObject({
      deploymentMode: 'self-hosted',
      storageTier: 'L0',
      authMode: 'none',
      tmdbSearchTimeoutMs: 2000,
      trustedLanHosts: [],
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

  it('rejects a local SQLite file in cloud mode', () => {
    expect(() =>
      loadEnv({
        DEPLOYMENT_MODE: 'cloud',
        DATABASE_URL: 'file:./data/kuratv.db',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects unsupported database URL schemes', () => {
    expect(() => loadEnv({ DATABASE_URL: 'postgres://db.example.invalid/app' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('parses and deduplicates trusted LAN hosts', () => {
    expect(
      loadEnv({
        TRUSTED_LAN_HOSTS: ' nas.local:3000, 192.168.1.10:8080, nas.local:3000 ',
      }),
    ).toMatchObject({
      trustedLanHosts: ['nas.local:3000', '192.168.1.10:8080'],
    });
  });

  it('rejects trusted LAN hosts in cloud mode', () => {
    expect(() =>
      loadEnv({
        DEPLOYMENT_MODE: 'cloud',
        TRUSTED_LAN_HOSTS: 'nas.local:3000',
      }),
    ).toThrow(/TRUSTED_LAN_HOSTS/);
  });

  it('enables shared cache when Upstash is fully configured', () => {
    expect(
      loadEnv({
        UPSTASH_REDIS_REST_URL: 'https://redis.example.invalid',
        UPSTASH_REDIS_REST_TOKEN: 'test-token',
      }),
    ).toMatchObject({
      upstash: {
        url: 'https://redis.example.invalid',
        token: 'test-token',
      },
      capabilities: {
        sharedCache: true,
      },
    });
  });

  it('rejects incomplete Upstash configuration', () => {
    expect(() => loadEnv({ UPSTASH_REDIS_REST_URL: 'https://redis.example.invalid' })).toThrow(
      /UPSTASH_REDIS_REST_TOKEN/,
    );
  });

  it('rejects a non-HTTPS Upstash URL', () => {
    expect(() =>
      loadEnv({
        UPSTASH_REDIS_REST_URL: 'http://redis.example.invalid',
        UPSTASH_REDIS_REST_TOKEN: 'test-token',
      }),
    ).toThrow(/UPSTASH_REDIS_REST_URL/);
  });

  it('exposes the configured application encryption key', () => {
    expect(loadEnv({ APP_ENCRYPTION_KEY: 'A'.repeat(44) })).toMatchObject({
      appEncryptionKey: 'A'.repeat(44),
    });
  });

  it('exposes TMDB mirrors and a custom proxy URL', () => {
    expect(
      loadEnv({
        TMDB_API_BASE: 'https://api.example.invalid',
        TMDB_IMAGE_BASE: 'https://images.example.invalid',
        CUSTOM_PROXY_URL: 'https://proxy.example.invalid',
      }),
    ).toMatchObject({
      tmdb: {
        apiBase: 'https://api.example.invalid',
        imageBase: 'https://images.example.invalid',
      },
      customProxyUrl: 'https://proxy.example.invalid',
    });
  });

  it.each(['1000', '3000'])('accepts a TMDB timeout of %sms', (timeout) => {
    expect(loadEnv({ TMDB_SEARCH_TIMEOUT_MS: timeout }).tmdbSearchTimeoutMs).toBe(Number(timeout));
  });

  it.each(['999', '3001', 'not-a-number'])('rejects a TMDB timeout of %sms', (timeout) => {
    expect(() => loadEnv({ TMDB_SEARCH_TIMEOUT_MS: timeout })).toThrow(/TMDB_SEARCH_TIMEOUT_MS/);
  });

  it('treats empty optional values as unset', () => {
    expect(
      loadEnv({
        DATABASE_URL: '',
        SITE_PASSCODE: '',
        APP_ENCRYPTION_KEY: '',
        TMDB_SEARCH_TIMEOUT_MS: '',
        UPSTASH_REDIS_REST_URL: '',
        UPSTASH_REDIS_REST_TOKEN: '',
        TMDB_API_BASE: '',
        TMDB_IMAGE_BASE: '',
        CUSTOM_PROXY_URL: '',
      }),
    ).toMatchObject({
      storageTier: 'L0',
      authMode: 'none',
      sitePasscode: undefined,
      tmdbSearchTimeoutMs: 2000,
      capabilities: {
        sharedCache: false,
      },
    });
  });

  it('allows AUTH_MODE=none without SITE_PASSCODE', () => {
    expect(loadEnv({ AUTH_MODE: 'none' })).toMatchObject({
      authMode: 'none',
      sitePasscode: undefined,
    });
  });

  it('requires SITE_PASSCODE when AUTH_MODE=passcode', () => {
    expect(() => loadEnv({ AUTH_MODE: 'passcode' })).toThrow(/SITE_PASSCODE/);
    expect(() => loadEnv({ AUTH_MODE: 'passcode', SITE_PASSCODE: '   ' })).toThrow(/SITE_PASSCODE/);
    expect(
      loadEnv({ AUTH_MODE: 'passcode', SITE_PASSCODE: '  secret-pass  ' }),
    ).toMatchObject({
      authMode: 'passcode',
      sitePasscode: 'secret-pass',
    });
  });

  it('requires DATABASE_URL when AUTH_MODE=multi-user', () => {
    expect(() => loadEnv({ AUTH_MODE: 'multi-user' })).toThrow(/DATABASE_URL/);
    expect(
      loadEnv({
        AUTH_MODE: 'multi-user',
        DATABASE_URL: 'file:./data/kuratv.db',
      }),
    ).toMatchObject({
      authMode: 'multi-user',
      storageTier: 'L1',
    });
    expect(
      loadEnv({
        DEPLOYMENT_MODE: 'cloud',
        AUTH_MODE: 'multi-user',
        DATABASE_URL: 'libsql://db.example.invalid',
      }),
    ).toMatchObject({
      authMode: 'multi-user',
      storageTier: 'L1',
    });
  });

  it.each([
    ['DEPLOYMENT_MODE', { DEPLOYMENT_MODE: 'edge' }],
    ['AUTH_MODE', { AUTH_MODE: 'basic' }],
  ])('rejects an invalid %s', (name, source) => {
    expect(() => loadEnv(source)).toThrow(new RegExp(name));
  });
});
