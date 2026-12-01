// src/Audio/midiExporter.js

function writeVarLen(value) {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  while ((v >>= 7) > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
  }
  return bytes;
}

function writeUint32BE(num) {
  return [
    (num >>> 24) & 0xff,
    (num >>> 16) & 0xff,
    (num >>> 8) & 0xff,
    num & 0xff,
  ];
}

function writeUint16BE(num) {
  return [(num >>> 8) & 0xff, num & 0xff];
}

export function buildMidiBlobFromNotes({
  notes = [],
  bpm = 120,
  zoom = 50,
  trackName = "BellAudio MIDI",
  baseMidi = 60,
  ticksPerBeat = 480,
}) {
  const safeBpm = Math.max(20, Math.min(300, Number(bpm) || 120));
  const safeZoom = Math.max(10, Number(zoom) || 50);
  const tempoMicros = Math.round(60_000_000 / safeBpm);

  const events = [
    {
      tick: 0,
      order: 0,
      bytes: [
        0xff,
        0x51,
        0x03,
        (tempoMicros >>> 16) & 0xff,
        (tempoMicros >>> 8) & 0xff,
        tempoMicros & 0xff,
      ],
    },
  ];

  const nameBytes = Array.from(String(trackName || "Track")).map(
    (c) => c.charCodeAt(0) & 0x7f
  );
  events.push({
    tick: 0,
    order: 1,
    bytes: [0xff, 0x03, ...writeVarLen(nameBytes.length), ...nameBytes],
  });

  notes.forEach((note) => {
    const startBeats = Math.max(0, Number(note.start || 0) / safeZoom);
    const durBeats = Math.max(
      0.0625,
      Number(note.duration || safeZoom * 0.25) / safeZoom
    );

    const startTick = Math.round(startBeats * ticksPerBeat);
    const endTick = Math.max(
      startTick + 1,
      Math.round((startBeats + durBeats) * ticksPerBeat)
    );

    const rawMidi =
      typeof note.midi === "number"
        ? note.midi
        : baseMidi + Number(note.semitone ?? 0);
    const midiNote = Math.max(0, Math.min(127, Math.round(rawMidi)));
    const velByte = Math.max(
      1,
      Math.min(127, Math.round(((Number(note.velocity ?? 85) || 85) / 100) * 127))
    );

    events.push({
      tick: startTick,
      order: 3,
      bytes: [0x90, midiNote, velByte],
    });
    events.push({
      tick: endTick,
      order: 2,
      bytes: [0x80, midiNote, 0x00],
    });
  });

  const lastTick = events.reduce((m, ev) => Math.max(m, ev.tick), 0);
  events.push({
    tick: lastTick,
    order: 4,
    bytes: [0xff, 0x2f, 0x00],
  });

  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const trackData = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    trackData.push(...writeVarLen(delta), ...ev.bytes);
  }

  const headerChunk = [
    0x4d, 0x54, 0x68, 0x64,
    ...writeUint32BE(6),
    ...writeUint16BE(0),
    ...writeUint16BE(1),
    ...writeUint16BE(ticksPerBeat),
  ];

  const trackChunk = [
    0x4d, 0x54, 0x72, 0x6b,
    ...writeUint32BE(trackData.length),
    ...trackData,
  ];

  return new Blob([new Uint8Array([...headerChunk, ...trackChunk])], {
    type: "audio/midi",
  });
}

export function downloadMidiFile({
  notes = [],
  bpm = 120,
  zoom = 50,
  filename = "patron-bell-audio.mid",
  trackName = "BellAudio MIDI",
}) {
  const blob = buildMidiBlobFromNotes({ notes, bpm, zoom, trackName });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".mid") ? filename : `${filename}.mid`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}