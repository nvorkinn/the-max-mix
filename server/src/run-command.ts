// Runs the fixed commands the kiosk's services call (nmcli, bluetoothctl, the first boot's tools): an argument list,
// never a shell, with a plain environment and a time limit.
import { spawn } from 'node:child_process';

const COMMAND_ENV = { LC_ALL: 'C', PATH: '/usr/sbin:/usr/bin:/sbin:/bin' };
const COMMAND_TIMEOUT_MS = 20_000;

/** How a command ended: 124 means it timed out, 127 that it could not start. */
export interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

export type Run = (argv: string[], stdin?: string, timeoutMs?: number) => Promise<Result>;

/** Runs a command without a shell, writing `stdin` to it. Never rejects. */
export const runCommand: Run = ([file = '', ...args], stdin = '', timeoutMs = COMMAND_TIMEOUT_MS) =>
  new Promise(resolve => {
    // The commands are fixed calls (nmcli, bluetoothctl and the like), found on COMMAND_ENV's PATH.
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- see above
    const child = spawn(file, args, { env: COMMAND_ENV, timeout: timeoutMs, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', error => {
      resolve({ code: 127, stdout, stderr: error.message });
    });
    child.on('close', (code, signal) => {
      resolve(
        signal === 'SIGTERM' && code === null
          ? { code: 124, stdout, stderr: 'timed out' }
          : { code: code ?? 1, stdout, stderr }
      );
    });
    child.stdin.on('error', () => {
      // nmcli did not read its input (it failed first); the exit code says why.
    });
    child.stdin.end(stdin);
  });
