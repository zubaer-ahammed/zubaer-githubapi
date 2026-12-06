import { canonicalJson } from './canonical.js';
import { textToBytes } from './encoding.js';
import { GitHubApiError } from './errors.js';
import { getRepos } from './github.js';
import { signBytes, verifyBytes } from './keys.js';
import { sanitizeForHtml } from './sanitize.js';
import type {
  GetReposOptions,
  RepoCard,
  SafeRepoCard,
  SecurePortfolioSnapshot,
  SecureSnapshotOptions,
  VerifySnapshotOptions,
  VerifySnapshotResult,
} from './types.js';

const SNAPSHOT_VERSION = 1 as const;
const ALGORITHM = 'Ed25519' as const;

function toSafeRepoCard(repo: RepoCard): SafeRepoCard {
  return {
    name: sanitizeForHtml(repo.name),
    fullName: sanitizeForHtml(repo.fullName),
    description: repo.description == null ? null : sanitizeForHtml(repo.description),
    url: sanitizeForHtml(repo.url),
    homepage: repo.homepage == null ? null : sanitizeForHtml(repo.homepage),
    language: repo.language == null ? null : sanitizeForHtml(repo.language),
    stars: repo.stars,
    forks: repo.forks,
    topics: repo.topics.map((topic) => sanitizeForHtml(topic)),
    updatedAt: sanitizeForHtml(repo.updatedAt),
    createdAt: sanitizeForHtml(repo.createdAt),
    archived: repo.archived,
    fork: repo.fork,
  };
}

function buildPayload(snapshot: Omit<SecurePortfolioSnapshot, 'signature'>) {
  return {
    version: snapshot.version,
    algorithm: snapshot.algorithm,
    username: snapshot.username,
    generatedAt: snapshot.generatedAt,
    expiresAt: snapshot.expiresAt,
    repos: snapshot.repos,
  };
}

function assertPrivateKey(privateKey: string): string {
  const trimmed = privateKey?.trim();
  if (!trimmed) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'privateKey is required to create a secure portfolio snapshot.',
    );
  }
  return trimmed;
}

/**
 * Fetch repos server-side and return an Ed25519-signed, XSS-sanitised snapshot.
 *
 * Keep `privateKey` and `token` on the server / CI only. Ship the snapshot JSON
 * plus `publicKey` to static sites — visitors verify integrity without any
 * GitHub credential in the browser.
 */
export async function createSecureSnapshot(
  username: string,
  options: SecureSnapshotOptions,
): Promise<SecurePortfolioSnapshot> {
  const privateKey = assertPrivateKey(options.privateKey);
  const fetchOptions: GetReposOptions = {
    token: options.token,
    includeForks: options.includeForks,
    includeArchived: options.includeArchived,
    sort: options.sort,
    limit: options.limit,
    perPage: options.perPage,
  };

  const repos = (await getRepos(username, fetchOptions)).map(toSafeRepoCard);
  const generatedAt = new Date().toISOString();
  let expiresAt: string | null = null;
  if (typeof options.expiresInMs === 'number') {
    if (!Number.isFinite(options.expiresInMs) || options.expiresInMs <= 0) {
      throw new GitHubApiError(
        'INVALID_INPUT',
        'expiresInMs must be a positive number of milliseconds.',
      );
    }
    expiresAt = new Date(Date.now() + options.expiresInMs).toISOString();
  }

  const unsigned = {
    version: SNAPSHOT_VERSION,
    algorithm: ALGORITHM,
    username: username.trim(),
    generatedAt,
    expiresAt,
    repos,
  };

  const signature = await signBytes(
    privateKey,
    textToBytes(canonicalJson(buildPayload(unsigned))),
  );

  return {
    ...unsigned,
    signature,
  };
}

/**
 * Verify an Ed25519 portfolio snapshot before rendering it.
 * Rejects tampered payloads, wrong keys, and expired snapshots.
 */
export async function verifySecureSnapshot(
  snapshot: SecurePortfolioSnapshot,
  publicKey: string,
  options: VerifySnapshotOptions = {},
): Promise<VerifySnapshotResult> {
  if (!publicKey?.trim()) {
    return { ok: false, reason: 'MISSING_PUBLIC_KEY' };
  }
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, reason: 'INVALID_SNAPSHOT' };
  }
  if (snapshot.version !== SNAPSHOT_VERSION || snapshot.algorithm !== ALGORITHM) {
    return { ok: false, reason: 'UNSUPPORTED_VERSION' };
  }
  if (!snapshot.signature || !Array.isArray(snapshot.repos)) {
    return { ok: false, reason: 'INVALID_SNAPSHOT' };
  }

  const now = options.now ?? new Date();
  if (snapshot.expiresAt) {
    const expiresAt = Date.parse(snapshot.expiresAt);
    if (Number.isNaN(expiresAt) || expiresAt < now.getTime()) {
      return { ok: false, reason: 'EXPIRED' };
    }
  }

  if (typeof options.maxAgeMs === 'number') {
    const generatedAt = Date.parse(snapshot.generatedAt);
    if (
      Number.isNaN(generatedAt) ||
      now.getTime() - generatedAt > options.maxAgeMs
    ) {
      return { ok: false, reason: 'EXPIRED' };
    }
  }

  let valid = false;
  try {
    valid = await verifyBytes(
      publicKey.trim(),
      textToBytes(canonicalJson(buildPayload(snapshot))),
      snapshot.signature,
    );
  } catch {
    return { ok: false, reason: 'INVALID_PUBLIC_KEY' };
  }

  if (!valid) {
    return { ok: false, reason: 'INVALID_SIGNATURE' };
  }

  return { ok: true, snapshot };
}
