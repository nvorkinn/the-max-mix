import { useId, useRef, useState } from 'react';
import type { NoticeBoard, TouchscreenConfig } from 'countdown-api';
import { useOnScreenKeyboard } from '../../hooks/useOnScreenKeyboard';
import { useT } from '../../i18n/translate';
import Modal from '../Modal';
import CountryFlag from './CountryFlag';

// Norway's postcodes are four digits; the US's ZIP codes five (ZIP+4 adds a dash and four more); the UK's are an
// outward code of letters and digits, then a digit and two letters.
const NO_POSTCODE = /^\d{4}$/;
const US_ZIP = /^(\d{5})(?:-?\d{4})?$/;
const GB_POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?) ?(\d[A-Z]{2})$/;

// The US's own time zones (a US kiosk's, set from its ZIP code); the rest of the Americas has postcodes of its own.
const US_CITY_ZONES =
  'New_York Detroit Chicago Menominee Denver Boise Phoenix Los_Angeles Anchorage Juneau Sitka Metlakatla Yakutat Nome Adak';
const US_TIME_ZONES = new Set([...US_CITY_ZONES.split(' ').map(city => `America/${city}`), 'Pacific/Honolulu']);
// And those of states with several, such as America/Indiana/Indianapolis.
const US_STATE_ZONES = ['America/Indiana/', 'America/Kentucky/', 'America/North_Dakota/'];

const isUsTimeZone = (zone: string) =>
  US_TIME_ZONES.has(zone) || US_STATE_ZONES.some(prefix => zone.startsWith(prefix));

/**
 * What the kiosk calls a postcode: a ZIP code in the US, which the notice board's country says, or, with no notice
 * board, the kiosk's time zone (the server sets it from the ZIP code or postcode it was given).
 */
export function postcodeLabel(
  config: Pick<TouchscreenConfig, 'notice_board' | 'timezone'>
): 'general.postcode' | 'general.zip_code' {
  const isInUs = config.notice_board.country
    ? config.notice_board.country === 'US'
    : isUsTimeZone(config.timezone ?? '');
  return isInUs ? 'general.zip_code' : 'general.postcode';
}

/**
 * The notice board for a postcode as typed: its country told by its form, a UK one spaced as usual and a ZIP+4 cut to
 * its five-digit ZIP code, with no address. Null when it is neither a UK, a Norwegian nor a US one.
 */
export function noticeBoardFor(typed: string): NoticeBoard | null {
  const postcode = typed.trim().toUpperCase().replaceAll(/\s+/g, ' ');
  if (NO_POSTCODE.test(postcode)) return { postcode, country: 'NO', address: null };
  const zip = US_ZIP.exec(postcode);
  if (zip?.[1]) return { postcode: zip[1], country: 'US', address: null };
  const uk = GB_POSTCODE.exec(postcode);
  return uk ? { postcode: `${uk[1]} ${uk[2]}`, country: 'GB', address: null } : null;
}

/**
 * The board to save for `wanted` (null turns it off): the household's address (for its bins, set elsewhere) is kept
 * while the postcode stays the same, as an address is always in its board's postcode.
 */
export function savedBoard(board: NoticeBoard, wanted: NoticeBoard | null): NoticeBoard {
  if (!wanted) return { postcode: null, country: null, address: null };
  const sameBoard = wanted.postcode === board.postcode && wanted.country === board.country;
  return sameBoard ? { ...wanted, address: board.address ?? null } : wanted;
}

/** The notice board's postcode and its country, or null when it is off. Its country shows as a flag beside it. */
export function noticeBoardPlace(
  board: NoticeBoard
): { postcode: string; country: NonNullable<NoticeBoard['country']> } | null {
  return board.postcode && board.country ? { postcode: board.postcode, country: board.country } : null;
}

/**
 * Asks for the notice board's postcode, a UK, a Norwegian or a US one (a ZIP code), which tells its country; an empty
 * postcode turns the local notices off.
 */
export default function NoticeBoardDialog({
  board,
  label,
  onSave,
  onClose
}: Readonly<{
  board: NoticeBoard;
  /** What the field is called where the kiosk is (postcodeLabel). */
  label: ReturnType<typeof postcodeLabel>;
  onSave: (board: NoticeBoard) => void;
  onClose: () => void;
}>) {
  const t = useT();
  const titleId = useId();
  const hintId = useId();
  const fieldRef = useRef<HTMLInputElement>(null);
  const [postcode, setPostcode] = useState(board.postcode ?? '');
  useOnScreenKeyboard(fieldRef, { hasNumberRow: true, isUppercase: true });
  const off = postcode.trim() === '';
  const wanted = off ? null : noticeBoardFor(postcode);

  return (
    <Modal
      labelledBy={titleId}
      onClose={onClose}
      className="app-modal-panel search-dialog border rounded-3xl p-6 shadow-2xl text-left select-none"
    >
      <div className="modal-header">
        <h3 id={titleId} className="text-lg font-semibold">
          {t(label)}
        </h3>
      </div>
      <div className="postcode-field">
        {wanted?.country && <CountryFlag country={wanted.country} className="postcode-field-flag" />}
        <input
          ref={fieldRef}
          type="text"
          value={postcode}
          onChange={event => setPostcode(event.target.value)}
          aria-label={t(label)}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!off && wanted === null}
          aria-describedby={hintId}
          className="music-search w-full min-h-12 px-4 rounded-xl border text-sm"
        />
      </div>
      <p id={hintId} className="text-muted py-2">
        {t(off || wanted ? 'general.postcode_hint' : 'general.postcode_wrong')}
      </p>
      <div className="search-dialog-actions">
        <button type="button" onClick={onClose} className="button button-secondary">
          {t('common.cancel')}
        </button>
        <button
          type="button"
          disabled={!off && wanted === null}
          onClick={() => onSave(savedBoard(board, wanted))}
          className="button search-dialog-confirm"
        >
          {t('common.save')}
        </button>
      </div>
    </Modal>
  );
}
// cspell:ignore Metlakatla Yakutat Adak
