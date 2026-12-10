// What the wizard asks of the browser's window, in one place so that its tests can stand in for it.

/** Leaves the wizard for another address, with the wizard left in the history. */
export function goTo(address: string): void {
  location.assign(address);
}

/**
 * Closes the page. Browsers close only a tab a script opened, so for one a camera's QR scan opened this may do
 * nothing, and the page stays as the end of the visit.
 */
export function closePage(): void {
  window.close();
}
