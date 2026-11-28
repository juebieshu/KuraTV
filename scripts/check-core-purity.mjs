import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { isForbiddenCoreSpecifier } from './core-purity-rules.mjs';

const coreRoot = path.resolve(fileURLToPath(new URL('../src/core', import.meta.url)));

function listSourceFiles(directory) {
  if (!fs.existsSync(directory)) {
    return [];
  }

  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listSourceFiles(entryPath);
    return /\.(?:[cm]?[jt]sx?)$/.test(entry.name) ? [entryPath] : [];
  });
}

function findViolations(sourceFile) {
  const violations = [];

  function addViolation(node, specifier) {
    if (!isForbiddenCoreSpecifier(specifier, sourceFile.fileName, coreRoot)) return;
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push(`${path.relative(process.cwd(), sourceFile.fileName)}:${line + 1} -> ${specifier}`);
  }

  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      addViolation(node, node.moduleSpecifier.text);
    }

    if (ts.isCallExpression(node)) {
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require';
      const specifier = node.arguments[0];
      if ((isDynamicImport || isRequire) && specifier && ts.isStringLiteralLike(specifier)) {
        addViolation(node, specifier.text);
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

const files = listSourceFiles(coreRoot);
if (files.length === 0) {
  console.log('src/core/ has no source files yet; purity scan has no inputs.');
  process.exit(0);
}

const violations = files.flatMap((fileName) => {
  const sourceFile = ts.createSourceFile(
    fileName,
    fs.readFileSync(fileName, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  return findViolations(sourceFile);
});

if (violations.length > 0) {
  console.error('core/ purity violations:\n' + violations.join('\n'));
  process.exit(1);
}

console.log(`core/ purity check passed (${files.length} files).`);
