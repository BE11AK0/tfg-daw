import React from "react";

const QUANTIZE_OPTIONS = [
  { label: "1/4", stepBars: 0.25 },
  { label: "1/8", stepBars: 0.125 },
  { label: "1/16", stepBars: 0.0625 },
  { label: "1/32", stepBars: 0.03125 },
];

export default function PianoRollToolbar({
  tool = "pencil",
  onChangeTool,
  quantizeStep = 0.0625,
  onChangeQuantizeStep,
  onQuantizeNotes,
  selectedVelocity = 85,
  onChangeVelocity,
  hasSelectedNote = false,
}) {
  return (
    <div className="bell-pr-toolbar" role="toolbar" aria-label="Herramientas de Piano Roll">
      <div className="bell-pr-tool-group">
        {[
          { id: "select", label: "Seleccionar" },
          { id: "pencil", label: "Lápiz" },
          { id: "velocity", label: "Velocity" },
          { id: "erase", label: "Borrar" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            className={`bell-pr-tool-btn ${tool === item.id ? "is-active" : ""}`}
            onClick={() => onChangeTool?.(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="bell-pr-divider" />

      <div className="bell-pr-quantize-group">
        <label className="bell-inline-field">
          Rejilla
          <select
            value={quantizeStep}
            onChange={(e) => onChangeQuantizeStep?.(Number(e.target.value))}
          >
            {QUANTIZE_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.stepBars}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="bell-btn-purple-sm"
          onClick={() => onQuantizeNotes?.(quantizeStep)}
        >
          Cuantizar
        </button>
      </div>

      <div className="bell-pr-divider" />

      <div className="bell-pr-velocity-group">
        <label className="bell-inline-field">
          {hasSelectedNote ? "Vel. nota" : "Vel. base"}: <strong>{selectedVelocity}</strong>
          <input
            type="range"
            min={5}
            max={100}
            value={selectedVelocity}
            onChange={(e) => onChangeVelocity?.(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}