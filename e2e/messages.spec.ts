import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { dashboardConfig, fakeCountdownServer, fakeFeed, silentWav } from './fake-countdown.ts';
import { cameraAnswer, fakeKioskOutputs } from './fake-kiosk.ts';
import { fakeSpotify, PIXEL } from './fake-spotify.ts';

const clipsFixture = JSON.parse(
  readFileSync(new URL('../vendor/countdown-api/src/countdown_api/fixtures/clips.json', import.meta.url), 'utf8')
) as {
  now: string;
  recipients: { tablets: { device_id: string; name: string }[] };
  inbox: { clips: { id: string; heard: boolean }[] };
};

const CLIPS = 'https://api.countdown.build/api/devices/clips';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE'
};

// Chromium's made-up microphone (a beep), given without asking, as the kiosk's policy gives the USB one.
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    ...(process.env['E2E_BROWSER_PATH'] && { executablePath: process.env['E2E_BROWSER_PATH'] })
  }
});

interface Asked {
  heard: string[];
  deleted: string[];
  sent: { body: string; contentType: string }[];
}

/**
 * A kiosk owned and through its setup whose countdown-server has countdown-api's example clips: its inbox, the other
 * tablets, a clip's bytes (a WAV, which a <video> plays as well), heard, delete and send. The Pi has a camera, showing
 * a still picture. Returns what the page asked of the clips' routes.
 */
async function fakeClips(page: Page, { clock = false }: { clock?: boolean } = {}): Promise<Asked> {
  const asked: Asked = { heard: [], deleted: [], sent: [] };
  const inbox = structuredClone(clipsFixture.inbox);
  await fakeSpotify(page);
  await fakeCountdownServer(page, dashboardConfig());
  await fakeFeed(page, new Date(clipsFixture.now));
  await fakeKioskOutputs(page, []);
  await page.route('http://127.0.0.1:7341/camera**', route =>
    route.fulfill(cameraAnswer(route.request(), 'not a wifi code') ?? { status: 404 })
  );
  await page.route(`${CLIPS}**`, route => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(request.url()).pathname.replace('/api/devices/clips', '');
    if (path === '/recipients') return route.fulfill({ headers: CORS, json: clipsFixture.recipients });
    if (path === '' && request.method() === 'GET') return route.fulfill({ headers: CORS, json: inbox });
    if (path === '' && request.method() === 'POST') {
      asked.sent.push({
        body: request.postDataBuffer()?.toString('latin1') ?? '',
        contentType: request.headers()['content-type'] ?? ''
      });
      const recipients = Array.from(
        (request.postDataBuffer()?.toString('latin1') ?? '').matchAll(/name="recipients"\r\n\r\n([^\r]+)/g),
        match => match[1]
      );
      return route.fulfill({ status: 201, headers: CORS, json: { sent_to: recipients } });
    }
    const [, id, what] = path.split('/', 3);
    if (what === 'media') return route.fulfill({ headers: CORS, contentType: 'audio/wav', body: silentWav(2) });
    if (what === 'heard') {
      asked.heard.push(id ?? '');
      for (const clip of inbox.clips) if (clip.id === id) clip.heard = true;
    } else if (request.method() === 'DELETE') {
      asked.deleted.push(id ?? '');
      inbox.clips = inbox.clips.filter(clip => clip.id !== id);
    }
    return route.fulfill({ status: 204, headers: CORS });
  });
  await page.route('https://images.unsplash.com/**', route =>
    route.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL })
  );
  if (clock) await page.clock.install({ time: new Date(clipsFixture.now) });
  else await page.clock.setFixedTime(new Date(clipsFixture.now));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?kiosk=1');
  return asked;
}

test.describe('Messages', { tag: '@messages' }, () => {
  test('the Messages tab says how many are new, lists them, and plays one full screen', async ({ page }) => {
    const asked = await fakeClips(page);
    const tab = page.getByRole('tab', { name: /Messages/ });
    await expect(tab.getByLabel('1 new message')).toHaveText('1');
    await tab.click();
    const panel = page.getByRole('tabpanel', { name: 'Messages' });
    const kitchen = panel.getByRole('button', { name: 'Video message from Kitchen, 0:42, 14 min ago, New' });
    await expect(kitchen).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Voice message from hallway, 0:08, 3 days ago' })).toBeVisible();
    await kitchen.click();
    const viewer = page.getByRole('dialog', { name: 'Video message from Kitchen' });
    await expect(viewer.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect.poll(() => asked.heard).toEqual([clipsFixture.inbox.clips[0]?.id]);
    await expect(tab.getByLabel('1 new message')).toBeHidden();
    await viewer.getByRole('button', { name: 'Close' }).click();
    await expect(viewer).toBeHidden();
    await expect(panel.getByRole('button', { name: 'Video message from Kitchen, 0:42, 14 min ago' })).toBeVisible();
  });

  test('a message is deleted with a second tap on its bin', async ({ page }) => {
    const asked = await fakeClips(page);
    await page.getByRole('tab', { name: /Messages/ }).click();
    const panel = page.getByRole('tabpanel', { name: 'Messages' });
    await panel.getByRole('button', { name: 'Delete the message from hallway' }).click();
    expect(asked.deleted).toEqual([]);
    await panel.getByRole('button', { name: 'Tap again to delete' }).click();
    await expect(panel.getByRole('button', { name: /Voice message from hallway/ })).toBeHidden();
    await expect.poll(() => asked.deleted).toEqual([clipsFixture.inbox.clips[1]?.id]);
  });

  test('a voice message is recorded, played back and sent to the tablets picked', async ({ page }) => {
    const asked = await fakeClips(page);
    await page.getByRole('tab', { name: /Messages/ }).click();
    const panel = page.getByRole('tabpanel', { name: 'Messages' });
    await panel.getByRole('button', { name: 'New message' }).click();
    await panel.getByRole('button', { name: 'Voice' }).click();
    await expect(panel.getByRole('meter', { name: 'Microphone level' })).toBeVisible();
    await panel.getByRole('button', { name: 'Record' }).click();
    // A second of the made-up microphone's beep.
    await expect(panel.getByRole('timer')).toHaveText('0:59 left');
    await panel.getByRole('button', { name: 'Stop' }).click();
    await expect(panel.getByRole('button', { name: 'Play' })).toBeVisible();
    await panel.getByRole('button', { name: 'Choose who gets it' }).click();
    const send = panel.getByRole('button', { name: /^Send/ });
    await expect(send).toBeDisabled();
    await panel.getByRole('button', { name: 'Kitchen' }).click();
    await panel.getByRole('button', { name: 'Screen 2c3d4e' }).click();
    await expect(send).toHaveText('Send to 2 tablets');
    await send.click();
    await expect(panel.getByRole('status')).toHaveText('Sent to Kitchen and Screen 2c3d4e');
    expect(asked.sent).toHaveLength(1);
    const [sent] = asked.sent;
    expect(sent?.contentType).toMatch(/^multipart\/form-data/);
    expect(sent?.body).toContain('name="kind"\r\n\r\naudio');
    expect(sent?.body).toMatch(/name="file"; filename="[^"]*"\r\nContent-Type: audio\/webm/);
    expect(sent?.body).toContain('name="recipients"\r\n\r\n1b2c3d4e5f60');
    expect(sent?.body).toContain('name="recipients"\r\n\r\n2c3d4e5f6071');
  });

  test('a video message shows the camera and stops by itself at 60 seconds', async ({ page }) => {
    await fakeClips(page, { clock: true });
    await page.getByRole('tab', { name: /Messages/ }).click();
    const panel = page.getByRole('tabpanel', { name: 'Messages' });
    await panel.getByRole('button', { name: 'New message' }).click();
    await panel.getByRole('button', { name: 'Video' }).click();
    await expect(panel.getByRole('img', { name: 'What the camera sees' })).toBeVisible();
    const record = panel.getByRole('button', { name: 'Record' });
    await expect(record).toBeEnabled();
    await record.click();
    await expect(panel.getByRole('timer')).toHaveText('1:00 left');
    await page.clock.runFor(30_000);
    await expect(panel.getByRole('timer')).toHaveText('0:30 left');
    await page.clock.runFor(30_000);
    await expect(panel.getByRole('button', { name: 'Play' })).toBeVisible();
    await expect(panel.getByText('0:00 / 1:00')).toBeVisible();
  });
});
