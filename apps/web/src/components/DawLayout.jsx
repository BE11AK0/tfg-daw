import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import './DawLayout.css';
import { DrumRack } from './DrumRack';
import { PianoRoll } from './PianoRoll';
import { Mixer } from './Mixer';
import { dawEngine } from '../audio/dawEngine';
import { downloadMidiFile } from '../Audio/midiExporter';

const AUDIO_EXT_REGEX = /\.(wav|mp3|ogg|flac|m4a)$/i;
const BEATS_PER_BAR = 4;
const MAX_HISTORY = 40;

const STORAGE_KEYS = {
  THEME: 'bellaudio_theme_id',
  PROJECT_SESSION: 'bellaudio_autosave_v1',
};

const SECTION_PRESETS = [
  'Intro',
  'Verso',
  'Estribillo',
  'Puente',
  'Breakdown',
  'Drop',
  'Outro',
];

const QUANTIZE_BEAT_OPTIONS = [
  { label: '1/4', beats: 1 },
  { label: '1/8', beats: 0.5 },
  { label: '1/16', beats: 0.25 },
  { label: '1/32', beats: 0.125 },
];

const DAW_THEMES = [
  {
    id: 'purple',
    name: 'Morado Estudio (Default)',
    vars: {
      '--bg-app': '#0c0714',
      '--bg-bar': '#130b20',
      '--bg-surface': '#170e26',
      '--bg-timeline': '#0f0919',
      '--bg-lane': '#110a1d',
      '--bg-input': '#10091b',
      '--bg-card': '#1d1230',
      '--bg-card-hover': '#25173d',
      '--bg-panel': '#170e26',
      '--border-subtle': 'rgba(168, 85, 247, 0.22)',
      '--border-active': 'rgba(192, 132, 252, 0.65)',
      '--border-color': 'rgba(168, 85, 247, 0.22)',
      '--text-main': '#f4ecff',
      '--text-primary': '#f4ecff',
      '--text-dim': '#b7a5d9',
      '--text-secondary': '#b7a5d9',
      '--purple-500': '#9333ea',
      '--purple-600': '#7e22ce',
      '--purple-400': '#c084fc',
      '--accent-primary': '#9333ea',
      '--accent-light': '#c084fc',
      '--accent-dark': '#7e22ce',
      '--playhead-color': '#e9d5ff',
      '--grid-line': 'rgba(192, 132, 252, 0.18)',
      '--clip-bg': 'rgba(126, 34, 206, 0.52)',
      '--clip-selected-bg': 'rgba(147, 51, 234, 0.68)',
      '--hover-tint': 'rgba(147, 51, 234, 0.18)',
      '--active-tint': 'rgba(147, 51, 234, 0.35)',
      '--track-color-1': '#9333ea',
      '--track-color-4': '#c084fc',
    },
  },
  {
    id: 'emerald',
    name: 'Esmeralda Analógico',
    vars: {
      '--bg-app': '#06110d',
      '--bg-bar': '#0a1c15',
      '--bg-surface': '#0e241b',
      '--bg-timeline': '#081711',
      '--bg-lane': '#0b1e16',
      '--bg-input': '#091812',
      '--bg-card': '#133025',
      '--bg-card-hover': '#183d2f',
      '--bg-panel': '#0e241b',
      '--border-subtle': 'rgba(16, 185, 129, 0.24)',
      '--border-active': 'rgba(52, 211, 153, 0.68)',
      '--border-color': 'rgba(16, 185, 129, 0.24)',
      '--text-main': '#ecfdf5',
      '--text-primary': '#ecfdf5',
      '--text-dim': '#86efac',
      '--text-secondary': '#86efac',
      '--purple-500': '#059669',
      '--purple-600': '#047857',
      '--purple-400': '#34d399',
      '--accent-primary': '#059669',
      '--accent-light': '#34d399',
      '--accent-dark': '#047857',
      '--playhead-color': '#fde047',
      '--grid-line': 'rgba(52, 211, 153, 0.18)',
      '--clip-bg': 'rgba(4, 120, 87, 0.52)',
      '--clip-selected-bg': 'rgba(5, 150, 105, 0.72)',
      '--hover-tint': 'rgba(16, 185, 129, 0.18)',
      '--active-tint': 'rgba(16, 185, 129, 0.35)',
      '--track-color-1': '#10b981',
      '--track-color-4': '#34d399',
    },
  },
  {
    id: 'amber',
    name: 'Ámbar Vintage',
    vars: {
      '--bg-app': '#120c06',
      '--bg-bar': '#1c130a',
      '--bg-surface': '#24180d',
      '--bg-timeline': '#160f08',
      '--bg-lane': '#1b1209',
      '--bg-input': '#171008',
      '--bg-card': '#302011',
      '--bg-card-hover': '#3d2916',
      '--bg-panel': '#24180d',
      '--border-subtle': 'rgba(245, 158, 11, 0.24)',
      '--border-active': 'rgba(251, 191, 36, 0.68)',
      '--border-color': 'rgba(245, 158, 11, 0.24)',
      '--text-main': '#fffbeb',
      '--text-primary': '#fffbeb',
      '--text-dim': '#fcd34d',
      '--text-secondary': '#fcd34d',
      '--purple-500': '#d97706',
      '--purple-600': '#b45309',
      '--purple-400': '#fbbf24',
      '--accent-primary': '#d97706',
      '--accent-light': '#fbbf24',
      '--accent-dark': '#b45309',
      '--playhead-color': '#fb7185',
      '--grid-line': 'rgba(251, 191, 36, 0.18)',
      '--clip-bg': 'rgba(180, 83, 9, 0.52)',
      '--clip-selected-bg': 'rgba(217, 119, 6, 0.72)',
      '--hover-tint': 'rgba(245, 158, 11, 0.18)',
      '--active-tint': 'rgba(245, 158, 11, 0.35)',
      '--track-color-1': '#f59e0b',
      '--track-color-4': '#fbbf24',
    },
  },
  {
    id: 'cyan',
    name: 'Cian Neón',
    vars: {
      '--bg-app': '#060f17',
      '--bg-bar': '#0a1724',
      '--bg-surface': '#0e1f30',
      '--bg-timeline': '#08131d',
      '--bg-lane': '#0b1926',
      '--bg-input': '#09141f',
      '--bg-card': '#132940',
      '--bg-card-hover': '#183452',
      '--bg-panel': '#0e1f30',
      '--border-subtle': 'rgba(14, 165, 233, 0.24)',
      '--border-active': 'rgba(56, 189, 248, 0.68)',
      '--border-color': 'rgba(14, 165, 233, 0.24)',
      '--text-main': '#f0f9ff',
      '--text-primary': '#f0f9ff',
      '--text-dim': '#7dd3fc',
      '--text-secondary': '#7dd3fc',
      '--purple-500': '#0284c7',
      '--purple-600': '#0369a1',
      '--purple-400': '#38bdf8',
      '--accent-primary': '#0284c7',
      '--accent-light': '#38bdf8',
      '--accent-dark': '#0369a1',
      '--playhead-color': '#f43f5e',
      '--grid-line': 'rgba(56, 189, 248, 0.18)',
      '--clip-bg': 'rgba(3, 105, 161, 0.52)',
      '--clip-selected-bg': 'rgba(2, 132, 199, 0.72)',
      '--hover-tint': 'rgba(14, 165, 233, 0.18)',
      '--active-tint': 'rgba(14, 165, 233, 0.35)',
      '--track-color-1': '#0ea5e9',
      '--track-color-4': '#38bdf8',
    },
  },
  {
    id: 'crimson',
    name: 'Carmesí MPC',
    vars: {
      '--bg-app': '#14070a',
      '--bg-bar': '#1f0b10',
      '--bg-surface': '#260e14',
      '--bg-timeline': '#18090c',
      '--bg-lane': '#1d0b0f',
      '--bg-input': '#19090d',
      '--bg-card': '#33121a',
      '--bg-card-hover': '#401721',
      '--bg-panel': '#260e14',
      '--border-subtle': 'rgba(244, 63, 94, 0.24)',
      '--border-active': 'rgba(251, 113, 133, 0.68)',
      '--border-color': 'rgba(244, 63, 94, 0.24)',
      '--text-main': '#fff1f2',
      '--text-primary': '#fff1f2',
      '--text-dim': '#fda4af',
      '--text-secondary': '#fda4af',
      '--purple-500': '#e11d48',
      '--purple-600': '#be123c',
      '--purple-400': '#fb7185',
      '--accent-primary': '#e11d48',
      '--accent-light': '#fb7185',
      '--accent-dark': '#be123c',
      '--playhead-color': '#38bdf8',
      '--grid-line': 'rgba(251, 113, 133, 0.18)',
      '--clip-bg': 'rgba(190, 18, 60, 0.52)',
      '--clip-selected-bg': 'rgba(225, 29, 72, 0.72)',
      '--hover-tint': 'rgba(244, 63, 94, 0.18)',
      '--active-tint': 'rgba(244, 63, 94, 0.35)',
      '--track-color-1': '#f43f5e',
      '--track-color-4': '#fb7185',
    },
  },
  {
    id: 'daylight',
    name: 'Modo Claro Estudio',
    vars: {
      '--bg-app': '#f3e8ff',
      '--bg-bar': '#e9d5ff',
      '--bg-surface': '#f5f3ff',
      '--bg-timeline': '#faf5ff',
      '--bg-lane': '#ffffff',
      '--bg-input': '#ffffff',
      '--bg-card': '#ede9fe',
      '--bg-card-hover': '#ddd6fe',
      '--bg-panel': '#e9d5ff',
      '--border-subtle': 'rgba(126, 34, 206, 0.24)',
      '--border-active': 'rgba(126, 34, 206, 0.65)',
      '--border-color': 'rgba(126, 34, 206, 0.24)',
      '--text-main': '#1e1b4b',
      '--text-primary': '#1e1b4b',
      '--text-dim': '#5b21b6',
      '--text-secondary': '#5b21b6',
      '--purple-500': '#7c3aed',
      '--purple-600': '#6d28d9',
      '--purple-400': '#8b5cf6',
      '--accent-primary': '#7c3aed',
      '--accent-light': '#8b5cf6',
      '--accent-dark': '#6d28d9',
      '--playhead-color': '#e11d48',
      '--grid-line': 'rgba(126, 34, 206, 0.18)',
      '--clip-bg': 'rgba(124, 58, 237, 0.28)',
      '--clip-selected-bg': 'rgba(124, 58, 237, 0.48)',
      '--hover-tint': 'rgba(124, 58, 237, 0.14)',
      '--active-tint': 'rgba(124, 58, 237, 0.26)',
      '--track-color-1': '#7c3aed',
      '--track-color-4': '#9333ea',
    },
  },
];

const DrumPadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
    <rect x="2" y="2" width="5" height="5" rx="1" />
    <rect x="9" y="2" width="5" height="5" rx="1" />
    <rect x="2" y="9" width="5" height="5" rx="1" />
    <rect x="9" y="9" width="5" height="5" rx="1" />
  </svg>
);

const PianoKeysIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
    <rect x="1.5" y="2" width="13" height="12" rx="1.5" />
    <line x1="5.8" y1="2" x2="5.8" y2="14" />
    <line x1="10.2" y1="2" x2="10.2" y2="14" />
    <rect x="4.3" y="2" width="2.8" height="7" fill="currentColor" stroke="none" />
    <rect x="8.8" y="2" width="2.8" height="7" fill="currentColor" stroke="none" />
  </svg>
);

const MixerSlidersIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <line x1="3.5" y1="2" x2="3.5" y2="14" />
    <line x1="8" y1="2" x2="8" y2="14" />
    <line x1="12.5" y1="2" x2="12.5" y2="14" />
    <rect x="2" y="4.5" width="3" height="2.5" rx="0.8" fill="currentColor" />
    <rect x="6.5" y="9.5" width="3" height="2.5" rx="0.8" fill="currentColor" />
    <rect x="11" y="6" width="3" height="2.5" rx="0.8" fill="currentColor" />
  </svg>
);

function isTauriRuntime() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

function createFileHandleAdapter(file) {
  return {
    name: file.name,
    kind: 'file',
    getFile: async () => file,
  };
}

function cloneSnapshot(tracks, sections, loopState) {
  return {
    tracks: JSON.parse(JSON.stringify(tracks)),
    sections: JSON.parse(JSON.stringify(sections)),
    loop: { ...loopState },
  };
}

function normalizeRestoredTracks(rawTracks) {
  if (!Array.isArray(rawTracks)) return null;
  return rawTracks.map((t) => ({
    ...t,
    clips: (t.clips || []).map((c) => {
      const hasNotes = Array.isArray(c.notes) && c.notes.length > 0;
      const isAudioSample = !hasNotes && AUDIO_EXT_REGEX.test(c.name || '');
      return {
        ...c,
        notes: c.notes || [],
        missingAudio: Boolean(isAudioSample && !c.audioBuffer),
      };
    }),
  }));
}

function readSavedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PROJECT_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
}

function readSavedThemeId() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    if (saved && DAW_THEMES.some((t) => t.id === saved)) {
      return saved;
    }
  } catch (e) {}
  return 'purple';
}

const createInitialTracks = () => [
  {
    id: 1,
    name: 'Pista 1: Drums',
    color: 'var(--track-color-1)',
    volume: 0.8,
    pan: 0,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
    delayTime: 0,
    reverbSend: 0,
    sidechain: 0,
    muted: false,
    solo: false,
    clips: [],
  },
  {
    id: 2,
    name: 'Pista 2: Synth MIDI',
    color: 'var(--track-color-4)',
    volume: 0.7,
    pan: 0,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
    delayTime: 0,
    reverbSend: 0,
    sidechain: 0,
    muted: false,
    solo: false,
    clips: [],
  },
];

const AudioWaveform = ({
  audioBuffer,
  color = 'var(--accent-light)',
  originalWidth,
  clipWidth,
  clipOffset = 0,
  height = 40,
}) => {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!audioBuffer || !canvasRef.current || originalWidth <= 0) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    const resolvedColor =
      typeof color === 'string' && color.startsWith('var(')
        ? getComputedStyle(document.documentElement)
            .getPropertyValue(color.slice(4, -1).trim())
            .trim() || '#c084fc'
        : color;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = resolvedColor;

    const data = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.ceil(data.length / originalWidth));
    const amp = height / 2;

    const offCanvas = document.createElement('canvas');
    offCanvas.width = originalWidth;
    offCanvas.height = height;
    const offCtx = offCanvas.getContext('2d');
    offCtx.fillStyle = resolvedColor;

    for (let i = 0; i < originalWidth; i++) {
      let min = 1.0;
      let max = -1.0;
      for (let j = 0; j < step; j++) {
        const datum = data[i * step + j];
        if (datum < min) min = datum;
        if (datum > max) max = datum;
      }
      offCtx.fillRect(i, (1 + min) * amp, 1, Math.max(1, (max - min) * amp));
    }

    const iterations = Math.ceil((clipWidth + clipOffset) / originalWidth);
    for (let i = 0; i < iterations; i++) {
      ctx.drawImage(offCanvas, i * originalWidth - clipOffset, 0);
    }
  }, [audioBuffer, originalWidth, clipWidth, clipOffset, height, color]);

  return <canvas ref={canvasRef} width={clipWidth} height={height} />;
};

export const DawLayout = () => {
  const savedSessionRef = useRef(readSavedSession());

  const [rootHandle, setRootHandle] = useState(null);
  const [currentFolderHandle, setCurrentFolderHandle] = useState(null);
  const [folderHistory, setFolderHistory] = useState([]);
  const [folderItems, setFolderItems] = useState([]);
  const [folderName, setFolderName] = useState('');
  const [activeSample, setActiveSample] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [runtimeMode] = useState(() => (isTauriRuntime() ? 'Tauri Desktop' : 'Web'));

  const [projectName, setProjectName] = useState(
    () => savedSessionRef.current?.projectName || 'TFG_Track_01'
  );
  const [isFileMenuOpen, setIsFileMenuOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [dialogModal, setDialogModal] = useState(null);

  const [activeThemeId, setActiveThemeId] = useState(() => readSavedThemeId());
  const [audioInputs, setAudioInputs] = useState([]);
  const [audioOutputs, setAudioOutputs] = useState([]);
  const [selectedInputId, setSelectedInputId] = useState('default');
  const [selectedOutputId, setSelectedOutputId] = useState('default');
  const [audioDeviceStatus, setAudioDeviceStatus] = useState('');

  const [zoom, setZoom] = useState(50);
  const [trackHeight, setTrackHeight] = useState(64);
  const [selectedClipId, setSelectedClipId] = useState(null);

  const [isBottomPanelOpen, setIsBottomPanelOpen] = useState(false);
  const [activeBottomTab, setActiveBottomTab] = useState('drum-rack');
  const [draggingClip, setDraggingClip] = useState(null);
  const [resizingClip, setResizingClip] = useState(null);

  const [sidebarWidth, setSidebarWidth] = useState(
    () => savedSessionRef.current?.layoutSizes?.sidebarWidth || 260
  );
  const [bottomPanelHeight, setBottomPanelHeight] = useState(
    () => savedSessionRef.current?.layoutSizes?.bottomPanelHeight || 260
  );
  const [trackHeaderWidth, setTrackHeaderWidth] = useState(
    () => savedSessionRef.current?.layoutSizes?.trackHeaderWidth || 170
  );
  const [resizingPane, setResizingPane] = useState(null);

  const [loopEnabled, setLoopEnabled] = useState(
    () => Boolean(savedSessionRef.current?.loopEnabled)
  );
  const [loopStartBeats, setLoopStartBeats] = useState(
    () => savedSessionRef.current?.loopStartBeats ?? 0
  );
  const [loopEndBeats, setLoopEndBeats] = useState(
    () => savedSessionRef.current?.loopEndBeats ?? 8
  );

  const [sections, setSections] = useState(() =>
    Array.isArray(savedSessionRef.current?.sections) &&
    savedSessionRef.current.sections.length > 0
      ? savedSessionRef.current.sections
      : [
          { id: 'sec-1', label: 'Intro', startBar: 0, lengthBars: 4 },
          { id: 'sec-2', label: 'Verso', startBar: 4, lengthBars: 4 },
        ]
  );
  const [newSectionLabel, setNewSectionLabel] = useState('Estribillo');
  const [newSectionStartBar, setNewSectionStartBar] = useState(8);
  const [newSectionLengthBars, setNewSectionLengthBars] = useState(4);

  const [prTool, setPrTool] = useState('pencil');
  const [quantizeBeats, setQuantizeBeats] = useState(0.25);
  const [defaultVelocity, setDefaultVelocity] = useState(85);
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [countInRemaining, setCountInRemaining] = useState(0);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);

  const [tracks, setTracks] = useState(() => {
    const restored = normalizeRestoredTracks(savedSessionRef.current?.tracks);
    return restored && restored.length > 0 ? restored : createInitialTracks();
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [bpm, setBpm] = useState(() => savedSessionRef.current?.bpm || 120);
  const [playheadPosition, setPlayheadPosition] = useState(0);
  const [metronomeActive, setMetronomeActive] = useState(false);

  const showNotice = useCallback((title, message) => {
    setDialogModal({ type: 'info', title, message });
  }, []);

  const showConfirm = useCallback((title, message, confirmLabel, onConfirm, secondaryLabel, onSecondary) => {
    setDialogModal({
      type: 'confirm',
      title,
      message,
      confirmLabel: confirmLabel || 'Aceptar',
      onConfirm,
      secondaryLabel,
      onSecondary,
    });
  }, []);

  const audioCtxRef = useRef(null);
  const timelineRef = useRef(null);
  const folderInputRef = useRef(null);
  const projectFileInputRef = useRef(null);
  const animationFrameRef = useRef(null);
  const paneRafRef = useRef(null);
  const activeSourcesRef = useRef([]);
  const metronomeTimerRef = useRef(null);
  const countInTimerRef = useRef(null);
  const analysersRef = useRef(dawEngine.getAnalysersRef());
  const isFirstMountRef = useRef(true);

  const previewAudioRef = useRef(null);
  const draggedItemRef = useRef(null);

  const playStartPositionRef = useRef(0);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;

  const metronomeActiveRef = useRef(metronomeActive);
  metronomeActiveRef.current = metronomeActive;

  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const loopEnabledRef = useRef(loopEnabled);
  loopEnabledRef.current = loopEnabled;

  const loopStartBeatsRef = useRef(loopStartBeats);
  loopStartBeatsRef.current = loopStartBeats;

  const loopEndBeatsRef = useRef(loopEndBeats);
  loopEndBeatsRef.current = loopEndBeats;

  const hasUnsavedChangesRef = useRef(hasUnsavedChanges);
  hasUnsavedChangesRef.current = hasUnsavedChanges;

  const activeTheme = useMemo(
    () => DAW_THEMES.find((t) => t.id === activeThemeId) || DAW_THEMES[0],
    [activeThemeId]
  );

  useEffect(() => {
    const root = document.documentElement;
    Object.entries(activeTheme.vars).forEach(([cssVar, value]) => {
      root.style.setProperty(cssVar, value);
    });
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, activeTheme.id);
    } catch (e) {}
  }, [activeTheme]);

  const buildSerializableProjectData = useCallback(() => {
    return {
      app: 'Bellaudio',
      savedAt: new Date().toISOString(),
      projectName,
      themeId: activeThemeId,
      runtime: runtimeMode,
      bpm,
      loopEnabled,
      loopStartBeats,
      loopEndBeats,
      sections,
      layoutSizes: {
        sidebarWidth,
        bottomPanelHeight,
        trackHeaderWidth,
      },
      tracks: tracks.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        volume: t.volume,
        pan: t.pan,
        eqLow: t.eqLow,
        eqMid: t.eqMid,
        eqHigh: t.eqHigh,
        delayTime: t.delayTime,
        reverbSend: t.reverbSend ?? 0,
        sidechain: t.sidechain ?? 0,
        muted: t.muted,
        solo: t.solo,
        clips: (t.clips || []).map((c) => ({
          id: c.id,
          name: c.name,
          start: c.start,
          width: c.width,
          notes: c.notes || [],
        })),
      })),
    };
  }, [
    projectName,
    activeThemeId,
    runtimeMode,
    bpm,
    loopEnabled,
    loopStartBeats,
    loopEndBeats,
    sections,
    sidebarWidth,
    bottomPanelHeight,
    trackHeaderWidth,
    tracks,
  ]);

  useEffect(() => {
    try {
      const payload = buildSerializableProjectData();
      localStorage.setItem(STORAGE_KEYS.PROJECT_SESSION, JSON.stringify(payload));
    } catch (e) {}

    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    setHasUnsavedChanges(true);
  }, [buildSerializableProjectData]);

  const triggerBlobDownload = useCallback((blob, filename) => {
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.href = url;
    downloadAnchor.download = filename;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }, []);

  const handleSaveProject = useCallback(() => {
    const projectData = buildSerializableProjectData();
    try {
      localStorage.setItem(STORAGE_KEYS.PROJECT_SESSION, JSON.stringify(projectData));
    } catch (e) {}

    const jsonBlob = new Blob([JSON.stringify(projectData, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const safeFileName = (projectName || 'tfg_daw_proyecto')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '_');
    triggerBlobDownload(jsonBlob, `${safeFileName}.json`);
    setHasUnsavedChanges(false);
    setIsFileMenuOpen(false);
  }, [buildSerializableProjectData, projectName, triggerBlobDownload]);

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (!hasUnsavedChangesRef.current) return;
      e.preventDefault();
      e.returnValue =
        'Tienes cambios sin guardar en el proyecto. ¿Quieres guardarlo antes de salir?';
      return e.returnValue;
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    const tauriInvoke = window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke;
    if (isTauriRuntime() && typeof tauriInvoke === 'function') {
      tauriInvoke('plugin:event|listen', {
        event: 'tauri://close-requested',
        target: { kind: 'AnyLabel' },
        handler: 0,
      }).catch(() => {});
    }

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const handleToggleBottomTab = (tabId) => {
    if (isBottomPanelOpen && activeBottomTab === tabId) {
      setIsBottomPanelOpen(false);
      return;
    }
    setActiveBottomTab(tabId);
    setIsBottomPanelOpen(true);
  };

  const getAudioContext = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current =
        dawEngine.ctx || new (window.AudioContext || window.webkitAudioContext)();
      dawEngine.ctx = audioCtxRef.current;
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  };

  const refreshAudioDevices = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      setAudioDeviceStatus('Este navegador no permite listar dispositivos de audio.');
      return;
    }
    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      const hasLabels = devices.some((d) => d.label && d.label.trim() !== '');
      if (!hasLabels && navigator.mediaDevices.getUserMedia) {
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          tempStream.getTracks().forEach((t) => t.stop());
          devices = await navigator.mediaDevices.enumerateDevices();
        } catch (permErr) {
          setAudioDeviceStatus('Permiso de micrófono no concedido; mostrando dispositivos básicos.');
        }
      }

      const inputs = devices.filter((d) => d.kind === 'audioinput');
      const outputs = devices.filter((d) => d.kind === 'audiooutput');
      setAudioInputs(inputs);
      setAudioOutputs(outputs);
      if (hasLabels) setAudioDeviceStatus('Dispositivos sincronizados.');
    } catch (err) {
      setAudioDeviceStatus('No se pudieron cargar los dispositivos de audio.');
    }
  }, []);

  useEffect(() => {
    if (isSettingsOpen) {
      refreshAudioDevices();
    }
  }, [isSettingsOpen, refreshAudioDevices]);

  const handleSelectAudioOutput = async (deviceId) => {
    setSelectedOutputId(deviceId);
    const ctx = getAudioContext();
    if (typeof ctx.setSinkId === 'function') {
      try {
        await ctx.setSinkId(deviceId === 'default' ? '' : deviceId);
        setAudioDeviceStatus('Salida de audio actualizada.');
      } catch (err) {
        setAudioDeviceStatus('No se pudo cambiar la salida de audio en este entorno.');
      }
    } else {
      setAudioDeviceStatus('Salida guardada (setSinkId no soportado en este navegador).');
    }
  };

  const handleSelectAudioInput = async (deviceId) => {
    setSelectedInputId(deviceId);
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId === 'default' ? true : { deviceId: { exact: deviceId } },
      });
      stream.getTracks().forEach((t) => t.stop());
      setAudioDeviceStatus('Entrada de audio verificada y lista.');
    } catch (err) {
      setAudioDeviceStatus('No se pudo activar la entrada seleccionada.');
    }
  };

  const currentBeat = zoom > 0 ? playheadPosition / zoom : 0;
  const currentBar = Math.floor(currentBeat / BEATS_PER_BAR);

  const pushHistory = useCallback(() => {
    const snap = cloneSnapshot(tracksRef.current, sectionsRef.current, {
      loopEnabled: loopEnabledRef.current,
      loopStartBeats: loopStartBeatsRef.current,
      loopEndBeats: loopEndBeatsRef.current,
    });
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const currentSnap = cloneSnapshot(tracksRef.current, sectionsRef.current, {
        loopEnabled: loopEnabledRef.current,
        loopStartBeats: loopStartBeatsRef.current,
        loopEndBeats: loopEndBeatsRef.current,
      });
      setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), currentSnap]);
      setTracks(last.tracks);
      setSections(last.sections);
      if (last.loop) {
        setLoopEnabled(Boolean(last.loop.loopEnabled));
        setLoopStartBeats(last.loop.loopStartBeats ?? 0);
        setLoopEndBeats(last.loop.loopEndBeats ?? 8);
      }
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      const currentSnap = cloneSnapshot(tracksRef.current, sectionsRef.current, {
        loopEnabled: loopEnabledRef.current,
        loopStartBeats: loopStartBeatsRef.current,
        loopEndBeats: loopEndBeatsRef.current,
      });
      setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), currentSnap]);
      setTracks(next.tracks);
      setSections(next.sections);
      if (next.loop) {
        setLoopEnabled(Boolean(next.loop.loopEnabled));
        setLoopStartBeats(next.loop.loopStartBeats ?? 0);
        setLoopEndBeats(next.loop.loopEndBeats ?? 8);
      }
      return prev.slice(0, -1);
    });
  }, []);

  const selectedClipEntry = useMemo(() => {
    for (const track of tracks) {
      const found = (track.clips || []).find((c) => c.id === selectedClipId);
      if (found) {
        return { trackId: track.id, clip: found };
      }
    }
    return null;
  }, [tracks, selectedClipId]);

  const selectedNote = useMemo(() => {
    if (!selectedClipEntry || !selectedNoteId) return null;
    return (selectedClipEntry.clip.notes || []).find((n) => n.id === selectedNoteId) || null;
  }, [selectedClipEntry, selectedNoteId]);

  const activeVelocity = selectedNote
    ? selectedNote.velocity ?? defaultVelocity
    : defaultVelocity;

  const pianoRollTotalBeats = useMemo(() => {
    const clipBeats = selectedClipEntry
      ? Math.ceil((selectedClipEntry.clip.width || zoom * 16) / Math.max(20, zoom))
      : 32;
    const maxNotePx = (selectedClipEntry?.clip?.notes || []).reduce(
      (acc, n) => Math.max(acc, (n.start || 0) + (n.duration || 0)),
      0
    );
    const notesBeats = Math.ceil(maxNotePx / Math.max(20, zoom)) + 8;
    return Math.max(32, clipBeats + 8, notesBeats);
  }, [selectedClipEntry, zoom]);

  const handleUpdateSelectedClipNotes = (nextNotes) => {
    const safeNotes = (Array.isArray(nextNotes) ? nextNotes : []).map((n) => ({
      ...n,
      velocity: typeof n.velocity === 'number' ? n.velocity : defaultVelocity,
    }));

    pushHistory();

    if (!selectedClipEntry) {
      const targetTrack =
        tracksRef.current.find((t) => t.id === 2 || t.name.toLowerCase().includes('synth')) ||
        tracksRef.current[0];
      if (!targetTrack) return;

      const maxEnd = safeNotes.reduce(
        (acc, n) => Math.max(acc, (n.start || 0) + (n.duration || zoom)),
        zoom * 4
      );
      const autoClipId = Date.now();
      const autoClip = {
        id: autoClipId,
        name: 'Clip MIDI',
        start: 0,
        width: Math.max(zoom * 4, maxEnd),
        clipOffset: 0,
        audioBuffer: null,
        notes: safeNotes,
      };

      setTracks((prevTracks) =>
        prevTracks.map((t) =>
          t.id === targetTrack.id ? { ...t, clips: [...t.clips, autoClip] } : t
        )
      );
      setSelectedClipId(autoClipId);
      return;
    }

    const maxNoteEnd = safeNotes.reduce(
      (acc, n) => Math.max(acc, (n.start || 0) + (n.duration || 0)),
      0
    );

    setTracks((prevTracks) =>
      prevTracks.map((t) => {
        if (t.id !== selectedClipEntry.trackId) return t;
        return {
          ...t,
          clips: t.clips.map((c) =>
            c.id === selectedClipEntry.clip.id
              ? {
                  ...c,
                  notes: safeNotes,
                  width: Math.max(c.width, maxNoteEnd),
                }
              : c
          ),
        };
      })
    );
  };

  const handleChangeVelocity = (newVel) => {
    const clamped = Math.max(1, Math.min(100, Number(newVel) || 85));
    if (selectedNote && selectedClipEntry) {
      const updated = (selectedClipEntry.clip.notes || []).map((n) =>
        n.id === selectedNote.id ? { ...n, velocity: clamped } : n
      );
      handleUpdateSelectedClipNotes(updated);
    } else {
      setDefaultVelocity(clamped);
    }
  };

  const handleDuplicateSelectedClip = useCallback(() => {
    if (!selectedClipEntry) return;
    const { trackId, clip } = selectedClipEntry;
    pushHistory();

    setTracks((prevTracks) =>
      prevTracks.map((t) => {
        if (t.id !== trackId) return t;
        const newStart = (clip.start || 0) + (clip.width || zoom * 4);
        const newEnd = newStart + (clip.width || zoom * 4);
        const isOccupied = (t.clips || []).some(
          (c) => newStart < (c.start || 0) + (c.width || 0) && newEnd > (c.start || 0)
        );
        if (isOccupied) return t;

        const newClipId = Date.now() + Math.floor(Math.random() * 1000);
        const duplicatedClip = {
          ...clip,
          id: newClipId,
          name: `${clip.name || 'Clip'} (Copia)`,
          start: newStart,
          notes: (clip.notes || []).map((n, idx) => ({
            ...n,
            id: n.id ? `${n.id}-dup-${idx}` : `note-dup-${Date.now()}-${idx}`,
          })),
        };
        setSelectedClipId(newClipId);
        return { ...t, clips: [...t.clips, duplicatedClip] };
      })
    );
  }, [selectedClipEntry, zoom, pushHistory]);

  const handleSplitSelectedClipAtPlayhead = useCallback(() => {
    if (!selectedClipEntry) return;
    const { trackId, clip } = selectedClipEntry;
    const cStart = clip.start || 0;
    const cWidth = clip.width || 0;
    const relSplit = playheadPosition - cStart;
    if (relSplit <= 8 || relSplit >= cWidth - 8) return;

    pushHistory();
    setTracks((prevTracks) =>
      prevTracks.map((t) => {
        if (t.id !== trackId) return t;
        const nextClips = [];
        for (const c of t.clips || []) {
          if (c.id !== clip.id) {
            nextClips.push(c);
            continue;
          }
          const leftNotes = (c.notes || [])
            .filter((n) => (n.start || 0) < relSplit)
            .map((n) => ({
              ...n,
              duration: Math.max(6, Math.min(n.duration || 16, relSplit - (n.start || 0))),
            }));
          const rightNotes = (c.notes || [])
            .filter((n) => (n.start || 0) >= relSplit)
            .map((n, idx) => ({
              ...n,
              id: n.id ? `${n.id}-r-${idx}` : `note-r-${Date.now()}-${idx}`,
              start: (n.start || 0) - relSplit,
            }));

          nextClips.push(
            { ...c, width: relSplit, notes: leftNotes },
            {
              ...c,
              id: Date.now() + Math.floor(Math.random() * 1000),
              name: `${c.name || 'Clip'} (Parte 2)`,
              start: cStart + relSplit,
              width: cWidth - relSplit,
              notes: rightNotes,
            }
          );
        }
        return { ...t, clips: nextClips };
      })
    );
  }, [selectedClipEntry, playheadPosition, pushHistory]);

  const handleExportMidi = useCallback(() => {
    const midiNotes =
      selectedClipEntry?.clip?.notes && selectedClipEntry.clip.notes.length > 0
        ? selectedClipEntry.clip.notes
        : tracks.flatMap((t) =>
            (t.clips || []).flatMap((c) =>
              (c.notes || []).map((n) => ({
                ...n,
                start: (c.start || 0) + (n.start || 0),
              }))
            )
          );

    if (!midiNotes || midiNotes.length === 0) {
      showNotice(
        'Sin notas MIDI',
        'No hay notas MIDI en la pista o clip seleccionado para exportar a .mid.'
      );
      return;
    }

    const baseName = selectedClipEntry?.clip?.name || projectName || 'bellaudio-midi';
    downloadMidiFile({
      notes: midiNotes,
      bpm,
      zoom,
      filename: `${baseName.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-')}.mid`,
      trackName: baseName,
    });
  }, [selectedClipEntry, tracks, bpm, zoom, projectName, showNotice]);

  const resetProjectState = useCallback(() => {
    stopPlayback();
    pushHistory();
    setProjectName('Nuevo_Proyecto_01');
    setBpm(120);
    setLoopEnabled(false);
    setLoopStartBeats(0);
    setLoopEndBeats(8);
    setPlayheadPosition(0);
    playStartPositionRef.current = 0;
    setSelectedClipId(null);
    setSelectedNoteId(null);
    setSections([
      { id: 'sec-1', label: 'Intro', startBar: 0, lengthBars: 4 },
      { id: 'sec-2', label: 'Verso', startBar: 4, lengthBars: 4 },
    ]);
    setTracks(createInitialTracks());
    try {
      localStorage.removeItem(STORAGE_KEYS.PROJECT_SESSION);
    } catch (e) {}
    setHasUnsavedChanges(false);
    setIsFileMenuOpen(false);
  }, [pushHistory]);

  const handleNewProject = () => {
    setIsFileMenuOpen(false);
    if (hasUnsavedChanges) {
      showConfirm(
        'Cambios sin guardar',
        'Tienes cambios sin guardar en el proyecto actual. ¿Qué quieres hacer antes de crear uno nuevo?',
        'Guardar y crear nuevo',
        () => {
          handleSaveProject();
          resetProjectState();
          setDialogModal(null);
        },
        'Descartar cambios',
        () => {
          resetProjectState();
          setDialogModal(null);
        }
      );
      return;
    }

    showConfirm(
      'Nuevo proyecto',
      '¿Quieres crear un proyecto nuevo desde cero? Se limpiarán las pistas actuales.',
      'Crear proyecto',
      () => {
        resetProjectState();
        setDialogModal(null);
      }
    );
  };

  const handleAddSection = (e) => {
    if (e) e.preventDefault();
    const startBar = Math.max(0, Number(newSectionStartBar) || 0);
    const lengthBars = Math.max(1, Number(newSectionLengthBars) || 4);
    const label = (newSectionLabel || 'Sección').trim();

    pushHistory();
    setSections((prev) => [
      ...prev,
      {
        id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label,
        startBar,
        lengthBars,
      },
    ]);
    setNewSectionStartBar(startBar + lengthBars);
  };

  const handleJumpToSection = (startBar) => {
    const targetPx = Math.max(0, startBar * BEATS_PER_BAR * zoom);
    if (isPlayingRef.current) stopPlayback();
    setPlayheadPosition(targetPx);
    playStartPositionRef.current = targetPx;
  };

  const handleResizeSection = (sectionId, deltaBars) => {
    pushHistory();
    setSections((prev) =>
      prev.map((s) =>
        s.id === sectionId
          ? { ...s, lengthBars: Math.max(1, (s.lengthBars || 4) + deltaBars) }
          : s
      )
    );
  };

  const handleDeleteSection = (sectionId) => {
    pushHistory();
    setSections((prev) => prev.filter((s) => s.id !== sectionId));
  };

  useEffect(() => {
    if (!resizingPane) return;

    const prevSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = resizingPane.type === 'bottom' ? 'row-resize' : 'col-resize';

    const handleMouseMove = (e) => {
      if (paneRafRef.current) cancelAnimationFrame(paneRafRef.current);

      paneRafRef.current = requestAnimationFrame(() => {
        if (resizingPane.type === 'sidebar') {
          const dx = e.clientX - resizingPane.startX;
          const nextW = Math.min(480, Math.max(185, resizingPane.startValue + dx));
          setSidebarWidth(nextW);
        } else if (resizingPane.type === 'bottom') {
          const dy = resizingPane.startY - e.clientY;
          const nextH = Math.min(480, Math.max(150, resizingPane.startValue + dy));
          setBottomPanelHeight(nextH);
        } else if (resizingPane.type === 'trackHeader') {
          const dx = e.clientX - resizingPane.startX;
          const nextTH = Math.min(300, Math.max(130, resizingPane.startValue + dx));
          setTrackHeaderWidth(nextTH);
        }
      });
    };

    const handleMouseUp = () => {
      if (paneRafRef.current) cancelAnimationFrame(paneRafRef.current);
      setResizingPane(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      if (paneRafRef.current) cancelAnimationFrame(paneRafRef.current);
      document.body.style.userSelect = prevSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizingPane]);

  useEffect(() => {
    const timelineEl = timelineRef.current;
    if (!timelineEl) return;

    const handleWheel = (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 6 : -6;
        setZoom((prev) => Math.min(Math.max(prev + delta, 15), 180));
      } else if (e.altKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 6 : -6;
        setTrackHeight((prev) => Math.min(Math.max(prev + delta, 40), 140));
      }
    };

    timelineEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => timelineEl.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    if (!draggingClip) return;

    const handleMouseMove = (e) => {
      const deltaX = e.clientX - draggingClip.startX;
      const snapStep = Math.max(1, zoom / 2);
      const snappedDelta = Math.round(deltaX / snapStep) * snapStep;
      const nextStart = Math.max(0, draggingClip.initialStart + snappedDelta);

      setTracks((prevTracks) =>
        prevTracks.map((t) => {
          if (t.id !== draggingClip.trackId) return t;
          return {
            ...t,
            clips: t.clips.map((c) =>
              c.id === draggingClip.clipId ? { ...c, start: nextStart } : c
            ),
          };
        })
      );
    };

    const handleMouseUp = () => {
      if (draggingClip.initialStart !== undefined) {
        pushHistory();
      }
      setDraggingClip(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [draggingClip, zoom, pushHistory]);

  useEffect(() => {
    if (!resizingClip) return;

    const handleMouseMove = (e) => {
      const deltaX = e.clientX - resizingClip.startX;
      const snapStep = Math.max(1, zoom / 2);
      const minWidth = Math.max(12, zoom / 4);
      const nextWidth = Math.max(
        minWidth,
        Math.round((resizingClip.initialWidth + deltaX) / snapStep) * snapStep
      );

      setTracks((prevTracks) =>
        prevTracks.map((t) => {
          if (t.id !== resizingClip.trackId) return t;
          return {
            ...t,
            clips: t.clips.map((c) =>
              c.id === resizingClip.clipId ? { ...c, width: nextWidth } : c
            ),
          };
        })
      );
    };

    const handleMouseUp = () => {
      pushHistory();
      setResizingClip(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizingClip, zoom, pushHistory]);

  useEffect(() => {
    return () => {
      if (countInTimerRef.current) clearInterval(countInTimerRef.current);
    };
  }, []);

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      try {
        previewAudioRef.current.stop();
      } catch (e) {}
      previewAudioRef.current = null;
    }
  };

  const playClickSound = (ctx) => {
    dawEngine.playClickSound(ctx);
  };

  const stopPlayback = () => {
    if (countInTimerRef.current) {
      clearInterval(countInTimerRef.current);
      countInTimerRef.current = null;
    }
    setCountInRemaining(0);
    setIsRecording(false);
    setIsPlaying(false);
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (metronomeTimerRef.current) {
      clearInterval(metronomeTimerRef.current);
      metronomeTimerRef.current = null;
    }
    dawEngine.stopAll();
    activeSourcesRef.current.forEach((source) => {
      try {
        source.stop();
      } catch (e) {}
    });
    activeSourcesRef.current = [];
  };

  const startAudioPlayback = (ctx, startPx) => {
    activeSourcesRef.current.forEach((source) => {
      try {
        source.stop();
      } catch (e) {}
    });
    activeSourcesRef.current = [];

    const pxPerSec = zoom * (bpm / 60);
    const startTime = ctx.currentTime - startPx / pxPerSec;

    if (metronomeActiveRef.current) {
      const intervalMs = (60 / bpmRef.current) * 1000;
      playClickSound(ctx);
      metronomeTimerRef.current = setInterval(() => {
        if (isPlayingRef.current) playClickSound(ctx);
      }, intervalMs);
    }

    dawEngine.schedulePlayback({
      ctx,
      tracks: tracksRef.current,
      startPx,
      zoom,
      bpm,
      isPlayingRef,
    });

    return startTime;
  };

  const beginPlaybackFromPx = async (startPx, recording = false) => {
    stopPreviewAudio();
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') await ctx.resume();

    setIsPlaying(true);
    setIsRecording(recording);
    setPlayheadPosition(startPx);
    playStartPositionRef.current = startPx;

    const pxPerSec = zoom * (bpm / 60);
    let currentStartTime = startAudioPlayback(ctx, startPx);

    const updatePlayhead = () => {
      if (!isPlayingRef.current) return;

      const elapsed = ctx.currentTime - currentStartTime;
      const currentPx = elapsed * pxPerSec;

      const loopStartPx = Math.max(0, loopStartBeatsRef.current) * zoom;
      const loopEndPx =
        Math.max(loopStartBeatsRef.current + 1, loopEndBeatsRef.current) * zoom;

      if (loopEnabledRef.current && currentPx >= loopEndPx) {
        setPlayheadPosition(loopStartPx);
        currentStartTime = startAudioPlayback(ctx, loopStartPx);
        animationFrameRef.current = requestAnimationFrame(updatePlayhead);
        return;
      }

      let maxTimelineEnd = 3000;
      tracksRef.current.forEach((t) => {
        t.clips.forEach((c) => {
          const cEnd = c.start + c.width;
          if (cEnd > maxTimelineEnd) maxTimelineEnd = cEnd;
        });
      });

      if (!loopEnabledRef.current && currentPx >= maxTimelineEnd) {
        stopPlayback();
        setPlayheadPosition(playStartPositionRef.current);
        return;
      }

      setPlayheadPosition(currentPx);
      animationFrameRef.current = requestAnimationFrame(updatePlayhead);
    };

    animationFrameRef.current = requestAnimationFrame(updatePlayhead);
  };

  const handlePlay = async () => {
    if (isPlayingRef.current || countInRemaining > 0) {
      stopPlayback();
      setPlayheadPosition(playStartPositionRef.current);
      return;
    }
    await beginPlaybackFromPx(playheadPosition, false);
  };

  const handleRecordWithCountIn = async () => {
    if (countInTimerRef.current) {
      clearInterval(countInTimerRef.current);
      countInTimerRef.current = null;
    }
    if (isPlayingRef.current) {
      stopPlayback();
    }

    const ctx = getAudioContext();
    if (ctx.state === 'suspended') await ctx.resume();

    const beatMs = (60 / Math.max(40, Math.min(240, bpmRef.current))) * 1000;
    let left = BEATS_PER_BAR;
    setCountInRemaining(left);
    playClickSound(ctx);

    countInTimerRef.current = setInterval(() => {
      left -= 1;
      if (left > 0) {
        setCountInRemaining(left);
        playClickSound(ctx);
      } else {
        clearInterval(countInTimerRef.current);
        countInTimerRef.current = null;
        setCountInRemaining(0);
        beginPlaybackFromPx(playheadPosition, true);
      }
    }, beatMs);
  };

  const handleStop = () => {
    stopPreviewAudio();
    stopPlayback();
    setPlayheadPosition(0);
    playStartPositionRef.current = 0;
  };

  const handleInsertDemoMidiClip = () => {
    pushHistory();
    const beatPx = zoom;
    const demoClip = {
      id: Date.now(),
      name: 'Demo MIDI Synth',
      start: 0,
      width: beatPx * 4,
      clipOffset: 0,
      audioBuffer: null,
      notes: [
        {
          id: `demo-1-${Date.now()}`,
          semitone: 0,
          start: 0,
          duration: beatPx * 0.9,
          velocity: defaultVelocity,
        },
        {
          id: `demo-2-${Date.now()}`,
          semitone: 4,
          start: beatPx,
          duration: beatPx * 0.9,
          velocity: defaultVelocity,
        },
        {
          id: `demo-3-${Date.now()}`,
          semitone: 7,
          start: beatPx * 2,
          duration: beatPx * 0.9,
          velocity: defaultVelocity,
        },
        {
          id: `demo-4-${Date.now()}`,
          semitone: 12,
          start: beatPx * 3,
          duration: beatPx * 0.9,
          velocity: defaultVelocity,
        },
      ],
    };

    setTracks((prevTracks) =>
      prevTracks.map((t) =>
        t.id === 2 || t.name.toLowerCase().includes('synth')
          ? { ...t, clips: [...t.clips, demoClip] }
          : t
      )
    );
    setSelectedClipId(demoClip.id);
    setActiveBottomTab('piano-roll');
    setIsBottomPanelOpen(true);
  };

  const handleSendDrumPattern = (drumClip) => {
    pushHistory();
    const newClip = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      name: drumClip.name || 'Drum Rack Groove',
      start: drumClip.start ?? 0,
      width: drumClip.width ?? zoom * 4,
      clipOffset: 0,
      audioBuffer: null,
      notes: drumClip.notes || [],
    };

    setTracks((prevTracks) =>
      prevTracks.map((t, idx) =>
        t.id === 1 || idx === 0 ? { ...t, clips: [...t.clips, newClip] } : t
      )
    );
    setSelectedClipId(newClip.id);
  };

  const handleLoadProject = (e) => {
    const fileReader = new FileReader();
    if (e.target.files[0]) {
      fileReader.readAsText(e.target.files[0], 'UTF-8');
      fileReader.onload = (event) => {
        try {
          const parsed = JSON.parse(event.target.result);
          pushHistory();
          if (parsed.projectName) setProjectName(parsed.projectName);
          if (parsed.themeId) setActiveThemeId(parsed.themeId);
          if (parsed.bpm) setBpm(parsed.bpm);
          if (typeof parsed.loopEnabled === 'boolean') setLoopEnabled(parsed.loopEnabled);
          if (typeof parsed.loopStartBeats === 'number')
            setLoopStartBeats(parsed.loopStartBeats);
          if (typeof parsed.loopEndBeats === 'number') setLoopEndBeats(parsed.loopEndBeats);
          if (Array.isArray(parsed.sections)) setSections(parsed.sections);
          if (parsed.layoutSizes) {
            if (parsed.layoutSizes.sidebarWidth)
              setSidebarWidth(parsed.layoutSizes.sidebarWidth);
            if (parsed.layoutSizes.bottomPanelHeight)
              setBottomPanelHeight(parsed.layoutSizes.bottomPanelHeight);
            if (parsed.layoutSizes.trackHeaderWidth)
              setTrackHeaderWidth(parsed.layoutSizes.trackHeaderWidth);
          }
          if (parsed.tracks) setTracks(normalizeRestoredTracks(parsed.tracks) || []);
          setHasUnsavedChanges(false);
          setIsFileMenuOpen(false);
        } catch (err) {
          showNotice(
            'Error al cargar proyecto',
            'El archivo seleccionado no tiene un formato JSON válido de Bellaudio.'
          );
        }
      };
    }
    e.target.value = '';
  };

  const handleExportWav = async () => {
    const hasPlayableContent = tracks.some((t) =>
      (t.clips || []).some((c) => c.audioBuffer || (c.notes && c.notes.length > 0))
    );
    if (!hasPlayableContent) {
      setIsFileMenuOpen(false);
      showNotice(
        'Proyecto vacío',
        'Añade al menos un clip de audio o patrón MIDI antes de exportar a WAV.'
      );
      return;
    }

    try {
      const wavBlob = await dawEngine.renderMixToWavBlob(tracks, zoom, bpm);
      const safeFileName = (projectName || 'bellaudio_mix')
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/gi, '_');
      triggerBlobDownload(wavBlob, `${safeFileName}.wav`);
      setIsFileMenuOpen(false);
    } catch (err) {
      console.error(err);
      showNotice(
        'Error al exportar WAV',
        'No se pudo renderizar la mezcla master. Revisa que los clips de audio estén cargados.'
      );
    }
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handlePlay();
        return;
      }

      if (!selectedClipId) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        pushHistory();
        setTracks((prevTracks) =>
          prevTracks.map((t) => ({
            ...t,
            clips: t.clips.filter((c) => c.id !== selectedClipId),
          }))
        );
        setSelectedClipId(null);
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelectedClip();
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleSplitSelectedClipAtPlayhead();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedClipId,
    bpm,
    zoom,
    tracks,
    playheadPosition,
    handleUndo,
    handleRedo,
    handleSaveProject,
    pushHistory,
    handleDuplicateSelectedClip,
    handleSplitSelectedClipAtPlayhead,
  ]);

  const handleSetPlayhead = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left + timelineRef.current.scrollLeft;
    const snappedX = Math.round(clickX / (zoom / 2)) * (zoom / 2);

    if (isPlayingRef.current) stopPlayback();
    setPlayheadPosition(Math.max(0, snappedX));
    playStartPositionRef.current = Math.max(0, snappedX);
  };

  const loadFolderContents = async (dirHandle) => {
    try {
      if (Array.isArray(dirHandle?.items)) {
        setFolderItems(dirHandle.items);
        setCurrentFolderHandle(dirHandle);
        return;
      }

      const items = [];
      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'directory') {
          items.push({ name: entry.name, kind: 'directory', handle: entry });
        } else if (entry.kind === 'file' && AUDIO_EXT_REGEX.test(entry.name)) {
          items.push({ name: entry.name, kind: 'file', handle: entry });
        }
      }
      items.sort((a, b) =>
        a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1
      );
      setFolderItems(items);
      setCurrentFolderHandle(dirHandle);
    } catch (err) {
      console.error('Error:', err);
    }
  };

  const handleFallbackFolderInputChange = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const firstRel = files[0].webkitRelativePath || '';
    const detectedName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Carpeta Audio';

    const audioItems = files
      .filter((f) => AUDIO_EXT_REGEX.test(f.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((f) => ({
        name: f.name,
        kind: 'file',
        handle: createFileHandleAdapter(f),
      }));

    const virtualFolder = { name: detectedName, items: audioItems };
    setRootHandle(virtualFolder);
    setFolderName(detectedName);
    setFolderHistory([virtualFolder]);
    await loadFolderContents(virtualFolder);
    e.target.value = '';
  };

  const handleSelectFolder = async () => {
    try {
      if (!isTauriRuntime() && typeof window.showDirectoryPicker === 'function') {
        const dirHandle = await window.showDirectoryPicker();
        setRootHandle(dirHandle);
        setFolderName(dirHandle.name);
        setFolderHistory([dirHandle]);
        await loadFolderContents(dirHandle);
        return;
      }

      if (folderInputRef.current) {
        folderInputRef.current.click();
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error('Error al seleccionar carpeta, usando selector de archivos:', err);
        if (folderInputRef.current) folderInputRef.current.click();
      }
    }
  };

  const handleOpenSubfolder = async (subDirHandle) => {
    setFolderHistory((prev) => [...prev, subDirHandle]);
    await loadFolderContents(subDirHandle);
  };

  const handleGoBack = async () => {
    if (folderHistory.length <= 1) return;
    const newHistory = [...folderHistory];
    newHistory.pop();
    const previousFolder = newHistory[newHistory.length - 1];
    setFolderHistory(newHistory);
    await loadFolderContents(previousFolder);
  };

  const playSample = async (fileItem) => {
    stopPreviewAudio();
    try {
      const ctx = getAudioContext();
      const file = await fileItem.handle.getFile();
      const arrayBuffer = await file.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      source.start(0);

      previewAudioRef.current = source;
      setActiveSample(fileItem);
    } catch (err) {}
  };

  const trackColors = [
    'var(--track-color-1)',
    'var(--track-color-4)',
    '#e63946',
    '#f4a261',
    '#2a9d8f',
    '#e76f51',
  ];

  const handleAddTrack = () => {
    pushHistory();
    setTracks((prevTracks) => {
      const nextId =
        prevTracks.length > 0 ? Math.max(...prevTracks.map((t) => t.id)) + 1 : 1;
      const color = trackColors[(nextId - 1) % trackColors.length];
      return [
        ...prevTracks,
        {
          id: nextId,
          name: `Pista ${nextId}`,
          color,
          volume: 0.75,
          pan: 0,
          eqLow: 0,
          eqMid: 0,
          eqHigh: 0,
          delayTime: 0,
          reverbSend: 0,
          sidechain: 0,
          muted: false,
          solo: false,
          clips: [],
        },
      ];
    });
  };

  const updateTrack = (id, updatedFields) => {
    setTracks((prevTracks) =>
      prevTracks.map((t) => (t.id === id ? { ...t, ...updatedFields } : t))
    );
  };

  const deleteTrack = (id) => {
    pushHistory();
    setTracks((prevTracks) => prevTracks.filter((t) => t.id !== id));
  };

  const duplicateTrack = (id) => {
    pushHistory();
    setTracks((prevTracks) => {
      const trackToClone = prevTracks.find((t) => t.id === id);
      if (!trackToClone) return prevTracks;
      const newId = Math.max(...prevTracks.map((t) => t.id)) + 1;
      return [
        ...prevTracks,
        { ...trackToClone, id: newId, name: `${trackToClone.name} (Copia)` },
      ];
    });
  };

  const getClipDataForFile = async (fileHandle) => {
    if (!fileHandle) return { width: zoom * 4, buffer: null };
    try {
      const file = await fileHandle.getFile();
      const arrayBuffer = await file.arrayBuffer();
      const ctx = getAudioContext();
      const buffer = await ctx.decodeAudioData(arrayBuffer);
      const durationInBeats = buffer.duration * (bpm / 60);
      return { width: durationInBeats * zoom, buffer };
    } catch (e) {
      return { width: zoom * 4, buffer: null };
    }
  };

  const handleDropToTrack = async (e, trackId) => {
    e.preventDefault();
    const droppedItem = draggedItemRef.current;
    if (!droppedItem) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const dropX = e.clientX - rect.left;
    const startPosition = Math.floor(dropX / zoom) * zoom;

    const { width: clipWidth, buffer: clipBuffer } = await getClipDataForFile(
      droppedItem.handle
    );
    const endPosition = startPosition + clipWidth;

    setTracks((prevTracks) => {
      const targetTrack = prevTracks.find((t) => t.id === trackId);
      const isOccupied = targetTrack.clips.some(
        (clip) => startPosition < clip.start + clip.width && endPosition > clip.start
      );
      if (isOccupied) {
        draggedItemRef.current = null;
        return prevTracks;
      }

      pushHistory();
      const newClip = {
        id: Date.now(),
        name: droppedItem.name,
        fileHandle: droppedItem.handle,
        audioBuffer: clipBuffer,
        missingAudio: false,
        start: startPosition,
        width: clipWidth,
        clipOffset: 0,
        notes: [],
      };

      setSelectedClipId(newClip.id);
      draggedItemRef.current = null;
      return prevTracks.map((t) =>
        t.id === trackId ? { ...t, clips: [...t.clips, newClip] } : t
      );
    });
  };

  const displayedItems = folderItems.filter((item) =>
    item.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div
      className="daw-container"
      onClick={() => {
        setSelectedClipId(null);
        setIsFileMenuOpen(false);
      }}
    >
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory="true"
        directory=""
        multiple
        onChange={handleFallbackFolderInputChange}
        style={{ display: 'none' }}
      />
      <input
        ref={projectFileInputRef}
        type="file"
        accept=".json"
        onChange={handleLoadProject}
        style={{ display: 'none' }}
      />

      <header className="daw-header">
        <div className="transport-controls" style={{ position: 'relative' }}>
          <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="btn-transport"
              onClick={() => setIsFileMenuOpen((prev) => !prev)}
              style={{
                background: 'var(--accent-dark)',
                border: '1px solid var(--accent-light)',
                color: '#ffffff',
                fontWeight: 'bold',
                fontSize: '11px',
              }}
            >
              Archivo ▾
            </button>

            {isFileMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '115%',
                  left: 0,
                  minWidth: '215px',
                  background: 'var(--bg-panel)',
                  border: '1px solid var(--accent-light)',
                  borderRadius: '8px',
                  padding: '6px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  zIndex: 100,
                  boxShadow: '0 10px 28px rgba(0,0,0,0.55)',
                }}
              >
                <button type="button" onClick={handleNewProject} style={menuItemStyle}>
                  Nuevo Proyecto
                </button>
                <button
                  type="button"
                  onClick={() => projectFileInputRef.current?.click()}
                  style={menuItemStyle}
                >
                  Cargar Proyecto (.json)
                </button>
                <button type="button" onClick={handleSaveProject} style={menuItemStyle}>
                  Guardar Proyecto (.json)
                </button>
                <hr
                  style={{
                    border: 'none',
                    borderTop: '1px solid var(--border-color)',
                    margin: '2px 0',
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    handleExportMidi();
                    setIsFileMenuOpen(false);
                  }}
                  style={menuItemStyle}
                >
                  Exportar Pista MIDI (.mid)
                </button>
                <button type="button" onClick={handleExportWav} style={menuItemStyle}>
                  Exportar Mezcla Master (.wav)
                </button>
              </div>
            )}
          </div>

          <button
            className={`btn-transport ${isPlaying ? 'active-play' : ''}`}
            onClick={handlePlay}
          >
            {isPlaying ? 'PAUSE' : 'PLAY'}
          </button>
          <button className="btn-transport" onClick={handleStop}>
            STOP
          </button>

          <button
            className={`btn-transport ${isRecording || countInRemaining > 0 ? 'active-play' : ''}`}
            onClick={handleRecordWithCountIn}
            style={{
              fontSize: '11px',
              background:
                countInRemaining > 0
                  ? 'var(--accent-light)'
                  : isRecording
                  ? '#dc2626'
                  : 'var(--bg-card)',
              color: countInRemaining > 0 || isRecording ? '#ffffff' : 'var(--text-primary)',
            }}
          >
            {countInRemaining > 0 ? `Cuenta ${countInRemaining}` : 'REC'}
          </button>

          <button
            className={`btn-transport ${loopEnabled ? 'active-play' : ''}`}
            onClick={() => {
              pushHistory();
              setLoopEnabled(!loopEnabled);
            }}
            style={{
              fontSize: '11px',
              background: loopEnabled ? 'var(--accent-primary)' : 'var(--bg-card)',
              color: loopEnabled ? '#ffffff' : 'var(--text-primary)',
            }}
          >
            Loop
          </button>

          <button
            className={`btn-transport ${metronomeActive ? 'active-play' : ''}`}
            onClick={() => setMetronomeActive(!metronomeActive)}
            style={{
              fontSize: '11px',
              background: metronomeActive ? 'var(--accent-primary)' : 'var(--bg-card)',
              color: metronomeActive ? '#ffffff' : 'var(--text-primary)',
            }}
          >
            Click
          </button>

          <div className="bpm-selector">
            <span>BPM</span>
            <input
              type="number"
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value) || 120)}
            />
          </div>

          <button
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Deshacer (Ctrl+Z)"
            style={iconBtnStyle(undoStack.length === 0)}
          >
            ↩
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Rehacer (Ctrl+Y)"
            style={iconBtnStyle(redoStack.length === 0)}
          >
            ↪
          </button>
        </div>

        <div className="project-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Nombre del proyecto"
            style={{
              background: 'var(--bg-input)',
              border: '1px solid var(--border-color)',
              borderRadius: '6px',
              color: 'var(--text-primary)',
              padding: '3px 10px',
              fontSize: '12px',
              fontWeight: 'bold',
              textAlign: 'center',
              width: '185px',
            }}
          />
          <span
            title={
              hasUnsavedChanges
                ? 'Hay cambios pendientes de exportar a .json (autoguardado local activo)'
                : 'Proyecto sincronizado'
            }
            style={{
              fontSize: '10px',
              padding: '2px 7px',
              borderRadius: '999px',
              background: hasUnsavedChanges ? 'var(--active-tint)' : 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: hasUnsavedChanges ? 'var(--accent-light)' : 'var(--text-dim)',
              whiteSpace: 'nowrap',
            }}
          >
            {hasUnsavedChanges ? '● Sin guardar' : '✓ Guardado'}
          </span>
        </div>

        <div
          className="presence-badge"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setIsShortcutsOpen(true)}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-color)',
              borderRadius: '6px',
              padding: '4px 9px',
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 'bold',
            }}
          >
            Atajos
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            style={{
              background: 'var(--accent-primary)',
              color: '#ffffff',
              border: '1px solid var(--accent-light)',
              borderRadius: '6px',
              padding: '4px 10px',
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 'bold',
            }}
          >
            Ajustes
          </button>
        </div>
      </header>

      <main
        className="daw-body"
        style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}
      >
        <aside
          className="daw-sidebar"
          onClick={(e) => e.stopPropagation()}
          style={{
            width: `${sidebarWidth}px`,
            minWidth: `${sidebarWidth}px`,
            maxWidth: `${sidebarWidth}px`,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <h3>Biblioteca Local</h3>
          <button className="btn-select-folder" onClick={handleSelectFolder}>
            {folderName ? folderName : 'Seleccionar Carpeta / Pendrive'}
          </button>

          {currentFolderHandle && (
            <div className="browser-controls">
              <div className="nav-bar">
                <button
                  className="btn-back"
                  onClick={handleGoBack}
                  disabled={folderHistory.length <= 1}
                >
                  ⬅ Atrás
                </button>
                <span className="current-path-label" title={currentFolderHandle.name}>
                  {currentFolderHandle.name}
                </span>
              </div>
              <input
                type="text"
                placeholder="Buscar..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="search-input"
              />
            </div>
          )}

          <div className="file-list-container" style={{ flex: 1, overflowY: 'auto' }}>
            <ul className="file-list">
              {displayedItems.length > 0 ? (
                displayedItems.map((item, index) => (
                  <li
                    key={index}
                    draggable={item.kind === 'file'}
                    onDragStart={() => {
                      if (item.kind === 'file') draggedItemRef.current = item;
                    }}
                    onClick={() =>
                      item.kind === 'directory'
                        ? handleOpenSubfolder(item.handle)
                        : playSample(item)
                    }
                    className={`${item.kind === 'directory' ? 'is-folder' : ''} ${
                      activeSample === item ? 'playing' : ''
                    }`}
                  >
                    <span className="file-icon">
                      {item.kind === 'directory' ? '▸' : '♪'}
                    </span>
                    <span className="file-name">{item.name}</span>
                  </li>
                ))
              ) : (
                <li className="no-files">
                  {folderName ? 'Carpeta vacía' : 'Carga tu librería de sonidos'}
                </li>
              )}
            </ul>
          </div>
        </aside>

        <div
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            setResizingPane({
              type: 'sidebar',
              startX: e.clientX,
              startValue: sidebarWidth,
            });
          }}
          title="Arrastra para redimensionar Biblioteca"
          style={{
            width: '5px',
            cursor: 'col-resize',
            background:
              resizingPane?.type === 'sidebar'
                ? 'var(--accent-light)'
                : 'var(--border-color)',
            flexShrink: 0,
            zIndex: 25,
          }}
        />

        <section
          className="daw-timeline"
          ref={timelineRef}
          onClick={(e) => e.stopPropagation()}
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div className="timeline-toolbar" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <button className="btn-add-track" onClick={handleAddTrack}>
                + Pista
              </button>
              <button className="btn-add-track" onClick={handleInsertDemoMidiClip}>
                + Clip MIDI
              </button>
              <button
                type="button"
                className="btn-add-track"
                disabled={!selectedClipEntry}
                onClick={handleDuplicateSelectedClip}
              >
                ⧉ Duplicar
              </button>
              <button
                type="button"
                className="btn-add-track"
                disabled={!selectedClipEntry}
                onClick={handleSplitSelectedClipAtPlayhead}
              >
                ✂ Dividir
              </button>
            </div>

            {loopEnabled && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px' }}>
                <span style={{ color: 'var(--accent-light)', fontWeight: 'bold' }}>
                  Bucle (Beats):
                </span>
                <input
                  type="number"
                  min={0}
                  max={loopEndBeats - 1}
                  value={loopStartBeats}
                  onChange={(e) => setLoopStartBeats(Math.max(0, Number(e.target.value) || 0))}
                  style={{ width: '44px' }}
                />
                <span>→</span>
                <input
                  type="number"
                  min={loopStartBeats + 1}
                  max={64}
                  value={loopEndBeats}
                  onChange={(e) =>
                    setLoopEndBeats(Math.max(loopStartBeats + 1, Number(e.target.value) || 8))
                  }
                  style={{ width: '44px' }}
                />
              </div>
            )}
          </div>

          <div
            className="song-sections-bar"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              padding: '6px 10px',
              background: 'var(--bg-surface)',
              borderBottom: '1px solid var(--border-color)',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '8px',
                fontSize: '11px',
              }}
            >
              <strong style={{ color: 'var(--accent-light)', letterSpacing: '0.05em' }}>
                SECCIONES
              </strong>
              <select
                value={newSectionLabel}
                onChange={(e) => setNewSectionLabel(e.target.value)}
                style={{
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '4px',
                  padding: '2px 6px',
                  fontSize: '11px',
                }}
              >
                {SECTION_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>

              <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                Compás:
                <input
                  type="number"
                  min={0}
                  max={128}
                  value={newSectionStartBar}
                  onChange={(e) => setNewSectionStartBar(e.target.value)}
                  style={{ width: '44px' }}
                />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                Largo:
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={newSectionLengthBars}
                  onChange={(e) => setNewSectionLengthBars(e.target.value)}
                  style={{ width: '42px' }}
                />
              </label>

              <button
                type="button"
                onClick={handleAddSection}
                style={{
                  background: 'var(--accent-primary)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '3px 8px',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 'bold',
                }}
              >
                + Sección
              </button>
            </div>

            <div
              style={{
                position: 'relative',
                height: '24px',
                width: '3000px',
                marginLeft: `${trackHeaderWidth}px`,
                background: 'var(--bg-card)',
                borderRadius: '4px',
              }}
            >
              {sections.map((sec) => {
                const barWidthPx = BEATS_PER_BAR * zoom;
                const leftPx = (sec.startBar || 0) * barWidthPx;
                const widthPx = Math.max(48, (sec.lengthBars || 4) * barWidthPx - 2);
                const isCurrent =
                  currentBar >= (sec.startBar || 0) &&
                  currentBar < (sec.startBar || 0) + (sec.lengthBars || 4);

                return (
                  <div
                    key={sec.id}
                    onClick={() => handleJumpToSection(sec.startBar || 0)}
                    title={`Ir a ${sec.label} (Compás ${(sec.startBar || 0) + 1})`}
                    style={{
                      position: 'absolute',
                      left: `${leftPx}px`,
                      top: '2px',
                      width: `${widthPx}px`,
                      height: '20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0 6px',
                      borderRadius: '4px',
                      background: isCurrent ? 'var(--accent-primary)' : 'var(--accent-dark)',
                      border: '1px solid var(--accent-light)',
                      color: '#ffffff',
                      fontSize: '10px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      overflow: 'hidden',
                    }}
                  >
                    <span
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {sec.label} · C{(sec.startBar || 0) + 1}
                    </span>
                    <span
                      onClick={(e) => e.stopPropagation()}
                      style={{ display: 'inline-flex', gap: '2px' }}
                    >
                      <button
                        type="button"
                        onClick={() => handleResizeSection(sec.id, -1)}
                        style={tinySecBtnStyle}
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResizeSection(sec.id, 1)}
                        style={tinySecBtnStyle}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSection(sec.id)}
                        style={tinySecBtnStyle}
                      >
                        ×
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="timeline-grid" style={{ gridAutoRows: `${trackHeight}px` }}>
            {tracks.map((track) => (
              <React.Fragment key={track.id}>
                <div
                  className="track-header"
                  style={{
                    borderLeftColor: track.color,
                    width: `${trackHeaderWidth}px`,
                    minWidth: `${trackHeaderWidth}px`,
                    position: 'relative',
                  }}
                >
                  <div className="track-header-top">
                    <input
                      type="text"
                      value={track.name}
                      onChange={(e) => updateTrack(track.id, { name: e.target.value })}
                      className="track-name-input-custom"
                    />
                    <div className="track-inline-buttons">
                      <button
                        className={`btn-ctrl-tiny ${track.muted ? 'active-mute' : ''}`}
                        onClick={() => updateTrack(track.id, { muted: !track.muted })}
                      >
                        M
                      </button>
                      <button
                        className={`btn-ctrl-tiny ${track.solo ? 'active-solo' : ''}`}
                        onClick={() => updateTrack(track.id, { solo: !track.solo })}
                      >
                        S
                      </button>
                    </div>
                  </div>
                  <div className="track-header-bottom">
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={track.volume}
                      onChange={(e) =>
                        updateTrack(track.id, { volume: parseFloat(e.target.value) })
                      }
                      className="track-vol-slider-custom"
                    />
                    <div className="track-actions-tiny">
                      <button onClick={() => duplicateTrack(track.id)} title="Duplicar pista">
                        ⧉
                      </button>
                      <button onClick={() => deleteTrack(track.id)} title="Eliminar pista">
                        ✕
                      </button>
                    </div>
                  </div>

                  <div
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      setResizingPane({
                        type: 'trackHeader',
                        startX: e.clientX,
                        startValue: trackHeaderWidth,
                      });
                    }}
                    title="Arrastra para ajustar ancho de pistas"
                    style={{
                      position: 'absolute',
                      top: 0,
                      right: 0,
                      width: '4px',
                      height: '100%',
                      cursor: 'col-resize',
                      background:
                        resizingPane?.type === 'trackHeader'
                          ? 'var(--accent-light)'
                          : 'transparent',
                    }}
                  />
                </div>

                <div
                  className={`track-lane ${track.muted ? 'is-muted' : ''}`}
                  style={{
                    backgroundSize: `${zoom}px 100%`,
                    width: '3000px',
                    backgroundImage:
                      'linear-gradient(90deg, var(--grid-line) 1px, transparent 1px)',
                  }}
                  onClick={handleSetPlayhead}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                  }}
                  onDrop={(e) => handleDropToTrack(e, track.id)}
                >
                  <div
                    className="track-playhead"
                    style={{
                      left: `${playheadPosition}px`,
                      display: playheadPosition >= 0 ? 'block' : 'none',
                    }}
                  />

                  {track.clips.map((clip) => (
                    <div
                      key={clip.id}
                      className={`timeline-clip ${
                        selectedClipId === clip.id ? 'selected' : ''
                      }`}
                      style={{
                        left: `${clip.start}px`,
                        width: `${clip.width}px`,
                      }}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        setSelectedClipId(clip.id);
                        setDraggingClip({
                          trackId: track.id,
                          clipId: clip.id,
                          startX: e.clientX,
                          initialStart: clip.start,
                        });
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedClipId(clip.id);
                        const laneEl = e.currentTarget.closest('.track-lane');
                        if (laneEl && timelineRef.current) {
                          const rect = laneEl.getBoundingClientRect();
                          const clickX =
                            e.clientX - rect.left + timelineRef.current.scrollLeft;
                          const snappedX = Math.round(clickX / (zoom / 2)) * (zoom / 2);
                          if (isPlayingRef.current) stopPlayback();
                          setPlayheadPosition(Math.max(0, snappedX));
                          playStartPositionRef.current = Math.max(0, snappedX);
                        }
                      }}
                    >
                      {clip.audioBuffer && (
                        <div
                          style={{
                            position: 'absolute',
                            top: '18px',
                            bottom: 0,
                            left: 0,
                            right: 0,
                            overflow: 'hidden',
                            pointerEvents: 'none',
                          }}
                        >
                          <AudioWaveform
                            audioBuffer={clip.audioBuffer}
                            originalWidth={clip.audioBuffer.duration * zoom * (bpm / 60)}
                            clipWidth={clip.width}
                            clipOffset={clip.clipOffset || 0}
                            height={trackHeight - 24}
                            color="var(--accent-light)"
                          />
                        </div>
                      )}
                      {clip.missingAudio && !clip.audioBuffer && (
                        <div
                          style={{
                            position: 'absolute',
                            bottom: '3px',
                            left: '6px',
                            right: '10px',
                            fontSize: '9px',
                            color: 'var(--accent-light)',
                            opacity: 0.85,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            pointerEvents: 'none',
                          }}
                        >
                          Sin audio · Reemplazar muestra
                        </div>
                      )}
                      <div className="clip-header-bar">
                        <span className="clip-title">{clip.name}</span>
                      </div>
                      <div
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          setSelectedClipId(clip.id);
                          setResizingClip({
                            trackId: track.id,
                            clipId: clip.id,
                            startX: e.clientX,
                            initialWidth: clip.width,
                          });
                        }}
                        style={{
                          position: 'absolute',
                          top: 0,
                          right: 0,
                          width: '8px',
                          height: '100%',
                          cursor: 'ew-resize',
                          background: 'var(--border-color)',
                        }}
                      />
                    </div>
                  ))}
                </div>
              </React.Fragment>
            ))}
          </div>
        </section>
      </main>

      {isBottomPanelOpen && (
        <div
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            setResizingPane({
              type: 'bottom',
              startY: e.clientY,
              startValue: bottomPanelHeight,
            });
          }}
          title="Arrastra para ajustar altura del panel inferior"
          style={{
            height: '5px',
            cursor: 'row-resize',
            background:
              resizingPane?.type === 'bottom'
                ? 'var(--accent-light)'
                : 'var(--border-color)',
            flexShrink: 0,
            zIndex: 25,
          }}
        />
      )}

      <footer
        className="daw-bottom-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: isBottomPanelOpen ? `${bottomPanelHeight}px` : 'auto',
          minHeight: isBottomPanelOpen ? `${bottomPanelHeight}px` : 'auto',
          background: 'var(--bg-surface)',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        <div
          className="panel-tabs"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '5px 12px',
            background: 'var(--bg-panel)',
            borderBottom: isBottomPanelOpen ? '1px solid var(--border-color)' : 'none',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {[
              { id: 'drum-rack', label: 'Drum Rack', Icon: DrumPadIcon },
              {
                id: 'piano-roll',
                label: selectedClipEntry
                  ? `Rollo de piano · ${selectedClipEntry.clip.name}`
                  : 'Rollo de piano',
                Icon: PianoKeysIcon,
              },
              { id: 'mixer', label: 'Mezclador', Icon: MixerSlidersIcon },
            ].map(({ id, label, Icon }) => {
              const isActive = isBottomPanelOpen && activeBottomTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={isActive ? 'active' : ''}
                  onClick={() => handleToggleBottomTab(id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '5px 12px',
                    background: isActive ? 'var(--accent-primary)' : 'var(--bg-card)',
                    color: isActive ? '#ffffff' : 'var(--text-primary)',
                    border: isActive
                      ? '1px solid var(--border-active)'
                      : '1px solid var(--border-subtle)',
                    borderRadius: '5px',
                    fontSize: '12px',
                    fontWeight: isActive ? 'bold' : 500,
                    cursor: 'pointer',
                  }}
                >
                  <Icon />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {isBottomPanelOpen && (
            <button
              type="button"
              onClick={() => setIsBottomPanelOpen(false)}
              title="Cerrar cajetín"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '4px 8px',
                borderRadius: '5px',
                background: 'var(--bg-card)',
                color: 'var(--text-dim)',
                border: '1px solid var(--border-subtle)',
                cursor: 'pointer',
              }}
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="4 6 8 10 12 6" />
              </svg>
            </button>
          )}
        </div>

        {isBottomPanelOpen && (
          <div
            className="panel-content"
            style={{
              flex: 1,
              overflow: 'hidden',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {activeBottomTab === 'drum-rack' && (
              <DrumRack
                audioFiles={folderItems.filter((i) => i.kind === 'file').map((f) => f.handle)}
                getAudioContext={getAudioContext}
                zoom={zoom}
                onSendDrumPattern={handleSendDrumPattern}
              />
            )}

            {activeBottomTab === 'piano-roll' && (
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <PianoRoll
                  audioFiles={folderItems
                    .filter((i) => i.kind === 'file')
                    .map((f) => f.handle)}
                  getAudioContext={getAudioContext}
                  isPlaying={isPlaying}
                  isRecording={isRecording}
                  bpm={bpm}
                  playheadPosition={playheadPosition}
                  zoom={zoom}
                  totalBeats={pianoRollTotalBeats}
                  tool={prTool}
                  onChangeTool={setPrTool}
                  quantizeBeats={quantizeBeats}
                  onChangeQuantizeBeats={setQuantizeBeats}
                  quantizeOptions={QUANTIZE_BEAT_OPTIONS}
                  activeVelocity={activeVelocity}
                  isNoteVelocitySelected={Boolean(selectedNote)}
                  onChangeVelocity={handleChangeVelocity}
                  defaultVelocity={defaultVelocity}
                  selectedNoteId={selectedNoteId}
                  onSelectNote={setSelectedNoteId}
                  notes={selectedClipEntry ? selectedClipEntry.clip.notes || [] : []}
                  onChangeNotes={handleUpdateSelectedClipNotes}
                  onUpdatePlayhead={(newPos) => {
                    setPlayheadPosition(newPos);
                    playStartPositionRef.current = newPos;
                  }}
                  onExportMidiClip={(midiClip) => {
                    pushHistory();
                    setTracks((prevTracks) =>
                      prevTracks.map((t) => {
                        if (t.id === 2 || t.name.toLowerCase().includes('synth')) {
                          const newClip = {
                            id: Date.now(),
                            name: midiClip.name,
                            start: midiClip.start,
                            width: midiClip.width,
                            notes: midiClip.notes,
                            audioBuffer: null,
                          };
                          setSelectedClipId(newClip.id);
                          return {
                            ...t,
                            clips: [
                              ...t.clips.filter((c) => c.name !== midiClip.name),
                              newClip,
                            ],
                          };
                        }
                        return t;
                      })
                    );
                  }}
                />
              </div>
            )}

            {activeBottomTab === 'mixer' && (
              <Mixer
                tracks={tracks}
                onUpdateTrack={updateTrack}
                analysersRef={analysersRef}
              />
            )}
          </div>
        )}
      </footer>

      {isSettingsOpen && (
        <div style={modalBackdropStyle} onClick={() => setIsSettingsOpen(false)}>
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
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                style={closeModalBtnStyle}
              >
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
                  onChange={(e) => handleSelectAudioOutput(e.target.value)}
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
                  onChange={(e) => handleSelectAudioInput(e.target.value)}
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
                      onClick={() => setActiveThemeId(theme.id)}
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
                  onClick={refreshAudioDevices}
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
                  onClick={() => setIsSettingsOpen(false)}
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
      )}

      {isShortcutsOpen && (
        <div style={modalBackdropStyle} onClick={() => setIsShortcutsOpen(false)}>
          <div
            style={{
              ...modalCardStyle,
              border: '1px solid var(--accent-light)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, color: 'var(--accent-light)' }}>
                Atajos de Teclado
              </h3>
              <button
                type="button"
                onClick={() => setIsShortcutsOpen(false)}
                style={closeModalBtnStyle}
              >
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
      )}

      {dialogModal && (
        <div style={modalBackdropStyle} onClick={() => setDialogModal(null)}>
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
                {dialogModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setDialogModal(null)}
                style={closeModalBtnStyle}
              >
                ✕
              </button>
            </div>
            <p style={{ margin: '12px 0 18px', fontSize: '12.5px', lineHeight: '1.5' }}>
              {dialogModal.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              {dialogModal.type === 'confirm' && (
                <button
                  type="button"
                  onClick={() => setDialogModal(null)}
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
              {dialogModal.secondaryLabel && (
                <button
                  type="button"
                  onClick={dialogModal.onSecondary}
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
                  {dialogModal.secondaryLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (dialogModal.onConfirm) {
                    dialogModal.onConfirm();
                  } else {
                    setDialogModal(null);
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
                {dialogModal.confirmLabel || 'Entendido'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const menuItemStyle = {
  background: 'transparent',
  color: 'var(--text-primary)',
  border: 'none',
  borderRadius: '6px',
  padding: '7px 10px',
  textAlign: 'left',
  cursor: 'pointer',
  fontSize: '12px',
};

const iconBtnStyle = (disabled) => ({
  background: 'var(--bg-card)',
  color: disabled ? 'var(--text-secondary)' : 'var(--text-primary)',
  opacity: disabled ? 0.45 : 1,
  border: '1px solid var(--border-color)',
  borderRadius: '4px',
  padding: '3px 8px',
  cursor: disabled ? 'not-allowed' : 'pointer',
  fontSize: '12px',
});

const tinySecBtnStyle = {
  background: 'rgba(0,0,0,0.35)',
  color: '#ffffff',
  border: 'none',
  borderRadius: '2px',
  padding: '0 4px',
  cursor: 'pointer',
};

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