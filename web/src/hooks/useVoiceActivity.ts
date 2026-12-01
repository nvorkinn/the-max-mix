import { useEffect, useState } from 'react';
import { parseVoiceActivity, VOICE_IDLE, VOICE_PATH } from '../../../shared/src/voice';
import type { VoiceActivity } from '../../../shared/src/voice';
import { KIOSK_SERVICE } from '../utils/kioskService';

// What the kiosk's voice assistant is doing, from the kiosk service's /voice socket (server/src/voice-socket.ts). Off a
// kiosk there is no assistant: it stays idle and connects to nothing.

export const VOICE_SOCKET = `${KIOSK_SERVICE.replace(/^http/, 'ws')}${VOICE_PATH}`;
/** How long to wait before connecting again once the kiosk service closed the socket (or was not there). */
export const VOICE_RECONNECT_MS = 3000;

/**
 * Follows the /voice socket, connecting again whenever it closes, and hands `onChange` every activity it reports (idle
 * while it is closed). Returns the function that stops it.
 */
function followVoice(onChange: (activity: VoiceActivity) => void): () => void {
  let socket: WebSocket | null = null;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;
  const open = () => {
    const current = new WebSocket(VOICE_SOCKET);
    socket = current;
    current.addEventListener('message', message => {
      const next = parseVoiceActivity(message.data);
      if (next && socket === current) onChange(next);
    });
    current.addEventListener('close', () => {
      if (socket !== current) return;
      socket = null;
      onChange(VOICE_IDLE);
      if (!isStopped) reconnect = setTimeout(open, VOICE_RECONNECT_MS);
    });
  };
  open();
  return () => {
    isStopped = true;
    clearTimeout(reconnect);
    const current = socket;
    socket = null;
    current?.close();
  };
}

export function useVoiceActivity(onKiosk: boolean): VoiceActivity {
  const [activity, setActivity] = useState<VoiceActivity>(VOICE_IDLE);
  useEffect(() => (onKiosk ? followVoice(setActivity) : undefined), [onKiosk]);
  return activity;
}
