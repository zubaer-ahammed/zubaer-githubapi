import { GitHubApiError } from './errors.js';
import type {
  GetReposOptions,
  GitHubApiErrorBody,
  GitHubRepo,
  RepoCard,
} from './types.js';

const API_VERSION = '2022-11-28';
const USER_AGENT = 'zubaer-githubapi';
const DEFAULT_PER_PAGE = 100;

type RequestHeaders = Record<string, string>;

function assertUsername(username: string): string {
  const trimmed = username?.trim();
  if (!trimmed) {
    throw new GitHubApiError('INVALID_INPUT', 'GitHub username is required.');
  }
  if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/.test(trimmed)) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      `Invalid GitHub username: "${username}".`,
    );
  }
  return trimmed;
}

function buildHeaders(token?: string): RequestHeaders {
  const headers: RequestHeaders = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': API_VERSION,
    'User-Agent': USER_AGENT,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function parseLinkNext(linkHeader: string | null): string | null {
  if (!linkHeader) {
    return null;
  }
  for (const part of linkHeader.split(',')) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="next"/i);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

function mapRepo(repo: GitHubRepo): RepoCard {
  return {
    name: repo.name,
    fullName: repo.full_name,
    description: repo.description,
    url: repo.html_url,
    homepage: repo.homepage || null,
    language: repo.language,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    topics: Array.isArray(repo.topics) ? repo.topics : [],
    updatedAt: repo.updated_at,
    createdAt: repo.created_at,
    archived: Boolean(repo.archived),
    fork: Boolean(repo.fork),
  };
}

async function readErrorBody(response: Response): Promise<GitHubApiErrorBody> {
  try {
    return (await response.json()) as GitHubApiErrorBody;
  } catch {
    return {};
  }
}

async function fetchPage(
  url: string,
  headers: RequestHeaders,
): Promise<{ repos: GitHubRepo[]; nextUrl: string | null }> {
  let response: Response;
  try {
    response = await fetch(url, { headers });
  } catch (cause) {
    throw new GitHubApiError('NETWORK', 'Failed to reach the GitHub API.', {
      cause,
    });
  }

  if (response.status === 404) {
    throw new GitHubApiError(
      'USER_NOT_FOUND',
      'GitHub user not found.',
      { status: 404 },
    );
  }

  if (response.status === 401) {
    const body = await readErrorBody(response);
    throw new GitHubApiError(
      'UNAUTHORIZED',
      body.message ?? 'GitHub rejected the provided token.',
      {
        status: 401,
        documentationUrl: body.documentation_url,
      },
    );
  }

  if (response.status === 403 || response.status === 429) {
    const body = await readErrorBody(response);
    const remaining = response.headers.get('x-ratelimit-remaining');
    const isRateLimit =
      response.status === 429 ||
      remaining === '0' ||
      /rate limit/i.test(body.message ?? '');

    if (isRateLimit) {
      throw new GitHubApiError(
        'RATE_LIMITED',
        body.message ??
          'GitHub API rate limit exceeded. Pass options.token for a higher limit.',
        {
          status: response.status,
          documentationUrl: body.documentation_url,
        },
      );
    }

    throw new GitHubApiError(
      'BAD_RESPONSE',
      body.message ?? `GitHub API request forbidden (${response.status}).`,
      {
        status: response.status,
        documentationUrl: body.documentation_url,
      },
    );
  }

  if (!response.ok) {
    const body = await readErrorBody(response);
    throw new GitHubApiError(
      'BAD_RESPONSE',
      body.message ?? `GitHub API request failed with status ${response.status}.`,
      {
        status: response.status,
        documentationUrl: body.documentation_url,
      },
    );
  }

  let repos: GitHubRepo[];
  try {
    repos = (await response.json()) as GitHubRepo[];
  } catch (cause) {
    throw new GitHubApiError(
      'BAD_RESPONSE',
      'GitHub API returned invalid JSON.',
      { status: response.status, cause },
    );
  }

  if (!Array.isArray(repos)) {
    throw new GitHubApiError(
      'BAD_RESPONSE',
      'GitHub API returned an unexpected payload.',
      { status: response.status },
    );
  }

  return {
    repos,
    nextUrl: parseLinkNext(response.headers.get('link')),
  };
}

function applyFiltersAndSort(
  cards: RepoCard[],
  options: GetReposOptions,
): RepoCard[] {
  const includeForks = options.includeForks === true;
  const includeArchived = options.includeArchived === true;
  const sort = options.sort ?? 'stars';
  const exclude = new Set(
    (options.exclude ?? []).map((name) => name.trim().toLowerCase()).filter(Boolean),
  );
  const topics = (options.topics ?? [])
    .map((topic) => topic.trim().toLowerCase())
    .filter(Boolean);
  const languages = (options.languages ?? [])
    .map((language) => language.trim().toLowerCase())
    .filter(Boolean);

  let result = cards.filter((repo) => {
    if (!includeForks && repo.fork) {
      return false;
    }
    if (!includeArchived && repo.archived) {
      return false;
    }
    if (exclude.has(repo.name.toLowerCase())) {
      return false;
    }
    if (topics.length > 0) {
      const repoTopics = repo.topics.map((topic) => topic.toLowerCase());
      if (!topics.some((topic) => repoTopics.includes(topic))) {
        return false;
      }
    }
    if (languages.length > 0) {
      const language = (repo.language ?? '').toLowerCase();
      if (!language || !languages.includes(language)) {
        return false;
      }
    }
    return true;
  });

  result = [...result].sort((a, b) => {
    if (sort === 'name') {
      return a.name.localeCompare(b.name);
    }
    if (sort === 'updated') {
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    }
    // stars (default), then name for stable ordering
    if (b.stars !== a.stars) {
      return b.stars - a.stars;
    }
    return a.name.localeCompare(b.name);
  });

  if (typeof options.limit === 'number' && options.limit >= 0) {
    result = result.slice(0, options.limit);
  }

  return result;
}

/**
 * Fetch public repositories for a GitHub user as portfolio-ready cards.
 *
 * Defaults skip forks and archived repos, sort by stars, and paginate through
 * every available page.
 */
export async function getRepos(
  username: string,
  options: GetReposOptions = {},
): Promise<RepoCard[]> {
  const safeUsername = assertUsername(username);
  const perPage = Math.min(
    Math.max(options.perPage ?? DEFAULT_PER_PAGE, 1),
    100,
  );
  const headers = buildHeaders(options.token);

  let url: string | null =
    `https://api.github.com/users/${encodeURIComponent(safeUsername)}/repos?per_page=${perPage}&type=owner`;

  const all: RepoCard[] = [];

  while (url) {
    const page = await fetchPage(url, headers);
    for (const repo of page.repos) {
      all.push(mapRepo(repo));
    }
    url = page.nextUrl;
  }

  return applyFiltersAndSort(all, options);
}
