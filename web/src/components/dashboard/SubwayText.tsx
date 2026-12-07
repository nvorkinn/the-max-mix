import { Accessibility, Bus } from 'lucide-react';
import type { ReactNode } from 'react';
import { FALLBACK_LINE_COLOURS, MTA_LINE_COLOURS, mtaBullet } from './icons';

/** A subway line's round bullet in its trunk's colour, as the MTA signs it; an express's ("6X") as a diamond. */
export function SubwayBullet({ route }: Readonly<{ route: string }>) {
  const { text, express } = mtaBullet(route);
  const [background, color] = MTA_LINE_COLOURS[text] ?? FALLBACK_LINE_COLOURS;
  return (
    <span
      className="dashboard-status-bullet"
      data-length={text.length}
      data-express={express || undefined}
      style={{ background, color }}
    >
      <span>{text}</span>
    </span>
  );
}

/** The icons the MTA writes into its alerts in brackets, besides its lines' bullets. */
const MTA_ICONS = new Map<string, ReactNode>([
  ['accessibility icon', <Accessibility key="accessibility" className="lucide" aria-hidden="true" />],
  ['shuttle bus icon', <Bus key="bus" className="lucide" aria-hidden="true" />]
]);

/** Whether the MTA signs what it wrote in brackets: one of its lines, or an icon. */
const signs = (token: string) => MTA_ICONS.has(token) || Object.hasOwn(MTA_LINE_COLOURS, mtaBullet(token).text);

/** What the MTA wrote in brackets, drawn as it signs it. */
function Signed({ token }: Readonly<{ token: string }>) {
  const icon = MTA_ICONS.get(token);
  return icon ? <span className="dashboard-subway-icon">{icon}</span> : <SubwayBullet route={token} />;
}

/**
 * The MTA's words with what it writes in brackets drawn as it signs them: "[B]" as the B's bullet, "[accessibility
 * icon]" as the wheelchair. A bracket it doesn't sign is left as written.
 */
export default function SubwayText({ text }: Readonly<{ text: string }>) {
  const parts: ReactNode[] = [];
  let from = 0;
  let open = text.indexOf('[');
  while (open !== -1) {
    const close = text.indexOf(']', open);
    if (close === -1) break;
    const token = text.slice(open + 1, close);
    if (signs(token)) {
      parts.push(text.slice(from, open), <Signed key={open} token={token} />);
      from = close + 1;
    }
    open = text.indexOf('[', open + 1);
  }
  parts.push(text.slice(from));
  return <span className="dashboard-subway-text">{parts}</span>;
}
