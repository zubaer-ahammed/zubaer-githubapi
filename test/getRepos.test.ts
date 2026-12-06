import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { getRepos, GitHubApiError } from '../src/index.ts';
import type { GitHubRepo } from '../src/types.ts';

type MockResponseInit = {
  status?: number;
  headers?: Record<string, string>;
  body?: unknown;
};

function jsonResponse(init: MockResponseInit = {}): Response {
  const status = init.status ?? 200;
  const headers = new Headers(init.headers ?? {});
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  return new Response(JSON.stringify(init.body ?? []), {
    status,
    headers,
  });
}

function repo(partial: Partial<GitHubRepo> & Pick<GitHubRepo, 'name'>): GitHubRepo {
  return {
    name: partial.name,
    full_name: partial.full_name ?? `demo/${partial.name}`,
    description: partial.description ?? null,
    html_url: partial.html_url ?? `https://github.com/demo/${partial.name}`,
    homepage: partial.homepage ?? null,
    language: partial.language ?? 'TypeScript',
    stargazers_count: partial.stargazers_count ?? 0,
    forks_count: partial.forks_count ?? 0,
    topics: partial.topics ?? [],
    updated_at: partial.updated_at ?? '2024-01-02T00:00:00Z',
    created_at: partial.created_at ?? '2023-01-01T00:00:00Z',
    archived: partial.archived ?? false,
    fork: partial.fork ?? false,
  };
}

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  mock.restoreAll();
});

describe('getRepos', () => {
  it('maps repository fields into portfolio cards', async () => {
    globalThis.fetch = mock.fn(async () =>
      jsonResponse({
        body: [
          repo({
            name: 'cool-app',
            description: 'A cool app',
            homepage: 'https://example.com',
            language: 'JavaScript',
            stargazers_count: 42,
            forks_count: 3,
            topics: ['portfolio', 'demo'],
          }),
        ],
      }),
    );

    const cards = await getRepos('demo');
    assert.equal(cards.length, 1);
    assert.deepEqual(cards[0], {
      name: 'cool-app',
      fullName: 'demo/cool-app',
      description: 'A cool app',
      url: 'https://github.com/demo/cool-app',
      homepage: 'https://example.com',
      language: 'JavaScript',
      stars: 42,
      forks: 3,
      topics: ['portfolio', 'demo'],
      updatedAt: '2024-01-02T00:00:00Z',
      createdAt: '2023-01-01T00:00:00Z',
      archived: false,
      fork: false,
    });
  });

  it('paginates using Link rel=next', async () => {
    const fetchMock = mock.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('page=2')) {
        return jsonResponse({
          body: [repo({ name: 'page-two', stargazers_count: 5 })],
        });
      }
      return jsonResponse({
        headers: {
          link: '<https://api.github.com/users/demo/repos?per_page=100&page=2>; rel="next"',
        },
        body: [repo({ name: 'page-one', stargazers_count: 10 })],
      });
    });
    globalThis.fetch = fetchMock;

    const cards = await getRepos('demo', { sort: 'stars' });
    assert.equal(fetchMock.mock.callCount(), 2);
    assert.equal(cards.map((c) => c.name).join(','), 'page-one,page-two');
  });

  it('skips forks and archived repos by default and sorts by stars', async () => {
    globalThis.fetch = mock.fn(async () =>
      jsonResponse({
        body: [
          repo({ name: 'forked', fork: true, stargazers_count: 100 }),
          repo({ name: 'old', archived: true, stargazers_count: 50 }),
          repo({ name: 'alpha', stargazers_count: 2 }),
          repo({ name: 'beta', stargazers_count: 9 }),
        ],
      }),
    );

    const cards = await getRepos('demo');
    assert.deepEqual(
      cards.map((c) => c.name),
      ['beta', 'alpha'],
    );
  });

  it('filters by exclude, topics, and languages', async () => {
    globalThis.fetch = mock.fn(async () =>
      jsonResponse({
        body: [
          repo({
            name: 'skip-me',
            language: 'TypeScript',
            topics: ['showcase'],
            stargazers_count: 50,
          }),
          repo({
            name: 'featured',
            language: 'TypeScript',
            topics: ['showcase', 'portfolio'],
            stargazers_count: 20,
          }),
          repo({
            name: 'python-tool',
            language: 'Python',
            topics: ['cli'],
            stargazers_count: 10,
          }),
        ],
      }),
    );

    const cards = await getRepos('demo', {
      exclude: ['skip-me'],
      topics: ['showcase'],
      languages: ['typescript'],
    });

    assert.deepEqual(
      cards.map((c) => c.name),
      ['featured'],
    );
  });

  it('honours includeForks, includeArchived, sort, and limit', async () => {
    globalThis.fetch = mock.fn(async () =>
      jsonResponse({
        body: [
          repo({ name: 'zulu', fork: true, stargazers_count: 1 }),
          repo({
            name: 'archived-one',
            archived: true,
            updated_at: '2025-01-01T00:00:00Z',
          }),
          repo({ name: 'fresh', updated_at: '2025-06-01T00:00:00Z' }),
        ],
      }),
    );

    const cards = await getRepos('demo', {
      includeForks: true,
      includeArchived: true,
      sort: 'name',
      limit: 2,
    });

    assert.deepEqual(
      cards.map((c) => c.name),
      ['archived-one', 'fresh'],
    );
  });

  it('sends recommended headers and optional bearer token', async () => {
    const fetchMock = mock.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      assert.equal(headers.get('Accept'), 'application/vnd.github+json');
      assert.equal(headers.get('X-GitHub-Api-Version'), '2022-11-28');
      assert.equal(headers.get('User-Agent'), 'zubaer-githubapi');
      assert.equal(headers.get('Authorization'), 'Bearer ghp_test');
      return jsonResponse({ body: [] });
    });
    globalThis.fetch = fetchMock;

    await getRepos('demo', { token: 'ghp_test' });
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it('throws USER_NOT_FOUND on 404', async () => {
    globalThis.fetch = mock.fn(async () =>
      jsonResponse({ status: 404, body: { message: 'Not Found' } }),
    );

    await assert.rejects(
      () => getRepos('missing-user'),
      (error: unknown) => {
        assert.ok(error instanceof GitHubApiError);
        assert.equal(error.code, 'USER_NOT_FOUND');
        assert.equal(error.status, 404);
        return true;
      },
    );
  });

  it('throws RATE_LIMITED when remaining is zero', async () => {
    globalThis.fetch = mock.fn(async () =>
      jsonResponse({
        status: 403,
        headers: { 'x-ratelimit-remaining': '0' },
        body: { message: 'API rate limit exceeded' },
      }),
    );

    await assert.rejects(
      () => getRepos('demo'),
      (error: unknown) => {
        assert.ok(error instanceof GitHubApiError);
        assert.equal(error.code, 'RATE_LIMITED');
        return true;
      },
    );
  });

  it('rejects invalid usernames without calling fetch', async () => {
    const fetchMock = mock.fn(async () => jsonResponse({ body: [] }));
    globalThis.fetch = fetchMock;

    await assert.rejects(
      () => getRepos(''),
      (error: unknown) => {
        assert.ok(error instanceof GitHubApiError);
        assert.equal(error.code, 'INVALID_INPUT');
        return true;
      },
    );
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});
