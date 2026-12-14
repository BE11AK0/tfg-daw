import { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import { dawEngine } from '../Audio/dawEngine';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MIN_SEMITONE = -24; // C2
const MAX_SEMITONE = 36;  // C7

const SCALES = {
  chromatic: null,
  c_major: [0, 2, 4, 5, 7, 9, 11],
  a_minor: [9, 11, 0, 2, 4, 5, 7],
  f_major: [5, 7, 9, 10, 0, 2, 4]
};

const BASE_KEY_OFFSETS = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  o: 13,
  l: 14
};

function semitoneToLabel(semitone) {
  const midi = 60 + semitone;
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

function isBlackSemitone(semitone) {
  const midi = 60 + semitone;
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}

function isInScale(semitone, scaleKey) {
  const allowed = SCALES[scaleKey];
  if (!allowed) return true;
  const pitchClass = (((60 + semitone) % 12) + 12) % 12;
  return allowed.includes(pitchClass);
}

function velocityToPreviewGain(velocity = 85) {
  const clamped = Math.max(1, Math.min(100, Number(velocity) || 85));
  return Math.pow(clamped / 100, 1.4);
}

export const PianoRoll = ({
  bpm = 120,
  zoom = 50,
  playheadPosition = 0,
  isPlaying = false,
  tool = 'pencil',
  onChangeTool,
  quantizeBeats,
  onChangeQuantizeBeats,
  activeVelocity = 85,
  isNoteVelocitySelected = false,
  onChangeVelocity,
  defaultVelocity = 85,
  selectedNoteId: externalSelectedNoteId,
  onSelectNote,
  notes: externalNotes,
  onChangeNotes,
  onUpdatePlayhead,
  onExportMidiClip,
  totalBeats = 32,
  rowHeight = 20
}) => {
  const scrollContainerRef = useRef(null);
  const gridRef = useRef(null);
  const [localNotes, setLocalNotes] = useState([]);
  const [localStepBeats, setLocalStepBeats] = useState(0.25);
  const stepBeats =
    typeof quantizeBeats === 'number' && quantizeBeats > 0 ? quantizeBeats : localStepBeats;
  const [scaleKey, setScaleKey] = useState('c_major');
  const [octaveOffset, setOctaveOffset] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [internalSelectedNoteId, setInternalSelectedNoteId] = useState(null);
  const [clipboardNotes, setClipboardNotes] = useState([]);
  const [pasteCount, setPasteCount] = useState(0);
  const [activeKeyboardSemitone, setActiveKeyboardSemitone] = useState(null);
  const [dragState, setDragState] = useState(null);

  const recordStartTimeRef = useRef(null);
  const recordCursorPxRef = useRef(0);
  const notesRef = useRef([]);
  const activeHeldNotesRef = useRef({});
  const dragHistorySavedRef = useRef(false);
  const playheadRef = useRef(playheadPosition);
  const isPlayingRef = useRef(isPlaying);
  const isRecordingRef = useRef(isRecording);

  useEffect(() => {
    playheadRef.current = playheadPosition;
  }, [playheadPosition]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  const handleStepBeatsChange = (nextBeats) => {
    const valid = Number(nextBeats) > 0 ? Number(nextBeats) : 0.25;
    setLocalStepBeats(valid);
    if (typeof onChangeQuantizeBeats === 'function') {
      onChangeQuantizeBeats(valid);
    }
  };

  const selectedNoteId =
    externalSelectedNoteId !== undefined ? externalSelectedNoteId : internalSelectedNoteId;

  const setSelectedNoteId = useCallback(
    (idOrUpdater) => {
      const nextId =
        typeof idOrUpdater === 'function' ? idOrUpdater(selectedNoteId) : idOrUpdater;
      setInternalSelectedNoteId(nextId);
      if (typeof onSelectNote === 'function') {
        onSelectNote(nextId);
      }
    },
    [selectedNoteId, onSelectNote]
  );

  const isControlled = Array.isArray(externalNotes) && typeof onChangeNotes === 'function';
  const notes = isControlled ? externalNotes : localNotes;

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  const commitNotes = useCallback(
    (updater, options = {}) => {
      if (isControlled) {
        const next = typeof updater === 'function' ? updater(notesRef.current) : updater;
        notesRef.current = next;
        onChangeNotes(next, options);
      } else {
        setLocalNotes(updater);
      }
    },
    [isControlled, onChangeNotes]
  );

  const previewNoteWithVelocity = useCallback((semitone, durationSec = 0.25, velocity = 85) => {
    const gainVal = velocityToPreviewGain(velocity);
    dawEngine.previewSemitone(semitone, durationSec, gainVal);
  }, []);

  useEffect(() => {
    if (!scrollContainerRef.current) return;
    const c4RowIndex = MAX_SEMITONE - 6;
    scrollContainerRef.current.scrollTop = Math.max(0, c4RowIndex * rowHeight);
  }, [rowHeight]);

  const pixelsPerBeat = Math.max(20, zoom);
  const stepPx = Math.max(4, stepBeats * pixelsPerBeat);
  const maxGridPx = Math.max(32, totalBeats) * pixelsPerBeat;

  const semitones = useMemo(() => {
    const list = [];
    for (let s = MAX_SEMITONE; s >= MIN_SEMITONE; s--) {
      list.push(s);
    }
    return list;
  }, []);

  const snapPx = useCallback(
    (px) => {
      const clamped = Math.max(0, Math.min(maxGridPx - stepPx, px));
      return Math.round(clamped / stepPx) * stepPx;
    },
    [maxGridPx, stepPx]
  );

  const clampSemitone = useCallback((semi) => {
    return Math.max(MIN_SEMITONE, Math.min(MAX_SEMITONE, semi));
  }, []);

  const getLiveCursorPx = useCallback(() => {
    const currentHead = playheadRef.current || 0;
    if (isPlayingRef.current && currentHead > 0) {
      return Math.max(0, Math.min(maxGridPx - stepPx, currentHead));
    }
    if (isRecordingRef.current) {
      if (recordStartTimeRef.current === null) {
        recordStartTimeRef.current = performance.now();
        recordCursorPxRef.current = currentHead;
      }
      const elapsedSec = Math.max(0, (performance.now() - recordStartTimeRef.current) / 1000);
      const pxPerSec = Math.max(1, pixelsPerBeat * (bpm / 60));
      return Math.max(
        0,
        Math.min(maxGridPx - stepPx, recordCursorPxRef.current + elapsedSec * pxPerSec)
      );
    }
    return snapPx(currentHead);
  }, [bpm, maxGridPx, pixelsPerBeat, snapPx, stepPx]);

  const startHoldingLiveNote = useCallback(
    (semitone) => {
      const safeSemi = clampSemitone(semitone);
      setActiveKeyboardSemitone(safeSemi);
      previewNoteWithVelocity(safeSemi, 0.85, defaultVelocity);

      if (!isPlayingRef.current && !isRecordingRef.current) return;
      if (activeHeldNotesRef.current[safeSemi]) return;

      const rawStart = getLiveCursorPx();
      const startPx = Math.max(0, Math.min(maxGridPx - stepPx, rawStart));
      const newId = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      activeHeldNotesRef.current[safeSemi] = {
        id: newId,
        startPx,
        startTimeMs: performance.now()
      };

      const createdNote = {
        id: newId,
        semitone: safeSemi,
        start: startPx,
        duration: stepPx,
        velocity: defaultVelocity
      };

      commitNotes((prev) => [...prev, createdNote]);
      setSelectedNoteId(newId);
    },
    [
      clampSemitone,
      previewNoteWithVelocity,
      defaultVelocity,
      getLiveCursorPx,
      maxGridPx,
      stepPx,
      commitNotes,
      setSelectedNoteId
    ]
  );

  const stopHoldingLiveNote = useCallback(
    (semitone) => {
      const safeSemi = clampSemitone(semitone);
      setActiveKeyboardSemitone((prev) => (prev === safeSemi ? null : prev));

      const held = activeHeldNotesRef.current[safeSemi];
      if (!held) return;
      delete activeHeldNotesRef.current[safeSemi];

      const pxPerSec = Math.max(1, pixelsPerBeat * (bpm / 60));
      const elapsedSec = Math.max(0.05, (performance.now() - held.startTimeMs) / 1000);
      const timeBasedEnd = held.startPx + elapsedSec * pxPerSec;
      const cursorEnd = getLiveCursorPx();
      const finalEnd = Math.max(timeBasedEnd, cursorEnd);
      const rawDur = Math.max(stepPx, finalEnd - held.startPx);
      const snappedDur = Math.max(stepPx, Math.round(rawDur / stepPx) * stepPx);

      commitNotes(
        (prev) =>
          prev.map((n) =>
            n.id === held.id
              ? {
                  ...n,
                  duration: Math.min(snappedDur, Math.max(stepPx, maxGridPx - n.start))
                }
              : n
          ),
        { skipHistory: true }
      );
    },
    [clampSemitone, pixelsPerBeat, bpm, getLiveCursorPx, stepPx, commitNotes, maxGridPx]
  );

  useEffect(() => {
    const interval = setInterval(() => {
      const heldEntries = Object.entries(activeHeldNotesRef.current);
      if (heldEntries.length === 0) return;

      const pxPerSec = Math.max(1, pixelsPerBeat * (bpm / 60));
      const now = performance.now();

      commitNotes(
        (prev) =>
          prev.map((n) => {
            const match = heldEntries.find(([, info]) => info.id === n.id);
            if (!match) return n;
            const info = match[1];
            const elapsedSec = Math.max(0.04, (now - info.startTimeMs) / 1000);
            const liveEnd = Math.max(playheadRef.current || 0, info.startPx + elapsedSec * pxPerSec);
            const liveDur = Math.max(stepPx, liveEnd - info.startPx);
            return {
              ...n,
              duration: Math.min(liveDur, Math.max(stepPx, maxGridPx - n.start))
            };
          }),
        { skipHistory: true }
      );
    }, 30);

    return () => clearInterval(interval);
  }, [pixelsPerBeat, bpm, stepPx, maxGridPx, commitNotes]);

  const toggleRecording = () => {
    setIsRecording((prev) => {
      const next = !prev;
      if (next) {
        recordStartTimeRef.current = performance.now();
        recordCursorPxRef.current = snapPx(playheadPosition || 0);
      } else {
        recordStartTimeRef.current = null;
      }
      return next;
    });
  };

  const deleteSelectedNote = useCallback(() => {
    if (!selectedNoteId) return;
    commitNotes((prev) => prev.filter((n) => n.id !== selectedNoteId));
    setSelectedNoteId(null);
  }, [selectedNoteId, commitNotes, setSelectedNoteId]);

  const copySelectedNote = useCallback(() => {
    const target = notes.find((n) => n.id === selectedNoteId) || notes[notes.length - 1];
    if (!target) return;
    setClipboardNotes([
      {
        semitone: target.semitone,
        start: target.start,
        duration: target.duration,
        velocity: target.velocity ?? defaultVelocity
      }
    ]);
    setPasteCount(0);
    previewNoteWithVelocity(target.semitone, 0.16, target.velocity ?? defaultVelocity);
  }, [notes, selectedNoteId, defaultVelocity, previewNoteWithVelocity]);

  const pasteClipboardNotes = useCallback(() => {
    if (!clipboardNotes || clipboardNotes.length === 0) return;
    const nextPasteIndex = pasteCount + 1;
    const baseStart =
      playheadPosition > 0
        ? snapPx(playheadPosition)
        : snapPx(clipboardNotes[0].start + stepPx * 2 * nextPasteIndex);

    const minStart = Math.min(...clipboardNotes.map((n) => n.start));
    let firstNewId = null;

    const created = clipboardNotes.map((n, idx) => {
      const offset = n.start - minStart;
      const start = Math.max(0, Math.min(maxGridPx - n.duration, snapPx(baseStart + offset)));
      const duration = Math.max(stepPx, Math.min(maxGridPx - start, n.duration));
      const id = `paste-${Date.now()}-${nextPasteIndex}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      if (idx === 0) firstNewId = id;
      return {
        id,
        semitone: n.semitone,
        start,
        duration,
        velocity: n.velocity ?? defaultVelocity
      };
    });

    previewNoteWithVelocity(created[0].semitone, 0.25, created[0].velocity);
    setPasteCount(nextPasteIndex);
    commitNotes((prev) => [...prev, ...created]);
    if (firstNewId) setSelectedNoteId(firstNewId);
  }, [
    clipboardNotes,
    maxGridPx,
    pasteCount,
    playheadPosition,
    snapPx,
    stepPx,
    defaultVelocity,
    previewNoteWithVelocity,
    commitNotes,
    setSelectedNoteId
  ]);

  const handleQuantizeAll = () => {
    commitNotes((prev) =>
      prev.map((n) => {
        const qStart = snapPx(n.start);
        const qDur = Math.max(
          stepPx,
          Math.min(maxGridPx - qStart, Math.round(n.duration / stepPx) * stepPx)
        );
        return { ...n, start: qStart, duration: qDur, velocity: n.velocity ?? defaultVelocity };
      })
    );
  };

  const handleInsertTriadChord = () => {
    const baseSemi = clampSemitone(octaveOffset);
    const chordSemitones = [baseSemi, clampSemitone(baseSemi + 4), clampSemitone(baseSemi + 7)];
    const startPx = snapPx(playheadPosition || 0);
    const durPx = Math.max(stepPx, pixelsPerBeat * 2);
    const created = chordSemitones.map((semi, idx) => ({
      id: `chord-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      semitone: semi,
      start: startPx,
      duration: durPx,
      velocity: defaultVelocity
    }));
    previewNoteWithVelocity(baseSemi, 0.35, defaultVelocity);
    commitNotes((prev) => [...prev, ...created]);
    if (created[0]) setSelectedNoteId(created[0].id);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.repeat) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;

      if (e.ctrlKey || e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'c') {
          e.preventDefault();
          copySelectedNote();
          return;
        }
        if (lower === 'v') {
          e.preventDefault();
          pasteClipboardNotes();
          return;
        }
        if (lower === 'x') {
          e.preventDefault();
          copySelectedNote();
          deleteSelectedNote();
          return;
        }
        return;
      }

      if (e.altKey) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelectedNote();
        return;
      }

      const key = e.key.toLowerCase();

      if (key === 'z') {
        e.preventDefault();
        setOctaveOffset((prev) => Math.max(-24, prev - 12));
        return;
      }
      if (key === 'x') {
        e.preventDefault();
        setOctaveOffset((prev) => Math.min(24, prev + 12));
        return;
      }

      if (key in BASE_KEY_OFFSETS) {
        e.preventDefault();
        const semi = clampSemitone(BASE_KEY_OFFSETS[key] + octaveOffset);
        startHoldingLiveNote(semi);
      }
    };

    const handleKeyUp = (e) => {
      const key = e.key?.toLowerCase();
      if (!key || !(key in BASE_KEY_OFFSETS)) return;
      const semi = clampSemitone(BASE_KEY_OFFSETS[key] + octaveOffset);
      stopHoldingLiveNote(semi);
    };

    const handleBlur = () => {
      Object.keys(activeHeldNotesRef.current).forEach((s) => {
        stopHoldingLiveNote(Number(s));
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    copySelectedNote,
    pasteClipboardNotes,
    deleteSelectedNote,
    octaveOffset,
    clampSemitone,
    startHoldingLiveNote,
    stopHoldingLiveNote
  ]);

  useEffect(() => {
    if (!dragState) return;
    dragHistorySavedRef.current = dragState.mode === 'create-stretch';

    const handleMouseMove = (e) => {
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const deltaRows = Math.round(dy / rowHeight);
      const shouldSkipHistory = dragHistorySavedRef.current;
      if (!dragHistorySavedRef.current) {
        dragHistorySavedRef.current = true;
      }

      if (dragState.mode === 'velocity') {
        const deltaVel = Math.round(-dy * 0.8);
        const nextVel = Math.max(5, Math.min(100, dragState.initialVelocity + deltaVel));
        commitNotes(
          (prev) =>
            prev.map((n) => (n.id === dragState.noteId ? { ...n, velocity: nextVel } : n)),
          { skipHistory: shouldSkipHistory }
        );
        return;
      }

      if (dragState.mode === 'move') {
        const nextStart = snapPx(dragState.initialStart + dx);
        const nextSemitone = clampSemitone(dragState.initialSemitone - deltaRows);

        commitNotes(
          (prev) =>
            prev.map((n) =>
              n.id === dragState.noteId
                ? {
                    ...n,
                    start: Math.min(nextStart, Math.max(0, maxGridPx - n.duration)),
                    semitone: nextSemitone
                  }
                : n
            ),
          { skipHistory: shouldSkipHistory }
        );
      } else if (dragState.mode === 'resize' || dragState.mode === 'create-stretch') {
        const rawDur = dragState.initialDuration + dx;
        const snappedDur = Math.max(stepPx, Math.round(rawDur / stepPx) * stepPx);

        commitNotes(
          (prev) =>
            prev.map((n) =>
              n.id === dragState.noteId
                ? {
                    ...n,
                    duration: Math.min(snappedDur, Math.max(stepPx, maxGridPx - n.start))
                  }
                : n
            ),
          { skipHistory: shouldSkipHistory }
        );
      }
    };

    const handleMouseUp = () => {
      dragHistorySavedRef.current = false;
      setDragState(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragState, rowHeight, snapPx, clampSemitone, maxGridPx, stepPx, commitNotes]);

  const handleGridMouseDown = (e) => {
    if (e.button !== 0 || !gridRef.current) return;
    const rect = gridRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const rowIndex = Math.floor(y / rowHeight);
    const semitone = semitones[rowIndex];
    if (semitone === undefined) return;

    const startPx = snapPx(x);
    const existing = notes.find(
      (n) => n.semitone === semitone && startPx >= n.start && startPx < n.start + n.duration
    );

    if (existing) {
      setSelectedNoteId(existing.id);
      if (tool === 'erase') {
        commitNotes((prev) => prev.filter((n) => n.id !== existing.id));
        return;
      }
      if (tool === 'velocity') {
        previewNoteWithVelocity(existing.semitone, 0.2, existing.velocity ?? defaultVelocity);
        setDragState({
          mode: 'velocity',
          noteId: existing.id,
          startX: e.clientX,
          startY: e.clientY,
          initialVelocity: existing.velocity ?? defaultVelocity
        });
        return;
      }
      previewNoteWithVelocity(existing.semitone, 0.25, existing.velocity ?? defaultVelocity);
      setDragState({
        mode: 'move',
        noteId: existing.id,
        startX: e.clientX,
        startY: e.clientY,
        initialStart: existing.start,
        initialSemitone: existing.semitone
      });
      return;
    }

    if (tool !== 'pencil') {
      setSelectedNoteId(null);
      return;
    }

    const defaultDur = Math.max(stepPx, Math.round((pixelsPerBeat * 0.5) / stepPx) * stepPx);
    const clampedStart = Math.min(startPx, Math.max(0, maxGridPx - defaultDur));
    const newNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      semitone,
      start: clampedStart,
      duration: Math.min(defaultDur, Math.max(stepPx, maxGridPx - clampedStart)),
      velocity: defaultVelocity
    };

    previewNoteWithVelocity(newNote.semitone, 0.25, newNote.velocity);
    setSelectedNoteId(newNote.id);
    commitNotes((prev) => [...prev, newNote]);
    setDragState({
      mode: 'create-stretch',
      noteId: newNote.id,
      startX: e.clientX,
      startY: e.clientY,
      initialDuration: newNote.duration
    });
  };

  const handleNoteContextMenu = (e, noteId) => {
    e.preventDefault();
    e.stopPropagation();
    commitNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (selectedNoteId === noteId) setSelectedNoteId(null);
  };

  const handleSendToTrack = () => {
    if (!onExportMidiClip || notes.length === 0) return;
    const maxEnd = notes.reduce((acc, n) => Math.max(acc, n.start + n.duration), pixelsPerBeat * 4);
    onExportMidiClip({
      name: 'Patrón Piano Roll',
      start: 0,
      width: Math.max(pixelsPerBeat * 2, maxEnd),
      notes: notes.map(({ id, semitone, start, duration, velocity }) => ({
        id: id || `note-${semitone}-${start}`,
        semitone,
        start,
        duration,
        velocity: velocity ?? defaultVelocity
      }))
    });
  };

  const gridWidth = maxGridPx;
  const gridHeight = semitones.length * rowHeight;
  const octaveLabel =
    octaveOffset === 0
      ? 'Oct 0 (C4)'
      : `${octaveOffset > 0 ? '+' : ''}${octaveOffset / 12} Oct (${semitoneToLabel(octaveOffset)})`;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--bg-timeline)',
        color: 'var(--text-main)'
      }}
    >
      <div
        style={{
          display: 'flex',
          gap: '6px',
          alignItems: 'center',
          padding: '5px 10px',
          borderBottom: '1px solid var(--border-subtle)',
          fontSize: '11px',
          flexWrap: 'wrap',
          background: 'var(--bg-bar)',
          flexShrink: 0
        }}
      >
        {typeof onChangeTool === 'function' && (
          <>
            {[
              { id: 'select', label: 'Seleccionar' },
              { id: 'pencil', label: 'Lápiz' },
              { id: 'velocity', label: 'Velocity' },
              { id: 'erase', label: 'Borrar' },
            ].map((toolItem) => (
              <button
                key={toolItem.id}
                type="button"
                onClick={() => onChangeTool(toolItem.id)}
                style={{
                  padding: '3px 8px',
                  borderRadius: '4px',
                  border: '1px solid var(--accent-light)',
                  background:
                    tool === toolItem.id ? 'var(--accent-primary)' : 'var(--accent-dark)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '11px'
                }}
              >
                {toolItem.label}
              </button>
            ))}
            <span style={{ opacity: 0.35 }}>|</span>
          </>
        )}

        <button
          type="button"
          onClick={toggleRecording}
          style={{
            background: isRecording ? 'var(--purple-500)' : 'var(--bg-card)',
            color: isRecording ? '#ffffff' : 'var(--text-main)',
            border: isRecording
              ? '1px solid var(--text-main)'
              : '1px solid var(--border-active)',
            borderRadius: '4px',
            padding: '3px 9px',
            cursor: 'pointer',
            fontWeight: 700,
            fontSize: '11px'
          }}
        >
          {isRecording ? '● Grabando...' : '● Grabar'}
        </button>

        <span
          style={{
            padding: '2px 7px',
            borderRadius: '4px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--purple-400)',
            fontSize: '10px',
            fontWeight: 600
          }}
        >
          {octaveLabel} · Z/X
        </span>

        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-dim)' }}>
          Rejilla:
          <select
            value={stepBeats}
            onChange={(e) => handleStepBeatsChange(Number(e.target.value))}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-main)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              padding: '2px 6px',
              fontSize: '11px'
            }}
          >
            <option value={1}>1/4 (Beat)</option>
            <option value={0.5}>1/8 (Corchea)</option>
            <option value={0.25}>1/16 (Semicorchea)</option>
            <option value={0.125}>1/32 (Fusa)</option>
          </select>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-dim)' }}>
          Escala:
          <select
            value={scaleKey}
            onChange={(e) => setScaleKey(e.target.value)}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-main)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              padding: '2px 6px',
              fontSize: '11px'
            }}
          >
            <option value="c_major">Do Mayor</option>
            <option value="a_minor">La Menor</option>
            <option value="f_major">Fa Mayor</option>
            <option value="chromatic">Cromática</option>
          </select>
        </label>

        {typeof onChangeVelocity === 'function' && (
          <label style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-dim)' }}>
            <span>
              {isNoteVelocitySelected ? 'Vel. nota' : 'Vel. base'}:{' '}
              <strong style={{ color: 'var(--text-main)' }}>{activeVelocity}</strong>
            </span>
            <input
              type="range"
              min={5}
              max={100}
              value={activeVelocity}
              onChange={(e) => onChangeVelocity(Number(e.target.value))}
              style={{ width: '72px', accentColor: 'var(--accent-light)' }}
            />
          </label>
        )}

        <button
          type="button"
          onClick={handleInsertTriadChord}
          style={{
            background: 'var(--bg-card)',
            color: 'var(--text-main)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
            padding: '3px 8px',
            cursor: 'pointer',
            fontSize: '11px'
          }}
        >
          + Acorde
        </button>

        <button
          type="button"
          onClick={copySelectedNote}
          style={{
            background: 'var(--bg-card)',
            color: 'var(--text-main)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
            padding: '3px 8px',
            cursor: 'pointer',
            fontSize: '11px'
          }}
        >
          Copiar
        </button>

        <button
          type="button"
          onClick={pasteClipboardNotes}
          disabled={clipboardNotes.length === 0}
          style={{
            background: clipboardNotes.length > 0 ? 'var(--bg-card-hover)' : 'var(--bg-surface)',
            color: clipboardNotes.length > 0 ? 'var(--text-main)' : 'var(--text-dim)',
            opacity: clipboardNotes.length > 0 ? 1 : 0.55,
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
            padding: '3px 8px',
            cursor: clipboardNotes.length > 0 ? 'pointer' : 'not-allowed',
            fontSize: '11px'
          }}
        >
          Pegar
        </button>

        <button
          type="button"
          onClick={deleteSelectedNote}
          disabled={!selectedNoteId}
          style={{
            background: selectedNoteId ? 'var(--bg-card-hover)' : 'var(--bg-surface)',
            color: selectedNoteId ? 'var(--text-main)' : 'var(--text-dim)',
            opacity: selectedNoteId ? 1 : 0.55,
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
            padding: '3px 8px',
            cursor: selectedNoteId ? 'pointer' : 'not-allowed',
            fontSize: '11px'
          }}
        >
          Suprimir
        </button>

        <button
          type="button"
          onClick={handleQuantizeAll}
          style={{
            background: 'var(--bg-card)',
            color: 'var(--text-main)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
            padding: '3px 8px',
            cursor: 'pointer',
            fontSize: '11px'
          }}
        >
          Cuantizar
        </button>

        {onExportMidiClip && (
          <button
            type="button"
            onClick={handleSendToTrack}
            style={{
              background: 'var(--purple-600)',
              color: '#ffffff',
              border: '1px solid var(--border-active)',
              borderRadius: '4px',
              padding: '3px 9px',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: '11px'
            }}
          >
            Enviar a Pista 2
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            commitNotes([]);
            setSelectedNoteId(null);
            setPasteCount(0);
          }}
          style={{
            background: 'var(--bg-card)',
            color: 'var(--text-main)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
            padding: '3px 8px',
            cursor: 'pointer',
            fontSize: '11px'
          }}
        >
          Limpiar
        </button>

        {onUpdatePlayhead && (
          <button
            type="button"
            onClick={() => onUpdatePlayhead(0)}
            style={{
              background: 'var(--bg-card)',
              color: 'var(--text-main)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              padding: '3px 8px',
              cursor: 'pointer',
              fontSize: '11px'
            }}
          >
            Cursor a 0 ({bpm} BPM)
          </button>
        )}

        <span style={{ color: 'var(--text-dim)', fontSize: '10px' }}>
          Teclas: A–L · Octava: Z / X
        </span>
      </div>

      <div
        ref={scrollContainerRef}
        className="piano-roll-container"
        style={{
          display: 'flex',
          overflowY: 'auto',
          overflowX: 'auto',
          flex: 1,
          minHeight: 0
        }}
      >
        <div
          className="piano-keys"
          style={{
            width: '62px',
            minWidth: '62px',
            height: `${gridHeight}px`,
            flexShrink: 0
          }}
        >
          {semitones.map((semitone) => {
            const black = isBlackSemitone(semitone);
            const inScale = isInScale(semitone, scaleKey);
            const isKeyActive = activeKeyboardSemitone === semitone;
            return (
              <button
                key={semitone}
                type="button"
                onMouseDown={() => startHoldingLiveNote(semitone)}
                onMouseUp={() => stopHoldingLiveNote(semitone)}
                onMouseLeave={() => {
                  if (activeHeldNotesRef.current[semitone] || activeKeyboardSemitone === semitone) {
                    stopHoldingLiveNote(semitone);
                  }
                }}
                style={{
                  width: '100%',
                  height: `${rowHeight}px`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  paddingRight: '6px',
                  fontSize: '10px',
                  fontWeight: isKeyActive ? 700 : 500,
                  border: '1px solid var(--border-subtle)',
                  boxSizing: 'border-box',
                  background: isKeyActive
                    ? 'var(--purple-500)'
                    : black
                    ? 'var(--bg-input)'
                    : inScale
                    ? 'var(--bg-card)'
                    : 'var(--bg-surface)',
                  color: isKeyActive
                    ? '#ffffff'
                    : black
                    ? 'var(--purple-400)'
                    : 'var(--text-main)',
                  cursor: 'pointer'
                }}
              >
                {semitoneToLabel(semitone)}
              </button>
            );
          })}
        </div>

        <div
          ref={gridRef}
          className="piano-grid"
          onMouseDown={handleGridMouseDown}
          style={{
            position: 'relative',
            width: `${gridWidth}px`,
            minWidth: `${gridWidth}px`,
            height: `${gridHeight}px`,
            minHeight: `${gridHeight}px`,
            flexShrink: 0,
            backgroundColor: 'var(--bg-lane)',
            backgroundImage: `
              linear-gradient(to right, var(--border-active) 1px, transparent 1px),
              linear-gradient(to right, var(--grid-line) 1px, transparent 1px),
              linear-gradient(to right, var(--border-subtle) 1px, transparent 1px),
              linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px)
            `,
            backgroundSize: `${pixelsPerBeat * 4}px ${gridHeight}px, ${pixelsPerBeat}px ${gridHeight}px, ${stepPx}px ${gridHeight}px, ${gridWidth}px ${rowHeight}px`,
            cursor: tool === 'erase' ? 'not-allowed' : tool === 'velocity' ? 'ns-resize' : 'crosshair'
          }}
        >
          {semitones.map((semitone, idx) => {
            if (!isInScale(semitone, scaleKey) || scaleKey === 'chromatic') return null;
            return (
              <div
                key={`scale-row-${semitone}`}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: `${idx * rowHeight}px`,
                  height: `${rowHeight}px`,
                  background: 'var(--hover-tint)',
                  pointerEvents: 'none'
                }}
              />
            );
          })}

          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${playheadPosition}px`,
              width: '2px',
              backgroundColor: 'var(--playhead-color)',
              pointerEvents: 'none',
              zIndex: 15
            }}
          />

          {notes.map((note) => {
            const rowIdx = MAX_SEMITONE - note.semitone;
            const top = rowIdx * rowHeight + 1;
            const height = rowHeight - 2;
            const isSelected = note.id === selectedNoteId;
            const vel = note.velocity ?? defaultVelocity;

            return (
              <div
                key={note.id}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setSelectedNoteId(note.id);
                  if (tool === 'erase') {
                    commitNotes((prev) => prev.filter((n) => n.id !== note.id));
                    return;
                  }
                  if (tool === 'velocity') {
                    previewNoteWithVelocity(note.semitone, 0.2, vel);
                    setDragState({
                      mode: 'velocity',
                      noteId: note.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      initialVelocity: vel
                    });
                    return;
                  }
                  previewNoteWithVelocity(note.semitone, 0.25, vel);
                  setDragState({
                    mode: 'move',
                    noteId: note.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    initialStart: note.start,
                    initialSemitone: note.semitone
                  });
                }}
                onContextMenu={(e) => handleNoteContextMenu(e, note.id)}
                title={`${semitoneToLabel(note.semitone)} · Vel: ${vel}`}
                style={{
                  position: 'absolute',
                  left: `${note.start}px`,
                  top: `${top}px`,
                  width: `${Math.max(8, note.duration - 2)}px`,
                  height: `${height}px`,
                  borderRadius: '4px',
                  background: isSelected ? 'var(--purple-400)' : 'var(--purple-500)',
                  border: isSelected
                    ? '1px solid var(--text-main)'
                    : '1px solid var(--purple-400)',
                  opacity: Math.max(0.35, vel / 100),
                  boxSizing: 'border-box',
                  cursor: tool === 'velocity' ? 'ns-resize' : 'grab'
                }}
              >
                <div
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setSelectedNoteId(note.id);
                    setDragState({
                      mode: 'resize',
                      noteId: note.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      initialDuration: note.duration
                    });
                  }}
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 0,
                    width: '7px',
                    height: '100%',
                    cursor: 'ew-resize',
                    background: 'rgba(255, 255, 255, 0.25)',
                    borderTopRightRadius: '4px',
                    borderBottomRightRadius: '4px'
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};