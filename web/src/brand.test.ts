import { describe, expect, it } from 'vitest';
import { pageKioskName } from './brand';

function page(head: string): Document {
  return new DOMParser().parseFromString(`<html><head>${head}</head><body></body></html>`, 'text/html');
}

describe('pageKioskName', () => {
  it("reads a friend's kiosk's name from the page", () => {
    expect(pageKioskName(page('<meta name="kiosk-name" content="Jack&#39;s Tracks" />'))).toBe("Jack's Tracks");
  });

  it('is undefined for a page without one, or with an empty one', () => {
    expect(pageKioskName(page(''))).toBeUndefined();
    expect(pageKioskName(page('<meta name="kiosk-name" content="  " />'))).toBeUndefined();
  });

  it('cuts a name too long for the logo', () => {
    expect(pageKioskName(page('<meta name="kiosk-name" content="A name far too long for the logo" />'))).toBe(
      'A name far too long for'
    );
  });
});
