#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const [version, sha256] = process.argv.slice(2);

if (!version || !sha256) {
  console.error('Usage: node scripts/sign-ota-manifest.mjs <version> <sha256>');
  process.exit(1);
}

let privB64 = process.env.OTA_SIGNING_PRIVATE_KEY || '';
if (!privB64) {
  const envOtaPath = path.join(rootDir, '.env.ota');
  if (fs.existsSync(envOtaPath)) {
    const text = fs.readFileSync(envOtaPath, 'utf-8');
    const m = text.match(/^OTA_SIGNING_PRIVATE_KEY=(.+)$/m);
    if (m) privB64 = m[1].trim();
  }
}

if (!privB64) {
  console.error('[sign-ota] Missing OTA_SIGNING_PRIVATE_KEY in environment or .env.ota');
  process.exit(1);
}

const privPem = Buffer.from(privB64, 'base64').toString('utf-8');
const payload = Buffer.from(`${version.trim()}|${sha256.trim().toLowerCase()}`, 'utf-8');
const signature = crypto.sign(null, payload, privPem).toString('base64');
process.stdout.write(signature);
