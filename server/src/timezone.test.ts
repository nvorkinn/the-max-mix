// @vitest-environment node
import { mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { currentZone, isKnownZone, setTimezone, validTimezone } from './timezone.ts';

// Each test's own folder: a tzdata of three zones, and the image's zone folder linked to London.
const dirs = { root: '', zoneinfo: '', folder: '' };

beforeEach(async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'timezone-'));
  Object.assign(dirs, { root, zoneinfo: path.join(root, 'zoneinfo'), folder: path.join(root, 'zone') });
  const { zoneinfo, folder } = dirs;
  await Promise.all(
    ['Europe/London', 'America/New_York', 'UTC'].map(async zone => {
      await mkdir(path.dirname(path.join(zoneinfo, zone)), { recursive: true });
      await writeFile(path.join(zoneinfo, zone), 'TZif');
    })
  );
  await mkdir(folder);
  await symlink(path.join(zoneinfo, 'Europe/London'), path.join(folder, 'localtime'));
  await writeFile(path.join(folder, 'timezone'), 'Europe/London\n');
});

afterEach(async () => {
  await rm(dirs.root, { recursive: true, force: true });
});

describe('validTimezone', () => {
  it('takes an IANA name, and nothing that could leave tzdata', () => {
    expect(validTimezone({ timezone: 'America/New_York' })).toBe('America/New_York');
    expect(validTimezone({ timezone: 'Etc/GMT+5' })).toBe('Etc/GMT+5');
    expect(validTimezone({ timezone: 'UTC' })).toBe('UTC');
    for (const zone of ['../etc/passwd', '/etc/passwd', 'America/../UTC', '', 'America/', 42, null]) {
      expect(validTimezone({ timezone: zone })).toBeNull();
    }
    expect(validTimezone(null)).toBeNull();
  });
});

describe('the time zone', () => {
  it("knows tzdata's zones, and not its folders", async () => {
    expect(await isKnownZone('America/New_York', dirs.zoneinfo)).toBe(true);
    expect(await isKnownZone('America', dirs.zoneinfo)).toBe(false);
    expect(await isKnownZone('Mars/Olympus_Mons', dirs.zoneinfo)).toBe(false);
  });

  it('reads the zone the link names', async () => {
    expect(await currentZone(dirs.folder, dirs.zoneinfo)).toBe('Europe/London');
    expect(await currentZone(path.join(dirs.root, 'none'), dirs.zoneinfo)).toBeNull();
  });

  it('links the new zone and writes its name, and does nothing for the zone it has or one tzdata lacks', async () => {
    expect(await setTimezone('America/New_York', dirs.folder, dirs.zoneinfo)).toBe('changed');
    expect(await readlink(path.join(dirs.folder, 'localtime'))).toBe(path.join(dirs.zoneinfo, 'America/New_York'));
    expect(await readFile(path.join(dirs.folder, 'timezone'), 'utf8')).toBe('America/New_York\n');
    expect(await currentZone(dirs.folder, dirs.zoneinfo)).toBe('America/New_York');

    expect(await setTimezone('America/New_York', dirs.folder, dirs.zoneinfo)).toBe('same');
    expect(await setTimezone('Mars/Olympus_Mons', dirs.folder, dirs.zoneinfo)).toBe('unknown');
    expect(await currentZone(dirs.folder, dirs.zoneinfo)).toBe('America/New_York');
  });
});
