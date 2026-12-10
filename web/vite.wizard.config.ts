import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('wizard', import.meta.url));
const outDir = fileURLToPath(new URL('dist-wizard', import.meta.url));

// The phone's half of the setup wizard (src/wizard/), built on its own into dist-wizard: a small static site that a
// release publishes as wizard-<tag>.tar.gz and countdown-server serves from /wizard/<tag>/ on its settings site. Its
// files name each other relatively (base), so it works from whatever folder it is unpacked to. Nothing of web/public
// goes with it: it has no config.json, and asks the server it is served from. Its stylesheet is plain CSS, so it has
// no use for the app's Tailwind.
export default defineConfig({
  plugins: [react()],
  root,
  base: './',
  publicDir: false,
  build: { outDir, emptyOutDir: true }
});
