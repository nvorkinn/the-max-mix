import { Check, Tablet } from 'lucide-react';
import type { ClipRecipient } from '../../countdown/clips';
import { useT } from '../../i18n/translate';

/** The other tablets as large tiles, each tapped on and off; the ones picked are ticked. */
export default function RecipientPicker({
  tablets,
  picked,
  onChange
}: Readonly<{
  tablets: readonly ClipRecipient[];
  picked: ReadonlySet<string>;
  onChange: (picked: Set<string>) => void;
}>) {
  const t = useT();
  const toggle = (deviceId: string) => {
    const next = new Set(picked);
    if (next.has(deviceId)) next.delete(deviceId);
    else next.add(deviceId);
    onChange(next);
  };
  const all = tablets.length > 1 && tablets.every(tablet => picked.has(tablet.deviceId));
  return (
    <div className="clip-recipients">
      <ul className="clip-recipient-list">
        {tablets.map(tablet => {
          const isPicked = picked.has(tablet.deviceId);
          return (
            <li key={tablet.deviceId}>
              <button
                type="button"
                className="clip-recipient"
                aria-pressed={isPicked}
                onClick={() => toggle(tablet.deviceId)}
              >
                <span className="clip-recipient-mark" aria-hidden="true">
                  {isPicked ? <Check className="lucide" /> : <Tablet className="lucide" />}
                </span>
                <span className="clip-recipient-name">{tablet.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {tablets.length > 1 && (
        <button
          type="button"
          className="clip-action clip-everyone"
          onClick={() => onChange(all ? new Set() : new Set(tablets.map(tablet => tablet.deviceId)))}
        >
          {t(all ? 'messages.pick_none' : 'messages.pick_all')}
        </button>
      )}
    </div>
  );
}
