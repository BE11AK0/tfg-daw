import { useEffect, useMemo, useRef } from 'react';

function resolveThemeColor(color) {
  if (typeof color === 'string' && color.startsWith('var(')) {
    return (
      getComputedStyle(document.documentElement)
        .getPropertyValue(color.slice(4, -1).trim())
        .trim() || '#c084fc'
    );
  }
  return color || '#c084fc';
}

export const AudioWaveform = ({
  audioBuffer,
  color = 'var(--accent-light)',
  originalWidth,
  clipWidth,
  clipOffset = 0,
  height = 40,
}) => {
  const canvasRef = useRef(null);

  const peaks = useMemo(() => {
    const safeWidth = Math.max(1, Math.round(originalWidth || 0));
    if (!audioBuffer || safeWidth <= 0) return null;

    const data = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.ceil(data.length / safeWidth));
    const computed = new Float32Array(safeWidth * 2);

    for (let i = 0; i < safeWidth; i++) {
      let min = 1.0;
      let max = -1.0;
      const base = i * step;
      for (let j = 0; j < step; j++) {
        const datum = data[base + j];
        if (datum === undefined) break;
        if (datum < min) min = datum;
        if (datum > max) max = datum;
      }
      computed[i * 2] = min;
      computed[i * 2 + 1] = max;
    }

    return { width: safeWidth, data: computed };
  }, [audioBuffer, originalWidth]);

  useEffect(() => {
    if (!peaks || !canvasRef.current || clipWidth <= 0 || height <= 0) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const resolvedColor = resolveThemeColor(color);
    const amp = height / 2;

    const offCanvas = document.createElement('canvas');
    offCanvas.width = peaks.width;
    offCanvas.height = height;
    const offCtx = offCanvas.getContext('2d');
    offCtx.fillStyle = resolvedColor;

    for (let i = 0; i < peaks.width; i++) {
      const min = peaks.data[i * 2];
      const max = peaks.data[i * 2 + 1];
      offCtx.fillRect(i, (1 + min) * amp, 1, Math.max(1, (max - min) * amp));
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const iterations = Math.ceil((clipWidth + clipOffset) / peaks.width);
    for (let i = 0; i < iterations; i++) {
      ctx.drawImage(offCanvas, i * peaks.width - clipOffset, 0);
    }
  }, [peaks, clipWidth, clipOffset, height, color]);

  return <canvas ref={canvasRef} width={clipWidth} height={height} />;
};
