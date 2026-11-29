import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Check, Lightbulb, LightbulbOff, Palette, Power } from 'lucide-react';
import type { Lights } from '../hooks/useLights';
import type { StringId } from '../i18n/strings';
import { useT } from '../i18n/translate';
import type { Light, LightsPhase } from '../lights/kiosk';
import { COLOUR_PRESETS, colourCss, isSameColour } from '../lights/presets';
import Modal from './Modal';

/** What to say in place of the lights while they can't be switched. */
const NOTICES: Partial<Record<LightsPhase, StringId>> = {
  'signed-out': 'lights.signed_out',
  connecting: 'lights.connecting',
  unreachable: 'lights.unreachable'
};

/** A light's colours, the Tapo app's presets, as large swatches; the light's own colour is ticked. */
function ColourDialog({
  light,
  onChange,
  onClose
}: Readonly<{ light: Light; onChange: Lights['change']; onClose: () => void }>) {
  const t = useT();
  const titleId = `light-colour-${light.id}`;
  return (
    <Modal labelledBy={titleId} onClose={onClose} className="light-colours">
      <h2 id={titleId} className="light-colours-title">
        {light.name}
      </h2>
      <ul className="light-swatches">
        {COLOUR_PRESETS.map(({ name, colour }, index) => {
          const isCurrent = light.on && isSameColour(light.colour, colour);
          return (
            <li key={name}>
              <button
                type="button"
                className="light-swatch"
                style={{ '--swatch': colourCss(colour) } as CSSProperties}
                aria-pressed={isCurrent}
                data-modal-autofocus={index === 0 || undefined}
                onClick={() => onChange(light, { colour })}
              >
                <span className="light-swatch-colour" aria-hidden="true">
                  {isCurrent && <Check className="lucide" />}
                </span>
                <span className="light-swatch-name">{t(name)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="button" onClick={onClose}>
        {t('common.close')}
      </button>
    </Modal>
  );
}

/**
 * One light: a tall column that fills as it brightens, as the screen's own brightness does in Settings, in the light's
 * own colour when it has one. A light that dims is dragged up and down anywhere on it; the button under it turns the
 * light on and off, and one beside it, for a light that takes colours, opens its colours.
 */
function LightColumn({ light, onChange }: Readonly<{ light: Light; onChange: Lights['change'] }>) {
  const t = useT();
  const [choosing, setChoosing] = useState(false);
  // A light that is on and does not say how bright (it does not dim) fills the column.
  const level = light.on ? (light.brightness ?? 100) : 0;
  const Icon = light.on ? Lightbulb : LightbulbOff;
  const labelId = `light-${light.id}`;
  // A light Home Assistant can't reach says nothing; one that dims says how bright it is.
  const onValue = light.dimmable ? `${level}%` : t('common.on');
  const stateValue = light.on ? onValue : t('common.off');
  const value = light.available ? stateValue : '–';
  const tint = light.on && light.colour ? colourCss(light.colour) : null;
  const style = { '--level': `${level}%`, ...(tint && { '--light-tint': tint }) } as CSSProperties;
  return (
    <li
      className="light"
      data-on={light.on || undefined}
      data-tinted={tint !== null || undefined}
      data-unavailable={!light.available || undefined}
    >
      <div className="light-column" style={style}>
        <span className="light-fill" aria-hidden="true" />
        <Icon className="light-icon" aria-hidden="true" />
        <output className="light-value">{value}</output>
        {light.dimmable && light.available && (
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={level}
            aria-label={t('lights.brightness', { name: light.name })}
            onChange={event => onChange(light, { brightness: Number(event.target.value) })}
            className="light-range"
          />
        )}
      </div>
      <div className="light-buttons">
        <button
          type="button"
          className="light-power"
          aria-pressed={light.on}
          aria-labelledby={labelId}
          disabled={!light.available}
          onClick={() => onChange(light, { on: !light.on })}
        >
          <Power className="lucide" aria-hidden="true" />
        </button>
        {light.colourful && (
          <button
            type="button"
            className="light-power light-colour"
            aria-label={t('lights.colour', { name: light.name })}
            aria-haspopup="dialog"
            disabled={!light.available}
            onClick={() => setChoosing(true)}
          >
            <Palette className="lucide" aria-hidden="true" />
          </button>
        )}
      </div>
      <span className="light-name" id={labelId}>
        {light.name}
      </span>
      {choosing && <ColourDialog light={light} onChange={onChange} onClose={() => setChoosing(false)} />}
    </li>
  );
}

/**
 * The Lights tab: the lights the kiosk's owner allowed, each to turn on, off, (where it dims) up and down and (where it
 * takes colours) to one of the Tapo app's colours.
 */
export default function LightsView({ status, change, signIn }: Readonly<Lights>) {
  const t = useT();
  if (!status) return null;
  const notice = NOTICES[status.state] ?? (status.lights.length === 0 ? 'lights.none' : null);
  return (
    <main className="lights-view">
      {notice ? (
        <div className="lights-notice">
          <p role="status">{t(notice)}</p>
          {status.state === 'signed-out' && (
            <button type="button" className="button" onClick={signIn}>
              {t('lights.sign_in')}
            </button>
          )}
        </div>
      ) : (
        <ul className="lights-list">
          {status.lights.map(light => (
            <LightColumn key={light.id} light={light} onChange={change} />
          ))}
        </ul>
      )}
    </main>
  );
}
