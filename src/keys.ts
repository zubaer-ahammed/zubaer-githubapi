import { base64UrlToBytes, bytesToBase64Url } from './encoding.js';
import { GitHubApiError } from './errors.js';

export type PortfolioKeyPair = {
  /** Base64url-encoded PKCS8 private key (keep server-side only). */
  privateKey: string;
  /** Base64url-encoded SPKI public key (safe to embed in static sites). */
  publicKey: string;
  algorithm: 'Ed25519';
};

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'Web Crypto (crypto.subtle) is required for secure portfolio snapshots.',
    );
  }
  return subtle;
}

/** Copy into a definite ArrayBuffer view for DOM lib BufferSource typing. */
function asBufferSource(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

async function importPrivateKey(privateKey: string): Promise<CryptoKey> {
  try {
    return await getSubtle().importKey(
      'pkcs8',
      asBufferSource(base64UrlToBytes(privateKey)),
      { name: 'Ed25519' },
      false,
      ['sign'],
    );
  } catch (cause) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'Invalid Ed25519 private key (expected base64url PKCS8).',
      { cause },
    );
  }
}

async function importPublicKey(publicKey: string): Promise<CryptoKey> {
  try {
    return await getSubtle().importKey(
      'spki',
      asBufferSource(base64UrlToBytes(publicKey)),
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
  } catch (cause) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'Invalid Ed25519 public key (expected base64url SPKI).',
      { cause },
    );
  }
}

/** Generate an Ed25519 key pair for signing / verifying portfolio snapshots. */
export async function generatePortfolioKeyPair(): Promise<PortfolioKeyPair> {
  const pair = await getSubtle().generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);

  const privateKey = bytesToBase64Url(
    new Uint8Array(await getSubtle().exportKey('pkcs8', pair.privateKey)),
  );
  const publicKey = bytesToBase64Url(
    new Uint8Array(await getSubtle().exportKey('spki', pair.publicKey)),
  );

  return {
    privateKey,
    publicKey,
    algorithm: 'Ed25519',
  };
}

export async function signBytes(
  privateKey: string,
  data: Uint8Array,
): Promise<string> {
  const key = await importPrivateKey(privateKey);
  const signature = await getSubtle().sign(
    { name: 'Ed25519' },
    key,
    asBufferSource(data),
  );
  return bytesToBase64Url(new Uint8Array(signature));
}

export async function verifyBytes(
  publicKey: string,
  data: Uint8Array,
  signature: string,
): Promise<boolean> {
  const key = await importPublicKey(publicKey);
  return getSubtle().verify(
    { name: 'Ed25519' },
    key,
    asBufferSource(base64UrlToBytes(signature)),
    asBufferSource(data),
  );
}
