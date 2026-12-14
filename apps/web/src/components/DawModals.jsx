import { DAW_THEMES } from '../constants/themes';

const modalBackdropStyle = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(6, 4, 15, 0.72)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 200,
};

const modalCardStyle = {
  width: '440px',
  maxWidth: '92vw',
  background: 'var(--bg-panel)',
  borderRadius: '12px',
  padding: '18px 20px',
  color: 'var(--text-primary)',
  boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
};

const closeModalBtnStyle = {
  background: 'transparent',
  color: 'var(--text-secondary)',
  border: 'none',
  fontSize: '16px',
  cursor: 'pointer',
};

const modalLabelStyle = {
  display: 'block',
  fontSize: '12px',
  fontWeight: 'bold',
  marginBottom: '6px',
  color: 'var(--text-primary)',
};

const modalSelectStyle = {
  width: '100%',
  background: 'var(--bg-input)',
  color: 'var(--text-primary)',
  border: '1px solid var(--border-color)',
  borderRadius: '6px',
  padding: '7px 10px',
  fontSize: '12px',
};

export const SettingsModal = ({
  runtimeMode,
  selectedOutputId,
  audioOutputs,
  onSelectOutput,
  selectedInputId,
  audioInputs,
  onSelectInput,
  activeThemeId,
  onSelectTheme,
  audioDeviceStatus,
  onRefreshDevices,
  onClose,
}) => (
  <div style={modalBackdropStyle} onClick={onClose}>
    <div
      style={{
        ...modalCardStyle,
        border: '1px solid var(--accent-light)',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, color: 'var(--accent-light)' }}>
          Ajustes de Bellaudio ({runtimeMode})
        </h3>
        <button type="button" onClick={onClose} style={closeModalBtnStyle}>
          ✕
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '14px' }}>
        <div>
          <label style={modalLabelStyle}>
            Dispositivo de Salida de Audio (Altavoces / Cascos)
          </label>
          <select
            value={selectedOutputId}
            onChange={(e) => onSelectOutput(e.target.value)}
            style={modalSelectStyle}
          >
            <option value="default">Salida predeterminada del sistema</option>
            {audioOutputs.map((dev, idx) => (
              <option key={dev.deviceId || idx} value={dev.deviceId}>
                {dev.label || `Salida de audio ${idx + 1}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={modalLabelStyle}>
            Dispositivo de Entrada de Audio (Micrófono / Interfaz)
          </label>
          <select
            value={selectedInputId}
            onChange={(e) => onSelectInput(e.target.value)}
            style={modalSelectStyle}
          >
            <option value="default">Entrada predeterminada del sistema</option>
            {audioInputs.map((dev, idx) => (
              <option key={dev.deviceId || idx} value={dev.deviceId}>
                {dev.label || `Entrada de audio ${idx + 1}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={modalLabelStyle}>Tema Visual Completo del DAW (Guardado automático)</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {DAW_THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                onClick={() => onSelectTheme(theme.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border:
                    activeThemeId === theme.id
                      ? `2px solid ${theme.vars['--accent-light']}`
                      : `1px solid ${theme.vars['--border-color']}`,
                  background: theme.vars['--bg-panel'],
                  color: theme.vars['--text-primary'],
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: activeThemeId === theme.id ? 'bold' : 'normal',
                }}
              >
                <span
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    background: theme.vars['--accent-primary'],
                    border: `2px solid ${theme.vars['--accent-light']}`,
                    flexShrink: 0,
                  }}
                />
                <span>{theme.name}</span>
              </button>
            ))}
          </div>
        </div>

        {audioDeviceStatus && (
          <div style={{ fontSize: '11px', color: 'var(--accent-light)' }}>
            {audioDeviceStatus}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px' }}>
          <button
            type="button"
            onClick={onRefreshDevices}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-color)',
              borderRadius: '6px',
              padding: '6px 12px',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Detectar dispositivos
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'var(--accent-primary)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '6px 16px',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 'bold',
            }}
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  </div>
);

export const ShortcutsModal = ({ onClose }) => (
  <div style={modalBackdropStyle} onClick={onClose}>
    <div
      style={{
        ...modalCardStyle,
        border: '1px solid var(--accent-light)',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, color: 'var(--accent-light)' }}>Atajos de Teclado</h3>
        <button type="button" onClick={onClose} style={closeModalBtnStyle}>
          ✕
        </button>
      </div>
      <ul
        style={{
          margin: '12px 0 0',
          paddingLeft: '18px',
          fontSize: '12px',
          lineHeight: '1.8',
        }}
      >
        <li>
          <strong>Espacio:</strong> Play / Pause
        </li>
        <li>
          <strong>Ctrl + S:</strong> Guardar proyecto (.json)
        </li>
        <li>
          <strong>Ctrl + Z / Ctrl + Y:</strong> Deshacer / Rehacer
        </li>
        <li>
          <strong>Ctrl + D:</strong> Duplicar clip seleccionado
        </li>
        <li>
          <strong>Ctrl + B:</strong> Dividir clip en el cursor
        </li>
        <li>
          <strong>Supr / Backspace:</strong> Eliminar clip seleccionado
        </li>
        <li>
          <strong>Ctrl + Rueda ratón:</strong> Zoom horizontal
        </li>
        <li>
          <strong>Alt + Rueda ratón:</strong> Zoom vertical de pistas
        </li>
      </ul>
    </div>
  </div>
);

export const DialogModal = ({ dialog, onClose }) => (
  <div style={modalBackdropStyle} onClick={onClose}>
    <div
      style={{
        ...modalCardStyle,
        width: '400px',
        border: '1px solid var(--accent-light)',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, color: 'var(--accent-light)', fontSize: '15px' }}>
          {dialog.title}
        </h3>
        <button type="button" onClick={onClose} style={closeModalBtnStyle}>
          ✕
        </button>
      </div>
      <p style={{ margin: '12px 0 18px', fontSize: '12.5px', lineHeight: '1.5' }}>
        {dialog.message}
      </p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
        {dialog.type === 'confirm' && (
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-color)',
              borderRadius: '6px',
              padding: '6px 12px',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Cancelar
          </button>
        )}
        {dialog.secondaryLabel && (
          <button
            type="button"
            onClick={dialog.onSecondary}
            style={{
              background: 'var(--bg-card-hover)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-color)',
              borderRadius: '6px',
              padding: '6px 12px',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            {dialog.secondaryLabel}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (dialog.onConfirm) {
              dialog.onConfirm();
            } else {
              onClose();
            }
          }}
          style={{
            background: 'var(--accent-primary)',
            color: '#ffffff',
            border: 'none',
            borderRadius: '6px',
            padding: '6px 14px',
            cursor: 'pointer',
            fontSize: '12px',
            fontWeight: 'bold',
          }}
        >
          {dialog.confirmLabel || 'Entendido'}
        </button>
      </div>
    </div>
  </div>
);
