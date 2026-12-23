#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const targetArg = args.find((a) => a.startsWith('--target='))?.slice('--target='.length) || 'all';

const PRELOAD_OPTIONS = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.4,
  deadCodeInjection: false,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  reservedNames: ['^electronAPI$', '^contextBridge$', '^ipcRenderer$', '^ALLOWED_'],
  selfDefending: false,
  simplify: true,
  splitStrings: true,
  splitStringsChunkLength: 10,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.6,
  target: 'node',
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
};

const RENDERER_OPTIONS = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  selfDefending: false,
  simplify: true,
  splitStrings: false,
  stringArray: true,
  stringArrayEncoding: [],
  stringArrayThreshold: 0.35,
  target: 'browser',
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
};

const MAIN_FALLBACK_OPTIONS = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  selfDefending: false,
  simplify: true,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.5,
  target: 'node',
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
};

function walkJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.js') && !entry.name.endsWith('.map')) {
      out.push(full);
    }
  }
  return out;
}

function obfuscateFile(filePath, options, label) {
  const src = fs.readFileSync(filePath, 'utf-8');
  if (!src.trim()) return;
  const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
  if (dryRun) {
    console.log(`[dry-run] [${label}] ${rel} (${(src.length / 1024).toFixed(1)} KB)`);
    return;
  }
  const result = JavaScriptObfuscator.obfuscate(src, options).getObfuscatedCode();
  fs.writeFileSync(filePath, result, 'utf-8');
  console.log(
    `[obfuscate] [${label}] ${rel}: ${(src.length / 1024).toFixed(1)} KB -> ${(result.length / 1024).toFixed(1)} KB`
  );
}

const RENDERER_APPS = ['launcher', 'word', 'excel', 'powerpoint', 'ai', 'settings', 'updater', 'recovery-ui'];

let processed = 0;

if (targetArg === 'preload' || targetArg === 'all') {
  const preloadFile = path.join(rootDir, 'apps', 'desktop', 'dist', 'main', 'preload.js');
  if (fs.existsSync(preloadFile)) {
    obfuscateFile(preloadFile, PRELOAD_OPTIONS, 'preload');
    processed++;
  }
}

if (targetArg === 'main-fallback') {
  const mainFile = path.join(rootDir, 'apps', 'desktop', 'dist', 'main', 'index.js');
  if (fs.existsSync(mainFile)) {
    obfuscateFile(mainFile, MAIN_FALLBACK_OPTIONS, 'main-fallback');
    processed++;
  }
}

if (targetArg === 'renderers' || targetArg === 'all') {
  for (const appName of RENDERER_APPS) {
    const assetsDir = path.join(rootDir, 'apps', appName, 'dist', 'renderer', 'assets');
    for (const file of walkJsFiles(assetsDir)) {
      obfuscateFile(file, RENDERER_OPTIONS, `renderer:${appName}`);
      processed++;
    }
  }
}

if (targetArg.startsWith('dir:')) {
  const customDir = path.resolve(rootDir, targetArg.slice(4));
  for (const file of walkJsFiles(customDir)) {
    if (path.basename(path.dirname(file)) === 'assets') {
      obfuscateFile(file, RENDERER_OPTIONS, 'staging');
      processed++;
    }
  }
}

console.log(`[obfuscate] Done (${processed} file(s), target=${targetArg}, dryRun=${dryRun}).`);

// Ensure no leftover .map files leak into release builds
if (!dryRun && (targetArg === 'preload' || targetArg === 'all' || targetArg === 'main-fallback')) {
  const mainDir = path.join(rootDir, 'apps', 'desktop', 'dist', 'main');
  if (fs.existsSync(mainDir)) {
    for (const f of fs.readdirSync(mainDir)) {
      if (f.endsWith('.map')) {
        fs.unlinkSync(path.join(mainDir, f));
      }
    }
  }
}
