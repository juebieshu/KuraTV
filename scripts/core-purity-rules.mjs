import path from 'node:path';

export const NODE_BUILTIN_MODULES = [
  'fs',
  'path',
  'os',
  'child_process',
  'crypto',
  'stream',
  'http',
  'https',
  'net',
  'tls',
  'dns',
  'worker_threads',
  'buffer',
  'events',
  'util',
  'url',
  'zlib',
  'readline',
  'module',
];

export const FORBIDDEN_CORE_PACKAGES = [
  'next',
  'react',
  'react-dom',
  'drizzle-orm',
  '@libsql',
  'zustand',
  'server-only',
];

export const FORBIDDEN_CORE_ALIASES = [
  '@/app',
  '@/server',
  '@/features',
  '@/stores',
  '@/shared',
];

export const CORE_ESLINT_RESTRICTED_GROUP = [
  ...FORBIDDEN_CORE_PACKAGES.flatMap((pkg) => [pkg, `${pkg}/*`]),
  'node:*',
  ...NODE_BUILTIN_MODULES.flatMap((mod) => [mod, `${mod}/*`]),
  ...FORBIDDEN_CORE_ALIASES.flatMap((alias) => [alias, `${alias}/*`]),
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const CORE_FORBIDDEN_PATTERNS = [
  /^node:/,
  ...FORBIDDEN_CORE_PACKAGES.map((pkg) => new RegExp(`^${escapeRegExp(pkg)}(?:\\/|$)`)),
  new RegExp(`^(?:${NODE_BUILTIN_MODULES.join('|')})(?:\\/|$)`),
  ...FORBIDDEN_CORE_ALIASES.map((alias) => new RegExp(`^${escapeRegExp(alias)}(?:\\/|$)`)),
];

export function isForbiddenCoreSpecifier(specifier, sourceFilePath, coreRoot) {
  if (CORE_FORBIDDEN_PATTERNS.some((pattern) => pattern.test(specifier))) return true;
  if (!specifier.startsWith('.')) return false;

  const normalizedCoreRoot = path.resolve(coreRoot);
  const resolved = path.resolve(path.dirname(sourceFilePath), specifier);
  const relative = path.relative(normalizedCoreRoot, resolved);
  return (
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
}
