// The phone's half of a touchscreen's setup, which countdown-server serves on its settings site at
// /wizard/<release>/?device=<id>: a small app of its own (web/wizard/index.html, vite.wizard.config.ts), not part of
// the kiosk's. It is the pages countdown-server had for the phone, moved here as they were, so that each release of
// the kiosk brings the phone's half that goes with it. With `&step=soloist_key` it is the key step alone, where the
// settings site's page for a set-up touchscreen's new Soloist key (soloistKeyPage) sends the owner's phone.
import React from 'react';
import ReactDOM from 'react-dom/client';
import { goTo } from './browser';
import Wizard from './Wizard';
import './wizard.css';

const query = new URLSearchParams(location.search);
const deviceId = query.get('device');
const root = document.querySelector('#root');
if (deviceId && root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <Wizard deviceId={deviceId} step={query.get('step')} />
    </React.StrictMode>
  );
} else {
  // No touchscreen named: the settings site knows which screens are theirs.
  goTo('/device');
}
