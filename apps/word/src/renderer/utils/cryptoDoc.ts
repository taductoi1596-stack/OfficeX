/**
 * cryptoDoc.ts
 *
 * Client-side AES-GCM 256-bit document encryption using Web Crypto API.
 * Key derivation: PBKDF2 with SHA-256 and 100,000 iterations.
 * Never stores plaintext passwords.
 */

export const ENCRYPTED_ITERATIONS = 100000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface EncryptedDocEnvelope {
  __talosEncrypted: true;
  alg: 'AES-GCM';
  iter: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations: number, usage: KeyUsage[]): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Trình duyệt / môi trường hiện tại không hỗ trợ Web Crypto API.');
  }
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    usage
  );
}

export function isEncryptedEnvelope(raw: unknown): raw is EncryptedDocEnvelope {
  let obj: any = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{') || !trimmed.includes('__talosEncrypted')) return false;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return false;
    }
  }
  return Boolean(
    obj &&
    typeof obj === 'object' &&
    obj.__talosEncrypted === true &&
    obj.alg === 'AES-GCM' &&
    typeof obj.salt === 'string' &&
    typeof obj.iv === 'string' &&
    typeof obj.ciphertext === 'string'
  );
}

export function parseEncryptedEnvelope(raw: unknown): EncryptedDocEnvelope | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{') || !trimmed.includes('__talosEncrypted')) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return isEncryptedEnvelope(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return isEncryptedEnvelope(raw) ? raw : null;
}

export async function encryptDocumentString(plaintext: string, password: string): Promise<EncryptedDocEnvelope> {
  if (!password) {
    throw new Error('Vui lòng nhập mật khẩu để mã hóa tài liệu.');
  }
  const salt = new Uint8Array(SALT_BYTES);
  const iv = new Uint8Array(IV_BYTES);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesKey(password, salt, ENCRYPTED_ITERATIONS, ['encrypt']);
  const encoded = new TextEncoder().encode(plaintext);
  const encryptedBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded
  );

  return {
    __talosEncrypted: true,
    alg: 'AES-GCM',
    iter: ENCRYPTED_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
}

export async function decryptDocumentEnvelope(envelope: EncryptedDocEnvelope, password: string): Promise<string> {
  if (!password) {
    throw new Error('Vui lòng nhập mật khẩu để mở tài liệu.');
  }
  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new Error('Cấu trúc dữ liệu mã hóa không hợp lệ hoặc tệp bị hỏng.');
  }

  const iterations =
    typeof envelope.iter === 'number' && envelope.iter >= 1000 && envelope.iter <= 2000000
      ? envelope.iter
      : ENCRYPTED_ITERATIONS;

  try {
    const key = await deriveAesKey(password, salt, iterations, ['decrypt']);
    const decryptedBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return new TextDecoder('utf-8').decode(decryptedBuf);
  } catch {
    throw new Error('Mật khẩu không đúng hoặc dữ liệu tệp đã bị thay đổi.');
  }
}
