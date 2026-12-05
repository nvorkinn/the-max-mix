import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { useT } from '../i18n/translate';
import Modal from './Modal';

/** How long the countdown gives someone to put the restart off. */
export const COUNTDOWN_SECONDS = 20;

/**
 * Says the kiosk restarts into the update installed in the background, counting the seconds down: at 0 it restarts
 * (once), unless someone taps "Not now" first, which leaves the update for the next nightly window.
 */
export default function RestartCountdown({
  onRestart,
  onNotNow
}: Readonly<{ onRestart: () => void; onNotNow: () => void }>) {
  const t = useT();
  // Counted from a deadline rather than tick by tick, so a slow tick does not stretch the twenty seconds.
  const [deadline] = useState(() => Date.now() + COUNTDOWN_SECONDS * 1000);
  const [now, setNow] = useState(Date.now);
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const isOver = left === 0;
  const restartRef = useRef(onRestart);
  useLayoutEffect(() => {
    restartRef.current = onRestart;
  });

  useEffect(() => {
    if (isOver) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [isOver]);
  useEffect(() => {
    if (isOver) restartRef.current();
  }, [isOver]);

  return (
    <Modal
      labelledBy="restart-countdown-title"
      onClose={onNotNow}
      className="app-modal-panel border rounded-3xl p-6 w-full max-w-md relative shadow-2xl text-left select-none"
    >
      <div className="modal-header mb-2">
        <h3 id="restart-countdown-title" className="text-lg font-semibold flex items-center gap-2">
          <RotateCw className="w-5 h-5 text-accent" aria-hidden="true" />
          {t('update.restarting')}
        </h3>
      </div>
      <p role="timer" className="restart-countdown-seconds">
        {left}
      </p>
      <button type="button" data-modal-autofocus onClick={onNotNow} className="button button-secondary mt-5 w-full">
        {t('update.later')}
      </button>
    </Modal>
  );
}
