// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { ERR, isJournalStream, useJournalPriorities, WARNING, withPriority } from './journal.ts';

const stat = () => ({ dev: 25, ino: 4711 });
const broken = () => {
  throw new Error('EBADF');
};

function fakeConsole() {
  const original = { warn: vi.fn(), error: vi.fn() };
  return { target: { ...original } as Pick<Console, 'warn' | 'error'>, original };
}

describe('withPriority', () => {
  it('puts the prefix on every line, since journald reads each line on its own', () => {
    expect(withPriority(WARNING, 'Not healthy: no heartbeat')).toBe('<4>Not healthy: no heartbeat');
    expect(withPriority(ERR, 'Error: boom\n    at main')).toBe('<3>Error: boom\n<3>    at main');
  });
});

describe('isJournalStream', () => {
  it('holds only when JOURNAL_STREAM names stderr itself', () => {
    expect(isJournalStream({ JOURNAL_STREAM: '25:4711' }, stat)).toBe(true);
    expect(isJournalStream({ JOURNAL_STREAM: '25:9999' }, stat)).toBe(false);
    expect(isJournalStream({}, stat)).toBe(false);
  });

  it('does not hold when stderr cannot be looked at', () => {
    expect(isJournalStream({ JOURNAL_STREAM: '25:4711' }, broken)).toBe(false);
  });
});

describe('useJournalPriorities', () => {
  it('writes console.warn at warning and console.error at err priority in the journal', () => {
    const { target } = fakeConsole();
    const written: string[] = [];
    useJournalPriorities(target, true, text => {
      written.push(text);
    });
    target.warn('lyrics: %s failed', 'lrclib');
    target.error(new Error('boom').message);
    expect(written).toEqual(['<4>lyrics: lrclib failed', '<3>boom']);
  });

  it('leaves the console as it is outside the journal', () => {
    const { target, original } = fakeConsole();
    const written: string[] = [];
    useJournalPriorities(target, false, text => {
      written.push(text);
    });
    expect(target.warn).toBe(original.warn);
    expect(target.error).toBe(original.error);
    expect(written).toEqual([]);
  });
});
