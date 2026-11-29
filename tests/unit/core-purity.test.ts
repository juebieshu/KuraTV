import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { isForbiddenCoreSpecifier } from '../../scripts/core-purity-rules.mjs';

const coreRoot = path.resolve('/repo/src/core');

describe('isForbiddenCoreSpecifier', () => {
  it.each(['./work', './m3u8/parser', '../model/work', 'next-themes'])(
    'allows intra-core relative import or non-matching package prefix %s',
    (specifier) => {
      const sourceFile = path.join(coreRoot, 'matcher', 'scorer.ts');
      expect(isForbiddenCoreSpecifier(specifier, sourceFile, coreRoot)).toBe(false);
      expect(isForbiddenCoreSpecifier(specifier, sourceFile, `${coreRoot}${path.sep}`)).toBe(false);
    },
  );

  it.each(['../server/env', '../../app/page'])(
    'blocks relative import escaping src/core: %s',
    (specifier) => {
      const sourceFile = path.join(coreRoot, 'work.ts');
      expect(isForbiddenCoreSpecifier(specifier, sourceFile, coreRoot)).toBe(true);
    },
  );

  it.each(['react', 'next/headers', 'node:fs', 'fs', '@/server/env'])(
    'blocks forbidden package, Node builtin, and alias category %s',
    (specifier) => {
      const sourceFile = path.join(coreRoot, 'work.ts');
      expect(isForbiddenCoreSpecifier(specifier, sourceFile, coreRoot)).toBe(true);
    },
  );
});
