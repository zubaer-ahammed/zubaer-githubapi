import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as nodeSign,
  verify as nodeVerify,
  webcrypto,
} from 'node:crypto';
import { base64UrlToBytes, bytesToBase64Url } from './encoding.js';
import { GitHubApiError } from './errors.js';

export type PortfolioKeyPair = {
  /** Base64url-encoded PKCS8 private key (keep server-side only). */
  privateKey: string;
  /** Base64url-encoded SPKI public key (safe to embed in static sites). */
  publicKey: string;
  algorithm: 'Ed25519';
};

function isNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions?.node);
}

function getSubtle(): SubtleCrypto | null {
  const subtle = globalThis.crypto?.subtle ?? webcrypto?.subtle ?? null;
  return subtle ?? null;
}

/** Copy into a definite ArrayBuffer view for DOM lib BufferSource typing. */
function asBufferSource(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function derFromBase64Url(value: string): Buffer {
  return Buffer.from(base64UrlToBytes(value));
}

/** Generate an Ed25519 key pair for signing / verifying portfolio snapshots. */
export async function generatePortfolioKeyPair(): Promise<PortfolioKeyPair> {
  if (isNodeRuntime()) {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    return {
      privateKey: bytesToBase64Url(
        new Uint8Array(privateKey.export({ type: 'pkcs8', format: 'der' })),
      ),
      publicKey: bytesToBase64Url(
        new Uint8Array(publicKey.export({ type: 'spki', format: 'der' })),
      ),
      algorithm: 'Ed25519',
    };
  }

  const subtle = getSubtle();
  if (!subtle) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'Web Crypto (crypto.subtle) is required for secure portfolio snapshots in browsers.',
    );
  }

  const pair = await subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);

  return {
    privateKey: bytesToBase64Url(
      new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey)),
    ),
    publicKey: bytesToBase64Url(
      new Uint8Array(await subtle.exportKey('spki', pair.publicKey)),
    ),
    algorithm: 'Ed25519',
  };
}

export async function signBytes(
  privateKey: string,
  data: Uint8Array,
): Promise<string> {
  const trimmed = privateKey?.trim();
  if (!trimmed) {
    throw new GitHubApiError('INVALID_INPUT', 'privateKey is required.');
  }

  if (isNodeRuntime()) {
    try {
      const key = createPrivateKey({
        key: derFromBase64Url(trimmed),
        format: 'der',
        type: 'pkcs8',
      });
      const signature = nodeSign(null, Buffer.from(data), key);
      return bytesToBase64Url(new Uint8Array(signature));
    } catch (cause) {
      throw new GitHubApiError(
        'INVALID_INPUT',
        'Invalid Ed25519 private key (expected base64url PKCS8).',
        { cause },
      );
    }
  }

  const subtle = getSubtle();
  if (!subtle) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'Web Crypto (crypto.subtle) is required to sign snapshots in browsers.',
    );
  }

  try {
    const key = await subtle.importKey(
      'pkcs8',
      asBufferSource(base64UrlToBytes(trimmed)),
      { name: 'Ed25519' },
      false,
      ['sign'],
    );
    const signature = await subtle.sign(
      { name: 'Ed25519' },
      key,
      asBufferSource(data),
    );
    return bytesToBase64Url(new Uint8Array(signature));
  } catch (cause) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'Invalid Ed25519 private key (expected base64url PKCS8).',
      { cause },
    );
  }
}

export async function verifyBytes(
  publicKey: string,
  data: Uint8Array,
  signature: string,
): Promise<boolean> {
  const trimmed = publicKey?.trim();
  if (!trimmed) {
    throw new GitHubApiError('INVALID_INPUT', 'publicKey is required.');
  }

  if (isNodeRuntime()) {
    try {
      const key = createPublicKey({
        key: derFromBase64Url(trimmed),
        format: 'der',
        type: 'spki',
      });
      return nodeVerify(
        null,
        Buffer.from(data),
        key,
        Buffer.from(base64UrlToBytes(signature)),
      );
    } catch (cause) {
      throw new GitHubApiError(
        'INVALID_INPUT',
        'Invalid Ed25519 public key (expected base64url SPKI).',
        { cause },
      );
    }
  }

  const subtle = getSubtle();
  if (!subtle) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'Web Crypto (crypto.subtle) is required to verify snapshots in browsers.',
    );
  }

  try {
    const key = await subtle.importKey(
      'spki',
      asBufferSource(base64UrlToBytes(trimmed)),
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    return subtle.verify(
      { name: 'Ed25519' },
      key,
      asBufferSource(base64UrlToBytes(signature)),
      asBufferSource(data),
    );
  } catch (cause) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'Invalid Ed25519 public key (expected base64url SPKI).',
      { cause },
    );
  }
}
