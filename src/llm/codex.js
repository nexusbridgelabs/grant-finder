// Runs prompts through the Codex CLI in non-interactive mode, using whatever account
// you are signed in with (`codex login`). No API key is stored by Grant Finder.
//
//   codex exec --skip-git-repo-check --ephemeral --sandbox read-only -o <file> [-m <model>] -
//
// The prompt is sent on stdin ("-"), and the final message is read from the -o file.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export class CodexProvider {
  constructor({ bin, model, timeoutMs }) {
    this.bin = bin;
    this.model = model;
    this.timeoutMs = timeoutMs;
    this.name = `codex${model ? ':' + model : ''}`;
  }

  buildArgs(outFile) {
    const args = ['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '-o', outFile];
    if (this.model) args.push('-m', this.model);
    args.push('-');
    return args;
  }

  complete(prompt, { task = 'task' } = {}) {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-codex-'));
    const outFile = path.join(workDir, `${crypto.randomBytes(4).toString('hex')}.txt`);
    const isWin = process.platform === 'win32';
    const args = this.buildArgs(outFile).map((a) => (isWin && /\s/.test(a) ? `"${a}"` : a));

    return new Promise((resolve, reject) => {
      // On Windows the CLI is a .cmd shim, which needs a shell to launch.
      const child = spawn(this.bin, args, { cwd: workDir, shell: isWin, windowsHide: true });
      let stderr = '';
      let stdout = '';
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error(`Codex timed out after ${this.timeoutMs / 1000}s on "${task}"`));
      }, this.timeoutMs);

      child.stdout.on('data', (d) => { stdout += d; });
      child.stderr.on('data', (d) => { stderr += d; });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new Error(
          err.code === 'ENOENT'
            ? `Could not find the Codex CLI ("${this.bin}"). Install it and run "codex login", or set GF_CODEX_BIN.`
            : `Codex failed to start: ${err.message}`,
        ));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        let text = '';
        try { text = fs.readFileSync(outFile, 'utf8'); } catch { /* fall back to stdout */ }
        fs.rmSync(workDir, { recursive: true, force: true });
        if (code !== 0 && !text) {
          const hint = /login|auth|unauthori[sz]ed/i.test(stderr) ? ' Run "codex login" first.' : '';
          return reject(new Error(`Codex exited with code ${code} on "${task}".${hint}\n${stderr.slice(-800)}`));
        }
        resolve((text || stdout).trim());
      });

      child.stdin.end(prompt);
    });
  }
}
