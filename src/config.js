// Runtime settings. Everything can be overridden with environment variables,
// so nothing secret ever lives in the repository.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);

export const config = {
  root,
  port: Number(process.env.GF_PORT || 4317),
  dataDir: process.env.GF_DATA_DIR || path.join(root, 'data'),
  // 'codex' uses your local Codex CLI sign-in; 'mock' returns canned answers (for tests and offline use).
  provider: argv.includes('--mock') ? 'mock' : (process.env.GF_PROVIDER || 'codex'),
  codex: {
    bin: process.env.GF_CODEX_BIN || 'codex',
    // Leave empty to use the default model from your Codex config (~/.codex/config.toml).
    model: process.env.GF_MODEL || '',
    timeoutMs: Number(process.env.GF_CODEX_TIMEOUT_MS || 300000),
  },
  http: {
    timeoutMs: Number(process.env.GF_HTTP_TIMEOUT_MS || 30000),
    userAgent: 'grant-finder/0.1 (personal research tool)',
  },
};
