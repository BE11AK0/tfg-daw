import { useState, useRef, useEffect, useMemo, useCallback, Fragment } from 'react';
import './DawLayout.css';
import { DrumRack } from './DrumRack';
import { PianoRoll } from './PianoRoll';
import { Mixer } from './Mixer';
import { AudioWaveform } from './AudioWaveform';
import { DrumPadIcon, PianoKeysIcon, MixerSlidersIcon } from './DawIcons';
import { SettingsModal, ShortcutsModal, DialogModal } from './DawModals';
import {
  STORAGE_KEYS,
  SECTION_PRESETS,
  QUANTIZE_BEAT_OPTIONS,
  DAW_THEMES,
} from '../constants/themes';
import { dawEngine } from '../Audio/dawEngine';
import { downloadMidiFile } from '../Audio/midiExporter';

const AUDIO_EXT_REGEX = /\.(wav|mp3|ogg|flac|m4a)$/i;
const BEATS_PER_BAR = 4;
const MAX_HISTORY = 40;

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

function createClipId() {
  return Date.now() + Math.floor(Math.random() * 1000);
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
  } catch {
    return null;
  }
}

function readSavedThemeId() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    if (saved && DAW_THEMES.some((t) => t.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'purple';
}

const createInitialTracks = () => [
  {
    id: 1,
    name: 'Pista 1: Drums',
    type: 'drums',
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
    type: 'synth',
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

export const DawLayout = () => {
  const [initialSession] = useState(() => readSavedSession());

  const [currentFolderHandle, setCurrentFolderHandle] = useState(null);
  const [folderHistory, setFolderHistory] = useState([]);
  const [folderItems, setFolderItems] = useState([]);
  const [folderName, setFolderName] = useState('');
  const [activeSample, setActiveSample] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [runtimeMode] = useState(() => (isTauriRuntime() ? 'Tauri Desktop' : 'Web'));

  const [projectName, setProjectName] = useState(
    () => initialSession?.projectName || 'TFG_Track_01'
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
    () => initialSession?.layoutSizes?.sidebarWidth || 260
  );
  const [bottomPanelHeight, setBottomPanelHeight] = useState(
    () => initialSession?.layoutSizes?.bottomPanelHeight || 260
  );
  const [trackHeaderWidth, setTrackHeaderWidth] = useState(
    () => initialSession?.layoutSizes?.trackHeaderWidth || 170
  );
  const [resizingPane, setResizingPane] = useState(null);

  const [loopEnabled, setLoopEnabled] = useState(
    () => Boolean(initialSession?.loopEnabled)
  );
  const [loopStartBeats, setLoopStartBeats] = useState(
    () => initialSession?.loopStartBeats ?? 0
  );
  const [loopEndBeats, setLoopEndBeats] = useState(
    () => initialSession?.loopEndBeats ?? 8
  );

  const [sections, setSections] = useState(() =>
    Array.isArray(initialSession?.sections) &&
    initialSession.sections.length > 0
      ? initialSession.sections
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
    const restored = normalizeRestoredTracks(initialSession?.tracks);
    return restored && restored.length > 0 ? restored : createInitialTracks();
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [bpm, setBpm] = useState(() => initialSession?.bpm || 120);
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
  const tracksRef = useRef(tracks);
  const sectionsRef = useRef(sections);
  const metronomeActiveRef = useRef(metronomeActive);
  const bpmRef = useRef(bpm);
  const loopEnabledRef = useRef(loopEnabled);
  const loopStartBeatsRef = useRef(loopStartBeats);
  const loopEndBeatsRef = useRef(loopEndBeats);
  const hasUnsavedChangesRef = useRef(hasUnsavedChanges);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    tracksRef.current = tracks;
    sectionsRef.current = sections;
    metronomeActiveRef.current = metronomeActive;
    bpmRef.current = bpm;
    loopEnabledRef.current = loopEnabled;
    loopStartBeatsRef.current = loopStartBeats;
    loopEndBeatsRef.current = loopEndBeats;
    hasUnsavedChangesRef.current = hasUnsavedChanges;
  }, [
    isPlaying,
    tracks,
    sections,
    metronomeActive,
    bpm,
    loopEnabled,
    loopStartBeats,
    loopEndBeats,
    hasUnsavedChanges,
  ]);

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
    } catch {
      // Ignore storage write errors
    }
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
        type: t.type,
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
    } catch {
      // Ignore storage write errors
    }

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
    } catch {
      // Ignore storage write errors
    }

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

  const getAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = dawEngine.ensureContext();
    } else if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const queryAudioDevices = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return {
        inputs: [],
        outputs: [],
        status: 'Este navegador no permite listar dispositivos de audio.',
      };
    }
    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      let hasLabels = devices.some((d) => d.label && d.label.trim() !== '');
      let status = hasLabels ? 'Dispositivos sincronizados.' : '';

      if (!hasLabels && navigator.mediaDevices.getUserMedia) {
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          tempStream.getTracks().forEach((t) => t.stop());
          devices = await navigator.mediaDevices.enumerateDevices();
          hasLabels = devices.some((d) => d.label && d.label.trim() !== '');
          if (hasLabels) status = 'Dispositivos sincronizados.';
        } catch {
          status = 'Permiso de micrófono no concedido; mostrando dispositivos básicos.';
        }
      }

      return {
        inputs: devices.filter((d) => d.kind === 'audioinput'),
        outputs: devices.filter((d) => d.kind === 'audiooutput'),
        status,
      };
    } catch {
      return {
        inputs: [],
        outputs: [],
        status: 'No se pudieron cargar los dispositivos de audio.',
      };
    }
  }, []);

  const refreshAudioDevices = useCallback(async () => {
    const result = await queryAudioDevices();
    setAudioInputs(result.inputs);
    setAudioOutputs(result.outputs);
    if (result.status) setAudioDeviceStatus(result.status);
  }, [queryAudioDevices]);

  useEffect(() => {
    if (!isSettingsOpen) return;
    let cancelled = false;
    queryAudioDevices().then((result) => {
      if (cancelled) return;
      setAudioInputs(result.inputs);
      setAudioOutputs(result.outputs);
      if (result.status) setAudioDeviceStatus(result.status);
    });
    return () => {
      cancelled = true;
    };
  }, [isSettingsOpen, queryAudioDevices]);

  const handleSelectAudioOutput = async (deviceId) => {
    setSelectedOutputId(deviceId);
    const ctx = getAudioContext();
    if (typeof ctx?.setSinkId === 'function') {
      try {
        await ctx.setSinkId(deviceId === 'default' ? '' : deviceId);
        setAudioDeviceStatus('Salida de audio actualizada.');
      } catch {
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
    } catch {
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

  const stopPlayback = useCallback(() => {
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
      } catch {
        // Ignore stopped sources
      }
    });
    activeSourcesRef.current = [];
  }, []);

  const selectedClipEntry = useMemo(() => {
    const foundTrack = tracks.find((t) =>
      (t.clips || []).some((c) => c.id === selectedClipId)
    );
    if (!foundTrack) return null;
    const foundClip = foundTrack.clips.find((c) => c.id === selectedClipId);
    return foundClip ? { trackId: foundTrack.id, clip: foundClip } : null;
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

  const handleUpdateSelectedClipNotes = useCallback(
    (nextNotes, options = {}) => {
      const safeNotes = (Array.isArray(nextNotes) ? nextNotes : []).map((n) => ({
        ...n,
        velocity: typeof n.velocity === 'number' ? n.velocity : defaultVelocity,
      }));

      if (!options?.skipHistory) {
        pushHistory();
      }

      if (!selectedClipEntry) {
        const targetTrack =
          tracksRef.current.find(
            (t) =>
              t.type === 'synth' ||
              t.id === 2 ||
              t.name.toLowerCase().includes('synth')
          ) || tracksRef.current[0];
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
    },
    [defaultVelocity, pushHistory, selectedClipEntry, zoom]
  );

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
    const targetTrack = tracksRef.current.find((t) => t.id === trackId);
    if (!targetTrack) return;

    const newStart = (clip.start || 0) + (clip.width || zoom * 4);
    const newEnd = newStart + (clip.width || zoom * 4);
    const isOccupied = (targetTrack.clips || []).some(
      (c) => newStart < (c.start || 0) + (c.width || 0) && newEnd > (c.start || 0)
    );
    if (isOccupied) return;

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

    pushHistory();
    setTracks((prevTracks) =>
      prevTracks.map((t) =>
        t.id === trackId ? { ...t, clips: [...t.clips, duplicatedClip] } : t
      )
    );
    setSelectedClipId(newClipId);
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
    if (selectedClipEntry?.clip?.notes && selectedClipEntry.clip.notes.length > 0) {
      const parentTrack = tracks.find((t) => t.id === selectedClipEntry.trackId);
      const isDrum = dawEngine._isDrumTrack(parentTrack);
      const baseName = selectedClipEntry.clip.name || projectName || 'bellaudio-midi';
      downloadMidiFile({
        notes: selectedClipEntry.clip.notes,
        bpm,
        zoom,
        filename: `${baseName.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-')}.mid`,
        trackName: baseName,
        isDrum,
      });
      return;
    }

    const midiTracks = tracks
      .map((t) => ({
        name: t.name || `Pista ${t.id}`,
        isDrum: dawEngine._isDrumTrack(t),
        notes: (t.clips || []).flatMap((c) =>
          (c.notes || []).map((n) => ({
            ...n,
            start: (c.start || 0) + (n.start || 0),
          }))
        ),
      }))
      .filter((t) => t.notes.length > 0);

    if (midiTracks.length === 0) {
      showNotice(
        'Sin notas MIDI',
        'No hay notas MIDI en la pista o clip seleccionado para exportar a .mid.'
      );
      return;
    }

    const baseName = projectName || 'bellaudio-midi';
    downloadMidiFile({
      tracks: midiTracks,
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
    } catch {
      // Ignore storage errors
    }
    setHasUnsavedChanges(false);
    setIsFileMenuOpen(false);
  }, [pushHistory, stopPlayback]);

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

  const stopPreviewAudio = useCallback(() => {
    if (previewAudioRef.current) {
      try {
        previewAudioRef.current.stop();
      } catch {
        // Ignore stopped preview
      }
      previewAudioRef.current = null;
    }
  }, []);

  const playClickSound = useCallback((ctx) => {
    dawEngine.playClickSound(ctx);
  }, []);

  const startAudioPlayback = useCallback(
    (ctx, startPx) => {
      activeSourcesRef.current.forEach((source) => {
        try {
          source.stop();
        } catch {
          // Ignore stopped sources
        }
      });
      activeSourcesRef.current = [];

      if (metronomeTimerRef.current) {
        clearInterval(metronomeTimerRef.current);
        metronomeTimerRef.current = null;
      }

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
    },
    [bpm, playClickSound, zoom]
  );

  const beginPlaybackFromPx = useCallback(
    async (startPx, recording = false) => {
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
    },
    [bpm, getAudioContext, startAudioPlayback, stopPlayback, stopPreviewAudio, zoom]
  );

  const handlePlay = useCallback(async () => {
    if (isPlayingRef.current || countInRemaining > 0) {
      stopPlayback();
      return;
    }
    await beginPlaybackFromPx(playheadPosition, false);
  }, [beginPlaybackFromPx, countInRemaining, playheadPosition, stopPlayback]);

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
        t.type === 'synth' || t.id === 2 || t.name.toLowerCase().includes('synth')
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
        t.type === 'drums' || t.id === 1 || idx === 0
          ? { ...t, clips: [...t.clips, newClip] }
          : t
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
        } catch {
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
    handlePlay,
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
    setFolderName(detectedName);
    setFolderHistory([virtualFolder]);
    await loadFolderContents(virtualFolder);
    e.target.value = '';
  };

  const handleSelectFolder = async () => {
    try {
      if (!isTauriRuntime() && typeof window.showDirectoryPicker === 'function') {
        const dirHandle = await window.showDirectoryPicker();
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
    } catch {
      // Ignore sample decode errors during preview
    }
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
    } catch {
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

    const targetTrack = tracksRef.current.find((t) => t.id === trackId);
    if (!targetTrack) {
      draggedItemRef.current = null;
      return;
    }

    const isOccupied = (targetTrack.clips || []).some(
      (clip) => startPosition < clip.start + clip.width && endPosition > clip.start
    );
    if (isOccupied) {
      draggedItemRef.current = null;
      return;
    }

    const newClip = {
      id: createClipId(),
      name: droppedItem.name,
      fileHandle: droppedItem.handle,
      audioBuffer: clipBuffer,
      missingAudio: false,
      start: startPosition,
      width: clipWidth,
      clipOffset: 0,
      notes: [],
    };

    pushHistory();
    setTracks((prevTracks) =>
      prevTracks.map((t) =>
        t.id === trackId ? { ...t, clips: [...t.clips, newClip] } : t
      )
    );
    setSelectedClipId(newClip.id);
    draggedItemRef.current = null;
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
              <Fragment key={track.id}>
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
              </Fragment>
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
                bpm={bpm}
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
                    const targetTrack =
                      tracksRef.current.find(
                        (t) =>
                          t.type === 'synth' ||
                          t.id === 2 ||
                          t.name.toLowerCase().includes('synth')
                      ) || tracksRef.current[0];
                    if (!targetTrack) return;

                    const newClip = {
                      id: Date.now(),
                      name: midiClip.name,
                      start: midiClip.start,
                      width: midiClip.width,
                      notes: midiClip.notes,
                      audioBuffer: null,
                    };

                    pushHistory();
                    setTracks((prevTracks) =>
                      prevTracks.map((t) =>
                        t.id === targetTrack.id
                          ? {
                              ...t,
                              clips: [
                                ...t.clips.filter((c) => c.name !== midiClip.name),
                                newClip,
                              ],
                            }
                          : t
                      )
                    );
                    setSelectedClipId(newClip.id);
                  }}
                />
              </div>
            )}

            {activeBottomTab === 'mixer' && (
              <Mixer
                tracks={tracks}
                onUpdateTrack={updateTrack}
                analysersRef={analysersRef}
                isPlaying={isPlaying}
              />
            )}
          </div>
        )}
      </footer>

      {isSettingsOpen && (
        <SettingsModal
          runtimeMode={runtimeMode}
          selectedOutputId={selectedOutputId}
          audioOutputs={audioOutputs}
          onSelectOutput={handleSelectAudioOutput}
          selectedInputId={selectedInputId}
          audioInputs={audioInputs}
          onSelectInput={handleSelectAudioInput}
          activeThemeId={activeThemeId}
          onSelectTheme={setActiveThemeId}
          audioDeviceStatus={audioDeviceStatus}
          onRefreshDevices={refreshAudioDevices}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}

      {isShortcutsOpen && (
        <ShortcutsModal onClose={() => setIsShortcutsOpen(false)} />
      )}

      {dialogModal && (
        <DialogModal dialog={dialogModal} onClose={() => setDialogModal(null)} />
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