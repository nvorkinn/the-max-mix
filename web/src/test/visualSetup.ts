// The visual tests' setup (the `visual` project in vitest.config.ts): the app's stylesheets, so each component looks as
// it does in the app, with every font they declare loaded before any screenshot is taken. The app always has both:
// main.tsx loads index.css, and the Dashboard, which is always mounted, its own.
import { afterEach, beforeAll, beforeEach } from 'vitest';
import { userEvent } from 'vitest/browser';
import '../index.css';
import '../components/dashboard/dashboard.css';

beforeAll(async () => {
  await Promise.all([...document.fonts].map(font => font.load()));
});

// The test files share the page, and so the pointer: each test starts with it in the screen's corner, over nothing that
// reacts to it, wherever the last test left it.
beforeEach(async () => {
  await userEvent.pointer({ coords: { x: 0, y: 0 } });
});

// The test files share the page's origin, and so its storage.
afterEach(() => {
  localStorage.clear();
});
