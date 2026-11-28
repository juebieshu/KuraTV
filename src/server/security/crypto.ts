import 'server-only';

const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const STRICT_BASE64_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function decodeStrictBase64(value: string, errorMessage: string): Buffer {
  if (!STRICT_BASE64_PATTERN.test(value)) {
    throw new Error(errorMessage);
  }

  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value) {
    throw new Error(errorMessage);
  }

  return bytes;
}

function decodeKey(encodedKey: string | undefined): Uint8Array {
  if (!encodedKey) {
    throw new Error('APP_ENCRYPTION_KEY is required');
  }

  const invalidKeyMessage = 'APP_ENCRYPTION_KEY must be a base64-encoded 32-byte key';
  const bytes = decodeStrictBase64(encodedKey, invalidKeyMessage);
  if (bytes.length !== KEY_LENGTH) {
    throw new Error(invalidKeyMessage);
  }

  const uniqueByteCount = new Set(bytes).size;
  const keyText = bytes.toString('utf8');
  const isSequential = bytes.every((byte, index) => byte === index);
  const isReverseSequential = bytes.every((byte, index) => byte === bytes.length - index - 1);
  if (
    uniqueByteCount < 8 ||
    isSequential ||
    isReverseSequential ||
    /change|replace|example|secret|password|development/i.test(keyText)
  ) {
    throw new Error('APP_ENCRYPTION_KEY is too weak');
  }

  return Uint8Array.from(bytes);
}

async function importKey(encodedKey: string | undefined): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', Uint8Array.from(decodeKey(encodedKey)), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

function encodePart(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function decodePart(value: string | undefined, name: string, allowEmpty = false): Buffer {
  const errorMessage = `Invalid encrypted secret: ${name} is not valid base64`;
  if (value === undefined || (!allowEmpty && value === '')) {
    throw new Error(errorMessage);
  }

  return decodeStrictBase64(value, errorMessage);
}

export async function encryptSecret(
  plaintext: string,
  encodedKey: string | undefined,
): Promise<string> {
  const key = await importKey(encodedKey);
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: TAG_LENGTH * 8 },
    key,
    new TextEncoder().encode(plaintext),
  );
  const encryptedBytes = new Uint8Array(encrypted);
  const ciphertext = encryptedBytes.slice(0, -TAG_LENGTH);
  const tag = encryptedBytes.slice(-TAG_LENGTH);

  return [encodePart(iv), encodePart(tag), encodePart(ciphertext)].join(':');
}

export async function decryptSecret(
  payload: string,
  encodedKey: string | undefined,
): Promise<string> {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format');
  }

  const [encodedIv, encodedTag, encodedCiphertext] = parts;
  const iv = decodePart(encodedIv, 'iv');
  const tag = decodePart(encodedTag, 'tag');
  const ciphertext = decodePart(encodedCiphertext, 'ctext', true);

  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
    throw new Error('Invalid encrypted secret length');
  }

  const key = await importKey(encodedKey);
  const encrypted = new Uint8Array(tag.length + ciphertext.length);
  encrypted.set(ciphertext);
  encrypted.set(tag, ciphertext.length);

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: Uint8Array.from(iv) },
      key,
      encrypted,
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    throw new Error('Failed to decrypt secret');
  }
}
