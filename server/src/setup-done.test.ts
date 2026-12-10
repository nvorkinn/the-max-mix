// @vitest-environment node
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDeviceId, setupDoneFile } from './setup-done.ts';

describe('setupDoneFile', () => {
  it('keeps the device that finished its setup', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'setup-done-'));
    const file = path.join(folder, 'state', 'setup-done.json');
    const store = setupDoneFile(file);
    await expect(store.read()).resolves.toBeNull();
    await store.write('device-1');
    await expect(store.read()).resolves.toBe('device-1');
  });

  it('reads nothing from a file that holds no device ID', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'setup-done-'));
    const file = path.join(folder, 'setup-done.json');
    await writeFile(file, '{"deviceId":"../../etc"}');
    await expect(setupDoneFile(file).read()).resolves.toBeNull();
    await writeFile(file, 'not json');
    await expect(setupDoneFile(file).read()).resolves.toBeNull();
  });
});

describe('parseDeviceId', () => {
  it('takes a device ID and nothing else', () => {
    expect(parseDeviceId('abc_DEF-123')).toBe('abc_DEF-123');
    expect(parseDeviceId('')).toBeNull();
    expect(parseDeviceId('a/b')).toBeNull();
    expect(parseDeviceId(42)).toBeNull();
  });
});
