import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  createSecureSnapshot,
  generatePortfolioKeyPair,
  getRepos,
  GitHubApiError,
  verifySecureSnapshot,
} from './index.js';
import type { GetReposOptions } from './types.js';

type FlagMap = Record<string, string | boolean>;

function printHelp(): void {
  console.log(`zubaer-githubapi — portfolio GitHub helper

Usage:
  zubaer-githubapi list <username> [options]
  zubaer-githubapi snapshot <username> --private-key <file> [options]
  zubaer-githubapi keygen [--out-dir <dir>]
  zubaer-githubapi verify <snapshot.json> --public-key <file>

list options:
  --limit <n>              Cap results
  --sort <stars|updated|name>
  --exclude <a,b>          Skip repo names
  --topics <a,b>           Keep repos with any of these topics
  --languages <a,b>        Keep matching languages
  --include-forks
  --include-archived
  --token <pat>            Or set GITHUB_TOKEN
  --json                   Print raw JSON

snapshot options:
  --private-key <file>     Required Ed25519 PKCS8 key file
  --out <file>             Write snapshot JSON (default: portfolio.snapshot.json)
  --expires-days <n>       Optional snapshot TTL
  (also accepts list filter options)

keygen options:
  --out-dir <dir>          Write private.key / public.key (default: .)

verify options:
  --public-key <file>      Required SPKI public key file
`);
}

function parseArgs(argv: string[]): { command: string; positionals: string[]; flags: FlagMap } {
  const [command = 'help', ...rest] = argv;
  const positionals: string[] = [];
  const flags: FlagMap = {};

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (!arg) continue;
    if (arg === '--help' || arg === '-h') {
      flags.help = true;
      continue;
    }
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = rest[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
      continue;
    }
    positionals.push(arg);
  }

  return { command, positionals, flags };
}

function flagString(flags: FlagMap, name: string): string | undefined {
  const value = flags[name];
  return typeof value === 'string' ? value : undefined;
}

function flagBool(flags: FlagMap, name: string): boolean {
  return flags[name] === true;
}

function csv(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  const items = value.split(',').map((part) => part.trim()).filter(Boolean);
  return items.length ? items : undefined;
}

function buildListOptions(flags: FlagMap): GetReposOptions {
  const sort = flagString(flags, 'sort');
  const limitRaw = flagString(flags, 'limit');

  return {
    token: flagString(flags, 'token') ?? process.env.GITHUB_TOKEN,
    includeForks: flagBool(flags, 'include-forks'),
    includeArchived: flagBool(flags, 'include-archived'),
    sort:
      sort === 'stars' || sort === 'updated' || sort === 'name' ? sort : undefined,
    limit: limitRaw ? Number(limitRaw) : undefined,
    exclude: csv(flagString(flags, 'exclude')),
    topics: csv(flagString(flags, 'topics')),
    languages: csv(flagString(flags, 'languages')),
  };
}

function readText(filePath: string): string {
  return readFileSync(resolve(filePath), 'utf8').trim();
}

function writeText(filePath: string, contents: string): void {
  const absolute = resolve(filePath);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, contents, 'utf8');
}

async function runList(username: string, flags: FlagMap): Promise<void> {
  const repos = await getRepos(username, buildListOptions(flags));
  if (flagBool(flags, 'json')) {
    console.log(JSON.stringify(repos, null, 2));
    return;
  }
  if (repos.length === 0) {
    console.log('No repositories matched.');
    return;
  }
  for (const repo of repos) {
    const language = repo.language ?? 'Other';
    const description = repo.description ?? '';
    console.log(`${repo.name}  ★ ${repo.stars}  ${language}  ${repo.url}`);
    if (description) {
      console.log(`  ${description}`);
    }
  }
}

async function runSnapshot(username: string, flags: FlagMap): Promise<void> {
  const privateKeyPath = flagString(flags, 'private-key');
  if (!privateKeyPath) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'snapshot requires --private-key <file>',
    );
  }

  const expiresDaysRaw = flagString(flags, 'expires-days');
  const expiresInMs = expiresDaysRaw
    ? Number(expiresDaysRaw) * 24 * 60 * 60 * 1000
    : undefined;

  const snapshot = await createSecureSnapshot(username, {
    ...buildListOptions(flags),
    privateKey: readText(privateKeyPath),
    expiresInMs,
  });

  const outPath = flagString(flags, 'out') ?? 'portfolio.snapshot.json';
  writeText(outPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`Wrote signed snapshot → ${resolve(outPath)}`);
}

async function runKeygen(flags: FlagMap): Promise<void> {
  const outDir = resolve(flagString(flags, 'out-dir') ?? '.');
  mkdirSync(outDir, { recursive: true });
  const keys = await generatePortfolioKeyPair();
  const privatePath = resolve(outDir, 'private.key');
  const publicPath = resolve(outDir, 'public.key');
  writeFileSync(privatePath, `${keys.privateKey}\n`, { encoding: 'utf8', mode: 0o600 });
  writeFileSync(publicPath, `${keys.publicKey}\n`, { encoding: 'utf8', mode: 0o644 });
  console.log(`Wrote private key → ${privatePath} (keep secret)`);
  console.log(`Wrote public key  → ${publicPath} (safe for static sites)`);
}

async function runVerify(snapshotPath: string, flags: FlagMap): Promise<void> {
  const publicKeyPath = flagString(flags, 'public-key');
  if (!publicKeyPath) {
    throw new GitHubApiError(
      'INVALID_INPUT',
      'verify requires --public-key <file>',
    );
  }
  const snapshot = JSON.parse(readText(snapshotPath));
  const result = await verifySecureSnapshot(snapshot, readText(publicKeyPath));
  if (!result.ok) {
    console.error(`Untrusted snapshot: ${result.reason}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `OK — ${result.snapshot.repos.length} repos for ${result.snapshot.username} (signed ${result.snapshot.generatedAt})`,
  );
}

async function main(): Promise<void> {
  const { command, positionals, flags } = parseArgs(process.argv.slice(2));

  if (
    flags.help ||
    command === 'help' ||
    command === '--help' ||
    command === '-h'
  ) {
    printHelp();
    return;
  }

  switch (command) {
    case 'list': {
      const username = positionals[0];
      if (!username) {
        throw new GitHubApiError('INVALID_INPUT', 'list requires <username>');
      }
      await runList(username, flags);
      break;
    }
    case 'snapshot': {
      const username = positionals[0];
      if (!username) {
        throw new GitHubApiError(
          'INVALID_INPUT',
          'snapshot requires <username>',
        );
      }
      await runSnapshot(username, flags);
      break;
    }
    case 'keygen':
      await runKeygen(flags);
      break;
    case 'verify': {
      const snapshotPath = positionals[0];
      if (!snapshotPath) {
        throw new GitHubApiError(
          'INVALID_INPUT',
          'verify requires <snapshot.json>',
        );
      }
      await runVerify(snapshotPath, flags);
      break;
    }
    default:
      throw new GitHubApiError(
        'INVALID_INPUT',
        `Unknown command "${command}". Run with --help.`,
      );
  }
}

main().catch((error: unknown) => {
  if (error instanceof GitHubApiError) {
    console.error(`${error.code}: ${error.message}`);
  } else if (error instanceof Error) {
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
