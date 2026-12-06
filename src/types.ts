/** Ready-to-render public repository card for portfolios. */
export type RepoCard = {
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  stars: number;
  forks: number;
  topics: string[];
  updatedAt: string;
  createdAt: string;
  archived: boolean;
  fork: boolean;
};

export type GetReposOptions = {
  /** Optional GitHub personal access token for higher rate limits (5,000/hr). */
  token?: string;
  /** Include forked repositories. Default: false. */
  includeForks?: boolean;
  /** Include archived repositories. Default: false. */
  includeArchived?: boolean;
  /** Sort order after filtering. Default: "stars". */
  sort?: 'stars' | 'updated' | 'name';
  /** Maximum number of cards to return after filter/sort. */
  limit?: number;
  /** GitHub page size (1–100). Default: 100. */
  perPage?: number;
  /** Repository names to exclude (case-insensitive). */
  exclude?: string[];
  /** Keep repos that include at least one of these topics. */
  topics?: string[];
  /** Keep repos whose language matches any of these (case-insensitive). */
  languages?: string[];
};

/** Minimal GitHub repository payload fields we map from. */
export type GitHubRepo = {
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  topics?: string[];
  updated_at: string;
  created_at: string;
  archived: boolean;
  fork: boolean;
};

export type GitHubApiErrorBody = {
  message?: string;
  documentation_url?: string;
};

/** Repo card with HTML-sanitised string fields (safe for markup). */
export type SafeRepoCard = RepoCard;

export type SecureSnapshotOptions = GetReposOptions & {
  /** Ed25519 private key (base64url PKCS8). Never ship this to browsers. */
  privateKey: string;
  /** Optional snapshot TTL from generation time. */
  expiresInMs?: number;
};

export type SecurePortfolioSnapshot = {
  version: 1;
  algorithm: 'Ed25519';
  username: string;
  generatedAt: string;
  expiresAt: string | null;
  repos: SafeRepoCard[];
  /** Base64url Ed25519 signature over the canonical snapshot payload. */
  signature: string;
};

export type VerifySnapshotOptions = {
  /** Override "now" for expiry checks (tests). */
  now?: Date;
  /** Reject snapshots older than this many milliseconds. */
  maxAgeMs?: number;
};

export type VerifySnapshotResult =
  | { ok: true; snapshot: SecurePortfolioSnapshot }
  | {
      ok: false;
      reason:
        | 'INVALID_SNAPSHOT'
        | 'UNSUPPORTED_VERSION'
        | 'MISSING_PUBLIC_KEY'
        | 'INVALID_PUBLIC_KEY'
        | 'INVALID_SIGNATURE'
        | 'EXPIRED';
    };
