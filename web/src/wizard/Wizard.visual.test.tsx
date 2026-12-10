import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  LOCATED,
  LONDON_STOPS,
  LOS_ANGELES_STOPS,
  NEW_YORK_STOPS,
  POSTCODES_NEAR,
  REFUSALS,
  savedLocation,
  SPOTIFY_WAITING,
  WALWORTH,
  WIZARD_DEVICE
} from '../../../e2e/fake-wizard';
import { answerFetches, boxOf, expectNoSideScroll, expectTouchTargets } from '../test/visual';
import Wizard from './Wizard';

// The page neither leaves nor closes the test's own.
vi.mock('./browser', () => ({ goTo: vi.fn(), closePage: vi.fn() }));

const API = `/device/${WIZARD_DEVICE}/setup/api`;
type Answer = Readonly<{ status?: number; json?: unknown }>;

/** One of the contract's refusals (setup_wizard.json's `errors`), as a route answers it. */
const refusal = (error: keyof typeof REFUSALS): Answer => ({
  status: REFUSALS[error].status,
  json: REFUSALS[error].body
});

/**
 * The server, with the setup at `step` and the touchscreen's Soloist going by `device`, and what it answers each of the
 * wizard's own routes (by its path after /api).
 */
function serve(step: string, routes: Record<string, Answer> = {}, device = 'THE MAX MIX') {
  answerFetches(request => {
    const { pathname } = new URL(request.url());
    return pathname === '/api/devices/setup'
      ? { json: { step, soloist_device: device } }
      : (routes[pathname.replace(API, '')] ?? { status: 204 });
  });
}

/** The wizard on the phone, once the page it shows has `text`. */
async function open(text: string) {
  const screen = await render(<Wizard deviceId={WIZARD_DEVICE} />);
  await expect.element(screen.getByText(text)).toBeVisible();
  return screen;
}

/** The page's whole column is on the phone's screen, with nothing to scroll to, sideways or down. */
function expectFits(main: Element) {
  expectNoSideScroll();
  expect(main.getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight);
}

describe('Wizard', () => {
  // A phone, whatever the test before made of the page.
  beforeEach(async () => {
    await page.viewport(390, 844);
  });

  it('waits for the touchscreen under a spinner, in the middle of the page', async () => {
    serve('spotify', { '/spotify': { json: SPOTIFY_WAITING } });
    const screen = await open('One moment…');
    await expect.element(screen.getByRole('heading', { name: 'Setting up' })).toBeVisible();
    const lead = boxOf(screen.getByText('One moment…'));
    expect(Math.round(lead.left + lead.width / 2)).toBe(window.innerWidth / 2);
    expectFits(screen.getByRole('main').element());
  });

  it('shows how to pick the touchscreen in Spotify, with Open Spotify under the drawing', async () => {
    serve('soloist_sign_in');
    const screen = await open('The touchscreen now needs to sign in to Spotify for the first time.');
    expectTouchTargets(screen.container, 60);
    expectFits(screen.getByRole('main').element());
    await expect(screen.container).toMatchScreenshot('pick-in-spotify');
  });

  it('keeps Open Spotify in view on a short phone, before a smaller drawing', async () => {
    await page.viewport(320, 568);
    serve('soloist_sign_in', {}, 'Living room touchscreen by the big window');
    const screen = await open('The touchscreen now needs to sign in to Spotify for the first time.');
    const button = boxOf(screen.getByRole('link', { name: 'Open Spotify' }));
    expect(button.bottom).toBeLessThanOrEqual(window.innerHeight);
    const drawing = screen.container.querySelector('.spotify-pick')?.getBoundingClientRect();
    expect(drawing?.top).toBeGreaterThan(button.bottom);
    expect(drawing?.width).toBe(220);
    expectNoSideScroll();
  });

  it('asks for the Soloist key in a panel, with Paste before Save key', async () => {
    serve('soloist_key');
    const screen = await open('Paste your key');
    expectTouchTargets(screen.getByRole('main').element().querySelector('form') ?? screen.container, 60);
    expectNoSideScroll();
    await expect(screen.container).toMatchScreenshot('soloist-key');
  });

  it('says so under a cross when the key was not saved', async () => {
    serve('soloist_key', { '/soloist-key': refusal('spent') });
    const screen = await open('Paste your key');
    await screen.getByLabelText('API key').fill('a-key');
    await screen.getByRole('button', { name: 'Save key' }).click();
    await expect.element(screen.getByText("The key wasn't saved")).toBeVisible();
    expectFits(screen.getByRole('main').element());
    await expect(screen.container).toMatchScreenshot('soloist-key-spent');
  });

  it('asks where the touchscreen is, with the ways to say so one under the other', async () => {
    serve('location', { '/location': { json: LOCATED } });
    const screen = await open('Where is your touchscreen?');
    expectTouchTargets(screen.container, 60);
    expectFits(screen.getByRole('main').element());
    await expect(screen.container).toMatchScreenshot('location');
  });

  it('offers the postcodes near the phone, the best guess largest', async () => {
    vi.spyOn(navigator.geolocation, 'getCurrentPosition').mockImplementation(found => {
      found({ coords: WALWORTH } as GeolocationPosition);
    });
    serve('location', { '/location': { json: LOCATED }, '/location/near': { json: POSTCODES_NEAR } });
    const screen = await open('Where is your touchscreen?');
    await screen.getByRole('button', { name: 'Use my location' }).click();
    await expect.element(screen.getByText('Is this your postcode?')).toBeVisible();
    expectTouchTargets(screen.container, 60);
    expectNoSideScroll();
    await expect(screen.container).toMatchScreenshot('location-postcodes-near');
  });

  it('says what was wrong with a typed postcode over the box', async () => {
    serve('location', {
      '/location': { json: LOCATED },
      '/location/postcode': { status: REFUSALS.unknown.status, json: { ...REFUSALS.unknown.body, us: false } }
    });
    const screen = await open('Where is your touchscreen?');
    await screen.getByRole('button', { name: 'Type my postcode' }).click();
    await screen.getByRole('textbox', { name: 'Postcode' }).fill('ZZ1 1ZZ');
    await screen.getByRole('button', { name: 'Use' }).click();
    await expect.element(screen.getByRole('alert')).toHaveTextContent("Hmm, we couldn't find that postcode.");
    // Off the box, so no caret blinks in the picture.
    await userEvent.click(screen.getByRole('heading', { name: 'Location' }));
    expectNoSideScroll();
    await expect(screen.container).toMatchScreenshot('location-type-unknown');
  });

  /** The stops near a typed postcode, as the server answers it. */
  async function openStops(stops: unknown, typed: string, box: string) {
    serve('location', {
      '/location': { json: { us: box === 'ZIP code' } },
      '/location/postcode': { json: stops },
      '/location/save': { json: savedLocation(1) }
    });
    const screen = await open('Where is your touchscreen?');
    await screen.getByRole('button', { name: `Type my ${box === 'ZIP code' ? box : 'postcode'}` }).click();
    await screen.getByRole('textbox', { name: box }).fill(typed);
    await screen.getByRole('button', { name: 'Use' }).click();
    await expect.element(screen.getByText('Tap the stops you use most.')).toBeVisible();
    return screen;
  }

  it("lists London's stations and bus stops as cards, a ticked one marked in its corner too", async () => {
    // Five stops are more than a phone's screen holds, and the picture is of them all.
    await page.viewport(390, 1100);
    const screen = await openStops(LONDON_STOPS, 'SE17 2PU', 'Postcode');
    await expect.element(screen.getByText('The touchscreen can show live bus and Tube times')).toBeVisible();
    await screen.getByRole('checkbox', { name: /Portland Street/ }).click();
    await expect.element(screen.getByRole('checkbox', { name: /Portland Street/ })).toBeChecked();
    expectNoSideScroll();
    await expect(screen.container).toMatchScreenshot('location-stops-ticked');
  });

  it("draws New York's subway lines as bullets", async () => {
    const screen = await openStops(NEW_YORK_STOPS, '10036', 'ZIP code');
    await expect.element(screen.getByText('The touchscreen can show live subway times')).toBeVisible();
    expectNoSideScroll();
    await expect(screen.container).toMatchScreenshot('location-stops-new-york');
  });

  it("draws LA Metro's bus lines plain, and credits Metro", async () => {
    const screen = await openStops(LOS_ANGELES_STOPS, '90017', 'ZIP code');
    await expect.element(screen.getByText('Data: LA Metro')).toBeVisible();
    expectNoSideScroll();
    await expect(screen.container).toMatchScreenshot('location-stops-los-angeles');
  });

  it('says what the location step saved, under a tick', async () => {
    const screen = await openStops(LONDON_STOPS, 'SE17 2PU', 'Postcode');
    await screen.getByRole('checkbox', { name: /Portland Street/ }).click();
    await screen.getByRole('button', { name: 'Continue' }).click();
    await expect.element(screen.getByText("You're all set!")).toBeVisible();
    expectFits(screen.getByRole('main').element());
    await expect(screen.container).toMatchScreenshot('location-saved');
  });

  it('shows how to open Bluetooth on the phone', async () => {
    serve('presence');
    const screen = await open('Next, the touchscreen pairs with this phone over Bluetooth.');
    await expect.element(screen.getByRole('heading', { name: 'Bluetooth' })).toBeVisible();
    expectNoSideScroll();
    await expect(screen.container).toMatchScreenshot('bluetooth');
  });

  it('says the screen is ready, with Close', async () => {
    serve('done');
    const screen = await open('Your screen is ready.');
    expectTouchTargets(screen.container, 60);
    expectFits(screen.getByRole('main').element());
    await expect(screen.container).toMatchScreenshot('ready');
  });
});
