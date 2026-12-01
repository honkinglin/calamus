import { encodePNG } from './png.js';
import { ActiveStrokePath } from './active-path.js';
import { ActiveStrokeRaster } from './active-raster.js';
import { StrokeProcessor } from './stroke.js';
import type { RenderPoint } from './stroke.js';
import { drawProcessedStroke, drawGeometry, canBatchOpaque } from './render.js';
import { StrokeGeometryCache } from './geometry.js';
import { exportBounds } from './bounds.js';
import type { CropOptions } from './bounds.js';
import { StrokeHitCache } from './hit-test.js';
import { ReplayRenderer } from './replay-render.js';
import { createReplayTimeline } from './replay.js';
import { createSVG } from './export.js';
import { parseDocument, validateDocument, validateBrush, MAX_STROKES, MAX_POINTS } from './document.js';
import { drawStroke, PAPER } from './index.js';
import type { Brush, Point, Stroke } from './index.js';

export interface CalamusOptions {
  width?: number;
  height?: number;
  brush?: Partial<Brush>;
  onInputLimit?: (limit: 'strokes' | 'points') => void;
  onStroke?: (stroke: Stroke) => void;
  onChange?: (state: HistoryState) => void;
  onReplayChange?: (state: ReplayState) => void;
}

export interface PNGExportOptions extends CropOptions {
  scale?: number;
  background?: string;
}

export type ReplayState = 'idle' | 'playing' | 'paused';

export interface HistoryState {
  strokes: number;
  undo: number;
  redo: number;
}

/** Owns pointer input and renders strokes in document coordinates. */
export class Calamus {
  private tool: 'pen' | 'eraser' = 'pen';
  private erased = new Set<Stroke>();
  private hitCache = new StrokeHitCache();
  private strokes: Stroke[] = [];
  private pointCount = 0;
  private playback: { elapsed: number; previous: number | null; paused: boolean; speed: number; timeline: ReturnType<typeof createReplayTimeline>; renderer: ReplayRenderer } | null = null;
  private playbackFrame = 0;
  private playRequest = 0;
  private editVersion = 0;
  private stoppingForEdit = 0;
  private past: Stroke[][] = [];
  private future: Stroke[][] = [];
  private committedCanvas: HTMLCanvasElement;
  private committedDirty = true;
  private resolutionQuery?: MediaQueryList;
  private brush: Brush;
  private active: { id: number; start: number; stroke: Stroke; processor: StrokeProcessor; processed: RenderPoint[]; geometry: StrokeGeometryCache; raster: ActiveStrokeRaster; path: ActiveStrokePath } | null = null;
  private observer: ResizeObserver;
  private controller = new AbortController();
  private frame = 0;
  private destroyed = false;
  private originalTouchAction: string;
  readonly width: number;
  readonly height: number;

  constructor(private canvas: HTMLCanvasElement, private options: CalamusOptions = {}) {
    this.width = options.width ?? PAPER.width;
    this.height = options.height ?? PAPER.height;
    if (![this.width, this.height].every(value => Number.isFinite(value) && value >= 1 && value <= 32768)) {
      throw new RangeError('Canvas dimensions must be finite numbers between 1 and 32768.');
    }
    this.committedCanvas = canvas.ownerDocument.createElement('canvas');
    this.brush = { color: '#253631', size: 6, smoothing: 0.55, stabilizer: 0, velocityWidth: true };
    this.setBrush(options.brush ?? {});
    this.originalTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    const signal = this.controller.signal;
    canvas.addEventListener('pointerdown', this.begin, { signal });
    canvas.addEventListener('pointermove', this.move, { signal });
    canvas.addEventListener('pointerup', this.end, { signal });
    canvas.addEventListener('pointercancel', this.cancel, { signal });
    canvas.addEventListener('lostpointercapture', this.cancel, { signal });
    window.addEventListener('blur', this.cancel, { signal });
    window.addEventListener('resize', this.resize, { signal });
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(canvas);
    this.watchResolution();
    this.resize();
  }

  setTool(tool: 'pen' | 'eraser'): void {
    this.assertAlive();
    if (tool !== 'pen' && tool !== 'eraser') throw new TypeError('Unknown tool.');
    this.cancel();
    this.tool = tool;
  }

  private eraseAt(point: Point, previous: Point = point): void {
    const count = this.erased.size;
    for (const stroke of this.strokes) {
      if (!this.erased.has(stroke) && this.hitCache.hits(stroke, previous, point, 10)) this.erased.add(stroke);
    }
    if (this.erased.size !== count) this.committedDirty = true;
  }

  setBrush(settings: Partial<Brush>): void {
    this.assertAlive();
    this.brush = validateBrush({ ...this.brush, ...settings });
  }

  play(options: { speed?: number } = {}): void {
    this.assertAlive();
    const speed = options.speed ?? 1;
    if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) {
      throw new RangeError('Replay speed must be between 0.25 and 4.');
    }
    if (this.stoppingForEdit) return;
    const request = ++this.playRequest;
    this.cancel();
    this.stopReplay();
    // An idle callback may dispose this instance or start a newer request.
    if (this.destroyed || request !== this.playRequest || !this.strokes.length) return;
    this.playback = { elapsed: 0, previous: null, paused: false, speed, timeline: createReplayTimeline(this.strokes), renderer: new ReplayRenderer() };
    this.playbackFrame = requestAnimationFrame(this.tickReplay);
    this.options.onReplayChange?.('playing');
  }

  pauseReplay(): void {
    if (!this.playback || this.playback.paused) return;
    this.playback.paused = true;
    this.playback.previous = null;
    cancelAnimationFrame(this.playbackFrame);
    this.options.onReplayChange?.('paused');
  }

  resumeReplay(): void {
    if (!this.playback?.paused) return;
    this.playback.paused = false;
    this.playbackFrame = requestAnimationFrame(this.tickReplay);
    this.options.onReplayChange?.('playing');
  }

  stopReplay(): void {
    if (!this.playback) return;
    cancelAnimationFrame(this.playbackFrame);
    this.playback = null;
    this.render();
    this.options.onReplayChange?.('idle');
  }

  private tickReplay = (time: number): void => {
    const playback = this.playback;
    if (!playback || playback.paused || this.destroyed) return;
    if (playback.previous !== null) playback.elapsed += (time - playback.previous) * playback.speed;
    playback.previous = time;
    if (playback.elapsed >= playback.timeline.duration) {
      this.stopReplay();
      return;
    }
    this.render();
    this.playbackFrame = requestAnimationFrame(this.tickReplay);
  };

  get state(): HistoryState {
    return { strokes: this.strokes.length, undo: this.past.length, redo: this.future.length };
  }

  exportPNG(options: PNGExportOptions = {}): Promise<Blob> {
    this.assertAlive();
    const scale = options.scale ?? 1;
    if (!Number.isFinite(scale) || scale <= 0 || scale > 4) {
      throw new RangeError('PNG scale must be greater than zero and at most four.');
    }
    const bounds = exportBounds(this.strokes, this.width, this.height, options);
    const width = Math.ceil(bounds.width * scale);
    const height = Math.ceil(bounds.height * scale);
    if (width * height > 32_000_000 || width > 16384 || height > 16384) {
      throw new RangeError('PNG output exceeds the supported pixel limit.');
    }
    const canvas = this.canvas.ownerDocument.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas 2D is unavailable.');
      context.setTransform(width / bounds.width, 0, 0, height / bounds.height,
        -bounds.x * width / bounds.width, -bounds.y * height / bounds.height);
      if (options.background !== undefined) {
        context.fillStyle = options.background;
        context.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
      }
      for (const stroke of this.strokes) drawStroke(context, stroke);
      return encodePNG(canvas);
    } catch (error) {
      canvas.width = canvas.height = 0;
      throw error;
    }
  }

  exportSVG(options: CropOptions = {}): string {
    this.assertAlive();
    return createSVG(this.strokes, this.width, this.height, options);
  }

  exportJSON(): string {
    this.assertAlive();
    return JSON.stringify({ schemaVersion: 1, width: this.width, height: this.height, strokes: this.strokes });
  }

  loadJSON(json: string, options: { resetHistory?: boolean } = {}): void {
    this.assertAlive();
    const document = parseDocument(json);
    if (document.width !== this.width || document.height !== this.height) {
      throw new RangeError('Document dimensions must match this canvas.');
    }
    if (options.resetHistory) {
      if (!this.prepareEdit()) return;
      this.strokes = document.strokes;
      this.past = [];
      this.future = [];
      this.changed();
    } else this.setStrokes(document.strokes);
  }

  getStrokes(): Stroke[] {
    return structuredClone(this.strokes);
  }

  setStrokes(strokes: Stroke[]): void {
    this.assertAlive();
    const replacement = validateDocument({
      schemaVersion: 1, width: this.width, height: this.height, strokes,
    }).strokes;
    if (!this.prepareEdit()) return;
    this.commit(replacement);
  }

  /** Move committed strokes in logical coordinates as one undoable edit. */
  moveStrokes(indices: readonly number[], dx: number, dy: number): void {
    this.assertAlive();
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      throw new RangeError('Stroke offsets must be finite.');
    }
    const selected = new Set(indices);
    for (const index of selected) {
      if (!Number.isInteger(index) || index < 0 || index >= this.strokes.length) {
        throw new RangeError('Stroke index is out of range.');
      }
    }
    if (!selected.size || (dx === 0 && dy === 0)) return;
    // setStrokes validates the entire result before interrupting replay or history.
    this.setStrokes(this.strokes.map((stroke, index) => selected.has(index) ? {
      brush: stroke.brush,
      points: stroke.points.map(point => ({ ...point, x: point.x + dx, y: point.y + dy })),
    } : stroke));
  }

  /** Append offset copies in document order as one undoable edit. */
  duplicateStrokes(indices: readonly number[], dx = 16, dy = 16): void {
    this.assertAlive();
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new RangeError('Stroke offsets must be finite.');
    const selected = new Set(indices);
    for (const index of selected) {
      if (!Number.isInteger(index) || index < 0 || index >= this.strokes.length) throw new RangeError('Stroke index is out of range.');
    }
    if (!selected.size) return;
    if (this.strokes.length + selected.size > MAX_STROKES) throw new RangeError('Invalid stroke count.');
    let totalPoints = this.pointCount;
    for (const index of selected) {
      totalPoints += this.strokes[index].points.length;
      if (totalPoints > MAX_POINTS) throw new RangeError('Document contains too many points.');
    }
    const copies = this.strokes.filter((_, index) => selected.has(index)).map(stroke => ({
      brush: stroke.brush,
      points: stroke.points.map(point => ({ ...point, x: point.x + dx, y: point.y + dy })),
    }));
    // Shared validation enforces total stroke/point budgets and coordinate limits before editing.
    this.setStrokes([...this.strokes, ...copies]);
  }

  /** Remove committed strokes as one undoable edit, preserving survivor order. */
  removeStrokes(indices: readonly number[]): void {
    this.assertAlive();
    const selected = new Set(indices);
    for (const index of selected) {
      if (!Number.isInteger(index) || index < 0 || index >= this.strokes.length) {
        throw new RangeError('Stroke index is out of range.');
      }
    }
    if (!selected.size) return;
    this.setStrokes(this.strokes.filter((_, index) => !selected.has(index)));
  }

  clear(): void {
    this.assertAlive();
    if (!this.prepareEdit()) return;
    if (this.strokes.length) this.commit([]);
  }

  undo(): void {
    this.restore(this.past, this.future);
  }

  redo(): void {
    this.restore(this.future, this.past);
  }

  private assertAlive(): void {
    if (this.destroyed) throw new Error('Calamus has been destroyed.');
  }

  /** Idle callbacks must not restart an obsolete document during replacement. */
  private prepareEdit(): boolean {
    const version = ++this.editVersion;
    this.stoppingForEdit++;
    try { this.stopReplay(); }
    finally { this.stoppingForEdit--; }
    if (this.destroyed || version !== this.editVersion) return false;
    this.cancel();
    return true;
  }

  private commit(strokes: Stroke[]): void {
    this.past.push(this.strokes);
    this.future = [];
    this.strokes = strokes;
    this.changed();
  }

  private restore(source: Stroke[][], destination: Stroke[][]): void {
    this.assertAlive();
    if (!this.prepareEdit()) return;
    const strokes = source.pop();
    if (!strokes) return;
    destination.push(this.strokes);
    this.strokes = strokes;
    this.changed();
  }

  private changed(): void {
    this.pointCount = this.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
    this.committedDirty = true;
    this.render();
    this.options.onChange?.(this.state);
  }

  private sample(event: PointerEvent): Point | null {
    const bounds = this.canvas.getBoundingClientRect();
    if (![bounds.left, bounds.top, bounds.width, bounds.height, event.clientX, event.clientY, event.timeStamp].every(Number.isFinite)
      || bounds.width <= 0 || bounds.height <= 0) return null;
    const x = (event.clientX - bounds.left) * this.width / bounds.width;
    const y = (event.clientY - bounds.top) * this.height / bounds.height;
    const pressure = event.pointerType === 'pen' ? event.pressure : null;
    const time = Math.max(this.active?.stroke.points.at(-1)?.time ?? 0,
      event.timeStamp - (this.active?.start ?? event.timeStamp));
    if (![x, y, time].every(Number.isFinite) || Math.abs(x) > 1_000_000 || Math.abs(y) > 1_000_000
      || time > 86_400_000 || (pressure !== null && (!Number.isFinite(pressure) || pressure < 0 || pressure > 1))) return null;
    return { x, y, time, pressure };
  }

  private begin = (event: PointerEvent): void => {
    if (this.playback || this.active || event.button !== 0 || !event.isPrimary) return;
    if (this.tool === 'pen' && (this.strokes.length >= MAX_STROKES || this.pointCount >= MAX_POINTS)) {
      this.options.onInputLimit?.(this.strokes.length >= MAX_STROKES ? 'strokes' : 'points');
      return;
    }
    const point = this.sample(event);
    if (!point) return;
    this.canvas.setPointerCapture(event.pointerId);
    const brush = { ...this.brush };
    const processor = new StrokeProcessor(brush);
    const processed = this.tool === 'pen' ? [processor.append(point)] : [];
    const geometry = new StrokeGeometryCache();
    for (const sample of processed) geometry.append(sample);
    this.active = {
      id: event.pointerId, start: event.timeStamp,
      stroke: { brush, points: [point] }, processor,
      processed, geometry, path: new ActiveStrokePath(), raster: new ActiveStrokeRaster(() => this.canvas.ownerDocument.createElement('canvas')),
    };
    if (this.tool === 'eraser') this.eraseAt(this.active.stroke.points[0]);
    this.schedule();
  };

  private move = (event: PointerEvent): void => {
    if (this.active?.id !== event.pointerId) return;
    const samples = event.getCoalescedEvents?.() ?? [];
    for (const sample of samples.length ? samples : [event]) {
      const point = this.sample(sample);
      if (!point) { this.cancel(); return; }
      const previous = this.active.stroke.points.at(-1)!;
      if (this.tool === 'pen' && this.pointCount + this.active.stroke.points.length >= MAX_POINTS) {
        this.cancel();
        this.options.onInputLimit?.('points');
        return;
      }
      if (this.tool === 'eraser') this.active.stroke.points = [point];
      else this.active.stroke.points.push(point);
      if (this.tool === 'pen') {
        const processed = this.active.processor.append(point);
        this.active.processed.push(processed);
        this.active.geometry.append(processed);
      }
      if (this.tool === 'eraser') this.eraseAt(point, previous);
    }
    this.schedule();
  };

  private end = (event: PointerEvent): void => {
    if (this.active?.id !== event.pointerId) return;
    const stroke = this.active.stroke;
    const last = stroke.points[stroke.points.length - 1];
    const end = this.sample(event);
    if (!end) { this.cancel(); return; }
    if (this.tool === 'pen' && (end.x !== last.x || end.y !== last.y)) {
      if (this.pointCount + stroke.points.length >= MAX_POINTS) {
        this.cancel();
        this.options.onInputLimit?.('points');
        return;
      }
      stroke.points.push({ ...end, pressure: last.pressure });
    }
    this.active?.raster.dispose();
    this.active?.path.dispose();
    this.active = null;
    if (this.tool === 'eraser') {
      this.eraseAt(end, last);
      this.hitCache.clear();
      const remaining = this.strokes.filter(item => !this.erased.has(item));
      this.erased.clear();
      if (remaining.length !== this.strokes.length) this.commit(remaining);
      else this.render();
      return;
    }
    this.commit([...this.strokes, stroke]);
    this.options.onStroke?.(structuredClone(stroke));
  };

  private cancel = (event?: Event): void => {
    if (event instanceof PointerEvent && event.pointerId !== this.active?.id) return;
    this.hitCache.clear();
    if (this.erased.size) {
      this.erased.clear();
      this.committedDirty = true;
    }
    const id = this.active?.id;
    this.active?.raster.dispose();
    this.active?.path.dispose();
    this.active = null;
    if (id !== undefined && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    this.schedule();
  };

  private watchResolution = (): void => {
    this.resolutionQuery?.removeEventListener('change', this.watchResolution);
    if (this.destroyed) return;
    this.resolutionQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    this.resolutionQuery.addEventListener('change', this.watchResolution);
    this.resize();
  };

  private resize = (): void => {
    if (this.destroyed) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width === width && this.canvas.height === height &&
        this.committedCanvas.width === width && this.committedCanvas.height === height) return;
    this.canvas.width = this.committedCanvas.width = width;
    this.canvas.height = this.committedCanvas.height = height;
    this.committedDirty = true;
    this.render();
  };

  private schedule(): void {
    if (this.frame || this.destroyed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private render(): void {
    if (this.destroyed) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.playback) {
      this.playback.renderer.draw(ctx, this.playback.timeline.frame(this.playback.elapsed), this.strokes);
      return;
    }
    if (this.committedDirty) {
      const cached = this.committedCanvas.getContext('2d');
      if (!cached) return;
      cached.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0);
      cached.clearRect(0, 0, this.width, this.height);
      for (const stroke of this.strokes) {
        if (!this.erased.has(stroke)) drawStroke(cached, stroke);
      }
      this.committedDirty = false;
    }
    ctx.drawImage(this.committedCanvas, 0, 0, this.width, this.height);
    if (this.active && this.tool === 'pen') {
      const geometry = this.active.geometry.geometry;
      const color = this.active.stroke.brush.color;
      if (geometry) {
        if (!this.active.raster.draw(ctx, color, geometry, this.canvas.width, this.canvas.height, this.width, this.height)) {
          if (canBatchOpaque(ctx, color) || !this.active.path.draw(ctx, color, geometry)) drawGeometry(ctx, color, geometry);
        }
      } else {
        this.active.raster.dispose();
        this.active.path.dispose();
        drawProcessedStroke(ctx, color, this.active.processed);
      }
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    const wasReplaying = this.playback !== null;
    this.playback = null;
    cancelAnimationFrame(this.playbackFrame);
    this.controller.abort();
    this.observer.disconnect();
    this.resolutionQuery?.removeEventListener('change', this.watchResolution);
    this.cancel();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.committedCanvas.width = 0;
    this.committedCanvas.height = 0;
    this.canvas.style.touchAction = this.originalTouchAction;
    // Notify only after cleanup: host callbacks may throw or mount another instance.
    if (wasReplaying) this.options.onReplayChange?.('idle');
  }
}
