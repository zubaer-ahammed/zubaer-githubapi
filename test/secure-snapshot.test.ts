import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import {
  createSecureSnapshot,
  generatePortfolioKeyPair,
  GitHubApiError,
  sanitizeForHtml,
  verifySecureSnapshot,
} from '../src/index.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  mock.restoreAll();
});

function mockRepos() {
  globalThis.fetch = mock.fn(async () => {
    return new Response(
      JSON.stringify([
        {
          name: 'safe-app',
          full_name: 'demo/safe-app',
          description: '<script>alert(1)</script>Hello',
          html_url: 'https://github.com/demo/safe-app',
          homepage: 'javascript:alert(1)',
          language: 'TypeScript',
          stargazers_count: 12,
          forks_count: 1,
          topics: ['x<script>'],
          updated_at: '2024-01-02T00:00:00Z',
          created_at: '2023-01-01T00:00:00Z',
          archived: false,
          fork: false,
        },
      ]),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );
  });
}

describe('secure portfolio snapshots', () => {
  it('sanitises HTML-dangerous text for markup', () => {
    assert.equal(
      sanitizeForHtml('<img src=x onerror=alert(1)>hi'),
      'hi',
    );
    assert.equal(sanitizeForHtml('a & b < c'), 'a &amp; b &lt; c');
  });

  it('creates a verifiable Ed25519 snapshot with sanitised fields', async () => {
    mockRepos();
    const keys = await generatePortfolioKeyPair();
    const snapshot = await createSecureSnapshot('demo', {
      privateKey: keys.privateKey,
      limit: 5,
    });

    assert.equal(snapshot.version, 1);
    assert.equal(snapshot.algorithm, 'Ed25519');
    assert.equal(snapshot.username, 'demo');
    assert.equal(snapshot.repos.length, 1);
    assert.equal(snapshot.repos[0]?.description?.includes('<script>'), false);
    assert.match(snapshot.repos[0]?.description ?? '', /Hello/);
    assert.equal(snapshot.repos[0]?.topics[0]?.includes('<'), false);

    const verified = await verifySecureSnapshot(snapshot, keys.publicKey);
    assert.equal(verified.ok, true);
  });

  it('rejects tampered stars and wrong public keys', async () => {
    mockRepos();
    const keys = await generatePortfolioKeyPair();
    const other = await generatePortfolioKeyPair();
    const snapshot = await createSecureSnapshot('demo', {
      privateKey: keys.privateKey,
    });

    const tampered = {
      ...snapshot,
      repos: snapshot.repos.map((repo) => ({ ...repo, stars: 999999 })),
    };

    const badSig = await verifySecureSnapshot(tampered, keys.publicKey);
    assert.equal(badSig.ok, false);
    if (!badSig.ok) {
      assert.equal(badSig.reason, 'INVALID_SIGNATURE');
    }

    const wrongKey = await verifySecureSnapshot(snapshot, other.publicKey);
    assert.equal(wrongKey.ok, false);
    if (!wrongKey.ok) {
      assert.equal(wrongKey.reason, 'INVALID_SIGNATURE');
    }
  });

  it('enforces expiry', async () => {
    mockRepos();
    const keys = await generatePortfolioKeyPair();
    const snapshot = await createSecureSnapshot('demo', {
      privateKey: keys.privateKey,
      expiresInMs: 1000,
    });

    const expired = await verifySecureSnapshot(snapshot, keys.publicKey, {
      now: new Date(Date.now() + 60_000),
    });
    assert.equal(expired.ok, false);
    if (!expired.ok) {
      assert.equal(expired.reason, 'EXPIRED');
    }
  });

  it('redacts tokens inside GitHubApiError messages', () => {
    const error = new GitHubApiError(
      'UNAUTHORIZED',
      'Bad token ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    );
    assert.equal(error.message.includes('ghp_'), false);
    assert.match(error.message, /REDACTED_TOKEN/);
  });
});
