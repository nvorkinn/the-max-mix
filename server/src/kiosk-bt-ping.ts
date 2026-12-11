// kiosk-bt-ping@.service, started by kiosk-bt-ping.socket for each connection, with the connection as stdin and
// stdout and only CAP_NET_RAW: reads one Bluetooth address and answers "here" when that device answered an l2ping,
// otherwise "away" (classic-ping.ts).
import { text } from 'node:stream/consumers';
import { isAnsweringL2ping } from './classic-ping.ts';
import { runCommand } from './run-command.ts';

const address = (await text(process.stdin)).trim();
try {
  process.stdout.write((await isAnsweringL2ping(address, runCommand)) ? 'here\n' : 'away\n');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
