#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const desktopDir = path.join(rootDir, 'apps', 'desktop');
const mainDir = path.join(desktopDir, 'dist', 'main');
const indexJs = path.join(mainDir, 'index.js');
const indexJsc = path.join(mainDir, 'index.jsc');

if (process.env.SKIP_BYTENODE === '1') {
  console.log('[bytenode] SKIP_BYTENODE=1 -> skipping main bytecode compilation.');
  process.exit(0);
}

if (!fs.existsSync(indexJs)) {
  throw new Error(`[bytenode] Missing main entry: ${indexJs}`);
}

const currentContent = fs.readFileSync(indexJs, 'utf-8');
if (currentContent.includes("require('./index.jsc')")) {
  if (fs.existsSync(indexJsc) && fs.statSync(indexJsc).size > 2048) {
    console.log('[bytenode] dist/main/index.js is already a Bytenode loader for index.jsc.');
    process.exit(0);
  }
  throw new Error(
    '[bytenode] dist/main/index.js is already a loader stub without a valid index.jsc. Clean apps/desktop/dist and rebuild @officex/desktop first!'
  );
}
if (Buffer.byteLength(currentContent, 'utf-8') < 1024) {
  throw new Error(
    `[bytenode] Refusing to compile suspiciously small index.js (${Buffer.byteLength(currentContent, 'utf-8')} bytes).`
  );
}

const desktopRequire = createRequire(path.join(desktopDir, 'package.json'));
const electronBinary = desktopRequire('electron');
const bytenodePath = desktopRequire.resolve('bytenode');

// Compile index.js -> index.jsc using Electron's own V8 runtime (matches Electron 30.5.1 ABI)
const compileScript = `
(async () => {
  const bytenode = require(${JSON.stringify(bytenodePath)});
  const out = await bytenode.compileFile({
    filename: ${JSON.stringify(indexJs)},
    output: ${JSON.stringify(indexJsc)},
    electron: true
  });
  console.log('[bytenode] Compiled:', out);
})().catch((err) => {
  console.error('[bytenode] Error:', err);
  process.exit(1);
});
`;

const tmpCompiler = path.join(mainDir, '.__compile_bytenode__.cjs');
fs.writeFileSync(tmpCompiler, compileScript, 'utf-8');

try {
  const res = spawnSync(electronBinary, [tmpCompiler], {
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  if (res.status !== 0) {
    throw new Error(`[bytenode] Electron compilation failed with code ${res.status}`);
  }
} finally {
  try {
    fs.unlinkSync(tmpCompiler);
  } catch {}
}

if (!fs.existsSync(indexJsc) || fs.statSync(indexJsc).size < 2048) {
  throw new Error(
    `[bytenode] Expected valid index.jsc (>2 KB) after compilation, got ${fs.existsSync(indexJsc) ? fs.statSync(indexJsc).size : 0} bytes.`
  );
}

// Remove source maps in dist/main so release builds never leak original TypeScript code
for (const entry of fs.readdirSync(mainDir)) {
  if (entry.endsWith('.map')) {
    try { fs.unlinkSync(path.join(mainDir, entry)); } catch {}
  }
}

// Replace dist/main/index.js with minimal loader so package.json "main" stays unchanged
const loaderCode = `'use strict';\nrequire('bytenode');\nrequire('./index.jsc');\n`;
fs.writeFileSync(indexJs, loaderCode, 'utf-8');
console.log(
  `[bytenode] Replaced index.js with loader -> index.jsc (${(fs.statSync(indexJsc).size / 1024).toFixed(1)} KB)`
);
