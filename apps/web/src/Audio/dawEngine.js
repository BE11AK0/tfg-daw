// src/Audio/dawEngine.js

const NOTE_SEMITONES = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};

export function noteNameToFreq(noteName = "C4") {
  if (typeof noteName === "number" && Number.isFinite(noteName)) {
    return 440 * Math.pow(2, (noteName - 69) / 12);
  }
  const match = String(noteName)
    .trim()
    .match(/^([A-Ga-g][#b]?)(-?\d+)$/);
  if (!match) return 261.63;
  const pitchClass = match[1].charAt(0).toUpperCase() + match[1].slice(1);
  const octave = parseInt(match[2], 10);
  const semitone = NOTE_SEMITONES[pitchClass] ?? 0;
  const midi = (octave + 1) * 12 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function semitoneToFreq(semitone = 0, baseMidi = 60) {
  const midi = baseMidi + Number(semitone || 0);
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function velocityToGain(velocity = 85) {
  const clamped = Math.max(1, Math.min(100, Number(velocity) || 85));
  return Math.pow(clamped / 100, 1.4);
}

class BellAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sampleBuffers = new Map();
    this.activeNodes = [];
    this.analysersRef = {};
  }

  getAnalysersRef() {
    return this.analysersRef;
  }

  ensureContext() {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMasterVolume(value = 0.85) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(
      Math.max(0, Math.min(1.5, Number(value))),
      ctx.currentTime,
      0.015
    );
  }

  async loadSample(key, urlOrArrayBuffer) {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    let arrayBuffer = urlOrArrayBuffer;
    if (typeof urlOrArrayBuffer === "string") {
      const res = await fetch(urlOrArrayBuffer);
      arrayBuffer = await res.arrayBuffer();
    }
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    this.sampleBuffers.set(key, decoded);
    return decoded;
  }

  previewSemitone(semitone = 0, durationSec = 0.25, gainLevel = 0.25) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const freq = semitoneToFreq(semitone, 60);
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(12000, freq * 3.5), now);

    const dur = Math.max(0.04, Number(durationSec) || 0.25);
    const peak = Math.max(0.001, Math.min(0.8, Number(gainLevel) || 0.25));

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + dur + 0.02);
    this.activeNodes.push(osc);
  }

  playSynthNote(
    noteOrFreq = "C4",
    {
      durationSec = 0.35,
      velocity = 85,
      waveform = "triangle",
      trackGain = 0.8,
      pan = 0,
      time = null,
      destination = null,
    } = {}
  ) {
    const ctx = this.ensureContext();
    const out = destination || this.masterGain;
    if (!ctx || !out) return;

    const startTime = time ?? ctx.currentTime;
    const freq =
      typeof noteOrFreq === "number" && noteOrFreq < 20
        ? noteNameToFreq("C4")
        : typeof noteOrFreq === "number"
        ? noteOrFreq
        : noteNameToFreq(noteOrFreq);

    const velGain = velocityToGain(velocity);
    const peakGain = Math.max(
      0.001,
      velGain * Math.max(0, Math.min(1.2, trackGain)) * 0.35
    );

    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

    osc.type = waveform;
    osc.frequency.setValueAtTime(freq, startTime);

    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(freq * 0.5, startTime);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.22;

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(
      Math.min(14000, freq * (2.5 + velGain * 4.5)),
      startTime
    );
    filter.Q.value = 1.6;

    const dur = Math.max(0.04, Number(durationSec) || 0.35);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.65, startTime + dur * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(filter);
    subOsc.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);

    if (panner) {
      panner.pan.setValueAtTime(
        Math.max(-1, Math.min(1, Number(pan) || 0)),
        startTime
      );
      env.connect(panner);
      panner.connect(out);
    } else {
      env.connect(out);
    }

    osc.start(startTime);
    subOsc.start(startTime);
    osc.stop(startTime + dur + 0.02);
    subOsc.stop(startTime + dur + 0.02);
    this.activeNodes.push(osc, subOsc);
  }

  playDrumPad(
    padIndex = 0,
    { velocity = 90, trackGain = 0.85, time = null, destination = null } = {}
  ) {
    const ctx = this.ensureContext();
    const out = destination || this.masterGain;
    if (!ctx || !out) return;

    const startTime = time ?? ctx.currentTime;
    const sample = this.sampleBuffers.get(`pad-${padIndex}`);
    const level = velocityToGain(velocity) * Math.max(0, Math.min(1.2, trackGain));

    if (sample) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = sample;
      gain.gain.value = level;
      src.connect(gain);
      gain.connect(out);
      src.start(startTime);
      this.activeNodes.push(src);
      return;
    }

    if (padIndex % 4 === 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, startTime);
      osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.14);
      gain.gain.setValueAtTime(Math.max(0.001, 0.7 * level), startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(startTime);
      osc.stop(startTime + 0.24);
      this.activeNodes.push(osc);
    } else if (padIndex % 4 === 1) {
      const bufferSize = Math.floor(ctx.sampleRate * 0.14);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1850;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.001, 0.45 * level), startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.14);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      noise.start(startTime);
      noise.stop(startTime + 0.15);
      this.activeNodes.push(noise);
    } else {
      const bufferSize = Math.floor(ctx.sampleRate * 0.05);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 6500;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.001, 0.25 * level), startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.05);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      noise.start(startTime);
      noise.stop(startTime + 0.06);
      this.activeNodes.push(noise);
    }
  }

  playMetronomeClick({ accent = false, time = null } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const startTime = time ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 1240 : 860, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.22 : 0.13, startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045);

    osc.connect(gain);
    gain.connect(this.masterGain || ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + 0.05);
    this.activeNodes.push(osc);
  }

  playClickSound(ctxInput) {
    const ctx = ctxInput || this.ensureContext();
    if (!ctx) return;
    this.playMetronomeClick({ accent: false, time: ctx.currentTime });
  }

  stopAll() {
    this.activeNodes.forEach((node) => {
      try {
        if (typeof node.stop === "function") node.stop();
        if (typeof node.disconnect === "function") node.disconnect();
      } catch (e) {}
    });
    this.activeNodes = [];
  }

  _createReverbImpulse(ctx, duration = 1.6, decay = 2.4) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  _buildTrackChain(ctx, track, destinationNode, bpm = 120) {
    const baseVol = typeof track.volume === "number" ? track.volume : 0.8;
    const gainNode = ctx.createGain();
    gainNode.gain.value = baseVol;

    // Instant Sidechain: ducking rítmico por beat según track.sidechain (0..1)
    const sidechainAmount = Math.max(0, Math.min(1, Number(track.sidechain) || 0));
    if (sidechainAmount > 0) {
      const beatSec = 60 / Math.max(40, Math.min(240, Number(bpm) || 120));
      const now = ctx.currentTime;
      const duckDepth = sidechainAmount * 0.75;
      for (let step = 0; step < 64; step++) {
        const t = now + step * beatSec;
        gainNode.gain.setValueAtTime(
          Math.max(0.02, baseVol * (1 - duckDepth)),
          t
        );
        gainNode.gain.exponentialRampToValueAtTime(
          Math.max(0.05, baseVol),
          t + Math.min(0.28, beatSec * 0.65)
        );
      }
    }

    const panNode = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panNode) {
      panNode.pan.value = Math.max(-1, Math.min(1, Number(track.pan) || 0));
    }

    const eqLow = ctx.createBiquadFilter();
    eqLow.type = "lowshelf";
    eqLow.frequency.value = 120;
    eqLow.gain.value = Number(track.eqLow) || 0;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = "peaking";
    eqMid.frequency.value = 1100;
    eqMid.Q.value = 1.0;
    eqMid.gain.value = Number(track.eqMid) || 0;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = "highshelf";
    eqHigh.frequency.value = 6500;
    eqHigh.gain.value = Number(track.eqHigh) || 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    this.analysersRef[track.id] = analyser;

    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(gainNode);

    const postEqTarget = panNode || gainNode;
    if (panNode) {
      gainNode.connect(panNode);
    }

    postEqTarget.connect(analyser);
    analyser.connect(destinationNode);

    // Envío de Delay
    const delaySec = Math.max(0, Number(track.delayTime) || 0);
    if (delaySec > 0) {
      const delayNode = ctx.createDelay(2.0);
      delayNode.delayTime.value = delaySec;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.35;
      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.42;

      postEqTarget.connect(delayNode);
      delayNode.connect(feedback);
      feedback.connect(delayNode);
      delayNode.connect(wetGain);
      wetGain.connect(destinationNode);
    }

    // Envío de Reverb
    const reverbSend = Math.max(0, Math.min(1, Number(track.reverbSend) || 0));
    if (reverbSend > 0) {
      const convolver = ctx.createConvolver();
      convolver.buffer = this._createReverbImpulse(ctx, 1.6, 2.4);
      const revGain = ctx.createGain();
      revGain.gain.value = reverbSend * 0.55;

      postEqTarget.connect(convolver);
      convolver.connect(revGain);
      revGain.connect(destinationNode);
    }

    return { input: eqLow };
  }

  schedulePlayback({ ctx, tracks = [], startPx = 0, zoom = 50, bpm = 120 }) {
    this.stopAll();
    const activeCtx = ctx || this.ensureContext();
    if (!activeCtx || !this.masterGain) return;

    const pxPerSec = zoom * (bpm / 60);
    const now = activeCtx.currentTime;
    const anySolo = tracks.some((t) => t.solo);

    tracks.forEach((track) => {
      if (track.muted) return;
      if (anySolo && !track.solo) return;

      const { input } = this._buildTrackChain(activeCtx, track, this.masterGain, bpm);
      const isDrumTrack =
        track.id === 1 || String(track.name || "").toLowerCase().includes("drum");

      (track.clips || []).forEach((clip) => {
        const clipStartPx = clip.start || 0;
        const clipEndPx = clipStartPx + (clip.width || 0);
        if (clipEndPx <= startPx) return;

        if (clip.audioBuffer) {
          const src = activeCtx.createBufferSource();
          src.buffer = clip.audioBuffer;
          src.connect(input);

          if (clipStartPx >= startPx) {
            const delaySec = (clipStartPx - startPx) / pxPerSec;
            const maxDurSec = Math.max(0.05, (clip.width || 0) / pxPerSec);
            src.start(now + delaySec, 0, maxDurSec);
          } else {
            const offsetSec = (startPx - clipStartPx) / pxPerSec;
            const remainingSec = (clipEndPx - startPx) / pxPerSec;
            if (offsetSec < clip.audioBuffer.duration && remainingSec > 0) {
              src.start(now, offsetSec, remainingSec);
            }
          }
          this.activeNodes.push(src);
        }

        (clip.notes || []).forEach((note) => {
          const noteAbsStartPx = clipStartPx + (note.start || 0);
          const noteDurPx = Math.max(4, note.duration || zoom * 0.5);
          if (noteAbsStartPx + noteDurPx <= startPx) return;

          const delaySec = Math.max(0, (noteAbsStartPx - startPx) / pxPerSec);
          const durSec = noteDurPx / pxPerSec;
          const vel = note.velocity ?? 85;

          if (isDrumTrack) {
            this.playDrumPad(note.pad ?? note.padIndex ?? note.semitone ?? 0, {
              velocity: vel,
              trackGain: 1,
              time: now + delaySec,
              destination: input,
            });
          } else {
            const freqOrPitch =
              typeof note.semitone === "number"
                ? semitoneToFreq(note.semitone, 60)
                : note.pitch || note.note || "C4";
            this.playSynthNote(freqOrPitch, {
              durationSec: durSec,
              velocity: vel,
              waveform: track.waveform || "triangle",
              trackGain: 1,
              pan: 0,
              time: now + delaySec,
              destination: input,
            });
          }
        });
      });
    });
  }

  async renderMixToWavBlob(tracks = [], zoom = 50, bpm = 120) {
    const pxPerSec = zoom * (bpm / 60);
    let maxEndPx = zoom * 16;

    tracks.forEach((t) => {
      (t.clips || []).forEach((c) => {
        const end = (c.start || 0) + (c.width || 0);
        if (end > maxEndPx) maxEndPx = end;
      });
    });

    const totalSec = Math.max(2, maxEndPx / pxPerSec + 0.5);
    const sampleRate = 44100;
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const offline = new OfflineCtx(2, Math.ceil(totalSec * sampleRate), sampleRate);

    const anySolo = tracks.some((t) => t.solo);

    tracks.forEach((track) => {
      if (track.muted) return;
      if (anySolo && !track.solo) return;

      const { input } = this._buildTrackChain(offline, track, offline.destination, bpm);
      const isDrumTrack =
        track.id === 1 || String(track.name || "").toLowerCase().includes("drum");

      (track.clips || []).forEach((clip) => {
        const clipStartPx = clip.start || 0;

        if (clip.audioBuffer) {
          const src = offline.createBufferSource();
          src.buffer = clip.audioBuffer;
          src.connect(input);
          src.start(clipStartPx / pxPerSec, 0, Math.max(0.05, (clip.width || 0) / pxPerSec));
        }

        (clip.notes || []).forEach((note) => {
          const startSec = (clipStartPx + (note.start || 0)) / pxPerSec;
          const durSec = Math.max(4, note.duration || zoom * 0.5) / pxPerSec;
          const vel = note.velocity ?? 85;
          const velGain = velocityToGain(vel);

          if (isDrumTrack) {
            const osc = offline.createOscillator();
            const env = offline.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(140, startSec);
            osc.frequency.exponentialRampToValueAtTime(42, startSec + 0.14);
            env.gain.setValueAtTime(0.001, startSec);
            env.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.7 * velGain), startSec + 0.01);
            env.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.22);
            osc.connect(env);
            env.connect(input);
            osc.start(startSec);
            osc.stop(startSec + 0.24);
          } else {
            const freq =
              typeof note.semitone === "number"
                ? semitoneToFreq(note.semitone, 60)
                : noteNameToFreq(note.pitch || note.note || "C4");
            const osc = offline.createOscillator();
            const env = offline.createGain();
            osc.type = track.waveform || "triangle";
            osc.frequency.setValueAtTime(freq, startSec);
            env.gain.setValueAtTime(0.0001, startSec);
            env.gain.linearRampToValueAtTime(Math.max(0.001, 0.34 * velGain), startSec + 0.012);
            env.gain.exponentialRampToValueAtTime(0.0001, startSec + durSec);
            osc.connect(env);
            env.connect(input);
            osc.start(startSec);
            osc.stop(startSec + durSec + 0.02);
          }
        });
      });
    });

    const rendered = await offline.startRendering();
    return audioBufferToWavBlob(rendered);
  }
}

function audioBufferToWavBlob(buffer) {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;

  const samples = [];
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const s = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      samples.push(s < 0 ? s * 0x8000 : s * 0x7fff);
    }
  }

  const dataByteLength = samples.length * 2;
  const headerByteLength = 44;
  const totalByteLength = headerByteLength + dataByteLength;
  const view = new DataView(new ArrayBuffer(totalByteLength));

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitDepth / 8), true);
  view.setUint16(32, numChannels * (bitDepth / 8), true);
  view.setUint16(34, bitDepth, true);
  writeString(36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(offset, samples[i], true);
    offset += 2;
  }

  return new Blob([view], { type: "audio/wav" });
}

export const dawEngine = new BellAudioEngine();
export default dawEngine;