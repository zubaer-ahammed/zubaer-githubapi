# zubaer-githubapi

[![npm version](https://img.shields.io/npm/v/zubaer-githubapi.svg)](https://www.npmjs.com/package/zubaer-githubapi)
[![CI](https://github.com/zubaer-ahammed/zubaer-githubapi/actions/workflows/ci.yml/badge.svg)](https://github.com/zubaer-ahammed/zubaer-githubapi/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/zubaer-githubapi.svg)](./LICENSE)

Zero-dependency helper that returns **ready-to-render GitHub repo cards** for developer portfolios.

Built for personal sites that need “show my projects” without wiring up a full GitHub SDK.

## Install

```bash
npm install zubaer-githubapi
```

Requires **Node.js 18+** (uses native `fetch`).

## Quick start

```js
import { getRepos } from 'zubaer-githubapi';

const repos = await getRepos('zubaer-ahammed');

for (const repo of repos) {
  console.log(`${repo.name} ★ ${repo.stars} — ${repo.description ?? ''}`);
}
```

CommonJS:

```js
const { getRepos } = require('zubaer-githubapi');

getRepos('zubaer-ahammed').then((repos) => {
  console.log(repos.slice(0, 5));
});
```

## Portfolio example

Map the cards straight into your site markup:

```js
import { getRepos } from 'zubaer-githubapi';

const projects = await getRepos('your-username', {
  sort: 'stars',
  limit: 6,
});

const html = projects
  .map(
    (repo) => `
    <article>
      <h3><a href="${repo.url}">${repo.name}</a></h3>
      <p>${repo.description ?? ''}</p>
      <p>${repo.language ?? 'Other'} · ★ ${repo.stars}</p>
      ${repo.homepage ? `<a href="${repo.homepage}">Live site</a>` : ''}
    </article>
  `,
  )
  .join('');
```

Each card looks like:

```ts
{
  name: string
  fullName: string
  description: string | null
  url: string
  homepage: string | null
  language: string | null
  stars: number
  forks: number
  topics: string[]
  updatedAt: string
  createdAt: string
  archived: boolean
  fork: boolean
}
```

## Options

| Option | Default | Description |
| --- | --- | --- |
| `token` | — | Optional GitHub PAT for higher rate limits |
| `includeForks` | `false` | Include forked repositories |
| `includeArchived` | `false` | Include archived repositories |
| `sort` | `'stars'` | `'stars'` \| `'updated'` \| `'name'` |
| `limit` | — | Cap results after filter/sort |
| `perPage` | `100` | GitHub page size (1–100); all pages are fetched |

```js
const repos = await getRepos('octocat', {
  token: process.env.GITHUB_TOKEN,
  includeForks: false,
  sort: 'updated',
  limit: 10,
});
```

## Rate limits

- **Unauthenticated:** 60 requests/hour per IP
- **With a token:** typically 5,000 requests/hour

Pass `options.token` (a classic or fine-grained personal access token with public-repo read access) when you call this from a server or build step that runs often.

## Errors

Failures throw `GitHubApiError` with a `code`:

| Code | Meaning |
| --- | --- |
| `INVALID_INPUT` | Empty or invalid username |
| `USER_NOT_FOUND` | GitHub returned 404 |
| `RATE_LIMITED` | Primary rate limit hit |
| `UNAUTHORIZED` | Bad or rejected token |
| `BAD_RESPONSE` | Unexpected API response |
| `NETWORK` | Request could not be completed |

```js
import { getRepos, GitHubApiError } from 'zubaer-githubapi';

try {
  await getRepos('someone');
} catch (error) {
  if (error instanceof GitHubApiError && error.code === 'RATE_LIMITED') {
    console.error('Slow down or add a token');
  }
  throw error;
}
```

## Migrating from v1

v1 used callbacks and returned `{ name, description }` only:

```js
// v1
github.getRepos('user', function (repos) {
  console.log(repos);
});
```

v2 is promise-based and returns richer portfolio cards:

```js
// v2
const repos = await getRepos('user');
```

v2 also paginates automatically, skips forks/archived repos by default, and ships TypeScript types.

## Licence

[MIT](./LICENSE) © Md. Zubaer Ahammed
