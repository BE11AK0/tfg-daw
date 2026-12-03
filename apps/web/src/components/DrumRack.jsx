import React, { useState, useEffect, useCallback, useRef } from 'react';
import './DrumRack.css';

const DEFAULT_PADS = [
  { id: 0, key: 'Q', label: 'Kick', semitone: 0 },
  { id: 1, key: 'W', label: 'Snare', semitone: 2 },
  { id: 2, key: 'E', label: 'Hi-Hat C', semitone: 4 },
  { id: 3, key: 'R', label: 'Hi-Hat O', semitone: 5 },
  { id: 4, key: 'A', label: 'Clap', semitone: 7 },
  { id: 5, key: 'S', label: 'Rim', semitone: 9 },
  { id: 6, key: 'D', label: 'Tom Low', semitone: 11 },
  { id: 7, key: 'F', label: 'Crash / FX', semitone: 12 },
];

const STEPS_COUNT = 16; // 1 compás de 4 beats en semicorcheas (0.25 beats por paso)

const GROOVE_PRESETS = {
  boomBap: {
    name: 'Boom Bap Clásico',
    steps: [
      { padId: 0, beat: 0 },
      { padId: 2, beat: 0 },
      { padId: 2, beat: 0.5 },
      { padId: 1, beat: 1 },
      { padId: 2, beat: 1 },
      { padId: 2, beat: 1.5 },
      { padId: 0, beat: 2 },
      { padId: 2, beat: 2 },
      { padId: 0, beat: 2.5 },
      { padId: 2, beat: 2.5 },
      { padId: 1, beat: 3 },
      { padId: 2, beat: 3 },
      { padId: 2, beat: 3.5 },
    ],
  },
  trap: {
    name: 'Trap 808 Groove',
    steps: [
      { padId: 0, beat: 0 },
      { padId: 2, beat: 0 },
      { padId: 2, beat: 0.5 },
      { padId: 2, beat: 1 },
      { padId: 2, beat: 1.25 },
      { padId: 2, beat: 1.5 },
      { padId: 1, beat: 2 },
      { padId: 4, beat: 2 },
      { padId: 2, beat: 2 },
      { padId: 2, beat: 2.5 },
      { padId: 0, beat: 2.75 },
      { padId: 2, beat: 3 },
      { padId: 2, beat: 3.5 },
    ],
  },
  house: {
    name: 'Four on the Floor',
    steps: [
      { padId: 0, beat: 0 },
      { padId: 3, beat: 0.5 },
      { padId: 0, beat: 1 },
      { padId: 1, beat: 1 },
      { padId: 3, beat: 1.5 },
      { padId: 0, beat: 2 },
      { padId: 3, beat: 2.5 },
      { padId: 0, beat: 3 },
      { padId: 1, beat: 3 },
      { padId: 3, beat: 3.5 },
    ],
  },
};

function createEmptyMatrix() {
  const matrix = {};
  DEFAULT_PADS.forEach((pad) => {
    matrix[pad.id] = Array(STEPS_COUNT).fill(false);
  });
  return matrix;
}

function presetToMatrix(presetKey) {
  const matrix = createEmptyMatrix();
  const preset = GROOVE_PRESETS[presetKey] || GROOVE_PRESETS.boomBap;
  const stepBeats = 4 / STEPS_COUNT; // 0.25 beats
  preset.steps.forEach(({ padId, beat }) => {
    const idx = Math.max(0, Math.min(STEPS_COUNT - 1, Math.round(beat / stepBeats)));
    if (matrix[padId]) {
      matrix[padId][idx] = true;
    }
  });
  return matrix;
}

function createNoiseBuffer(ctx, durationSec = 0.5) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    channel[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export const DrumRack = ({
  audioFiles = [],
  getAudioContext,
  bpm = 120,
  zoom = 50,
  onSendDrumPattern,
}) => {
  const [padSamples, setPadSamples] = useState({});
  const [activePads, setActivePads] = useState({});
  const [selectedPreset, setSelectedPreset] = useState('boomBap');
  const [targetBar, setTargetBar] = useState(0);

  // 'pads' | 'sequencer'
  const [viewMode, setViewMode] = useState('sequencer');
  const [selectedSeqPadId, setSelectedSeqPadId] = useState(0);
  const [stepMatrix, setStepMatrix] = useState(() => presetToMatrix('boomBap'));

  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isRecordingSeq, setIsRecordingSeq] = useState(false);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);

  const decodedBuffersRef = useRef({});
  const noiseBufferRef = useRef(null);
  const stepMatrixRef = useRef(stepMatrix);
  stepMatrixRef.current = stepMatrix;

  const currentStepIdxRef = useRef(currentStepIdx);
  currentStepIdxRef.current = currentStepIdx;

  const isRecordingSeqRef = useRef(isRecordingSeq);
  isRecordingSeqRef.current = isRecordingSeq;

  const triggerSynthDrum = useCallback((ctx, padId) => {
    const now = ctx.currentTime;

    if (!noiseBufferRef.current) {
      noiseBufferRef.current = createNoiseBuffer(ctx, 1.0);
    }

    // 0: Kick cálido con cuerpo y ataque limpio
    if (padId === 0) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(132, now);
      osc.frequency.exponentialRampToValueAtTime(46, now + 0.14);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.92, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.3);
      return;
    }

    // 1: Snare con cuerpo medio + ruido filtrado
    if (padId === 1) {
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(185, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(92, now + 0.09);

      bodyGain.gain.setValueAtTime(0.45, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(ctx.destination);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.13);

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBufferRef.current;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1750, now);
      bp.Q.setValueAtTime(0.85, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.55, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      noise.connect(bp);
      bp.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.19);
      return;
    }

    // 2: Hi-Hat Cerrado (corto, seco y nítido)
    if (padId === 2) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBufferRef.current;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(7600, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(12500, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

      noise.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.065);
      return;
    }

    // 3: Hi-Hat Abierto (cola más larga y con aire, claramente distinto al cerrado)
    if (padId === 3) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBufferRef.current;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(5600, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(11200, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.34, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);

      noise.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.31);
      return;
    }

    // 4: Clap con doble ráfaga suave y filtro banda
    if (padId === 4) {
      [0, 0.014].forEach((offset, idx) => {
        const noise = ctx.createBufferSource();
        noise.buffer = noiseBufferRef.current;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1400, now + offset);
        bp.Q.setValueAtTime(1.1, now + offset);

        const gain = ctx.createGain();
        const peak = idx === 0 ? 0.35 : 0.5;
        gain.gain.setValueAtTime(peak, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);

        noise.connect(bp);
        bp.connect(gain);
        gain.connect(ctx.destination);
        noise.start(now + offset);
        noise.stop(now + offset + 0.17);
      });
      return;
    }

    // 5: Rimshot orgánico
    if (padId === 5) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.05);

      gain.gain.setValueAtTime(0.42, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
      return;
    }

    // 6: Tom Low grave y redondo
    if (padId === 6) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.2);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(380, now);

      gain.gain.setValueAtTime(0.75, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
      return;
    }

    // 7: Crash / FX suave
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBufferRef.current;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3800, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.47);
  }, []);

  const playPadSoundOnly = useCallback(
    async (pad) => {
      setActivePads((prev) => ({ ...prev, [pad.id]: true }));
      setTimeout(() => {
        setActivePads((prev) => ({ ...prev, [pad.id]: false }));
      }, 130);

      if (!getAudioContext) return;
      const ctx = getAudioContext();
      if (!ctx) return;

      const assignedFile = padSamples[pad.id];
      if (assignedFile) {
        try {
          let buffer = decodedBuffersRef.current[assignedFile.name];
          if (!buffer) {
            const file = await assignedFile.getFile();
            const arr = await file.arrayBuffer();
            buffer = await ctx.decodeAudioData(arr);
            decodedBuffersRef.current[assignedFile.name] = buffer;
          }
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);
          src.start(0);
          return;
        } catch (err) {
          // Fallback al sinte cálido si falla la lectura del sample
        }
      }

      triggerSynthDrum(ctx, pad.id);
    },
    [getAudioContext, padSamples, triggerSynthDrum]
  );

  const triggerPad = useCallback(
    async (pad, options = {}) => {
      const { recordIfArmed = true } = options;
      await playPadSoundOnly(pad);

      if (recordIfArmed && isRecordingSeqRef.current) {
        const stepToWrite = currentStepIdxRef.current;
        setStepMatrix((prev) => ({
          ...prev,
          [pad.id]: prev[pad.id].map((val, idx) => (idx === stepToWrite ? true : val)),
        }));
      }
    },
    [playPadSoundOnly]
  );

  // Bucle de preescucha de los 16 pasos
  useEffect(() => {
    if (!isPreviewing) return;

    const safeBpm = Math.max(40, Math.min(240, Number(bpm) || 120));
    const stepBeats = 4 / STEPS_COUNT; // 0.25 beats por paso
    const stepMs = (60 / safeBpm) * stepBeats * 1000;

    let idx = currentStepIdxRef.current;

    const runStep = () => {
      setCurrentStepIdx(idx);
      const matrix = stepMatrixRef.current;

      DEFAULT_PADS.forEach((pad) => {
        if (matrix[pad.id]?.[idx]) {
          playPadSoundOnly(pad);
        }
      });

      idx = (idx + 1) % STEPS_COUNT;
    };

    runStep();
    const timer = setInterval(runStep, stepMs);
    return () => clearInterval(timer);
  }, [isPreviewing, bpm, playPadSoundOnly]);

  const handleTogglePreview = () => {
    if (getAudioContext) {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume();
      }
    }
    setIsPreviewing((prev) => {
      const next = !prev;
      if (!next) {
        setIsRecordingSeq(false);
        setCurrentStepIdx(0);
      }
      return next;
    });
  };

  const handleToggleRecordSeq = () => {
    if (getAudioContext) {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume();
      }
    }
    setIsRecordingSeq((prev) => {
      const next = !prev;
      if (next && !isPreviewing) {
        setIsPreviewing(true);
      }
      return next;
    });
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;

      const pressed = e.key.toUpperCase();
      const matchedPad = DEFAULT_PADS.find((p) => p.key === pressed);
      if (matchedPad) {
        e.preventDefault();
        triggerPad(matchedPad, { recordIfArmed: true });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerPad]);

  const handlePresetChange = (nextKey) => {
    setSelectedPreset(nextKey);
    setStepMatrix(presetToMatrix(nextKey));
  };

  const handleToggleStep = (padId, stepIdx) => {
    const willActivate = !stepMatrix[padId]?.[stepIdx];
    setStepMatrix((prev) => ({
      ...prev,
      [padId]: prev[padId].map((val, idx) => (idx === stepIdx ? willActivate : val)),
    }));
    if (willActivate) {
      const pad = DEFAULT_PADS.find((p) => p.id === padId);
      if (pad) playPadSoundOnly(pad);
    }
  };

  const handleClearSteps = () => {
    setStepMatrix(createEmptyMatrix());
  };

  const handleAssignFileToPad = (padId, fileIndexStr) => {
    if (fileIndexStr === '') {
      setPadSamples((prev) => {
        const next = { ...prev };
        delete next[padId];
        return next;
      });
      return;
    }
    const idx = Number(fileIndexStr);
    const fileHandle = audioFiles[idx];
    if (fileHandle) {
      setPadSamples((prev) => ({ ...prev, [padId]: fileHandle }));
    }
  };

  const handleSendToTimeline = () => {
    if (!onSendDrumPattern) return;
    const preset = GROOVE_PRESETS[selectedPreset] || GROOVE_PRESETS.boomBap;
    const barOffsetPx = Math.max(0, Number(targetBar) || 0) * 4 * zoom;
    const stepBeats = 4 / STEPS_COUNT;

    const notes = [];
    DEFAULT_PADS.forEach((pad) => {
      const row = stepMatrix[pad.id] || [];
      row.forEach((active, stepIdx) => {
        if (!active) return;
        notes.push({
          id: `drum-${Date.now()}-${pad.id}-${stepIdx}`,
          semitone: pad.semitone,
          start: stepIdx * stepBeats * zoom,
          duration: Math.max(10, zoom * stepBeats * 0.9),
          velocity: 92,
        });
      });
    });

    onSendDrumPattern({
      name: `Drum: ${preset.name}`,
      start: barOffsetPx,
      width: zoom * 4,
      notes,
    });
  };

  return (
    <div
      className="drum-rack-wrapper"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
        padding: '6px 10px',
        gap: '6px',
      }}
    >
      <div
        className="drum-rack-header"
        style={{ marginBottom: 0, flexShrink: 0, flexWrap: 'wrap', gap: '6px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <h4>DRUM RACK · 8 PADS (Q W E R / A S D F)</h4>

          <div
            style={{
              display: 'inline-flex',
              borderRadius: '5px',
              overflow: 'hidden',
              border: '1px solid var(--border-active)',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('sequencer')}
              style={{
                padding: '3px 9px',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
                border: 'none',
                background:
                  viewMode === 'sequencer' ? 'var(--accent-primary)' : 'var(--bg-card)',
                color: viewMode === 'sequencer' ? '#ffffff' : 'var(--text-main)',
              }}
            >
              Secuenciador
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pads')}
              style={{
                padding: '3px 9px',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
                border: 'none',
                background: viewMode === 'pads' ? 'var(--accent-primary)' : 'var(--bg-card)',
                color: viewMode === 'pads' ? '#ffffff' : 'var(--text-main)',
              }}
            >
              Pads
            </button>
          </div>
        </div>

        <div className="drum-rack-controls" style={{ flexWrap: 'wrap', gap: '6px' }}>
          <button
            type="button"
            onClick={handleTogglePreview}
            style={{
              background: isPreviewing ? 'var(--accent-primary)' : 'var(--bg-card)',
              color: isPreviewing ? '#ffffff' : 'var(--text-main)',
              border: '1px solid var(--border-active)',
              borderRadius: '4px',
              padding: '3px 9px',
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 700,
            }}
          >
            {isPreviewing ? '■ Parar Escucha' : '▶ Escuchar'}
          </button>

          <button
            type="button"
            onClick={handleToggleRecordSeq}
            style={{
              background: isRecordingSeq ? '#dc2626' : 'var(--bg-card)',
              color: isRecordingSeq ? '#ffffff' : 'var(--text-main)',
              border: isRecordingSeq
                ? '1px solid #fca5a5'
                : '1px solid var(--border-subtle)',
              borderRadius: '4px',
              padding: '3px 9px',
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 700,
            }}
          >
            {isRecordingSeq ? '● Grabando...' : '● Grabar'}
          </button>

          {viewMode === 'sequencer' && (
            <button
              type="button"
              onClick={handleClearSteps}
              style={{
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
                padding: '3px 8px',
                cursor: 'pointer',
                fontSize: '11px',
              }}
            >
              Limpiar
            </button>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px' }}>
            Patrón:
            <select
              value={selectedPreset}
              onChange={(e) => handlePresetChange(e.target.value)}
            >
              {Object.entries(GROOVE_PRESETS).map(([key, val]) => (
                <option key={key} value={key}>
                  {val.name}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px' }}>
            Compás:
            <input
              type="number"
              min={0}
              max={128}
              value={targetBar}
              onChange={(e) => setTargetBar(e.target.value)}
              style={{ width: '44px' }}
            />
          </label>

          <button
            type="button"
            className="btn-send-drum"
            onClick={handleSendToTimeline}
          >
            + Enviar a Pista 1
          </button>
        </div>
      </div>

      {viewMode === 'pads' ? (
        <div className="pads-grid" style={{ flex: 1, overflowY: 'auto' }}>
          {DEFAULT_PADS.map((pad) => {
            const assigned = padSamples[pad.id];
            return (
              <div
                key={pad.id}
                className={`drum-pad ${activePads[pad.id] ? 'active' : ''}`}
                onMouseDown={() => triggerPad(pad, { recordIfArmed: true })}
              >
                <div className="drum-pad-top">
                  <span className="pad-label">{pad.label}</span>
                  <span className="pad-key">{pad.key}</span>
                </div>

                <div className="pad-sample-name">
                  {assigned ? `🎵 ${assigned.name}` : 'Sinte Interno'}
                </div>

                {audioFiles.length > 0 && (
                  <select
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onChange={(e) => handleAssignFileToPad(pad.id, e.target.value)}
                    value={
                      assigned
                        ? String(audioFiles.findIndex((f) => f.name === assigned.name))
                        : ''
                    }
                    style={{
                      marginTop: '6px',
                      width: '100%',
                      height: '20px',
                      fontSize: '10px',
                      borderRadius: '4px',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-main)',
                    }}
                  >
                    <option value="">Sinte Interno</option>
                    {audioFiles.map((f, idx) => (
                      <option key={`${f.name}-${idx}`} value={String(idx)}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'auto',
            background: 'var(--bg-lane)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '6px',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '165px repeat(16, minmax(24px, 1fr))',
              position: 'sticky',
              top: 0,
              zIndex: 4,
              background: 'var(--bg-bar)',
              borderBottom: '1px solid var(--border-subtle)',
              fontSize: '10px',
              fontWeight: 700,
              color: 'var(--text-dim)',
            }}
          >
            <div
              style={{
                padding: '3px 8px',
                borderRight: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span>DRUM / SAMPLE</span>
              <span style={{ color: 'var(--accent-light)' }}>{bpm} BPM</span>
            </div>
            {Array.from({ length: STEPS_COUNT }).map((_, sIdx) => {
              const isBeatHead = sIdx % 4 === 0;
              const isCurrent = isPreviewing && currentStepIdx === sIdx;
              return (
                <div
                  key={sIdx}
                  style={{
                    textAlign: 'center',
                    padding: '3px 0',
                    borderRight:
                      (sIdx + 1) % 4 === 0
                        ? '1px solid var(--border-active)'
                        : '1px solid var(--border-subtle)',
                    background: isCurrent
                      ? 'var(--accent-primary)'
                      : isBeatHead
                      ? 'var(--bg-card)'
                      : 'transparent',
                    color: isCurrent
                      ? '#ffffff'
                      : isBeatHead
                      ? 'var(--accent-light)'
                      : 'var(--text-dim)',
                  }}
                >
                  {sIdx + 1}
                </div>
              );
            })}
          </div>

          {DEFAULT_PADS.map((pad) => {
            const assigned = padSamples[pad.id];
            const isPadFlash = Boolean(activePads[pad.id]);
            const rowSteps = stepMatrix[pad.id] || [];

            return (
              <div
                key={pad.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '165px repeat(16, minmax(24px, 1fr))',
                  minHeight: '26px',
                  borderBottom: '1px solid var(--border-subtle)',
                  alignItems: 'stretch',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '4px',
                    padding: '2px 6px',
                    background: isPadFlash ? 'var(--accent-primary)' : 'var(--bg-card)',
                    color: isPadFlash ? '#ffffff' : 'var(--text-main)',
                    borderRight: '1px solid var(--border-subtle)',
                    fontSize: '10px',
                  }}
                >
                  <button
                    type="button"
                    onMouseDown={() => triggerPad(pad, { recordIfArmed: true })}
                    title={`Tocar ${pad.label} (Tecla ${pad.key})`}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '4px',
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      cursor: 'pointer',
                      padding: 0,
                      fontWeight: 700,
                      fontSize: '10px',
                      textAlign: 'left',
                    }}
                  >
                    <span
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {pad.label}
                    </span>
                    <span
                      style={{
                        padding: '1px 4px',
                        borderRadius: '3px',
                        background: 'var(--bg-input)',
                        color: 'var(--accent-light)',
                        fontSize: '9px',
                        flexShrink: 0,
                      }}
                    >
                      {pad.key}
                    </span>
                  </button>

                  {audioFiles.length > 0 && (
                    <select
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => handleAssignFileToPad(pad.id, e.target.value)}
                      value={
                        assigned
                          ? String(audioFiles.findIndex((f) => f.name === assigned.name))
                          : ''
                      }
                      title={assigned ? assigned.name : 'Sinte Interno'}
                      style={{
                        width: '54px',
                        height: '18px',
                        fontSize: '9px',
                        borderRadius: '3px',
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-input)',
                        color: 'var(--text-main)',
                        flexShrink: 0,
                      }}
                    >
                      <option value="">Synth</option>
                      {audioFiles.map((f, idx) => (
                        <option key={`${f.name}-${idx}`} value={String(idx)}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {rowSteps.map((active, stepIdx) => {
                  const isBeatGroup = Math.floor(stepIdx / 4) % 2 === 1;
                  const isPlayCol = isPreviewing && currentStepIdx === stepIdx;

                  return (
                    <button
                      key={stepIdx}
                      type="button"
                      onClick={() => handleToggleStep(pad.id, stepIdx)}
                      title={`${pad.label} · Paso ${stepIdx + 1}`}
                      style={{
                        padding: '3px',
                        border: 'none',
                        borderRight:
                          (stepIdx + 1) % 4 === 0
                            ? '1px solid var(--border-active)'
                            : '1px solid var(--grid-line)',
                        background: isPlayCol
                          ? 'var(--active-tint)'
                          : isBeatGroup
                          ? 'rgba(255,255,255,0.02)'
                          : 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span
                        style={{
                          display: 'block',
                          width: '100%',
                          height: '100%',
                          minHeight: '16px',
                          borderRadius: '3px',
                          background: active
                            ? 'var(--accent-primary)'
                            : isPlayCol
                            ? 'rgba(192, 132, 252, 0.25)'
                            : 'transparent',
                          border: active
                            ? '1px solid var(--accent-light)'
                            : '1px solid transparent',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};