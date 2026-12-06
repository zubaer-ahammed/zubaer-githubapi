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
