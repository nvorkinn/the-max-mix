import type { VoiceActivity as Activity } from '../../../shared/src/voice';

// The voice assistant on the screen, over every tab: a glow rising from the bottom edge while it
// listens and thinks (and, red, when it fails), then what it heard and its answer over the blurred screen while it says
// it. It never takes a tap: everything under it keeps working.

export default function VoiceActivity({ activity }: Readonly<{ activity: Activity }>) {
  const { state, heard, reply } = activity;
  if (state === 'idle') return null;
  if (state === 'speaking') {
    return (
      <div className="voice-reply" role="status">
        <div className="voice-orb" aria-hidden="true">
          {[0, 1, 2, 3, 4].map(bar => (
            <span key={bar} />
          ))}
        </div>
        {heard && <p className="voice-heard">{heard}</p>}
        {reply && <p className="voice-answer">{reply}</p>}
      </div>
    );
  }
  return <div className={`voice-glow voice-glow-${state}`} aria-hidden="true" />;
}
