// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { runCommand } from './run-command.ts';

describe('runCommand', () => {
  it('passes stdin and collects the output', async () => {
    await expect(runCommand(['cat'], 'hello')).resolves.toEqual({ code: 0, stdout: 'hello', stderr: '' });
  });

  it('reports a program that is not there', async () => {
    expect((await runCommand(['no-such-program-here'])).code).toBe(127);
  });
});
