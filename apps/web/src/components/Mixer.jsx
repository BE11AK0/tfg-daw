import { useEffect, useRef, useState } from 'react';

const KnobControl = ({
  label,
  value,
  defaultValue = 0,
  min,
  max,
  step = 0.01,
  unit = '',
  onChange,
}) => {
  const pct = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  const angle = -135 + pct * 270;

  return (
    <div
      onDoubleClick={() => onChange(defaultValue)}
      title={`Doble clic para resetear ${label} (${defaultValue}${unit})`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '3px',
        fontSize: '10px',
        color: 'var(--text-dim)',
        cursor: 'pointer',
      }}
    >
      <div
        style={{
          width: '26px',
          height: '26px',
          borderRadius: '50%',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-active)',
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: '2px',
            height: '10px',
            background: 'var(--purple-400)',
            borderRadius: '2px',
            transformOrigin: '50% 90%',
            transform: `translateY(-4px) rotate(${angle}deg)`,
          }}
        />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{
          width: '54px',
          height: '4px',
          accentColor: 'var(--purple-400)',
          cursor: 'pointer',
        }}
      />
      <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>
        {label}: {typeof value === 'number' ? value.toFixed(step >= 1 ? 0 : 1) : value}
        {unit}
      </span>
    </div>
  );
};

export const Mixer = ({ tracks = [], onUpdateTrack, analysersRef, isPlaying = false }) => {
  const [levels, setLevels] = useState({});
  const [peaks, setPeaks] = useState({});
  const peaksRef = useRef({});
  const byteBuffersRef = useRef({});
  const rafRef = useRef(null);

  const anySolo = tracks.some((t) => t.solo);

  useEffect(() => {
    let active = true;

    const updateMeters = () => {
      if (!active) return;
      const nextLevels = {};
      const nextPeaks = { ...peaksRef.current };
      const analysers = analysersRef?.current || {};
      let masterSum = 0;
      let hasAnySignal = isPlaying;

      tracks.forEach((track) => {
        const analyser = analysers[track.id];
        const isAudible = !track.muted && (!anySolo || track.solo);

        if (analyser && isAudible && isPlaying) {
          const binCount = analyser.frequencyBinCount;
          let data = byteBuffersRef.current[track.id];
          if (!data || data.length !== binCount) {
            data = new Uint8Array(binCount);
            byteBuffersRef.current[track.id] = data;
          }
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          const lvl = Math.min(100, Math.round(rms * 260 * (track.volume ?? 0.8)));
          nextLevels[track.id] = lvl;
          masterSum += lvl * lvl;
        } else {
          nextLevels[track.id] = 0;
        }

        const prevPeak = nextPeaks[track.id] || 0;
        const decayedPeak =
          nextLevels[track.id] >= prevPeak
            ? nextLevels[track.id]
            : Math.max(0, prevPeak - 1.2);
        nextPeaks[track.id] = decayedPeak;
        if (nextLevels[track.id] > 0 || decayedPeak > 0) {
          hasAnySignal = true;
        }
      });

      const masterLvl = Math.min(100, Math.round(Math.sqrt(masterSum)));
      nextLevels.master = masterLvl;
      const prevMasterPeak = nextPeaks.master || 0;
      const decayedMasterPeak =
        masterLvl >= prevMasterPeak ? masterLvl : Math.max(0, prevMasterPeak - 1.2);
      nextPeaks.master = decayedMasterPeak;
      if (masterLvl > 0 || decayedMasterPeak > 0) {
        hasAnySignal = true;
      }

      peaksRef.current = nextPeaks;
      setLevels(nextLevels);
      setPeaks(nextPeaks);

      if (hasAnySignal) {
        rafRef.current = requestAnimationFrame(updateMeters);
      } else {
        rafRef.current = null;
      }
    };

    const hasPendingPeaks = Object.values(peaksRef.current).some((v) => v > 0);
    if (isPlaying || hasPendingPeaks) {
      rafRef.current = requestAnimationFrame(updateMeters);
    }

    return () => {
      active = false;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [tracks, analysersRef, anySolo, isPlaying]);

  const handleResetChannel = (trackId) => {
    onUpdateTrack(trackId, {
      volume: 0.8,
      pan: 0,
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
      delayTime: 0,
      reverbSend: 0,
      sidechain: 0,
    });
  };

  return (
    <div
      style={{
        display: 'flex',
        gap: '10px',
        padding: '10px 12px',
        background: 'var(--bg-surface)',
        color: 'var(--text-main)',
        height: '100%',
        overflowX: 'auto',
        overflowY: 'auto',
      }}
    >
      {tracks.map((track) => {
        const meterPct = levels[track.id] || 0;
        const peakPct = peaks[track.id] || 0;
        const isAudible = !track.muted && (!anySolo || track.solo);

        return (
          <div
            key={track.id}
            style={{
              minWidth: '178px',
              width: '178px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderTop: `3px solid ${track.color || 'var(--purple-400)'}`,
              borderRadius: '8px',
              padding: '8px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '8px',
              flexShrink: 0,
              opacity: isAudible ? 1 : 0.65,
            }}
          >
            {/* Cabecera del canal */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '4px',
              }}
            >
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: 'var(--text-main)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
                title={track.name}
              >
                {track.name}
              </span>
              <div style={{ display: 'flex', gap: '3px', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => handleResetChannel(track.id)}
                  title="Resetear EQ, Pan, FX y Volumen del canal"
                  style={{
                    height: '20px',
                    padding: '0 5px',
                    borderRadius: '4px',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-dim)',
                    fontSize: '9px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  ↺
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                  style={{
                    height: '20px',
                    padding: '0 6px',
                    borderRadius: '4px',
                    border: '1px solid var(--border-subtle)',
                    background: track.muted ? 'var(--purple-600)' : 'var(--bg-input)',
                    color: track.muted ? '#ffffff' : 'var(--text-dim)',
                    fontSize: '10px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                  style={{
                    height: '20px',
                    padding: '0 6px',
                    borderRadius: '4px',
                    border: '1px solid var(--border-subtle)',
                    background: track.solo ? 'var(--purple-500)' : 'var(--bg-input)',
                    color: track.solo ? '#ffffff' : 'var(--text-dim)',
                    fontSize: '10px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  S
                </button>
              </div>
            </div>

            {/* EQ de 3 bandas + Pan */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                padding: '6px',
                borderRadius: '6px',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <KnobControl
                label="Pan"
                value={track.pan ?? 0}
                defaultValue={0}
                min={-1}
                max={1}
                step={0.1}
                onChange={(val) => onUpdateTrack(track.id, { pan: val })}
              />
              <KnobControl
                label="EQ Low"
                value={track.eqLow ?? 0}
                defaultValue={0}
                min={-12}
                max={12}
                step={1}
                unit="dB"
                onChange={(val) => onUpdateTrack(track.id, { eqLow: val })}
              />
              <KnobControl
                label="EQ Mid"
                value={track.eqMid ?? 0}
                defaultValue={0}
                min={-12}
                max={12}
                step={1}
                unit="dB"
                onChange={(val) => onUpdateTrack(track.id, { eqMid: val })}
              />
              <KnobControl
                label="EQ High"
                value={track.eqHigh ?? 0}
                defaultValue={0}
                min={-12}
                max={12}
                step={1}
                unit="dB"
                onChange={(val) => onUpdateTrack(track.id, { eqHigh: val })}
              />
            </div>

            {/* FX Sends */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                padding: '6px',
                borderRadius: '6px',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <KnobControl
                label="Delay"
                value={track.delayTime ?? 0}
                defaultValue={0}
                min={0}
                max={0.8}
                step={0.05}
                unit="s"
                onChange={(val) => onUpdateTrack(track.id, { delayTime: val })}
              />
              <KnobControl
                label="Reverb"
                value={track.reverbSend ?? 0}
                defaultValue={0}
                min={0}
                max={1}
                step={0.05}
                onChange={(val) => onUpdateTrack(track.id, { reverbSend: val })}
              />
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'center' }}>
                <KnobControl
                  label="Sidechain"
                  value={track.sidechain ?? 0}
                  defaultValue={0}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(val) => onUpdateTrack(track.id, { sidechain: val })}
                />
              </div>
            </div>

            {/* Fader + Vúmetro con Peak Hold */}
            <div
              onDoubleClick={() => onUpdateTrack(track.id, { volume: 0.8 })}
              title="Doble clic para resetear volumen al 80%"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px',
                borderRadius: '6px',
                background: 'var(--bg-bar)',
                border: '1px solid var(--border-subtle)',
                cursor: 'pointer',
              }}
            >
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '10px',
                    color: 'var(--text-dim)',
                  }}
                >
                  <span>Volumen</span>
                  <strong style={{ color: 'var(--purple-400)' }}>
                    {Math.round((track.volume ?? 0.8) * 100)}%
                  </strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={track.volume ?? 0.8}
                  onChange={(e) =>
                    onUpdateTrack(track.id, { volume: parseFloat(e.target.value) })
                  }
                  style={{
                    width: '100%',
                    accentColor: 'var(--purple-400)',
                    cursor: 'pointer',
                  }}
                />
              </div>

              <div
                style={{
                  position: 'relative',
                  width: '10px',
                  height: '36px',
                  borderRadius: '3px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'flex-end',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: `${meterPct}%`,
                    background:
                      meterPct > 88
                        ? '#ef4444'
                        : 'linear-gradient(to top, var(--purple-600), var(--purple-400))',
                    transition: 'height 60ms linear',
                  }}
                />
                {peakPct > 2 && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: `${Math.min(96, peakPct)}%`,
                      height: '2px',
                      background: peakPct > 88 ? '#ef4444' : '#f4ecff',
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Bus Master */}
      <div
        style={{
          minWidth: '140px',
          width: '140px',
          background: 'var(--bg-bar)',
          border: '1px solid var(--border-active)',
          borderTop: '3px solid var(--purple-400)',
          borderRadius: '8px',
          padding: '8px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '8px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '0.04em',
              color: 'var(--purple-400)',
            }}
          >
            MASTER OUT
          </span>
          <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>
            {tracks.length} {tracks.length === 1 ? 'pista' : 'pistas'}
          </span>
          {anySolo && (
            <span
              style={{
                fontSize: '9px',
                padding: '2px 5px',
                borderRadius: '4px',
                background: 'var(--purple-500)',
                color: '#ffffff',
                fontWeight: 700,
                width: 'fit-content',
              }}
            >
              SOLO ACTIVO
            </span>
          )}
        </div>

        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            padding: '8px',
            borderRadius: '6px',
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '16px',
              height: '100%',
              minHeight: '110px',
              borderRadius: '4px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'flex-end',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: '100%',
                height: `${levels.master || 0}%`,
                background:
                  (levels.master || 0) > 90
                    ? '#ef4444'
                    : 'linear-gradient(to top, var(--purple-600), var(--purple-400))',
                transition: 'height 60ms linear',
              }}
            />
            {(peaks.master || 0) > 2 && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: `${Math.min(97, peaks.master || 0)}%`,
                  height: '2px',
                  background: (peaks.master || 0) > 90 ? '#ef4444' : '#f4ecff',
                }}
              />
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '10px' }}>
            <span style={{ color: 'var(--text-dim)' }}>Nivel</span>
            <strong style={{ color: 'var(--text-main)', fontSize: '12px' }}>
              {levels.master || 0}%
            </strong>
            <span style={{ color: 'var(--text-dim)', marginTop: '4px' }}>Pico</span>
            <strong
              style={{
                color: (peaks.master || 0) > 90 ? '#ef4444' : 'var(--purple-400)',
              }}
            >
              {Math.round(peaks.master || 0)}%
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
};