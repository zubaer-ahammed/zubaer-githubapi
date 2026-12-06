# zubaer-githubapi

[![npm version](https://img.shields.io/npm/v/zubaer-githubapi.svg)](https://www.npmjs.com/package/zubaer-githubapi)
[![CI](https://github.com/zubaer-ahammed/zubaer-githubapi/actions/workflows/ci.yml/badge.svg)](https://github.com/zubaer-ahammed/zubaer-githubapi/actions/workflows/ci.yml)
[![license](https://img.shields.io/github/license/zubaer-ahammed/zubaer-githubapi.svg)](./LICENSE)

Zero-dependency portfolio helper for GitHub repos — with **Ed25519-signed secure snapshots**.

Show your projects on a personal site **without putting a GitHub token in the browser**, and **prove the card data was not tampered with** after you published it.

## Why this instead of the usual repos helpers?

Most competitors (`github-repositories`, `github-repos-search`, `gh-star-repos`, RepoWidget, Octokit wrappers) only fetch and list repos. Common gaps:

| Gap in typical packages | What `zubaer-githubapi` does |
| --- | --- |
| Tokens often end up in frontend widgets | Token stays on server/CI; browsers only get a signed snapshot + public key |
| CDN/cache JSON can be edited quietly | Ed25519 signature fails if stars, URLs, or text are altered |
| Repo descriptions can carry HTML/XSS | Snapshot fields are sanitised for safe HTML rendering |
| Errors can echo secrets | `GitHubApiError` redacts `ghp_` / `github_pat_` tokens |

## Install

```bash
npm install zubaer-githubapi
```

Requires **Node.js 18+** (native `fetch` + Web Crypto / `node:crypto` Ed25519).

## CLI (new in 2.0.1)

Use it directly from CI or your terminal — no app wiring required:

```bash
# List portfolio-ready repos
npx zubaer-githubapi list your-username --limit 6 --sort stars

# Filter by topics / languages / exclusions
npx zubaer-githubapi list your-username --topics showcase --languages TypeScript --exclude old-site

# Create signing keys (private.key stays secret)
npx zubaer-githubapi keygen --out-dir ./keys

# Build a signed snapshot for a static site
npx zubaer-githubapi snapshot your-username \
  --private-key ./keys/private.key \
  --out portfolio.snapshot.json \
  --limit 6 \
  --expires-days 7

# Verify before deploy / in the browser build
npx zubaer-githubapi verify portfolio.snapshot.json --public-key ./keys/public.key
```

Optional token: `--token` or `GITHUB_TOKEN`.

## Killer feature: secure portfolio snapshots

### 1. Server / CI (private key + optional token)

```js
import {
  generatePortfolioKeyPair,
  createSecureSnapshot,
} from 'zubaer-githubapi';
import { writeFileSync } from 'node:fs';

// Run once; store privateKey in a secret manager. Publish publicKey with your site.
const keys = await generatePortfolioKeyPair();

const snapshot = await createSecureSnapshot('your-username', {
  privateKey: keys.privateKey,
  token: process.env.GITHUB_TOKEN, // optional, server-only
  sort: 'stars',
  limit: 6,
  expiresInMs: 1000 * 60 * 60 * 24 * 7, // optional 7-day TTL
});

writeFileSync('portfolio.snapshot.json', JSON.stringify(snapshot));
writeFileSync('portfolio.public-key.txt', keys.publicKey);
```

### 2. Static site / browser (public key only)

```js
import { verifySecureSnapshot } from 'zubaer-githubapi';

const snapshot = await fetch('/portfolio.snapshot.json').then((r) => r.json());
const publicKey = await fetch('/portfolio.public-key.txt').then((r) => r.text());

const result = await verifySecureSnapshot(snapshot, publicKey);
if (!result.ok) {
  throw new Error(`Untrusted portfolio data: ${result.reason}`);
}

// Safe to render — strings are already HTML-sanitised
for (const repo of result.snapshot.repos) {
  console.log(repo.name, repo.stars, repo.description);
}
```

**Security model**

1. Fetch GitHub data where secrets belong (build job, server, Action).
2. Sanitise strings for HTML.
3. Sign the canonical JSON with Ed25519.
4. Clients verify before render — no GitHub credential, tamper-evident cards, optional expiry.

## Quick fetch (unsigned)

Still available when you only need a live server-side list:

```js
import { getRepos } from 'zubaer-githubapi';

const repos = await getRepos('zubaer-ahammed', { sort: 'stars', limit: 6 });
```

CommonJS:

```js
const { getRepos } = require('zubaer-githubapi');
```

## Portfolio HTML tip

Prefer snapshot fields (already sanitised), or escape yourself:

```js
import { getRepos, sanitizeForHtml } from 'zubaer-githubapi';

const projects = await getRepos('your-username', { limit: 6 });

const html = projects
  .map(
    (repo) => `
    <article>
      <h3><a href="${sanitizeForHtml(repo.url)}">${sanitizeForHtml(repo.name)}</a></h3>
      <p>${sanitizeForHtml(repo.description)}</p>
    </article>
  `,
  )
  .join('');
```

## Card shape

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

## `getRepos` options

| Option | Default | Description |
| --- | --- | --- |
| `token` | — | Optional GitHub PAT for higher rate limits (**server-only**) |
| `includeForks` | `false` | Include forked repositories |
| `includeArchived` | `false` | Include archived repositories |
| `sort` | `'stars'` | `'stars'` \| `'updated'` \| `'name'` |
| `limit` | — | Cap results after filter/sort |
| `perPage` | `100` | GitHub page size (1–100); all pages are fetched |
| `exclude` | `[]` | Repo names to skip (case-insensitive) |
| `topics` | `[]` | Keep repos that include at least one topic |
| `languages` | `[]` | Keep matching languages (case-insensitive) |

## Secure snapshot API

| Function | Role |
| --- | --- |
| `generatePortfolioKeyPair()` | Create Ed25519 public/private key pair |
| `createSecureSnapshot(username, options)` | Fetch, sanitise, sign |
| `verifySecureSnapshot(snapshot, publicKey, options?)` | Verify signature + expiry |
| `sanitizeForHtml(text)` / `escapeHtml(text)` | XSS-safe helpers |
| `redactSecrets(text)` | Redact GitHub tokens in strings |

`createSecureSnapshot` accepts all `getRepos` options plus:

- `privateKey` (required)
- `expiresInMs` (optional TTL)

`verifySecureSnapshot` can also take `maxAgeMs` / `now` for freshness checks.

## Rate limits

- **Unauthenticated:** 60 requests/hour per IP
- **With a token:** typically 5,000 requests/hour

Use tokens only in CI/server when creating snapshots — never in client bundles.

## Errors

Failures throw `GitHubApiError` with a `code` (`USER_NOT_FOUND`, `RATE_LIMITED`, `UNAUTHORIZED`, …). Messages redact GitHub PATs automatically.

## Migrating from v1

```js
// v1 callback
github.getRepos('user', function (repos) { … });

// v2 promise + richer cards
const repos = await getRepos('user');

// v2 secure static portfolios
const snapshot = await createSecureSnapshot('user', { privateKey });
```

## Licence

[MIT](./LICENSE) © Md. Zubaer Ahammed
