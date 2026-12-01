import React, { useEffect, useState, useCallback } from 'react';
import { dawEngine } from '../audio/dawEngine';

const PADS = [
  { id: 'kick', label: 'Kick', keyHint: '1' },
  { id: 'snare', label: 'Snare', keyHint: '2' },
  { id: 'closedhat', label: 'Closed Hat', keyHint: '3' },
  { id: 'openhat', label: 'Open Hat', keyHint: '4' },
  { id: 'clap', label: 'Clap', keyHint: '5' },
  { id: 'tom', label: 'Low Tom', keyHint: '6' },
  { id: 'perc', label: 'Rim / Perc', keyHint: '7' },
  { id: 'sub', label: 'Sub Hit', keyHint: '8' }
];

export const DrumRack = ({ onSendDrumPattern, zoom = 50 }) => {
  const [activePadId, setActivePadId] = useState(null);

  const triggerPad = useCallback(async (pad) => {
    if (!pad) return;
    setActivePadId(pad.id);
    if (typeof dawEngine.previewDrumPad === 'function') {
      await dawEngine.previewDrumPad(pad.id);
    } else if (typeof dawEngine.previewSemitone === 'function') {
      dawEngine.previewSemitone(-12, 0.14);
    }
    setTimeout(() => {
      setActivePadId((prev) => (prev === pad.id ? null : prev));
    }, 130);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.repeat) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const pad = PADS.find((p) => p.keyHint === e.key);
      if (pad) {
        e.preventDefault();
        triggerPad(pad);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerPad]);

  const handleSendBeatLoop = () => {
    if (typeof onSendDrumPattern !== 'function') return;
    const beatPx = zoom;
    const stepPx = beatPx / 2;
    const notes = [
      { id: `d-k1-${Date.now()}`, semitone: -24, start: 0, duration: stepPx },
      { id: `d-s1-${Date.now()}`, semitone: -12, start: beatPx, duration: stepPx },
      { id: `d-k2-${Date.now()}`, semitone: -24, start: beatPx * 2, duration: stepPx },
      { id: `d-s2-${Date.now()}`, semitone: -12, start: beatPx * 3, duration: stepPx },
      { id: `d-h1-${Date.now()}`, semitone: 0, start: 0, duration: stepPx / 2 },
      { id: `d-h2-${Date.now()}`, semitone: 0, start: stepPx, duration: stepPx / 2 },
      { id: `d-h3-${Date.now()}`, semitone: 0, start: beatPx, duration: stepPx / 2 },
      { id: `d-h4-${Date.now()}`, semitone: 0, start: beatPx + stepPx, duration: stepPx / 2 },
      { id: `d-h5-${Date.now()}`, semitone: 0, start: beatPx * 2, duration: stepPx / 2 },
      { id: `d-h6-${Date.now()}`, semitone: 0, start: beatPx * 2 + stepPx, duration: stepPx / 2 },
      { id: `d-h7-${Date.now()}`, semitone: 0, start: beatPx * 3, duration: stepPx / 2 },
      { id: `d-h8-${Date.now()}`, semitone: 0, start: beatPx * 3 + stepPx, duration: stepPx / 2 }
    ];

    onSendDrumPattern({
      name: 'Drum Rack Groove',
      start: 0,
      width: beatPx * 4,
      notes
    });
  };

  return (
    <div
      style={{
        height: '100%',
        padding: '8px 10px',
        background: '#0f0919',
        color: '#f4ecff',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        boxSizing: 'border-box'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px' }}>
        <span style={{ color: '#b7a5d9', fontWeight: 600 }}>
          Pads (Clic o teclas 1–8)
        </span>
        {onSendDrumPattern && (
          <button
            type="button"
            onClick={handleSendBeatLoop}
            style={{
              height: '24px',
              background: '#7e22ce',
              color: '#fff',
              border: '1px solid rgba(192, 132, 252, 0.45)',
              borderRadius: '4px',
              padding: '0 10px',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: '11px'
            }}
          >
            Enviar Groove a Pista 1
          </button>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(95px, 1fr))',
          gap: '7px',
          flex: 1,
          minHeight: 0
        }}
      >
        {PADS.map((pad) => {
          const isActive = activePadId === pad.id;
          return (
            <button
              key={pad.id}
              type="button"
              onMouseDown={() => triggerPad(pad)}
              style={{
                background: isActive ? '#9333ea' : '#170e26',
                border: isActive ? '1px solid #f3e8ff' : '1px solid rgba(168, 85, 247, 0.25)',
                borderRadius: '6px',
                color: '#f4ecff',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '2px',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '11px',
                transition: 'background 90ms ease, border-color 90ms ease'
              }}
            >
              <span>{pad.label}</span>
              <span style={{ fontSize: '10px', color: '#c084fc' }}>Tecla {pad.keyHint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};