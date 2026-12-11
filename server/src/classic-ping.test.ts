// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { Server } from 'node:net';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAnsweringL2ping, isAnsweringPing } from './classic-ping.ts';

describe('isAnsweringL2ping', () => {
  it('sends one echo request with a 5 s wait, and says whether it was answered', async () => {
    const run = vi.fn(() => Promise.resolve({ code: 0, stdout: '1 sent, 1 received, 0% loss', stderr: '' }));
    expect(await isAnsweringL2ping('E8:D5:2B:24:44:F9', run)).toBe(true);
    expect(run).toHaveBeenCalledWith(['l2ping', '-c', '1', '-t', '5', 'E8:D5:2B:24:44:F9'], '', 10_000);
    run.mockResolvedValue({ code: 1, stdout: '', stderr: "Can't connect: Host is down" });
    expect(await isAnsweringL2ping('E8:D5:2B:24:44:F9', run)).toBe(false);
  });

  it('refuses anything but an address, and fails when l2ping is missing', async () => {
    const run = vi.fn(() => Promise.resolve({ code: 127, stdout: '', stderr: 'spawn l2ping ENOENT' }));
    await expect(isAnsweringL2ping('-f E8:D5:2B:24:44:F9', run)).rejects.toThrow('Not a Bluetooth address');
    expect(run).not.toHaveBeenCalled();
    await expect(isAnsweringL2ping('E8:D5:2B:24:44:F9', run)).rejects.toThrow('l2ping did not start');
  });
});

describe('isAnsweringPing', () => {
  const made: { server?: Server; folder?: string } = {};

  afterEach(async () => {
    const server = made.server;
    if (server) await new Promise(resolve => server.close(resolve));
    if (made.folder) await rm(made.folder, { recursive: true, force: true });
  });

  async function helper(answer: string): Promise<{ path: string; asked: string[] }> {
    made.folder = await mkdtemp(nodePath.join(tmpdir(), 'bt-ping-'));
    const path = nodePath.join(made.folder, 'ping.sock');
    const asked: string[] = [];
    made.server = createServer(socket => {
      let line = '';
      socket.setEncoding('utf8');
      socket.on('data', (chunk: string) => {
        line += chunk;
      });
      socket.on('end', () => {
        asked.push(line);
        socket.end(answer);
      });
    });
    const server = made.server;
    await new Promise<void>(resolve => server.listen(path, resolve));
    return { path, asked };
  }

  it('writes the address and reads here or away', async () => {
    const { path, asked } = await helper('here\n');
    expect(await isAnsweringPing('E8:D5:2B:24:44:F9', path)).toBe(true);
    expect(asked).toEqual(['E8:D5:2B:24:44:F9\n']);
  });

  it('reads away as not answered', async () => {
    const { path } = await helper('away\n');
    expect(await isAnsweringPing('E8:D5:2B:24:44:F9', path)).toBe(false);
  });

  it('rejects with the reason the helper gives', async () => {
    const { path } = await helper('error Not a Bluetooth address: nonsense\n');
    await expect(isAnsweringPing('nonsense', path)).rejects.toThrow(/^Not a Bluetooth address: nonsense$/u);
  });

  it('rejects when the helper answers nothing, or there is no socket', async () => {
    const { path } = await helper('');
    await expect(isAnsweringPing('E8:D5:2B:24:44:F9', path)).rejects.toThrow('The ping answered "nothing".');
    await expect(isAnsweringPing('E8:D5:2B:24:44:F9', `${path}.missing`)).rejects.toThrow('ENOENT');
  });
});
