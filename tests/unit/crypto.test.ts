import { describe, expect, it } from 'vitest';

import { decryptSecret, encryptSecret } from '@/server/security/crypto';

const key = Buffer.from(
  'c4f3a91b7e2d6085a0c9b4f8e1d73526b8a0c4f9e2d7153a6b8c0d4e9f1257c3',
  'hex',
).toString('base64');

describe('secret encryption', () => {
  it('round-trips a secret with a fresh 96-bit IV and 128-bit tag', async () => {
    const plaintext = '{"token":"test-secret"}';
    const first = await encryptSecret(plaintext, key);
    const second = await encryptSecret(plaintext, key);

    expect(first).not.toBe(second);
    expect(await decryptSecret(first, key)).toBe(plaintext);

    const [iv, tag, ciphertext] = first.split(':');
    expect(Buffer.from(iv ?? '', 'base64')).toHaveLength(12);
    expect(Buffer.from(tag ?? '', 'base64')).toHaveLength(16);
    expect(Buffer.from(ciphertext ?? '', 'base64').toString('utf8')).not.toBe(plaintext);
  });

  it('rejects a tampered authentication tag', async () => {
    const payload = await encryptSecret('test-secret', key);
    const [iv, tag, ciphertext] = payload.split(':');
    const tamperedTag = Buffer.from(tag ?? '', 'base64');
    tamperedTag[0] = (tamperedTag[0] ?? 0) ^ 1;

    await expect(
      decryptSecret([iv, tamperedTag.toString('base64'), ciphertext].join(':'), key),
    ).rejects.toThrow('Failed to decrypt secret');
  });

  it('round-trips an empty secret', async () => {
    const payload = await encryptSecret('', key);

    expect(await decryptSecret(payload, key)).toBe('');
  });

  it('rejects malformed payload structure and lengths', async () => {
    const payload = await encryptSecret('test-secret', key);
    const [iv, tag, ciphertext] = payload.split(':');

    await expect(decryptSecret('not-a-payload', key)).rejects.toThrow('format');
    await expect(decryptSecret(['***', tag, ciphertext].join(':'), key)).rejects.toThrow(
      'base64',
    );
    await expect(
      decryptSecret([Buffer.alloc(11).toString('base64'), tag, ciphertext].join(':'), key),
    ).rejects.toThrow('length');
    await expect(
      decryptSecret([iv, Buffer.alloc(15).toString('base64'), ciphertext].join(':'), key),
    ).rejects.toThrow('length');
  });

  it('rejects decryption with a different key', async () => {
    const payload = await encryptSecret('test-secret', key);
    const otherKeyBytes = Buffer.from(key, 'base64');
    otherKeyBytes[0] = (otherKeyBytes[0] ?? 0) ^ 1;

    await expect(decryptSecret(payload, otherKeyBytes.toString('base64'))).rejects.toThrow(
      'Failed to decrypt secret',
    );
  });

  it.each([undefined, ''])('rejects a missing encryption key', async (missingKey) => {
    await expect(encryptSecret('test-secret', missingKey)).rejects.toThrow(
      'APP_ENCRYPTION_KEY is required',
    );
  });

  it.each([
    ['malformed', 'not-base64', 'base64-encoded 32-byte key'],
    ['short', Buffer.alloc(16, 7).toString('base64'), 'base64-encoded 32-byte key'],
    ['all-zero', Buffer.alloc(32).toString('base64'), 'too weak'],
    ['repeated', Buffer.alloc(32, 65).toString('base64'), 'too weak'],
    [
      'placeholder',
      Buffer.from('replace-me-replace-me-replace-!!').toString('base64'),
      'too weak',
    ],
    [
      'sequential',
      Buffer.from(Array.from({ length: 32 }, (_, index) => index)).toString('base64'),
      'too weak',
    ],
  ])('rejects a %s encryption key', async (_name, candidate, message) => {
    await expect(encryptSecret('test-secret', candidate)).rejects.toThrow(message);
  });
});
