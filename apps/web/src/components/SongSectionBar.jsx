import React, { useState } from "react";

const SECTION_PRESETS = ["Intro", "Verso", "Estribillo", "Puente", "Breakdown", "Drop", "Outro"];

export default function SongSectionBar({
  sections = [],
  totalBars = 16,
  pixelsPerBar = 96,
  currentBar = 0,
  onAddSection,
  onSelectSection,
  onUpdateSection,
  onDeleteSection,
}) {
  const [label, setLabel] = useState("Intro");
  const [startBar, setStartBar] = useState(0);
  const [lengthBars, setLengthBars] = useState(4);

  const handleCreate = (e) => {
    e.preventDefault();
    const safeStart = Math.max(0, Math.min(totalBars - 1, Number(startBar) || 0));
    const safeLength = Math.max(1, Math.min(totalBars - safeStart, Number(lengthBars) || 4));
    onAddSection?.({
      id: `sec-${Date.now()}`,
      label: label.trim() || "Sección",
      startBar: safeStart,
      lengthBars: safeLength,
    });
    setStartBar(Math.min(totalBars - 1, safeStart + safeLength));
  };

  return (
    <div className="bell-section-bar">
      <form className="bell-section-controls" onSubmit={handleCreate}>
        <span className="bell-section-title">SECCIONES</span>
        <select
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          aria-label="Nombre de sección"
        >
          {SECTION_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {preset}
            </option>
          ))}
        </select>

        <label className="bell-inline-field">
          Compás
          <input
            type="number"
            min={0}
            max={Math.max(0, totalBars - 1)}
            value={startBar}
            onChange={(e) => setStartBar(e.target.value)}
          />
        </label>

        <label className="bell-inline-field">
          Largo
          <input
            type="number"
            min={1}
            max={totalBars}
            value={lengthBars}
            onChange={(e) => setLengthBars(e.target.value)}
          />
        </label>

        <button type="submit" className="bell-btn-purple">
          + Sección
        </button>
      </form>

      <div
        className="bell-section-track"
        style={{ width: `${totalBars * pixelsPerBar}px` }}
      >
        {sections.map((sec) => {
          const isActive =
            currentBar >= sec.startBar && currentBar < sec.startBar + sec.lengthBars;
          return (
            <div
              key={sec.id}
              className={`bell-section-chip ${isActive ? "is-active" : ""}`}
              style={{
                left: `${sec.startBar * pixelsPerBar}px`,
                width: `${Math.max(48, sec.lengthBars * pixelsPerBar - 4)}px`,
              }}
              onClick={() => onSelectSection?.(sec.startBar)}
              title={`Ir al compás ${sec.startBar + 1} (${sec.label})`}
            >
              <span className="bell-section-chip-label">
                {sec.label} · c{sec.startBar + 1}
              </span>
              <div
                className="bell-section-chip-actions"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSection?.(sec.id, {
                      lengthBars: Math.max(1, sec.lengthBars - 1),
                    })
                  }
                  title="Acortar 1 compás"
                >
                  -
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSection?.(sec.id, {
                      lengthBars: Math.min(totalBars - sec.startBar, sec.lengthBars + 1),
                    })
                  }
                  title="Alargar 1 compás"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSection?.(sec.id)}
                  title="Eliminar sección"
                >
                  ×
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}