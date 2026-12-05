// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AREAS, areasFor, unmappedSources } from './e2e-areas.ts';

const tagsOf = (files: string[]) => areasFor(files).map(area => area.tag);

describe('areasFor', () => {
  it('maps a source file to the area it belongs to', () => {
    expect(tagsOf(['web/src/components/RestartCountdown.tsx'])).toEqual(['update']);
    expect(tagsOf(['web/src/hooks/useScreenSleep.ts'])).toEqual(['sleep']);
    expect(tagsOf(['web/src/hooks/useSpotifyPlayer.ts', 'web/src/components/LyricsPanel.tsx'])).toEqual([
      'player',
      'lyrics'
    ]);
  });

  it('adds the areas a change can also reach', () => {
    expect(tagsOf(['web/src/index.css'])).toEqual(expect.arrayContaining(['layout', 'dashboard']));
    expect(tagsOf(['web/src/components/TabletView.tsx'])).toEqual(
      expect.arrayContaining(['app', 'player', 'queue', 'settings', 'update', 'status', 'dialogs'])
    );
  });

  it('finds nothing for files the browser tests are not about', () => {
    expect(tagsOf(['README.md', 'image/packages.txt', '.github/workflows/tests.yml'])).toEqual([]);
  });
});

describe('unmappedSources', () => {
  it('lists changed app files that no area owns, but not tests or other folders', () => {
    expect(
      unmappedSources([
        'web/src/components/Brand.tsx',
        'web/src/components/Brand.test.tsx',
        'web/src/test/fakeWebSocket.ts',
        'web/src/components/Modal.tsx',
        'README.md'
      ])
    ).toEqual(['web/src/components/Brand.tsx']);
  });
});

const e2e = new URL('../e2e/', import.meta.url);
const specs = readdirSync(e2e).filter(name => name.endsWith('.spec.ts'));
const read = (name: string) => readFileSync(new URL(name, e2e), 'utf8');
const tagsIn = (name: string) => Array.from(read(name).matchAll(/'@([a-z]+)'/g), match => match[1] ?? '');

describe('the areas and the tests', () => {
  const used = new Set(specs.flatMap(name => tagsIn(name)));

  it('has an area for every tag a test uses', () => {
    const known = new Set(AREAS.map(area => area.tag));
    expect([...used].filter(tag => !known.has(tag))).toEqual([]);
  });

  it('tags every test file', () => {
    for (const name of specs) {
      expect(read(name), name).toMatch(/tag: (\[?)'@[a-z]+'/);
    }
  });
});

describe('the test map in e2e/README.md', () => {
  const readme = read('README.md');
  // The map is the table under "## Test map"; the rest of the README names other files.
  const map = (/^## Test map$([\s\S]*?)^## /m.exec(readme)?.[1] ?? '')
    .split('\n')
    .filter(line => line.startsWith('|'))
    .join('\n');
  const named = (pattern: RegExp) => Array.from(map.matchAll(pattern), match => match[1] ?? '');

  it('names every spec file, and only spec files that exist', () => {
    const mapped = new Set(named(/`([a-z-]+\.spec\.ts)`/g));
    expect(specs.filter(name => !mapped.has(name))).toEqual([]);
    expect([...mapped].filter(name => !specs.includes(name))).toEqual([]);
  });

  it('names only unit tests that exist', () => {
    const tests = named(/`([\w./-]+\.test\.tsx?)`/g);
    expect(tests.length).toBeGreaterThan(0);
    expect(tests.filter(path => !existsSync(new URL(`../web/src/${path}`, import.meta.url)))).toEqual([]);
  });

  it('keeps the e2e tests within the budget', () => {
    const budget = Number(/^E2E budget: (\d+) tests\./m.exec(readme)?.[1]);
    const tests = specs.reduce(
      (sum, name) => sum + (read(name).match(/(?<![.\w])test(\.(only|skip|fixme))?\(/g)?.length ?? 0),
      0
    );
    expect(budget).toBeGreaterThan(0);
    expect(tests).toBeLessThanOrEqual(budget);
  });
});
