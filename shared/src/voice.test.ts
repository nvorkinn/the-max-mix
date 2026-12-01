import { describe, expect, it } from 'vitest';
import { parseVoiceActivity, VOICE_IDLE, voiceMessage } from './voice.ts';

describe('parseVoiceActivity', () => {
  it('reads back what voiceMessage sends', () => {
    const activity = { state: 'speaking', heard: 'Turn on the kitchen lights', reply: 'Done.' } as const;
    expect(parseVoiceActivity(voiceMessage(activity))).toEqual(activity);
    expect(parseVoiceActivity(voiceMessage(VOICE_IDLE))).toEqual(VOICE_IDLE);
  });

  it('takes blank words as none', () => {
    expect(parseVoiceActivity('{"type":"voice","state":"thinking","heard":"  ","reply":7}')).toEqual({
      state: 'thinking',
      heard: null,
      reply: null
    });
  });

  it('ignores anything else', () => {
    for (const data of [
      undefined,
      'not json',
      '[]',
      'null',
      '{"type":"bridge","connected":true}',
      '{"type":"voice","state":"dancing"}'
    ]) {
      expect(parseVoiceActivity(data)).toBeNull();
    }
  });
});
