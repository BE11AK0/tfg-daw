function semitoneToFrequency(semitone) {
  const midi = 60 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createTrackFxChain(ctx, track, destinationNode, analysersMap) {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;

  if (analysersMap && track?.id !== undefined) {
    analysersMap[track.id] = analyser;
  }

  const lowFilter = ctx.createBiquadFilter();
  lowFilter.type = 'lowshelf';
  lowFilter.frequency.value = 180;
  lowFilter.gain.value = typeof track?.eqLow === 'number' ? track.eqLow : 0;

  const midFilter = ctx.createBiquadFilter();
  midFilter.type = 'peaking';
  midFilter.frequency.value = 1000;
  midFilter.Q.value = 1.0;
  midFilter.gain.value = typeof track?.eqMid === 'number' ? track.eqMid : 0;

  const highFilter = ctx.createBiquadFilter();
  highFilter.type = 'highshelf';
  highFilter.frequency.value = 4200;
  highFilter.gain.value = typeof track?.eqHigh === 'number' ? track.eqHigh : 0;

  const panner = ctx.createStereoPanner
    ? ctx.createStereoPanner()
    : null;
  if (panner) {
    panner.pan.value = typeof track?.pan === 'number' ? Math.max(-1, Math.min(1, track.pan)) : 0;
  }

  const trackGain = ctx.createGain();
  const vol = typeof track?.volume === 'number' ? track.volume : 0.75;
  trackGain.gain.value = Math.max(0, Math.min(1.5, vol));

  const delayTime = typeof track?.delayTime === 'number' ? Math.max(0, Math.min(0.8, track.delayTime)) : 0;
  const delayNode = ctx.createDelay(1.0);
  delayNode.delayTime.value = delayTime > 0 ? delayTime : 0.001;

  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = delayTime > 0 ? 0.32 : 0;

  const delayWet = ctx.createGain();
  delayWet.gain.value = delayTime > 0 ? 0.35 : 0;

  lowFilter.connect(midFilter);
  midFilter.connect(highFilter);

  if (panner) {
    highFilter.connect(panner);
    panner.connect(trackGain);
  } else {
    highFilter.connect(trackGain);
  }

  trackGain.connect(analyser);
  analyser.connect(destinationNode);

  if (delayTime > 0) {
    trackGain.connect(delayNode);
    delayNode.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayNode.connect(delayWet);
    delayWet.connect(analyser);
  }

  return { input: lowFilter, trackGain, analyser };
}

function isTrackAudible(track, allTracks) {
  if (!track || track.muted) return false;
  const anySolo = Array.isArray(allTracks) && allTracks.some((t) => Boolean(t.solo));
  if (anySolo) return Boolean(track.solo);
  return true;
}

class DawAudioEngine {
  constructor() {
    this.ctx = null;
    this.analysers = {};
    this.activeNodes = [];
    this.activeTimers = [];
  }

  ensureContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getAnalysersRef() {
    return this.analysers;
  }

  playClickSound(ctx = this.ensureContext()) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.035);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.05);
  }

  previewSemitone(semitone, durationSec = 0.25) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(semitoneToFrequency(semitone), now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + Math.max(0.06, durationSec));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + Math.max(0.07, durationSec + 0.02));
  }

  previewDrumPad(padId) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (padId === 'kick' || padId === 'sub') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const startFreq = padId === 'kick' ? 140 : 85;
      const endFreq = padId === 'kick' ? 42 : 34;
      const dur = padId === 'kick' ? 0.22 : 0.35;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur * 0.8);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
      return;
    }

    if (padId === 'snare' || padId === 'clap' || padId === 'perc') {
      const bufferSize = Math.floor(ctx.sampleRate * 0.16);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = padId === 'clap' ? 'bandpass' : 'highpass';
      filter.frequency.value = padId === 'perc' ? 1800 : 950;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      whiteNoise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      whiteNoise.start(now);
      whiteNoise.stop(now + 0.16);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = padId === 'tom' ? 'triangle' : 'square';
    const freq = padId === 'tom' ? 115 : padId === 'openhat' ? 5400 : 7500;
    const dur = padId === 'tom' ? 0.18 : padId === 'openhat' ? 0.24 : 0.06;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playSynthNote(ctx, semitone, durationSec, track = {}, analyser = null, destination = null, when = null) {
    if (!ctx) return;
    const startAt = typeof when === 'number' ? when : ctx.currentTime;
    const dur = Math.max(0.05, durationSec || 0.25);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';

    const baseFreq = semitoneToFrequency(semitone);
    osc1.frequency.setValueAtTime(baseFreq, startAt);
    osc2.frequency.setValueAtTime(baseFreq * 1.003, startAt);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, startAt);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0008, startAt);
    env.gain.linearRampToValueAtTime(0.16, startAt + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0008, startAt + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);

    if (destination) {
      env.connect(destination);
    } else if (analyser) {
      env.connect(analyser);
      analyser.connect(ctx.destination);
    } else {
      env.connect(ctx.destination);
    }

    osc1.start(startAt);
    osc2.start(startAt);
    osc1.stop(startAt + dur + 0.03);
    osc2.stop(startAt + dur + 0.03);

    this.activeNodes.push(osc1, osc2);
  }

  stopAll() {
    this.activeTimers.forEach((timerId) => clearTimeout(timerId));
    this.activeTimers = [];

    this.activeNodes.forEach((node) => {
      try {
        if (typeof node.stop === 'function') node.stop();
      } catch (e) {}
      try {
        if (typeof node.disconnect === 'function') node.disconnect();
      } catch (e) {}
    });
    this.activeNodes = [];
  }

  schedulePlayback({ ctx, tracks = [], startPx = 0, zoom = 50, bpm = 120, isPlayingRef }) {
    this.stopAll();
    if (!ctx) return;

    const pxPerSec = Math.max(1, zoom * (bpm / 60));
    const now = ctx.currentTime;

    tracks.forEach((track) => {
      if (!isTrackAudible(track, tracks)) return;

      const fx = createTrackFxChain(ctx, track, ctx.destination, this.analysers);
      const clips = Array.isArray(track.clips) ? track.clips : [];

      clips.forEach((clip) => {
        const clipStartPx = clip.start || 0;
        const clipWidthPx = clip.width || zoom * 4;
        const clipEndPx = clipStartPx + clipWidthPx;

        if (clipEndPx <= startPx) return;

        const clipDelaySec = Math.max(0, (clipStartPx - startPx) / pxPerSec);
        const clipOffsetPx = Math.max(0, startPx - clipStartPx);
        const clipOffsetSec = clipOffsetPx / pxPerSec;
        const playableDurationSec = Math.max(0.05, (clipEndPx - Math.max(startPx, clipStartPx)) / pxPerSec);

        if (clip.audioBuffer) {
          const source = ctx.createBufferSource();
          source.buffer = clip.audioBuffer;
          source.connect(fx.input);

          const safeOffset = Math.min(clipOffsetSec, Math.max(0, clip.audioBuffer.duration - 0.02));
          const safeDur = Math.min(playableDurationSec, Math.max(0.02, clip.audioBuffer.duration - safeOffset));

          source.start(now + clipDelaySec, safeOffset, safeDur);
          this.activeNodes.push(source);
        }

        const notes = Array.isArray(clip.notes) ? clip.notes : [];
        notes.forEach((note) => {
          const noteStartPx = clipStartPx + (note.start || 0);
          const noteDurPx = note.duration || zoom * 0.5;
          const noteEndPx = noteStartPx + noteDurPx;

          if (noteEndPx <= startPx || noteEndPx > clipEndPx) return;

          const noteDelaySec = Math.max(0, (noteStartPx - startPx) / pxPerSec);
          const noteDurSec = Math.max(0.05, noteDurPx / pxPerSec);

          const timerId = setTimeout(() => {
            if (isPlayingRef && !isPlayingRef.current) return;
            this.playSynthNote(
              ctx,
              note.semitone ?? 0,
              noteDurSec,
              track,
              fx.analyser,
              fx.input,
              ctx.currentTime
            );
          }, noteDelaySec * 1000);

          this.activeTimers.push(timerId);
        });
      });
    });
  }

  async renderMixToWavBlob(tracks = [], zoom = 50, bpm = 120) {
    const pxPerSec = Math.max(1, zoom * (bpm / 60));
    let maxEndPx = zoom * 8;

    tracks.forEach((t) => {
      (t.clips || []).forEach((c) => {
        const end = (c.start || 0) + (c.width || 0);
        if (end > maxEndPx) maxEndPx = end;
      });
    });

    const totalDurationSec = Math.max(2, Math.min(120, maxEndPx / pxPerSec + 1));
    const sampleRate = 44100;
    const length = Math.ceil(totalDurationSec * sampleRate);

    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const offlineCtx = new OfflineCtx(2, length, sampleRate);

    tracks.forEach((track) => {
      if (!isTrackAudible(track, tracks)) return;

      const fx = createTrackFxChain(offlineCtx, track, offlineCtx.destination, null);
      const clips = Array.isArray(track.clips) ? track.clips : [];

      clips.forEach((clip) => {
        const clipStartPx = clip.start || 0;
        const clipWidthPx = clip.width || zoom * 4;
        const clipStartSec = clipStartPx / pxPerSec;
        const clipDurSec = clipWidthPx / pxPerSec;

        if (clip.audioBuffer) {
          const importedBuf = offlineCtx.createBuffer(
            clip.audioBuffer.numberOfChannels,
            clip.audioBuffer.length,
            clip.audioBuffer.sampleRate
          );
          for (let ch = 0; ch < clip.audioBuffer.numberOfChannels; ch++) {
            importedBuf.copyToChannel(clip.audioBuffer.getChannelData(ch), ch);
          }

          const src = offlineCtx.createBufferSource();
          src.buffer = importedBuf;
          src.connect(fx.input);
          src.start(clipStartSec, 0, Math.min(clipDurSec, importedBuf.duration));
        }

        const notes = Array.isArray(clip.notes) ? clip.notes : [];
        notes.forEach((note) => {
          const noteStartSec = clipStartSec + ((note.start || 0) / pxPerSec);
          const noteDurSec = Math.max(0.05, (note.duration || zoom * 0.5) / pxPerSec);
          this.playSynthNote(
            offlineCtx,
            note.semitone ?? 0,
            noteDurSec,
            track,
            null,
            fx.input,
            noteStartSec
          );
        });
      });
    });

    const renderedBuffer = await offlineCtx.startRendering();
    return audioBufferToWavBlob(renderedBuffer);
  }
}

function audioBufferToWavBlob(buffer) {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM 16-bit
  const bitDepth = 16;

  const channelData = [];
  for (let i = 0; i < numChannels; i++) {
    channelData.push(buffer.getChannelData(i));
  }

  const numSamples = buffer.length;
  const blockAlign = (numChannels * bitDepth) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const totalSize = 44 + dataSize;

  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channelData[ch][i] || 0));
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, intSample, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export const dawEngine = new DawAudioEngine();