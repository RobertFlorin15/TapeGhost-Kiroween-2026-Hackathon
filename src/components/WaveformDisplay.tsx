/**
 * WaveformDisplay — static canvas render of the encoded audio (presentational).
 *
 * The DSP stays out of this component: App parses the encoded WAV buffer into
 * an Int16 sample array and passes it in. This component only draws and maps
 * pixel selections to bit indices (Req 11.1, 11.2, 11.4, 11.5; Req 12.9).
 *
 * Two views are rendered:
 *  - An overview canvas showing the whole signal as a centered RMS envelope
 *    band (NOT a solid block). Because each pixel column spans thousands of
 *    samples of a near-full-amplitude sine, a naive per-column min/max fills
 *    the canvas top-to-bottom. Drawing the per-column RMS instead, capped well
 *    below full height, keeps the band readable: the RMS of a sine is ≈0.707
 *    of its peak, and the 0.7 height cap puts the band at ≈0.5 of half-height.
 *  - A detail canvas that zooms into the selected bit region and draws the
 *    true waveform at per-sample scale, so the individual tone cycles are
 *    visible (4 cycles for a logic 0 at 1200 Hz, 8 for a logic 1 at 2400 Hz).
 *
 * Accessibility:
 *  - Each canvas carries role="img" and a descriptive aria-label, so the
 *    educational content is available without the visual rendering.
 *  - Both renders are single static draws; no CSS/JS animation is introduced,
 *    so `prefers-reduced-motion` is honored by construction.
 *
 * The carrier prefix (CARRIER_SAMPLES) carries no framed bits, so only the
 * data region [CARRIER_SAMPLES, end) maps onto bit indices [0, totalBits).
 */

import { useCallback, useEffect, useRef } from 'react';
import { CARRIER_SAMPLES, SAMPLES_PER_BIT } from '../dsp/index';

export interface WaveformDisplayProps {
  samples: Int16Array | null;
  totalBits: number;
  /** Start of the selected bit region; startBit < 0 means "no region". */
  startBit: number;
  /** End of the selected bit region; endBit < startBit means "no region". */
  endBit: number;
  /** Called with a clamped, ordered [startBit, endBit] from canvas drag. */
  onRegionChange: (startBit: number, endBit: number) => void;
}

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 160;
const DETAIL_HEIGHT = 140;
const INT16_MAX = 32768;
/** Maximum bit-periods shown in the detail zoom (keeps cycles distinguishable). */
const DETAIL_MAX_BITS = 24;
const DETAIL_MAX_SAMPLES = DETAIL_MAX_BITS * SAMPLES_PER_BIT;

/** Map an x pixel (0..width) to a bit index, accounting for the carrier prefix. */
function pixelToBit(
  x: number,
  width: number,
  sampleCount: number,
  totalBits: number,
): number {
  if (totalBits <= 0 || sampleCount <= CARRIER_SAMPLES) return 0;
  const frac = Math.min(1, Math.max(0, x / width));
  const sample = frac * sampleCount;
  const dataSamples = sampleCount - CARRIER_SAMPLES;
  const bit = Math.floor(((sample - CARRIER_SAMPLES) / dataSamples) * totalBits);
  return Math.min(totalBits - 1, Math.max(0, bit));
}

export default function WaveformDisplay({
  samples,
  totalBits,
  startBit,
  endBit,
  onRegionChange,
}: WaveformDisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const detailRef = useRef<HTMLCanvasElement>(null);
  const dragStartX = useRef<number | null>(null);

  const hasSelection = endBit >= startBit && startBit >= 0;

  // Overview render: whole-signal RMS envelope band with carrier/data shading
  // and a selection highlight. Keyed on the selection so the highlight tracks.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;

    const w = canvas.width;
    const h = canvas.height;
    const mid = h / 2;

    // Background.
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, w, h);

    if (samples === null || samples.length === 0) return;
    const n = samples.length;

    // Shade the carrier region vs. the data region, with a divider between.
    const carrierEndX = (CARRIER_SAMPLES / n) * w;
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, carrierEndX, h);
    ctx.fillStyle = '#161616';
    ctx.fillRect(carrierEndX, 0, w - carrierEndX, h);
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(carrierEndX + 0.5, 0);
    ctx.lineTo(carrierEndX + 0.5, h);
    ctx.stroke();

    // Per-column RMS envelope band, capped at 0.7 of half-height so a
    // full-amplitude sine reads as a centered band, not a solid block.
    ctx.fillStyle = 'rgba(74, 222, 128, 0.6)';
    for (let x = 0; x < w; x++) {
      const start = Math.floor((x / w) * n);
      const end = Math.max(start + 1, Math.floor(((x + 1) / w) * n));
      let sumSq = 0;
      let count = 0;
      for (let i = start; i < end && i < n; i++) {
        const s = samples[i];
        sumSq += s * s;
        count++;
      }
      if (count === 0) continue;
      const rms = Math.sqrt(sumSq / count);
      const band = (rms / INT16_MAX) * (mid * 0.7);
      ctx.fillRect(x, mid - band, 1, band * 2);
    }

    // Selection highlight: translucent amber rectangle over the bit range.
    if (hasSelection) {
      const bitToX = (bit: number): number =>
        ((CARRIER_SAMPLES + bit * SAMPLES_PER_BIT) / n) * w;
      const xA = bitToX(startBit);
      const xB = bitToX(endBit + 1);
      const left = Math.min(xA, xB);
      const width = Math.max(1, Math.abs(xB - xA));
      ctx.fillStyle = 'rgba(255, 210, 30, 0.25)';
      ctx.fillRect(left, 0, width, h);
    }
  }, [samples, startBit, endBit, hasSelection]);

  // Detail render: zoom into the selected bit region at per-sample scale.
  useEffect(() => {
    const canvas = detailRef.current;
    if (canvas === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;

    const w = canvas.width;
    const h = canvas.height;
    const mid = h / 2;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, w, h);

    if (samples === null || samples.length === 0) return;
    if (!hasSelection) return;

    const n = samples.length;
    const regionStart = Math.max(
      0,
      Math.min(n, CARRIER_SAMPLES + startBit * SAMPLES_PER_BIT),
    );
    const regionEnd = Math.max(
      0,
      Math.min(n, CARRIER_SAMPLES + (endBit + 1) * SAMPLES_PER_BIT),
    );
    const windowStart = regionStart;
    let windowEnd = regionEnd;
    if (windowEnd - windowStart > DETAIL_MAX_SAMPLES) {
      windowEnd = Math.min(n, windowStart + DETAIL_MAX_SAMPLES);
    }
    const len = windowEnd - windowStart;
    if (len <= 0) return;

    // Baseline.
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(w, mid);
    ctx.stroke();

    // Faint gridlines at every bit-period boundary inside the window.
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    const firstBoundary =
      Math.ceil(windowStart / SAMPLES_PER_BIT) * SAMPLES_PER_BIT;
    for (let s = firstBoundary; s <= windowEnd; s += SAMPLES_PER_BIT) {
      const gx = ((s - windowStart) / len) * w;
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, h);
      ctx.stroke();
    }

    // Waveform. If the window fits within the canvas width, draw the true
    // waveform one lineTo per sample (shows individual tone cycles); otherwise
    // fall back to min/max per column.
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1;
    if (len <= w) {
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const s = samples[windowStart + i];
        const x = (i / len) * w;
        const y = mid - (s / INT16_MAX) * mid;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else {
      ctx.beginPath();
      for (let x = 0; x < w; x++) {
        const start = windowStart + Math.floor((x / w) * len);
        const end = windowStart + Math.max(
          Math.floor((x / w) * len) + 1,
          Math.floor(((x + 1) / w) * len),
        );
        let min = INT16_MAX;
        let max = -INT16_MAX;
        for (let i = start; i < end && i < n; i++) {
          const s = samples[i];
          if (s < min) min = s;
          if (s > max) max = s;
        }
        const yMax = mid - (max / INT16_MAX) * mid;
        const yMin = mid - (min / INT16_MAX) * mid;
        ctx.moveTo(x + 0.5, yMax);
        ctx.lineTo(x + 0.5, yMin);
      }
      ctx.stroke();
    }
  }, [samples, startBit, endBit, hasSelection]);

  const localX = useCallback((clientX: number): number => {
    const canvas = canvasRef.current;
    if (canvas === null) return 0;
    const rect = canvas.getBoundingClientRect();
    // Scale from CSS pixels back to the canvas backing-store coordinate space.
    const scale = canvas.width / rect.width;
    return (clientX - rect.left) * scale;
  }, []);

  const onMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>): void => {
      if (samples === null) return;
      dragStartX.current = localX(e.clientX);
    },
    [samples, localX],
  );

  const commitSelection = useCallback(
    (clientX: number): void => {
      if (samples === null || dragStartX.current === null) return;
      const canvas = canvasRef.current;
      if (canvas === null) return;
      const x0 = dragStartX.current;
      const x1 = localX(clientX);
      const bitA = pixelToBit(x0, canvas.width, samples.length, totalBits);
      const bitB = pixelToBit(x1, canvas.width, samples.length, totalBits);
      const startBitSel = Math.min(bitA, bitB);
      const endBitSel = Math.max(bitA, bitB);
      onRegionChange(startBitSel, endBitSel);
    },
    [samples, totalBits, onRegionChange, localX],
  );

  const onMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>): void => {
      if (dragStartX.current === null) return;
      commitSelection(e.clientX);
    },
    [commitSelection],
  );

  const onMouseUp = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>): void => {
      if (dragStartX.current === null) return;
      commitSelection(e.clientX);
      dragStartX.current = null;
    },
    [commitSelection],
  );

  const onMouseLeave = useCallback((): void => {
    dragStartX.current = null;
  }, []);

  const altText =
    `Waveform of the encoded audio. Encoding: 300-baud KCS-derived FSK, ` +
    `1200 Hz represents bit 0 and 2400 Hz represents bit 1, ` +
    `8N2 framing, LSB-first. Total framed bits: ${totalBits}. ` +
    `Horizontal axis is time; vertical axis is signal amplitude.`;

  const selectionSpan =
    hasSelection && endBit - startBit + 1 > DETAIL_MAX_BITS
      ? DETAIL_MAX_BITS
      : endBit - startBit + 1;
  const detailAlt = hasSelection
    ? `Zoomed waveform detail of selected bits ${startBit} to ${endBit} ` +
      `(${selectionSpan} bit-periods shown). A logic 0 shows 4 cycles of ` +
      `1200 Hz; a logic 1 shows 8 cycles of 2400 Hz. Vertical gridlines mark ` +
      `each bit-period boundary.`
    : `Zoomed waveform detail. No region selected.`;
  const truncated =
    hasSelection && endBit - startBit + 1 > DETAIL_MAX_BITS;

  if (samples === null) {
    return (
      <p className="tg-waveform-empty">Encode audio to see its waveform.</p>
    );
  }

  return (
    <div className="tg-waveform">
      <canvas
        ref={canvasRef}
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
        className="tg-waveform-canvas tg-focusable"
        role="img"
        aria-label={altText}
        tabIndex={0}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseLeave}
      />
      {/* Redundant text alternative for screen readers and color-vision needs. */}
      <p className="tg-waveform-alt">{altText}</p>

      {/* Detail zoom — educational per-sample view of the selected bits. */}
      <canvas
        ref={detailRef}
        width={CANVAS_WIDTH}
        height={DETAIL_HEIGHT}
        className="tg-waveform-detail"
        role="img"
        aria-label={detailAlt}
      />
      {!hasSelection && (
        <p className="tg-waveform-hint">
          Select a region above (or set Start/End bits) to see the individual
          tone cycles.
        </p>
      )}
      {truncated && (
        <p className="tg-waveform-hint">
          Showing the first {DETAIL_MAX_BITS} bits of the selection.
        </p>
      )}
    </div>
  );
}
