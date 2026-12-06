export { getRepos } from './github.js';
export { GitHubApiError } from './errors.js';
export type { GitHubApiErrorCode } from './errors.js';
export { generatePortfolioKeyPair } from './keys.js';
export type { PortfolioKeyPair } from './keys.js';
export {
  createSecureSnapshot,
  verifySecureSnapshot,
} from './snapshot.js';
export {
  escapeHtml,
  redactSecrets,
  sanitizeForHtml,
  stripControlChars,
} from './sanitize.js';
export type {
  GetReposOptions,
  RepoCard,
  SafeRepoCard,
  SecurePortfolioSnapshot,
  SecureSnapshotOptions,
  VerifySnapshotOptions,
  VerifySnapshotResult,
} from './types.js';
