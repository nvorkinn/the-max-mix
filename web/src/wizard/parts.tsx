// What the wizard's pages are made of: the marks of a step that went through and of one that didn't, as the
// touchscreen shows them, the wait between steps, and a name set in bold within a line.
import type { ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { useT } from '../i18n/translate';
import type { StringId } from '../i18n/strings';

/** A tick in a round patch of the accent: a step that went through. */
export function Tick() {
  return (
    <div className="mark" aria-hidden="true">
      <Check strokeWidth={2.5} />
    </div>
  );
}

/** A cross in a round patch: a step that didn't. */
export function Cross() {
  return (
    <div className="mark is-problem" aria-hidden="true">
      <X strokeWidth={2.5} />
    </div>
  );
}

/** The wait for the touchscreen, which is a step behind the phone: it takes each answer every couple of seconds. */
export function Waiting() {
  const t = useT();
  return (
    <>
      <div className="spinner" aria-hidden="true" />
      <h2 className="lead" role="status">
        {t('wizard.wait')}
      </h2>
    </>
  );
}

/** Stands in for a part of a line (a name, a link) while the line is put together, and is then where that part goes. */
const MARK = '\u{E000}';

/** The line `id`, with `part` where its `{name}` argument stands: a name in bold, or a link. */
export function Line({ id, name, part }: Readonly<{ id: StringId; name: string; part: ReactNode }>) {
  const t = useT();
  const [before = '', after = ''] = t(id, { [name]: MARK }).split(MARK);
  return (
    <>
      {before}
      {part}
      {after}
    </>
  );
}
