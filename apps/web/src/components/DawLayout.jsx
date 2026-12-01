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

const AudioWaveform = ({
  audioBuffer,
  color = '#c084fc',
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

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;

    const data = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.ceil(data.length / originalWidth));
    const amp = height / 2;

    const offCanvas = document.createElement('canvas');
    offCanvas.width = originalWidth;
    offCanvas.height = height;
    const offCtx = offCanvas.getContext('2d');
    offCtx.fillStyle = color;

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
  const [rootHandle, setRootHandle] = useState(null);
  const [currentFolderHandle, setCurrentFolderHandle] = useState(null);
  const [folderHistory, setFolderHistory] = useState([]);
  const [folderItems, setFolderItems] = useState([]);
  const [folderName, setFolderName] = useState('');
  const [activeSample, setActiveSample] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [runtimeMode] = useState(() => (isTauriRuntime() ? 'Tauri Desktop' : 'Web'));

  const [zoom, setZoom] = useState(50);
  const [trackHeight, setTrackHeight] = useState(64);
  const [selectedClipId, setSelectedClipId] = useState(null);
  const [activeBottomTab, setActiveBottomTab] = useState('drum-rack');
  const [draggingClip, setDraggingClip] = useState(null);
  const [resizingClip, setResizingClip] = useState(null);

  const [sidebarWidth, setSidebarWidth] = useState(260);
  const [bottomPanelHeight, setBottomPanelHeight] = useState(260);
  const [trackHeaderWidth, setTrackHeaderWidth] = useState(170);
  const [resizingPane, setResizingPane] = useState(null);

  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStartBeats, setLoopStartBeats] = useState(0);
  const [loopEndBeats, setLoopEndBeats] = useState(8);

  // Marcadores de secciones de canción (en compases de 4/4)
  const [sections, setSections] = useState([
    { id: 'sec-1', label: 'Intro', startBar: 0, lengthBars: 4 },
    { id: 'sec-2', label: 'Verso', startBar: 4, lengthBars: 4 },
  ]);
  const [newSectionLabel, setNewSectionLabel] = useState('Estribillo');
  const [newSectionStartBar, setNewSectionStartBar] = useState(8);
  const [newSectionLengthBars, setNewSectionLengthBars] = useState(4);

  // Herramientas de Piano Roll, cuantización, velocity, count-in y deshacer/rehacer
  const [prTool, setPrTool] = useState('pencil'); // 'select' | 'pencil' | 'velocity' | 'erase'
  const [quantizeBeats, setQuantizeBeats] = useState(0.25); // 1/4 de beat = semicorchea
  const [defaultVelocity, setDefaultVelocity] = useState(85);
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [countInRemaining, setCountInRemaining] = useState(0);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);

  const [tracks, setTracks] = useState([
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
  ]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [bpm, setBpm] = useState(120);
  const [playheadPosition, setPlayheadPosition] = useState(0);
  const [metronomeActive, setMetronomeActive] = useState(false);

  const audioCtxRef = useRef(null);
  const timelineRef = useRef(null);
  const folderInputRef = useRef(null);
  const animationFrameRef = useRef(null);
  const paneRafRef = useRef(null);
  const activeSourcesRef = useRef([]);
  const metronomeTimerRef = useRef(null);
  const countInTimerRef = useRef(null);
  const analysersRef = useRef(dawEngine.getAnalysersRef());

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

  // Cuantizar notas del clip seleccionado según rejilla en beats (convertida a px usando zoom)
  const handleQuantizeNotes = (stepBeats = quantizeBeats) => {
    if (!selectedClipEntry) return;
    const stepPx = Math.max(2, Number(stepBeats) * zoom);
    const currentNotes = selectedClipEntry.clip.notes || [];
    if (currentNotes.length === 0) return;

    const quantized = currentNotes.map((note) => {
      const snappedStart = Math.max(0, Math.round((note.start || 0) / stepPx) * stepPx);
      const snappedDuration = Math.max(
        stepPx,
        Math.round((note.duration || stepPx) / stepPx) * stepPx
      );
      return {
        ...note,
        start: snappedStart,
        duration: snappedDuration,
        velocity: note.velocity ?? defaultVelocity,
      };
    });

    handleUpdateSelectedClipNotes(quantized);
  };

  // Ajustar velocity de la nota seleccionada o la velocity por defecto para nuevas notas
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

  // Duplicar y dividir clip seleccionado en el cursor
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
        : tracks.flatMap((t) => (t.clips || []).flatMap((c) => c.notes || []));

    if (!midiNotes || midiNotes.length === 0) {
      alert('No hay notas MIDI para exportar a .mid.');
      return;
    }

    const baseName = selectedClipEntry?.clip?.name || 'tfg-patron-midi';
    downloadMidiFile({
      notes: midiNotes,
      bpm,
      zoom,
      filename: `${baseName.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-')}.mid`,
      trackName: baseName,
    });
  }, [selectedClipEntry, tracks, bpm, zoom]);

  // Gestión de marcadores de secciones de canción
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

  // Cuenta atrás de 1 compás (4 pulsos) antes de iniciar la grabación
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

  const triggerBlobDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.href = url;
    downloadAnchor.download = filename;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const handleSaveProject = () => {
    const projectData = {
      app: 'Bellaudio',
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
        clips: t.clips.map((c) => ({
          id: c.id,
          name: c.name,
          start: c.start,
          width: c.width,
          notes: c.notes || [],
        })),
      })),
    };

    const jsonBlob = new Blob([JSON.stringify(projectData, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBlobDownload(jsonBlob, 'tfg_daw_proyecto.json');
  };

  const handleLoadProject = (e) => {
    const fileReader = new FileReader();
    if (e.target.files[0]) {
      fileReader.readAsText(e.target.files[0], 'UTF-8');
      fileReader.onload = (event) => {
        try {
          const parsed = JSON.parse(event.target.result);
          pushHistory();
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
          if (parsed.tracks) setTracks(parsed.tracks);
          alert('¡Proyecto cargado con éxito! 📂✨');
        } catch (err) {
          alert('Error al leer el archivo JSON del proyecto.');
        }
      };
    }
  };

  const handleExportWav = async () => {
    try {
      const wavBlob = await dawEngine.renderMixToWavBlob(tracks, zoom, bpm);
      triggerBlobDownload(wavBlob, 'bellaudio_mix.wav');
    } catch (err) {
      console.error(err);
      alert('Error al exportar el archivo WAV.');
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
    <div className="daw-container" onClick={() => setSelectedClipId(null)}>
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory="true"
        directory=""
        multiple
        onChange={handleFallbackFolderInputChange}
        style={{ display: 'none' }}
      />

      <header className="daw-header">
        <div className="transport-controls">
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
                  ? '#a855f7'
                  : isRecording
                  ? '#7e22ce'
                  : '#27272a',
            }}
          >
            {countInRemaining > 0
              ? `⏱ Count-in ${countInRemaining}`
              : isRecording
              ? '⏺ REC'
              : '⏺ Rec + Count-in'}
          </button>

          <button
            className={`btn-transport ${loopEnabled ? 'active-play' : ''}`}
            onClick={() => {
              pushHistory();
              setLoopEnabled(!loopEnabled);
            }}
            style={{
              fontSize: '11px',
              background: loopEnabled ? '#7e22ce' : '#27272a',
            }}
          >
            🔁 Loop {loopEnabled ? 'ON' : 'OFF'}
          </button>

          <label style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}>
            Ini:
            <input
              type="number"
              min={0}
              max={loopEndBeats - 1}
              value={loopStartBeats}
              onChange={(e) =>
                setLoopStartBeats(Math.max(0, Number(e.target.value) || 0))
              }
              style={{ width: '44px' }}
            />
          </label>

          <label style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}>
            Fin:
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
          </label>

          <button
            className={`btn-transport ${metronomeActive ? 'active-play' : ''}`}
            onClick={() => setMetronomeActive(!metronomeActive)}
            style={{
              fontSize: '11px',
              background: metronomeActive ? '#9333ea' : '#27272a',
            }}
          >
            🔊 Click {metronomeActive ? 'ON' : 'OFF'}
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
            style={{
              background: '#27272a',
              color: undoStack.length === 0 ? '#71717a' : '#e9d5ff',
              border: '1px solid #7c3aed',
              borderRadius: '4px',
              padding: '3px 8px',
              cursor: undoStack.length === 0 ? 'not-allowed' : 'pointer',
              fontSize: '11px',
            }}
          >
            ↩ Undo ({undoStack.length})
          </button>

          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Rehacer (Ctrl+Y)"
            style={{
              background: '#27272a',
              color: redoStack.length === 0 ? '#71717a' : '#e9d5ff',
              border: '1px solid #7c3aed',
              borderRadius: '4px',
              padding: '3px 8px',
              cursor: redoStack.length === 0 ? 'not-allowed' : 'pointer',
              fontSize: '11px',
            }}
          >
            ↪ Redo ({redoStack.length})
          </button>
        </div>

        <div
          className="project-title"
          style={{ display: 'flex', gap: '8px', alignItems: 'center' }}
        >
          <span>Proyecto: TFG_Track_01</span>
          <button
            onClick={handleSaveProject}
            style={{
              background: '#27272a',
              color: '#c084fc',
              border: '1px solid #7c3aed',
              borderRadius: '4px',
              padding: '2px 8px',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            💾 Guardar JSON
          </button>
          <label
            style={{
              background: '#27272a',
              color: '#c084fc',
              border: '1px solid #7c3aed',
              borderRadius: '4px',
              padding: '2px 8px',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            📂 Cargar JSON
            <input
              type="file"
              accept=".json"
              onChange={handleLoadProject}
              style={{ display: 'none' }}
            />
          </label>
          <button
            onClick={handleExportMidi}
            style={{
              background: '#2e1065',
              color: '#f3e8ff',
              border: '1px solid #a855f7',
              borderRadius: '4px',
              padding: '2px 8px',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            🎹 Exportar .MID
          </button>
          <button
            onClick={handleExportWav}
            style={{
              background: '#7c3aed',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              padding: '2px 8px',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            💽 Exportar WAV
          </button>
        </div>

        <div className="presence-badge">
          <span>🟢 {runtimeMode} · 2 usuarios conectados</span>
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
            transition: resizingPane?.type === 'sidebar' ? 'none' : 'box-shadow 140ms ease',
          }}
        >
          <h3>Biblioteca Local</h3>
          <button className="btn-select-folder" onClick={handleSelectFolder}>
            📂 {folderName ? folderName : 'Seleccionar Carpeta / Pendrive'}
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
                  📁 {currentFolderHandle.name}
                </span>
              </div>
              <input
                type="text"
                placeholder="🔍 Buscar..."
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
                      {item.kind === 'directory' ? '📁' : '🎵'}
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
              resizingPane?.type === 'sidebar' ? '#c084fc' : 'rgba(168, 85, 247, 0.22)',
            transition: 'background 140ms ease',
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
          <div className="timeline-toolbar">
            <button className="btn-add-track" onClick={handleAddTrack}>
              + Añadir Pista
            </button>
            <button className="btn-add-track" onClick={handleInsertDemoMidiClip}>
              + Demo MIDI
            </button>
            <button
              type="button"
              className="btn-add-track"
              disabled={!selectedClipEntry}
              onClick={handleDuplicateSelectedClip}
            >
              ⧉ Duplicar Clip
            </button>
            <button
              type="button"
              className="btn-add-track"
              disabled={!selectedClipEntry}
              onClick={handleSplitSelectedClipAtPlayhead}
            >
              ✂ Dividir en Cursor
            </button>
            <div className="timeline-shortcuts">
              <span>Zoom H: Ctrl + 🐭</span>
              <span>Zoom V: Alt + 🐭</span>
              <span>Duplicar: Ctrl + D</span>
              <span>Dividir: Ctrl + B</span>
              <span>Undo/Redo: Ctrl + Z / Y</span>
              <span>Play/Pause: ␣ Space</span>
            </div>
          </div>

          {/* Barra superior de marcadores de secciones de canción */}
          <div
            className="song-sections-bar"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              padding: '6px 10px',
              background: 'rgba(24, 15, 42, 0.88)',
              borderBottom: '1px solid rgba(168, 85, 247, 0.25)',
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
              <strong style={{ color: '#c084fc', letterSpacing: '0.05em' }}>
                SECCIONES
              </strong>
              <select
                value={newSectionLabel}
                onChange={(e) => setNewSectionLabel(e.target.value)}
                style={{
                  background: '#18181b',
                  color: '#f5f3ff',
                  border: '1px solid #7c3aed',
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
                  background: '#7e22ce',
                  color: '#fff',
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
                background: 'rgba(88, 28, 135, 0.18)',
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
                      background: isCurrent
                        ? '#9333ea'
                        : 'rgba(126, 34, 206, 0.55)',
                      border: '1px solid rgba(216, 180, 254, 0.45)',
                      color: '#fff',
                      fontSize: '10px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      overflow: 'hidden',
                    }}
                  >
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {sec.label} · C{(sec.startBar || 0) + 1}
                    </span>
                    <span
                      onClick={(e) => e.stopPropagation()}
                      style={{ display: 'inline-flex', gap: '2px' }}
                    >
                      <button
                        type="button"
                        onClick={() => handleResizeSection(sec.id, -1)}
                        style={{
                          background: 'rgba(0,0,0,0.35)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '2px',
                          padding: '0 4px',
                          cursor: 'pointer',
                        }}
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResizeSection(sec.id, 1)}
                        style={{
                          background: 'rgba(0,0,0,0.35)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '2px',
                          padding: '0 4px',
                          cursor: 'pointer',
                        }}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSection(sec.id)}
                        style={{
                          background: 'rgba(0,0,0,0.35)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '2px',
                          padding: '0 4px',
                          cursor: 'pointer',
                        }}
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
                      <button onClick={() => duplicateTrack(track.id)}>📋</button>
                      <button onClick={() => deleteTrack(track.id)}>✕</button>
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
                        resizingPane?.type === 'trackHeader' ? '#c084fc' : 'transparent',
                    }}
                  />
                </div>

                <div
                  className={`track-lane ${track.muted ? 'is-muted' : ''}`}
                  style={{
                    backgroundSize: `${zoom}px 100%`,
                    width: '3000px',
                    backgroundImage:
                      'linear-gradient(90deg, rgba(255, 255, 255, 0.22) 1px, transparent 1px)',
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
                        transition:
                          draggingClip?.clipId === clip.id ||
                          resizingClip?.clipId === clip.id
                            ? 'none'
                            : 'box-shadow 120ms ease, border-color 120ms ease',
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
                            color="var(--accent-purple-light)"
                          />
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
                          background: 'rgba(233, 213, 255, 0.22)',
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
            resizingPane?.type === 'bottom' ? '#c084fc' : 'rgba(168, 85, 247, 0.25)',
          transition: 'background 140ms ease',
          flexShrink: 0,
          zIndex: 25,
        }}
      />

      <footer
        className="daw-bottom-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: `${bottomPanelHeight}px`,
          minHeight: `${bottomPanelHeight}px`,
          background: 'var(--bg-surface)',
          boxSizing: 'border-box',
          overflow: 'hidden',
        }}
      >
        <div
          className="panel-tabs"
          style={{
            display: 'flex',
            gap: '4px',
            padding: '6px 12px',
            background: 'var(--bg-panel)',
            borderBottom: '1px solid var(--border-color)',
            flexShrink: 0,
          }}
        >
          <button
            className={activeBottomTab === 'drum-rack' ? 'active' : ''}
            onClick={() => setActiveBottomTab('drum-rack')}
            style={{
              padding: '6px 14px',
              background:
                activeBottomTab === 'drum-rack' ? 'var(--accent-purple)' : 'transparent',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              fontWeight: 'bold',
              cursor: 'pointer',
              transition: 'background 140ms ease',
            }}
          >
            Drum Rack (Pads)
          </button>
          <button
            className={activeBottomTab === 'piano-roll' ? 'active' : ''}
            onClick={() => setActiveBottomTab('piano-roll')}
            style={{
              padding: '6px 14px',
              background:
                activeBottomTab === 'piano-roll' ? 'var(--accent-purple)' : 'transparent',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              fontWeight: 'bold',
              cursor: 'pointer',
              transition: 'background 140ms ease',
            }}
          >
            Rollo de piano {selectedClipEntry ? `· ${selectedClipEntry.clip.name}` : ''}
          </button>
          <button
            className={activeBottomTab === 'mixer' ? 'active' : ''}
            onClick={() => setActiveBottomTab('mixer')}
            style={{
              padding: '6px 14px',
              background:
                activeBottomTab === 'mixer' ? 'var(--accent-purple)' : 'transparent',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              fontWeight: 'bold',
              cursor: 'pointer',
              transition: 'background 140ms ease',
            }}
          >
            Mezclador Pro & FX
          </button>
        </div>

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
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                minHeight: 0,
                overflow: 'hidden',
              }}
            >
              {/* Barra flotante de herramientas, cuantización y velocity */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '6px 12px',
                  background: 'rgba(24, 15, 42, 0.94)',
                  borderBottom: '1px solid rgba(168, 85, 247, 0.28)',
                  fontSize: '11px',
                  flexShrink: 0,
                }}
              >
                {[
                  { id: 'select', label: 'Seleccionar' },
                  { id: 'pencil', label: 'Lápiz' },
                  { id: 'velocity', label: 'Velocity' },
                  { id: 'erase', label: 'Borrar' },
                ].map((toolItem) => (
                  <button
                    key={toolItem.id}
                    type="button"
                    onClick={() => setPrTool(toolItem.id)}
                    style={{
                      padding: '4px 9px',
                      borderRadius: '6px',
                      border: '1px solid rgba(216, 180, 254, 0.35)',
                      background:
                        prTool === toolItem.id ? '#9333ea' : 'rgba(88, 28, 135, 0.4)',
                      color: '#fff',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                    }}
                  >
                    {toolItem.label}
                  </button>
                ))}

                <span style={{ opacity: 0.35 }}>|</span>

                <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  Rejilla:
                  <select
                    value={quantizeBeats}
                    onChange={(e) => setQuantizeBeats(Number(e.target.value))}
                    style={{
                      background: '#18181b',
                      color: '#f5f3ff',
                      border: '1px solid #7c3aed',
                      borderRadius: '4px',
                      padding: '2px 6px',
                    }}
                  >
                    {QUANTIZE_BEAT_OPTIONS.map((opt) => (
                      <option key={opt.label} value={opt.beats}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => handleQuantizeNotes(quantizeBeats)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#7e22ce',
                    color: '#fff',
                    cursor: 'pointer',
                    fontWeight: 'bold',
                  }}
                >
                  Cuantizar
                </button>

                <span style={{ opacity: 0.35 }}>|</span>

                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>
                    {selectedNote ? 'Vel. nota' : 'Vel. base'}: <strong>{activeVelocity}</strong>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    value={activeVelocity}
                    onChange={(e) => handleChangeVelocity(Number(e.target.value))}
                    style={{ width: '80px' }}
                  />
                </label>
              </div>

              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <PianoRoll
                  audioFiles={folderItems
                    .filter((i) => i.kind === 'file')
                    .map((f) => f.handle)}
                  getAudioContext={getAudioContext}
                  isPlaying={isPlaying}
                  bpm={bpm}
                  playheadPosition={playheadPosition}
                  zoom={zoom}
                  tool={prTool}
                  quantizeBeats={quantizeBeats}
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
                    alert('¡Clip MIDI enviado a la Pista 2! 🎹');
                  }}
                />
              </div>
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
      </footer>
    </div>
  );
};