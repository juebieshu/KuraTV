import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { isForbiddenCoreSpecifier } from '../../scripts/core-purity-rules.mjs';

const coreRoot = path.resolve('/repo/src/core');

describe('isForbiddenCoreSpecifier', () => {
  it.each(['./work', './m3u8/parser', '../model/work'])(
    'allows intra-core relative import %s',
    (specifier) => {
      const sourceFile = path.join(coreRoot, 'matcher', 'scorer.ts');
      expect(isForbiddenCoreSpecifier(specifier, sourceFile, coreRoot)).toBe(false);
      expect(isForbiddenCoreSpecifier(specifier, sourceFile, `${coreRoot}${path.sep}`)).toBe(false);
    },
  );

  it.each(['../server/env', '../../app/page', '../../shared/ui/button'])(
    'blocks relative import escaping src/core: %s',
    (specifier) => {
      const sourceFile = path.join(coreRoot, 'work.ts');
      expect(isForbiddenCoreSpecifier(specifier, sourceFile, coreRoot)).toBe(true);
    },
  );

  it.each([
    'next',
    'next/headers',
    'react',
    'react-dom/client',
    'node:fs',
    'fs',
    'crypto',
    'drizzle-orm/sqlite-core',
    '@libsql/client',
    'zustand',
    'server-only',
    '@/app/page',
    '@/server/env',
    '@/features/player',
    '@/stores/library',
    '@/shared/ui',
  ])('blocks forbidden dependency %s', (specifier) => {
    const sourceFile = path.join(coreRoot, 'work.ts');
    expect(isForbiddenCoreSpecifier(specifier, sourceFile, coreRoot)).toBe(true);
  });
});
