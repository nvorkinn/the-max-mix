// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { chromiumStream, dump, link, silence } from './fixtures.ts';
import {
  isEmptyPlan,
  linkedSinks,
  pairPorts,
  parseDump,
  PipeWire,
  PipeWireError,
  planRoutes,
  playersOf,
  PW_DUMP,
  PW_LINK,
  runCommand,
  SILENT_SINK,
  volumeOf,
  WPCTL
} from './pipewire.ts';
import type { Node, Port, Run } from './pipewire.ts';

const GRAPH = parseDump(dump());

function nodeAt(id: number): Node {
  const node = GRAPH.nodes.find(candidate => candidate.id === id);
  if (!node) throw new Error(`no node ${id}`);
  return node;
}

const port = (id: number, direction: Port['direction'], channel: string): Port => ({
  id,
  node: 1,
  direction,
  channel,
  isMonitor: false
});

/** Stands in for running pw-dump and pw-link: replies by program, and records every call. */
const stub = (replies: Record<string, { code: number; stderr?: string; stdout?: string }> = {}) =>
  vi.fn<Run>(([file = '']) => {
    const reply = replies[file] ?? { code: 0 };
    return Promise.resolve({ code: reply.code, stdout: reply.stdout ?? '', stderr: reply.stderr ?? '' });
  });

const byName = (names: string[]) => names.map(name => ({ name }));
const planWith = (links: unknown[], speakers: string[]) => planRoutes(parseDump(dump([], links)), byName(speakers));

/** A PipeWire client, which names its program, and a native Spotify output stream from it (as Soloist's). */
const client = (id: number, binary: string) => ({
  id,
  type: 'PipeWire:Interface:Client',
  info: { props: { 'application.name': 'Spotify', 'application.process.binary': binary } }
});
/** Another program's output stream, named after it. */
const otherStream = (id: number, name: string) => ({
  id,
  type: 'PipeWire:Interface:Node',
  info: { props: { 'node.name': name, 'media.class': 'Stream/Output/Audio', 'application.name': name } }
});

const spotifyStream = (id: number, clientId: number) => ({
  id,
  type: 'PipeWire:Interface:Node',
  info: {
    props: {
      'node.name': 'spotify',
      'media.class': 'Stream/Output/Audio',
      'application.name': 'Spotify',
      'client.id': clientId
    }
  }
});

// The voice assistant loopback's output stream (50-kiosk-voice.conf), which is always there.
const voiceLoopback = (id: number, mediaClass: string) => ({
  id,
  type: 'PipeWire:Interface:Node',
  info: {
    props: {
      'node.name': mediaClass === 'Audio/Sink' ? 'kiosk_voice' : 'kiosk_voice_out',
      'media.class': mediaClass,
      'application.name': 'Linux Voice Assistant'
    }
  }
});

describe('parseDump', () => {
  it('reads the players and the default sink', () => {
    expect(playersOf(GRAPH).map(node => node.id)).toEqual([70]);
    expect(GRAPH.defaultSink).toBe('alsa_output.hdmi');
    expect(GRAPH.links).toHaveLength(3);
  });

  it('reads a default sink given as a JSON string', () => {
    const meta = {
      id: 31,
      type: 'PipeWire:Interface:Metadata',
      props: { 'metadata.name': 'default' },
      metadata: [{ key: 'default.audio.sink', value: '{"name": "other"}' }]
    };
    expect(parseDump(dump([meta])).defaultSink).toBe('other');
  });

  it('rejects what is not a dump', () => {
    expect(() => parseDump('nope')).toThrow(PipeWireError);
    expect(() => parseDump('{}')).toThrow(PipeWireError);
  });

  it("keeps each node's description, the name Chromium shows for it", () => {
    expect(nodeAt(50).description).toBe('Kitchen');
    expect(nodeAt(40).description).toBe('Built-in Audio');
  });

  it("counts Soloist's and Chromium's output streams as players, and nobody else's", () => {
    // Chromium plays the Podcasts tab's episodes; another program's stream stays where PipeWire put it.
    const chromiumInput = {
      id: 102,
      type: 'PipeWire:Interface:Node',
      info: {
        props: { 'node.name': 'Chromium input', 'media.class': 'Stream/Input/Audio', 'application.name': 'Chromium' }
      }
    };
    const others = [otherStream(100, 'mpv'), ...chromiumStream(110), chromiumInput];
    const players = playersOf(parseDump(dump(others)));
    expect(players.map(node => node.id)).toEqual([70, 110]);
  });

  it("counts the voice assistant loopback's output as a player, and not its sink", () => {
    // Linux Voice Assistant's own mpv streams play into kiosk_voice and stay there: they are "mpv", someone else's.
    const graph = parseDump(
      dump([voiceLoopback(130, 'Stream/Output/Audio'), voiceLoopback(131, 'Audio/Sink'), otherStream(132, 'mpv')])
    );
    expect(playersOf(graph).map(node => node.id)).toEqual([70, 130]);
  });

  it("counts Soloist's stream as a player, by its client's program", () => {
    // The node comes before its client, as pw-dump may list them; a Spotify stream from another program is not a player.
    const soloist = [spotifyStream(110, 108), client(108, 'soloist')];
    const desktopApp = [spotifyStream(120, 118), client(118, 'spotify')];
    const graph = parseDump(dump([...soloist, ...desktopApp]));
    expect(playersOf(graph).map(node => node.id)).toEqual([70, 110]);
  });
});

describe('volumeOf', () => {
  it('reads the channel volumes on the cubic scale wpctl shows', () => {
    expect(nodeAt(50).volume).toBeCloseTo(0.4);
    expect(volumeOf({ params: { Props: [{ volume: 1 }, { channelVolumes: [0.001, 0.015] }] } })).toBeCloseTo(0.2);
  });

  it('is null when a node has no usable volume', () => {
    expect(nodeAt(60).volume).toBeNull();
    expect(volumeOf({ params: { Props: [{ channelVolumes: [] }, { channelVolumes: ['loud'] }] } })).toBeNull();
    expect(volumeOf({ params: { Props: 'none' } })).toBeNull();
  });
});

describe('planRoutes', () => {
  it('routes to every chosen speaker, by description, and off the local output', () => {
    const plan = planRoutes(GRAPH, byName(['Kitchen', 'Lounge']));
    expect(plan.connect).toEqual([
      [71, 51],
      [71, 61],
      [72, 52],
      [72, 62]
    ]);
    // The level meter's link (82) is not to a sink, so it stays.
    expect(plan.disconnect).toEqual([80, 81]);
  });

  it('has nothing to do once routed', () => {
    const plan = planWith([link(83, 71, 51), link(84, 72, 52)], ['Kitchen']);
    expect(isEmptyPlan(plan)).toBe(true);
  });

  it('drops a speaker that is no longer chosen', () => {
    const plan = planWith([link(83, 71, 51), link(84, 72, 52), link(85, 71, 61), link(86, 72, 62)], ['Lounge']);
    expect(plan).toEqual({ connect: [], disconnect: [83, 84] });
  });

  it('hands back to the default output with no speakers and no silent sink (an older PipeWire config)', () => {
    const plan = planWith([link(83, 71, 51), link(84, 72, 52)], []);
    expect(plan).toEqual({
      connect: [
        [71, 41],
        [72, 42]
      ],
      disconnect: [83, 84]
    });
  });

  it('sends the music to the silent sink with no speakers, off a speaker nobody chose', () => {
    // The kiosk has no speaker of its own, so the default sink is an AirPlay speaker (Kitchen here).
    const meta = {
      id: 31,
      type: 'PipeWire:Interface:Metadata',
      props: { 'metadata.name': 'default' },
      metadata: [{ key: 'default.audio.sink', value: { name: 'raop_sink.Kitchen.local.7000' } }]
    };
    const silent = [
      {
        id: 160,
        type: 'PipeWire:Interface:Node',
        info: {
          props: { 'node.name': SILENT_SINK, 'media.class': 'Audio/Sink', 'node.description': 'Kiosk (no speaker)' }
        }
      },
      {
        id: 161,
        type: 'PipeWire:Interface:Port',
        info: { direction: 'input', props: { 'node.id': 160, 'audio.channel': 'FL' } }
      },
      {
        id: 162,
        type: 'PipeWire:Interface:Port',
        info: { direction: 'input', props: { 'node.id': 160, 'audio.channel': 'FR' } }
      }
    ];
    const graph = parseDump(dump([meta, ...silent], [link(83, 71, 51), link(84, 72, 52)]));
    expect(planRoutes(graph, [])).toEqual({
      connect: [
        [71, 161],
        [72, 162]
      ],
      disconnect: [83, 84]
    });
  });

  it('leaves the music alone when no chosen speaker is on the network', () => {
    const plan = planRoutes(GRAPH, byName(['Gone']));
    expect(isEmptyPlan(plan)).toBe(true);
  });

  it('routes by id, so a second speaker with the same name is left out', () => {
    const twin = {
      id: 150,
      type: 'PipeWire:Interface:Node',
      info: {
        props: {
          'node.name': 'raop_sink.Kitchen-2.local.7000',
          'media.class': 'Audio/Sink',
          'node.description': 'Kitchen'
        }
      }
    };
    const graph = parseDump(dump([twin]));
    expect(planRoutes(graph, [{ id: 'raop_sink.Kitchen.local.7000', name: 'Kitchen' }]).connect).toEqual([
      [71, 51],
      [72, 52]
    ]);
  });

  it('falls back to the name when no sink has the id (the speaker has a new address)', () => {
    const plan = planRoutes(GRAPH, [{ id: 'raop_sink.Kitchen.10.0.0.9.7000', name: 'Kitchen' }]);
    expect(plan.connect).toEqual([
      [71, 51],
      [72, 52]
    ]);
    expect(isEmptyPlan(planRoutes(GRAPH, [{ id: 'raop_sink.Kitchen.10.0.0.9.7000' }]))).toBe(true);
  });
});

describe('planRoutes with a podcast playing', () => {
  it("sends Chromium's stream to the same chosen speakers as Soloist's", () => {
    const graph = parseDump(dump(chromiumStream(110)));
    expect(planRoutes(graph, byName(['Kitchen']))).toEqual({
      connect: [
        [71, 51],
        [72, 52],
        [111, 51],
        [112, 52]
      ],
      disconnect: [80, 81]
    });
  });

  it("moves Chromium's stream off the sink PipeWire put it on, to the Sonos rooms' sink with the speakers", () => {
    const sonos = [
      {
        id: 170,
        type: 'PipeWire:Interface:Node',
        info: { props: { 'node.name': 'kiosk_sonos', 'media.class': 'Audio/Sink' } }
      },
      {
        id: 171,
        type: 'PipeWire:Interface:Port',
        info: { direction: 'input', props: { 'node.id': 170, 'audio.channel': 'FL' } }
      },
      {
        id: 172,
        type: 'PipeWire:Interface:Port',
        info: { direction: 'input', props: { 'node.id': 170, 'audio.channel': 'FR' } }
      }
    ];
    // Chromium's stream joined the default sink (40), as a new stream does, and Soloist's already plays to the Sonos sink.
    const links = [link(83, 71, 171), link(84, 72, 172), link(85, 111, 41), link(86, 112, 42)];
    const graph = parseDump(dump([...sonos, ...chromiumStream(110)], links));
    expect(planRoutes(graph, [{ id: 'kiosk_sonos' }])).toEqual({
      connect: [
        [111, 171],
        [112, 172]
      ],
      disconnect: [85, 86]
    });
  });
});

describe('linkedSinks', () => {
  it("counts where Chromium's stream plays too", () => {
    const links = [link(83, 71, 51), link(84, 72, 52), link(85, 111, 61)];
    const graph = parseDump(dump(chromiumStream(110), links));
    expect(linkedSinks(graph)).toEqual(new Set([50, 60]));
  });

  it('lists the sinks the players play to, not other listeners', () => {
    expect(linkedSinks(GRAPH)).toEqual(new Set([40]));
    const links = [link(83, 71, 51), link(84, 72, 61), link(82, 71, 91)];
    const graph = parseDump(dump([], links));
    expect(linkedSinks(graph)).toEqual(new Set([50, 60]));
  });
});

describe('pairPorts', () => {
  const stereoIn = [port(2, 'in', 'FL'), port(3, 'in', 'FR')];
  const stereoOut = [port(4, 'out', 'FL'), port(5, 'out', 'FR')];

  it('feeds every channel from a mono output, and a mono input from every channel', () => {
    expect(pairPorts([port(1, 'out', 'MONO')], stereoIn)).toEqual([
      [1, 2],
      [1, 3]
    ]);
    expect(pairPorts(stereoOut, [port(6, 'in', 'MONO')])).toEqual([
      [4, 6],
      [5, 6]
    ]);
    expect(pairPorts([], stereoIn)).toEqual([]);
  });

  it('pairs in order when the channel names do not match', () => {
    const outputs = [port(1, 'out', 'AUX0'), port(2, 'out', 'AUX1'), port(3, 'out', 'AUX2')];
    expect(pairPorts(outputs, stereoIn)).toEqual([
      [1, 2],
      [2, 3]
    ]);
  });
});

describe('PipeWire', () => {
  it('reads the graph with pw-dump', async () => {
    const run = stub({ [PW_DUMP]: { code: 0, stdout: dump() } });
    const graph = await new PipeWire(run).graph();
    expect(playersOf(graph)).toHaveLength(1);
    expect(run).toHaveBeenCalledWith([PW_DUMP, '--no-colors']);
  });

  it('turns a failed pw-dump into an error', async () => {
    const pipewire = new PipeWire(stub({ [PW_DUMP]: { code: 1, stderr: 'no daemon' } }));
    await expect(pipewire.graph()).rejects.toThrow(PipeWireError);
  });

  it('links before unlinking', async () => {
    const run = stub();
    await expect(new PipeWire(run).apply({ connect: [[71, 51]], disconnect: [80] })).resolves.toBe(true);
    expect(run.mock.calls).toEqual([[[PW_LINK, '71', '51']], [[PW_LINK, '--disconnect', '80']]]);
  });

  it('reports failures, but a link that exists already is fine', async () => {
    silence('warn');
    const exists = stub({ [PW_LINK]: { code: 1, stderr: 'failed to link ports: File exists' } });
    await expect(new PipeWire(exists).apply({ connect: [[71, 51]], disconnect: [] })).resolves.toBe(true);
    const broken = stub({ [PW_LINK]: { code: 1, stderr: 'no such port' } });
    await expect(new PipeWire(broken).apply({ connect: [[71, 51]], disconnect: [80] })).resolves.toBe(false);
    expect(console.warn).toHaveBeenCalledTimes(2);
  });
});

describe('PipeWire.setVolume', () => {
  it('sets a node’s volume with wpctl, kept between 0 and 1', async () => {
    const run = stub();
    const pipewire = new PipeWire(run);
    await pipewire.setVolume(50, 0.456);
    await pipewire.setVolume(50, 3);
    expect(run.mock.calls).toEqual([[[WPCTL, 'set-volume', '50', '0.46']], [[WPCTL, 'set-volume', '50', '1.00']]]);
  });

  it('turns a failed wpctl into an error', async () => {
    const pipewire = new PipeWire(stub({ [WPCTL]: { code: 1, stderr: 'Object not found' } }));
    await expect(pipewire.setVolume(50, 0.5)).rejects.toThrow(/Object not found/);
  });
});

describe('runCommand', () => {
  it('returns the output of a program', async () => {
    await expect(runCommand(['/bin/echo', 'hi'])).resolves.toEqual({ code: 0, stdout: 'hi\n', stderr: '' });
  });

  it('returns the exit status of a failing program', async () => {
    await expect(runCommand(['/bin/false'])).resolves.toMatchObject({ code: 1 });
  });

  it('returns 127 for a program that does not exist', async () => {
    await expect(runCommand(['/nonexistent/program'])).resolves.toMatchObject({ code: 127 });
  });
});
