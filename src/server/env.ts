import 'server-only';

import { z } from 'zod';

const httpsUrl = z.string().trim().refine(
  (value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: 'Must be a valid HTTPS URL' },
);

const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalHttpsUrl = z.preprocess(emptyToUndefined, httpsUrl.optional());
const optionalNonEmptyString = z.preprocess(
  emptyToUndefined,
  z.string().trim().min(1).optional(),
);
const databaseUrl = z
  .string()
  .trim()
  .min(1)
  .refine((value) => /^(?:file:.+|libsql:\/\/.+)$/.test(value), {
    message: 'DATABASE_URL must use file: or libsql://',
  });

const envSchema = z
  .object({
    DEPLOYMENT_MODE: z.enum(['self-hosted', 'cloud']).default('self-hosted'),
    DATABASE_URL: z.preprocess(emptyToUndefined, databaseUrl.optional()),
    AUTH_MODE: z.enum(['none', 'passcode', 'multi-user']).default('none'),
    SITE_PASSCODE: optionalNonEmptyString,
    TMDB_SEARCH_TIMEOUT_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1000).max(3000).default(2000),
    ),
    TRUSTED_LAN_HOSTS: z
      .string()
      .default('')
      .transform((value) => [...new Set(value.split(',').map((host) => host.trim()).filter(Boolean))]),
    UPSTASH_REDIS_REST_URL: optionalHttpsUrl,
    UPSTASH_REDIS_REST_TOKEN: optionalNonEmptyString,
    APP_ENCRYPTION_KEY: optionalNonEmptyString,
    TMDB_API_BASE: optionalHttpsUrl,
    TMDB_IMAGE_BASE: optionalHttpsUrl,
    CUSTOM_PROXY_URL: optionalHttpsUrl,
  })
  .superRefine((value, context) => {
    if (value.DEPLOYMENT_MODE === 'cloud' && value.DATABASE_URL?.startsWith('file:')) {
      context.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL cannot use a local file in cloud mode',
      });
    }

    if (value.DEPLOYMENT_MODE === 'cloud' && value.TRUSTED_LAN_HOSTS.length > 0) {
      context.addIssue({
        code: 'custom',
        path: ['TRUSTED_LAN_HOSTS'],
        message: 'TRUSTED_LAN_HOSTS is only allowed in self-hosted mode',
      });
    }

    if (Boolean(value.UPSTASH_REDIS_REST_URL) !== Boolean(value.UPSTASH_REDIS_REST_TOKEN)) {
      context.addIssue({
        code: 'custom',
        path: [value.UPSTASH_REDIS_REST_URL ? 'UPSTASH_REDIS_REST_TOKEN' : 'UPSTASH_REDIS_REST_URL'],
        message: 'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be configured together',
      });
    }

    if (value.AUTH_MODE === 'passcode' && !value.SITE_PASSCODE) {
      context.addIssue({
        code: 'custom',
        path: ['SITE_PASSCODE'],
        message: 'SITE_PASSCODE is required when AUTH_MODE=passcode',
      });
    }

    if (value.AUTH_MODE === 'multi-user' && !value.DATABASE_URL) {
      context.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL is required when AUTH_MODE=multi-user',
      });
    }
  });

export type DeploymentMode = z.infer<typeof envSchema>['DEPLOYMENT_MODE'];
export type AuthMode = z.infer<typeof envSchema>['AUTH_MODE'];
export type StorageTier = 'L0' | 'L1';

export interface AppEnv {
  deploymentMode: DeploymentMode;
  storageTier: StorageTier;
  databaseUrl?: string;
  authMode: AuthMode;
  sitePasscode?: string;
  tmdbSearchTimeoutMs: number;
  trustedLanHosts: string[];
  appEncryptionKey?: string;
  tmdb?: {
    apiBase?: string;
    imageBase?: string;
  };
  customProxyUrl?: string;
  upstash?: {
    url: string;
    token: string;
  };
  capabilities: {
    localFileSystem: boolean;
    trustedLan: boolean;
    rangeMediaProxy: boolean;
    m3u8Proxy: boolean;
    sharedCache: boolean;
  };
}

export function loadEnv(source: Readonly<Record<string, string | undefined>>): AppEnv {
  const parsed = envSchema.parse(source);
  const selfHosted = parsed.DEPLOYMENT_MODE === 'self-hosted';

  return {
    deploymentMode: parsed.DEPLOYMENT_MODE,
    storageTier: parsed.DATABASE_URL ? 'L1' : 'L0',
    databaseUrl: parsed.DATABASE_URL,
    authMode: parsed.AUTH_MODE,
    sitePasscode: parsed.SITE_PASSCODE,
    tmdbSearchTimeoutMs: parsed.TMDB_SEARCH_TIMEOUT_MS,
    trustedLanHosts: parsed.TRUSTED_LAN_HOSTS,
    appEncryptionKey: parsed.APP_ENCRYPTION_KEY,
    tmdb:
      parsed.TMDB_API_BASE || parsed.TMDB_IMAGE_BASE
        ? {
            apiBase: parsed.TMDB_API_BASE,
            imageBase: parsed.TMDB_IMAGE_BASE,
          }
        : undefined,
    customProxyUrl: parsed.CUSTOM_PROXY_URL,
    upstash:
      parsed.UPSTASH_REDIS_REST_URL && parsed.UPSTASH_REDIS_REST_TOKEN
        ? {
            url: parsed.UPSTASH_REDIS_REST_URL,
            token: parsed.UPSTASH_REDIS_REST_TOKEN,
          }
        : undefined,
    capabilities: {
      localFileSystem: selfHosted,
      trustedLan: selfHosted,
      rangeMediaProxy: selfHosted,
      m3u8Proxy: true,
      sharedCache: Boolean(parsed.UPSTASH_REDIS_REST_URL && parsed.UPSTASH_REDIS_REST_TOKEN),
    },
  };
}
