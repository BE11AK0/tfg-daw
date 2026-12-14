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

// Mapeo directo entre los semitonos que envía DrumRack (0, 2, 4, 5, 7, 9, 11, 12) y los 8 instrumentos
const SEMITONE_TO_DRUM_ID = {
  0: 0,  // Kick
  2: 1,  // Snare
  4: 2,  // Hi-Hat Cerrado
  5: 3,  // Hi-Hat Abierto
  7: 4,  // Clap
  9: 5,  // Rim
  11: 6, // Tom Low
  12: 7, // Crash / FX
};

function resolveDrumPadId(rawValue = 0) {
  const num = Number(rawValue) || 0;
  if (num in SEMITONE_TO_DRUM_ID) {
    return SEMITONE_TO_DRUM_ID[num];
  }
  return ((Math.round(num) % 8) + 8) % 8;
}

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
    this.activeNodes = new Set();
    this.activeChains = [];
    this.analysersRef = {};
    this.noiseBufferCache = new WeakMap();
    this.reverbBufferCache = new WeakMap();
  }

  setPadSampleBuffer(padId, audioBuffer) {
    const safePadId = Math.max(0, Math.min(7, Math.round(Number(padId) || 0)));
    if (audioBuffer) {
      this.sampleBuffers.set(`pad-${safePadId}`, audioBuffer);
    } else {
      this.sampleBuffers.delete(`pad-${safePadId}`);
    }
  }

  _trackNode(node) {
    if (!node) return;
    this.activeNodes.add(node);
    if ('onended' in node) {
      node.onended = () => {
        this.activeNodes.delete(node);
        try {
          node.disconnect();
        } catch {
          // Node may already be disconnected
        }
      };
    }
  }

  _isDrumTrack(track) {
    if (track?.type === 'drums') return true;
    if (track?.type === 'synth' || track?.type === 'audio') return false;
    return track?.id === 1 || String(track?.name || '').toLowerCase().includes('drum');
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
    }
    if (!this.masterGain) {
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _getNoiseBuffer(ctx, durationSec = 1.0) {
    if (this.noiseBufferCache.has(ctx)) {
      return this.noiseBufferCache.get(ctx);
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      channel[i] = Math.random() * 2 - 1;
    }
    this.noiseBufferCache.set(ctx, buffer);
    return buffer;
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

  _renderWarmKeyVoice(
    ctx,
    out,
    {
      freq = 261.63,
      startTime = 0,
      durationSec = 0.35,
      peakGain = 0.25,
      velNorm = 0.85,
      pan = 0,
      registerNodes = false,
    }
  ) {
    const dur = Math.max(0.05, Number(durationSec) || 0.35);
    const releaseSec = 0.14;

    // Parcial 1: fundamental cálida (sine)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = "sine";
    bodyOsc.frequency.setValueAtTime(freq, startTime);

    // Parcial 2: timbre armónico tipo piano eléctrico con ligera desafinación orgánica
    const tineOsc = ctx.createOscillator();
    tineOsc.type = "triangle";
    tineOsc.frequency.setValueAtTime(freq * 2, startTime);
    tineOsc.detune.setValueAtTime(4, startTime);

    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime(0.18 + velNorm * 0.16, startTime);
    tineGain.gain.exponentialRampToValueAtTime(0.02, startTime + Math.min(0.28, dur * 0.7));

    // Filtro paso bajo dinámico: abre en el ataque y cierra suavemente para quitar brillo metálico
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    const openCutoff = Math.min(5200, Math.max(650, freq * (2.6 + velNorm * 3.4)));
    const sustainCutoff = Math.min(2400, Math.max(380, freq * 1.9));
    filter.frequency.setValueAtTime(openCutoff, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      sustainCutoff,
      startTime + Math.min(0.24, dur * 0.65)
    );
    filter.Q.setValueAtTime(0.9, startTime);

    // Envolvente ADSR suave sin clics
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), startTime + 0.014);
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.0008, peakGain * 0.62),
      startTime + dur * 0.55
    );
    env.gain.setValueAtTime(Math.max(0.0008, peakGain * 0.55), startTime + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dur + releaseSec);

    bodyOsc.connect(filter);
    tineOsc.connect(tineGain);
    tineGain.connect(filter);
    filter.connect(env);

    if (pan !== 0 && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, Number(pan) || 0)), startTime);
      env.connect(panner);
      panner.connect(out);
    } else {
      env.connect(out);
    }

    const stopAt = startTime + dur + releaseSec + 0.02;
    bodyOsc.start(startTime);
    tineOsc.start(startTime);
    bodyOsc.stop(stopAt);
    tineOsc.stop(stopAt);

    if (registerNodes) {
      this._trackNode(bodyOsc);
      this._trackNode(tineOsc);
    }
  }

  _renderDrumVoice(
    ctx,
    out,
    { padId = 0, startTime = 0, level = 0.85, registerNodes = false }
  ) {
    const noiseBuf = this._getNoiseBuffer(ctx, 1.0);
    const pushNode = (node) => {
      if (registerNodes) this._trackNode(node);
    };

    // 0: Kick cálido con pegada y sub grave limpio
    if (padId === 0) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(132, startTime);
      osc.frequency.exponentialRampToValueAtTime(46, startTime + 0.14);

      lp.type = "lowpass";
      lp.frequency.setValueAtTime(320, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(Math.max(0.001, 0.92 * level), startTime + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.28);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      osc.start(startTime);
      osc.stop(startTime + 0.3);
      pushNode(osc);
      return;
    }

    // 1: Snare con cuerpo medio + bordón de ruido filtrado
    if (padId === 1) {
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = "triangle";
      bodyOsc.frequency.setValueAtTime(185, startTime);
      bodyOsc.frequency.exponentialRampToValueAtTime(92, startTime + 0.09);

      bodyGain.gain.setValueAtTime(Math.max(0.001, 0.45 * level), startTime);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.12);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(out);
      bodyOsc.start(startTime);
      bodyOsc.stop(startTime + 0.13);
      pushNode(bodyOsc);

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1750, startTime);
      bp.Q.setValueAtTime(0.85, startTime);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(Math.max(0.001, 0.55 * level), startTime);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.18);

      noise.connect(bp);
      bp.connect(noiseGain);
      noiseGain.connect(out);
      noise.start(startTime);
      noise.stop(startTime + 0.19);
      pushNode(noise);
      return;
    }

    // 2: Hi-Hat Cerrado (corto, seco y apretado)
    if (padId === 2) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(7600, startTime);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(12500, startTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.001, 0.34 * level), startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.055);

      noise.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      noise.start(startTime);
      noise.stop(startTime + 0.065);
      pushNode(noise);
      return;
    }

    // 3: Hi-Hat Abierto (cola larga y aireada, bien distinta al cerrado)
    if (padId === 3) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(5600, startTime);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(11200, startTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.001, 0.36 * level), startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.29);

      noise.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      noise.start(startTime);
      noise.stop(startTime + 0.31);
      pushNode(noise);
      return;
    }

    // 4: Clap con doble ráfaga orgánica
    if (padId === 4) {
      [0, 0.014].forEach((offset, idx) => {
        const noise = ctx.createBufferSource();
        noise.buffer = noiseBuf;

        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1400, startTime + offset);
        bp.Q.setValueAtTime(1.1, startTime + offset);

        const gain = ctx.createGain();
        const peak = idx === 0 ? 0.35 : 0.52;
        gain.gain.setValueAtTime(Math.max(0.001, peak * level), startTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + offset + 0.16);

        noise.connect(bp);
        bp.connect(gain);
        gain.connect(out);
        noise.start(startTime + offset);
        noise.stop(startTime + offset + 0.17);
        pushNode(noise);
      });
      return;
    }

    // 5: Rimshot orgánico
    if (padId === 5) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(420, startTime);
      osc.frequency.exponentialRampToValueAtTime(190, startTime + 0.05);

      gain.gain.setValueAtTime(Math.max(0.001, 0.44 * level), startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.065);

      osc.connect(gain);
      gain.connect(out);
      osc.start(startTime);
      osc.stop(startTime + 0.075);
      pushNode(osc);
      return;
    }

    // 6: Tom Low grave y redondo
    if (padId === 6) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(110, startTime);
      osc.frequency.exponentialRampToValueAtTime(58, startTime + 0.2);

      lp.type = "lowpass";
      lp.frequency.setValueAtTime(380, startTime);

      gain.gain.setValueAtTime(Math.max(0.001, 0.76 * level), startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.24);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      osc.start(startTime);
      osc.stop(startTime + 0.25);
      pushNode(osc);
      return;
    }

    // 7: Crash / FX suave
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;

    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(3800, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, 0.26 * level), startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.45);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(out);
    noise.start(startTime);
    noise.stop(startTime + 0.47);
    pushNode(noise);
  }

  previewSemitone(semitone = 0, durationSec = 0.28, gainLevel = 0.28) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const freq = semitoneToFreq(semitone, 60);
    const peak = Math.max(0.01, Math.min(0.75, (Number(gainLevel) || 0.28) * 0.65));

    this._renderWarmKeyVoice(ctx, this.masterGain, {
      freq,
      startTime: ctx.currentTime,
      durationSec: Math.max(0.08, Number(durationSec) || 0.28),
      peakGain: peak,
      velNorm: Math.min(1, peak / 0.5),
      pan: 0,
      registerNodes: true,
    });
  }

  playSynthNote(
    noteOrFreq = "C4",
    {
      durationSec = 0.35,
      velocity = 85,
      trackGain = 0.8,
      pan = 0,
      time = null,
      destination = null,
    } = {}
  ) {
    const ctx = destination?.context || this.ensureContext();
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
      velGain * Math.max(0, Math.min(1.2, trackGain)) * 0.42
    );

    this._renderWarmKeyVoice(ctx, out, {
      freq,
      startTime,
      durationSec,
      peakGain,
      velNorm: velGain,
      pan,
      registerNodes: true,
    });
  }

  playDrumPad(
    padIndex = 0,
    {
      velocity = 90,
      trackGain = 0.85,
      time = null,
      destination = null,
      useDirectPadId = false,
    } = {}
  ) {
    const ctx = destination?.context || this.ensureContext();
    const out = destination || this.masterGain;
    if (!ctx || !out) return;

    const resolvedPadId = useDirectPadId
      ? Math.max(0, Math.min(7, Math.round(Number(padIndex) || 0)))
      : resolveDrumPadId(padIndex);
    const startTime = time ?? ctx.currentTime;
    const sample = this.sampleBuffers.get(`pad-${resolvedPadId}`);
    const level = velocityToGain(velocity) * Math.max(0, Math.min(1.2, trackGain));

    if (sample) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = sample;
      gain.gain.value = level;
      src.connect(gain);
      gain.connect(out);
      src.start(startTime);
      this._trackNode(src);
      return;
    }

    this._renderDrumVoice(ctx, out, {
      padId: resolvedPadId,
      startTime,
      level,
      registerNodes: true,
    });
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
    this._trackNode(osc);
  }

  playClickSound(ctxInput) {
    const ctx = ctxInput || this.ensureContext();
    if (!ctx) return;
    this.playMetronomeClick({ accent: false, time: ctx.currentTime });
  }

  stopAll() {
    this.activeNodes.forEach((node) => {
      try {
        node.onended = null;
        if (typeof node.stop === "function") node.stop();
        if (typeof node.disconnect === "function") node.disconnect();
      } catch {
        // Ignore nodes already stopped or disconnected
      }
    });
    this.activeNodes.clear();

    this.activeChains.forEach((chainNodes) => {
      chainNodes.forEach((node) => {
        try {
          if (typeof node.disconnect === "function") node.disconnect();
        } catch {
          // Ignore already disconnected chain nodes
        }
      });
    });
    this.activeChains = [];
  }

  _createReverbImpulse(ctx, duration = 1.6, decay = 2.4) {
    if (this.reverbBufferCache.has(ctx)) {
      return this.reverbBufferCache.get(ctx);
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    this.reverbBufferCache.set(ctx, impulse);
    return impulse;
  }

  _buildTrackChain(
    ctx,
    track,
    destinationNode,
    bpm = 120,
    { totalDurationSec = 120, startOffsetSec = 0, trackChainForCleanup = false } = {}
  ) {
    const chainNodes = [];
    const baseVol = typeof track.volume === "number" ? track.volume : 0.8;
    const gainNode = ctx.createGain();
    gainNode.gain.value = baseVol;
    chainNodes.push(gainNode);

    // Instant Sidechain: ducking rítmico por beat según track.sidechain (0..1)
    const sidechainAmount = Math.max(0, Math.min(1, Number(track.sidechain) || 0));
    if (sidechainAmount > 0 && baseVol > 0.0001) {
      const beatSec = 60 / Math.max(40, Math.min(240, Number(bpm) || 120));
      const now = ctx.currentTime;
      const duckDepth = sidechainAmount * 0.75;
      const phaseOffset = ((startOffsetSec % beatSec) + beatSec) % beatSec;
      const firstBeatDelay = phaseOffset < 0.001 ? 0 : beatSec - phaseOffset;
      const totalSteps = Math.max(16, Math.ceil((totalDurationSec + beatSec) / beatSec));

      for (let step = 0; step < totalSteps; step++) {
        const t = now + firstBeatDelay + step * beatSec;
        gainNode.gain.setValueAtTime(
          Math.max(0.001, baseVol * (1 - duckDepth)),
          t
        );
        gainNode.gain.exponentialRampToValueAtTime(
          Math.max(0.001, baseVol),
          t + Math.min(0.28, beatSec * 0.65)
        );
      }
    }

    const panNode = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panNode) {
      panNode.pan.value = Math.max(-1, Math.min(1, Number(track.pan) || 0));
      chainNodes.push(panNode);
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
    if (trackChainForCleanup) {
      this.analysersRef[track.id] = analyser;
    }

    chainNodes.push(eqLow, eqMid, eqHigh, analyser);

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
      chainNodes.push(delayNode, feedback, wetGain);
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
      chainNodes.push(convolver, revGain);
    }

    if (trackChainForCleanup) {
      this.activeChains.push(chainNodes);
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
    const maxEndPx = tracks.reduce(
      (maxT, t) =>
        Math.max(
          maxT,
          (t.clips || []).reduce(
            (maxC, c) => Math.max(maxC, (c.start || 0) + (c.width || 0)),
            0
          )
        ),
      zoom * 32
    );
    const remainingSec = Math.max(10, (maxEndPx - startPx) / pxPerSec + 4);
    const startOffsetSec = startPx / pxPerSec;

    tracks.forEach((track) => {
      if (track.muted) return;
      if (anySolo && !track.solo) return;

      const { input } = this._buildTrackChain(activeCtx, track, this.masterGain, bpm, {
        totalDurationSec: remainingSec,
        startOffsetSec,
        trackChainForCleanup: true,
      });
      const isDrumTrack = this._isDrumTrack(track);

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
            const remainingClipSec = (clipEndPx - startPx) / pxPerSec;
            if (offsetSec < clip.audioBuffer.duration && remainingClipSec > 0) {
              src.start(now, offsetSec, remainingClipSec);
            }
          }
          this._trackNode(src);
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

      const { input } = this._buildTrackChain(offline, track, offline.destination, bpm, {
        totalDurationSec: totalSec,
        startOffsetSec: 0,
        trackChainForCleanup: false,
      });
      const isDrumTrack = this._isDrumTrack(track);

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
            const resolvedPadId = resolveDrumPadId(
              note.pad ?? note.padIndex ?? note.semitone ?? 0
            );
            const sample = this.sampleBuffers.get(`pad-${resolvedPadId}`);
            if (sample) {
              const src = offline.createBufferSource();
              const gain = offline.createGain();
              src.buffer = sample;
              gain.gain.value = velGain;
              src.connect(gain);
              gain.connect(input);
              src.start(startSec);
            } else {
              this._renderDrumVoice(offline, input, {
                padId: resolvedPadId,
                startTime: startSec,
                level: velGain,
                registerNodes: false,
              });
            }
          } else {
            const freq =
              typeof note.semitone === "number"
                ? semitoneToFreq(note.semitone, 60)
                : noteNameToFreq(note.pitch || note.note || "C4");
            this._renderWarmKeyVoice(offline, input, {
              freq,
              startTime: startSec,
              durationSec: durSec,
              peakGain: Math.max(0.001, 0.42 * velGain),
              velNorm: velGain,
              pan: 0,
              registerNodes: false,
            });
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