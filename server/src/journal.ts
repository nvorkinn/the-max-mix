// Warnings and errors at their own priority in the journal, so `journalctl -p warning` (and kiosk-status) finds them.
// A service's stdout and stderr land in the journal at its SyslogLevel=, info, unless a line starts with a "<N>"
// priority prefix (sd-daemon(3); SyslogLevelPrefix= is on by default), which journald takes off the line.
import { fstatSync } from 'node:fs';
import { format } from 'node:util';

/** The journal priorities in use: err and warning (syslog's 3 and 4). */
export const ERR = 3;
export const WARNING = 4;

/** `text` with the priority prefix on each of its lines: journald reads every line as an entry of its own. */
export const withPriority = (priority: number, text: string): string =>
  text
    .split('\n')
    .map(line => `<${priority}>${line}`)
    .join('\n');

/**
 * Whether stderr goes straight to the journal: systemd then sets JOURNAL_STREAM to its device and inode. A program run
 * by hand over SSH (`sudo kiosk-update check`), or a child that inherited the variable but writes elsewhere, gets no
 * prefixes.
 */
export function isJournalStream(
  env: NodeJS.ProcessEnv = process.env,
  stat: () => { dev: number | bigint; ino: number | bigint } = () => fstatSync(2)
): boolean {
  const stream = env['JOURNAL_STREAM'];
  if (!stream) return false;
  try {
    const { dev, ino } = stat();
    return stream === `${dev}:${ino}`;
  } catch {
    return false;
  }
}

/**
 * Makes console.warn and console.error write at warning and err priority when stderr is the journal. Each service's
 * program (kiosk-server, kiosk-health, kiosk-update) calls this first.
 */
export function useJournalPriorities(
  target: Pick<Console, 'warn' | 'error'> = console,
  isJournal: boolean = isJournalStream(),
  write: (text: string) => void = text => {
    process.stderr.write(`${text}\n`);
  }
): void {
  if (!isJournal) return;
  target.warn = (...args: unknown[]) => {
    write(withPriority(WARNING, format(...args)));
  };
  target.error = (...args: unknown[]) => {
    write(withPriority(ERR, format(...args)));
  };
}
