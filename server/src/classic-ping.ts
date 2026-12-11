// A classic Bluetooth ping (an L2CAP echo, `l2ping`) of a paired phone, for presence.ts. Android phones do not keep
// sending LE adverts the way iPhones do, but any phone with Bluetooth on answers a page from a device it paired with.
// It is the page that counts, not the echo: l2ping exits 0 once the link comes up, even when the echo goes unanswered
// (a Pixel 8a drops it when pinged again while the last link is still up), and only fails when no link comes up
// ("Host is down"), which is what a phone out of range or with Bluetooth off gives.
// l2ping needs CAP_NET_RAW, which kiosk-server (a user unit with NoNewPrivileges) cannot have, so kiosk-bt-ping.socket
// (a system socket, open to the kiosk group) starts kiosk-bt-ping.ts for each ping: kiosk-server writes the address
// and a line, and reads back "here", "away" or "error <why>".
import { connect } from 'node:net';
import { parseAddress } from './bluetooth.ts';
import type { Run } from './run-command.ts';

export const PING_SOCKET = '/run/kiosk-bt-ping.sock';
/** l2ping's own wait for the echo, in seconds: a phone that answers does so well inside this. */
const PING_WAIT_S = 5;
const CLIENT_TIMEOUT_MS = 20_000;

/** Whether the phone at `address` took the link for one echo request. Rejects when the address is not one. */
export async function isAnsweringL2ping(given: string, run: Run): Promise<boolean> {
  const address = parseAddress(given);
  if (address === null) throw new Error(`Not a Bluetooth address: ${given}`);
  const result = await run(['l2ping', '-c', '1', '-t', String(PING_WAIT_S), address], '', (PING_WAIT_S + 5) * 1000);
  if (result.code === 127) throw new Error(`l2ping did not start: ${result.stderr.trim()}`);
  return result.code === 0;
}

/** kiosk-server's side: asks the socket to ping `address`. Rejects when the socket does not answer. */
export function isAnsweringPing(address: string, path = PING_SOCKET): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    let answer = '';
    socket.setEncoding('utf8');
    socket.setTimeout(CLIENT_TIMEOUT_MS, () => {
      socket.destroy(new Error('The ping did not answer in time.'));
    });
    socket.on('connect', () => {
      socket.end(`${address}\n`);
    });
    socket.on('data', (chunk: string) => {
      answer += chunk;
    });
    socket.on('error', reject);
    socket.on('close', () => {
      const word = answer.trim();
      if (word === 'here' || word === 'away') resolve(word === 'here');
      else if (word.startsWith('error ')) reject(new Error(word.slice('error '.length)));
      else reject(new Error(`The ping answered ${JSON.stringify(word || 'nothing')}.`));
    });
  });
}
