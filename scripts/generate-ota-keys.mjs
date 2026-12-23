#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const envOtaPath = path.join(rootDir, '.env.ota');
const force = process.argv.includes('--force');

if (fs.existsSync(envOtaPath) && !force) {
  const existing = fs.readFileSync(envOtaPath, 'utf-8');
  const pubMatch = existing.match(/^OTA_SIGNING_PUBLIC_KEY=(.+)$/m);
  if (pubMatch) {
    console.log('[OTA Keys] .env.ota already exists (use --force to regenerate).');
    console.log('OTA_SIGNING_PUBLIC_KEY=' + pubMatch[1].trim());
    process.exit(0);
  }
}

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const privB64 = Buffer.from(privateKey, 'utf-8').toString('base64');
const pubB64 = Buffer.from(publicKey, 'utf-8').toString('base64');

const content = [
  '# Talos Office OTA Ed25519 Signing Keypair',
  '# NEVER commit this file to Git (.env* is gitignored).',
  '# Back up safely outside the repo.',
  `OTA_SIGNING_PRIVATE_KEY=${privB64}`,
  `OTA_SIGNING_PUBLIC_KEY=${pubB64}`,
  '',
].join('\n');

fs.writeFileSync(envOtaPath, content, { encoding: 'utf-8', mode: 0o600 });
console.log(`[OTA Keys] Generated Ed25519 keypair -> ${envOtaPath}`);
console.log('OTA_SIGNING_PUBLIC_KEY=' + pubB64);
