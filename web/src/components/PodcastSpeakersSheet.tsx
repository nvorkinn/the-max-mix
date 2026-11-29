import type { SpeakerSelection } from '../speakers/useSpeakerSelection';
import { useT } from '../i18n/translate';
import Modal from './Modal';
import SpeakersView from './SpeakersView';

/**
 * The speaker choice, opened from the Podcasts player: the Spotify tab's Speakers view in a sheet, with Save while a
 * changed choice waits and Close (or Cancel, which drops it) otherwise. The episodes play where the music would.
 */
export default function PodcastSpeakersSheet({
  selection,
  onKiosk,
  browserDeviceId,
  onClose
}: Readonly<{
  selection: SpeakerSelection;
  onKiosk: boolean;
  browserDeviceId: string | null;
  onClose: () => void;
}>) {
  const t = useT();
  const close = () => {
    selection.cancel();
    onClose();
  };
  const save = async () => {
    if (await selection.save()) onClose();
  };
  return (
    <Modal
      labelledBy="podcast-speakers-title"
      onClose={close}
      className="app-modal-panel podcast-speakers border rounded-3xl p-6 shadow-2xl text-left select-none"
    >
      <div className="modal-header">
        <h3 id="podcast-speakers-title" className="text-lg font-bold">
          {t('panel.speakers')}
        </h3>
      </div>
      <SpeakersView selection={selection} onKiosk={onKiosk} browserDeviceId={browserDeviceId} />
      <div className="podcast-speakers-actions">
        <button type="button" className="button button-secondary" disabled={selection.saving} onClick={close}>
          {t(selection.dirty ? 'common.cancel' : 'common.close')}
        </button>
        {selection.dirty && (
          <button type="button" className="button" disabled={selection.saving} onClick={() => void save()}>
            {t(selection.saving ? 'common.saving' : 'common.save')}
          </button>
        )}
      </div>
    </Modal>
  );
}
