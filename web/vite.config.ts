import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/postcss';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * The version shown in the settings: the release's version, which is the repository's (the package.json at the root;
 * bundle.yml sets it from the release's tag, and 0.0.0 means no release).
 */
function appVersion(): string {
  const manifest = new URL('../package.json', import.meta.url);
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string };
  return version === '0.0.0' ? 'dev' : `v${version}`;
}

export default defineConfig({
  plugins: [react()],
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion()) },
  css: { postcss: { plugins: [tailwindcss()] } },
  server: {
    // Spotify requires a loopback IP literal for http redirect URIs, so dev serves on exactly http://127.0.0.1:5173/
    // (register that address in the Spotify dashboard) and fails rather than moving to another port.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true
  },
  preview: {
    // The same reason: `npm start` (vite preview) serves on exactly http://127.0.0.1:4173/.
    host: '127.0.0.1',
    port: 4173,
    strictPort: true
  }
});
