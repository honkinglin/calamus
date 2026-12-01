import test from 'node:test';
import assert from 'node:assert/strict';
import { Calamus, parseDocument } from '../dist/index.js';

test('committed geometry is cached, DPR invalidates it and destroy removes observers', async () => {
  const saved = new Map();
  const install = (name, value) => {
    saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, value });
  };
  const queries = [];
  let observer;
  let scheduled;
  let frameId = 0;
  const frames = new Map();
  class Pointer extends Event {
    constructor(type, values) { super(type); Object.assign(this, values); }
  }
  class Surface extends EventTarget {
    width = 300;
    height = 150;
    clientWidth = 500;
    clientHeight = 350;
    style = { touchAction: 'auto' };
    fills = 0;
    ownerDocument = { createElement: () => new Surface() };
    toBlob(callback) { callback(new Blob(['png'], { type: 'image/png' })); }
    getContext() {
      return {
        globalAlpha: 1, globalCompositeOperation: 'source-over', filter: 'none', shadowColor: 'rgba(0, 0, 0, 0)',
        setTransform() {}, clearRect() {}, drawImage() {}, beginPath() {}, fillRect() {},
        moveTo() {}, lineTo() {}, closePath() {},
        fill: () => { this.fills++; },
      };
    }
    getBoundingClientRect() { return { left: 0, top: 0, width: 500, height: 350 }; }
    setPointerCapture() {}
    hasPointerCapture() { return false; }
  }
  try {
    const browser = new EventTarget();
    browser.devicePixelRatio = 1;
    browser.matchMedia = () => {
      const query = new EventTarget();
      queries.push(query);
      return query;
    };
    install('window', browser);
    install('PointerEvent', Pointer);
    install('ResizeObserver', class {
      constructor(callback) { observer = this; this.callback = callback; }
      observe() {}
      disconnect() { this.disconnected = true; }
    });
    install('requestAnimationFrame', callback => {
      const id = ++frameId;
      frames.set(id, callback);
      scheduled = time => { frames.delete(id); callback(time); };
      return id;
    });
    install('cancelAnimationFrame', id => {
      frames.delete(id);
      const latest = [...frames.entries()].at(-1);
      if (latest) scheduled = time => { frames.delete(latest[0]); latest[1](time); };
    });
    const surface = new Surface();
    const cache = new Surface();
    surface.ownerDocument.createElement = () => cache;
    const replayStates = [];
    const engine = new Calamus(surface, { onReplayChange: state => replayStates.push(state) });
    engine.setStrokes([{ brush: { color: '#000', size: 5 }, points: [{ x: 0, y: 0, time: 0, pressure: null }] }]);
    for (const invalid of [0, 0.5, 32769, Infinity, NaN]) {
      assert.throws(() => new Calamus(surface, { width: invalid }), /dimensions/);
      assert.throws(() => new Calamus(surface, { height: invalid }), /dimensions/);
    }
    const originalBrush = { ...engine.brush };
    for (const invalid of [{ color: 'red' }, { color: '#12' }, { size: 0.001 }, { size: 4097 },
      { smoothing: NaN }, { stabilizer: 4097 }, { velocityWidth: 'yes' }]) {
      assert.throws(() => engine.setBrush(invalid));
      assert.deepEqual(engine.brush, originalBrush, 'invalid settings must not replace the current brush');
    }
    const before = engine.exportJSON();
    const historyBefore = engine.state;
    assert.throws(() => engine.loadJSON('{"schemaVersion":2}'));
    assert.equal(engine.exportJSON(), before);
    assert.deepEqual(engine.state, historyBefore);
    engine.loadJSON(before);
    engine.undo();
    assert.equal(engine.exportJSON(), before);
    assert.throws(() => engine.play({ speed: 0 }), /speed/);
    const unchanged = engine.exportJSON();
    const unchangedHistory = engine.state;
    engine.play({ speed: 2 });
    scheduled(0);
    engine.pauseReplay();
    engine.resumeReplay();
    scheduled(1000);
    assert.equal(replayStates.at(-1), 'playing');
    scheduled(1060);
    assert.deepEqual(replayStates, ['playing', 'paused', 'playing', 'idle']);
    assert.equal(engine.exportJSON(), unchanged);
    assert.deepEqual(engine.state, unchangedHistory);
    // A new document must get a fresh timeline, while pause/resume retains it.
    const originalObserver = observer;
    const timelineStates = [];
    const timelineEngine = new Calamus(new Surface(), { onReplayChange: state => timelineStates.push(state) });
    const timedStroke = time => ({ brush: { color:'#000', size:5 }, points:[
      {x:0,y:0,time:0,pressure:null}, {x:10,y:10,time,pressure:null},
    ] });
    timelineEngine.setStrokes([timedStroke(1000)]);
    timelineEngine.play();
    scheduled(0);
    scheduled(500);
    assert.equal(timelineStates.at(-1), 'playing');
    timelineEngine.setStrokes([timedStroke(20)]);
    assert.equal(timelineStates.at(-1), 'idle');
    timelineEngine.play();
    scheduled(1000);
    scheduled(1139);
    assert.equal(timelineStates.at(-1), 'playing');
    scheduled(1140);
    assert.equal(timelineStates.at(-1), 'idle', 'replacement duration includes its own trailing pause');
    timelineEngine.undo();
    timelineEngine.play({speed:2});
    scheduled(2000);
    scheduled(2559);
    assert.equal(timelineStates.at(-1), 'playing');
    scheduled(2560);
    assert.equal(timelineStates.at(-1), 'idle', 'undo and speed use the restored timeline');
    timelineEngine.destroy();
    observer = originalObserver;
    engine.play();
    engine.clear();
    assert.equal(replayStates.at(-1), 'idle');
    engine.undo();
    const fills = cache.fills;
    surface.dispatchEvent(new Pointer('pointerdown', { pointerId: 1, button: 0, isPrimary: true, clientX: 10, clientY: 10, pointerType: 'mouse' }));
    scheduled();
    assert.equal(cache.fills, fills);
    const activeGeometry = engine.active.geometry;
    const firstPolygon = activeGeometry.geometry[0];
    surface.dispatchEvent(new Pointer('pointermove', {
      pointerId: 1, clientX: 30, clientY: 20, pointerType: 'mouse',
      getCoalescedEvents: () => [
        new Pointer('pointermove', { clientX: 20, clientY: 15, pointerType: 'mouse' }),
        new Pointer('pointermove', { clientX: 30, clientY: 20, pointerType: 'mouse' }),
      ],
    }));
    scheduled();
    assert.equal(engine.active.processed.length, 3);
    assert.equal(activeGeometry.geometry[0], firstPolygon);
    const geometrySize = activeGeometry.vertexCount;
    browser.devicePixelRatio = 2;
    queries[0].dispatchEvent(new Event('change'));
    assert.equal(surface.width, 1000);
    assert.equal(cache.fills, fills + 1);
    assert.equal(activeGeometry.vertexCount, geometrySize);
    engine.clear();
    assert.equal(engine.active, null);
    assert.equal(engine.state.strokes, 0);
    engine.undo();
    assert.equal(engine.state.strokes, 1);
    engine.redo();
    assert.equal(engine.state.strokes, 0);
    engine.undo();
    const snapshot = engine.getStrokes();
    snapshot[0].points[0].x = 999;
    assert.equal(engine.getStrokes()[0].points[0].x, 0);
    engine.setStrokes([]);
    assert.equal(engine.state.redo, 0);
    engine.setStrokes([{ brush: { color: '#000', size: 5 }, points: [
      { x: 100, y: 100, time: 0, pressure: null },
      { x: 200, y: 100, time: 50, pressure: null },
    ] }]);
    engine.setTool('eraser');
    const dispatch = (type, y) => surface.dispatchEvent(new Pointer(type, {
      pointerId: 2, button: 0, isPrimary: true, clientX: 75, clientY: y, pointerType: 'mouse',
    }));
    const historyBeforeErase = engine.state.undo;
    const fillsBeforeMiss = cache.fills;
    dispatch('pointerdown', 0);
    scheduled(0);
    dispatch('pointermove', -20);
    scheduled(0);
    dispatch('pointerup', -20);
    assert.equal(cache.fills, fillsBeforeMiss, 'eraser misses must not rebuild committed content');
    assert.equal(engine.state.undo, historyBeforeErase, 'misses must not create history');
    dispatch('pointerdown', 0);
    dispatch('pointermove', 100);
    dispatch('pointercancel', 100);
    assert.equal(engine.state.strokes, 1);
    assert.equal(engine.state.undo, historyBeforeErase);
    dispatch('pointerdown', 0);
    dispatch('pointerup', 100);
    assert.equal(engine.state.strokes, 0);
    assert.equal(engine.state.undo, historyBeforeErase + 1);
    engine.undo();
    assert.equal(engine.state.strokes, 1);
    engine.setTool('pen');
    engine.clear();
    const input = (type, values = {}) => surface.dispatchEvent(new Pointer(type, {
      pointerId: 3, button: 0, isPrimary: true, clientX: 0, clientY: 0, pointerType: 'touch', ...values,
    }));
    const normalBounds = surface.getBoundingClientRect;
    for (const invalidBounds of [
      { left: 0, top: 0, width: 0, height: 350 },
      { left: 0, top: 0, width: 500, height: 0 },
      { left: NaN, top: 0, width: 500, height: 350 },
    ]) {
      surface.getBoundingClientRect = () => invalidBounds;
      input('pointerdown');
      assert.equal(engine.active, null, 'invalid bounds must reject starting a gesture');
      surface.getBoundingClientRect = normalBounds;
      input('pointerdown');
      surface.getBoundingClientRect = () => invalidBounds;
      input('pointermove', { clientX: 10 });
      assert.equal(engine.active, null, 'invalid move must cancel the gesture');
      assert.equal(engine.state.strokes, 0);
      surface.getBoundingClientRect = normalBounds;
    }
    for (const invalid of [{ clientX: Infinity }, { clientY: NaN }, { clientX: 1e12 },
      { pointerType: 'pen', pressure: 2 }, { pointerType: 'pen', pressure: NaN }]) {
      input('pointerdown', invalid);
      assert.equal(engine.active, null);
      input('pointerdown');
      input('pointerup', invalid);
      assert.equal(engine.active, null);
      assert.equal(engine.state.strokes, 0, 'invalid final input must not commit a partial gesture');
    }
    engine.setBrush({ color: '#aBc8', size: 0.01, smoothing: 1, stabilizer: 4096, velocityWidth: false });
    input('pointerdown');
    input('pointercancel', { pointerId: 4 });
    input('pointerup');
    assert.equal(engine.state.strokes, 1, 'other pointers must not cancel the primary touch');
    const roundTrip = parseDocument(engine.exportJSON());
    assert.deepEqual(roundTrip.strokes, engine.getStrokes());
    engine.setBrush(originalBrush);
    const beforeInvalidErase = engine.exportJSON();
    const beforeInvalidEraseState = engine.state;
    engine.setTool('eraser');
    input('pointerdown');
    assert.equal(engine.erased.size, 1);
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
    input('pointermove');
    surface.getBoundingClientRect = normalBounds;
    assert.equal(engine.erased.size, 0, 'invalid erase sampling restores provisional removals');
    assert.equal(engine.exportJSON(), beforeInvalidErase);
    assert.deepEqual(engine.state, beforeInvalidEraseState);
    engine.setTool('pen');
    input('pointerdown');
    input('pointermove', { getCoalescedEvents: () => [
      new Pointer('pointermove', { clientX: 10, clientY: 10, pointerType: 'mouse' }),
      new Pointer('pointermove', { clientX: NaN, clientY: 10, pointerType: 'mouse' }),
    ] });
    assert.equal(engine.active, null, 'invalid coalesced input cancels the entire gesture');
    assert.equal(engine.exportJSON(), beforeInvalidErase);

    const temporal = (type, time, x) => {
      const event = new Pointer(type, { pointerId: 3, button: 0, isPrimary: true, clientX: x, clientY: 0, pointerType: 'mouse' });
      Object.defineProperty(event, 'timeStamp', { value: time });
      surface.dispatchEvent(event);
    };
    temporal('pointerdown', 100, 0);
    temporal('pointermove', 120, 10);
    temporal('pointermove', 110, 20);
    temporal('pointerup', 115, 30);
    assert.deepEqual(engine.getStrokes().at(-1).points.map(point => point.time), [0, 20, 20, 20]);
    assert.doesNotThrow(() => parseDocument(engine.exportJSON()));
    engine.undo();

    assert.equal(engine.getStrokes()[0].points[0].x, 0);
    assert.equal(engine.getStrokes()[0].points[0].pressure, null);
    input('pointerdown', { clientX: 50, clientY: 50 });
    input('pointerup', { clientX: 600, clientY: 400 });
    const afterRelease = engine.exportJSON();
    input('pointermove', { clientX: 30 });
    assert.equal(engine.exportJSON(), afterRelease, 'moves after release must not extend a stroke');
    assert.equal(engine.getStrokes()[1].points.at(-1).x, 1200);
    input('pointerdown', { pointerType: 'pen', pressure: 0 });
    input('pointerup', { pointerType: 'pen', pressure: 0 });
    assert.equal(engine.getStrokes()[2].points[0].pressure, 0);
    input('pointerdown');
    browser.dispatchEvent(new Event('blur'));
    input('pointerup');
    assert.equal(engine.state.strokes, 3, 'blur must discard the active gesture');
    const preservedDocument = engine.exportJSON();
    const preservedState = engine.state;
    const invalidStrokes = engine.getStrokes();
    invalidStrokes[0].points[0].x = NaN;
    assert.throws(() => engine.setStrokes(invalidStrokes), /numeric/);
    assert.equal(engine.exportJSON(), preservedDocument);
    assert.deepEqual(engine.state, preservedState);
    assert.throws(() => engine.loadJSON('{"schemaVersion":9}', { resetHistory: true }));
    assert.deepEqual(engine.state, preservedState);
    engine.loadJSON(preservedDocument, { resetHistory: true });
    assert.equal(engine.state.undo, 0);
    assert.equal(engine.state.redo, 0);
    assert.equal(engine.exportJSON(), preservedDocument);
    engine.undo();
    assert.equal(engine.exportJSON(), preservedDocument);
    engine.clear();
    engine.undo();
    assert.equal(engine.exportJSON(), preservedDocument);
    const beforeMove = engine.getStrokes();
    const beforeMoveJSON = engine.exportJSON();
    const beforeMoveSVG = engine.exportSVG();
    const beforeMoveUndo = engine.state.undo;
    engine.moveStrokes([0, 0], 12.5, -7);
    const afterMove = engine.getStrokes();
    assert.deepEqual(afterMove[0], {
      brush: beforeMove[0].brush,
      points: beforeMove[0].points.map(point => ({ ...point, x: point.x + 12.5, y: point.y - 7 })),
    });
    assert.deepEqual(afterMove.slice(1), beforeMove.slice(1));
    assert.equal(engine.state.undo, beforeMoveUndo + 1);
    assert.deepEqual(parseDocument(engine.exportJSON()).strokes, afterMove);
    assert.notEqual(engine.exportSVG(), beforeMoveSVG);
    engine.undo();
    assert.equal(engine.exportJSON(), beforeMoveJSON);
    engine.redo();
    assert.deepEqual(engine.getStrokes(), afterMove);
    const movedState = engine.state;
    engine.moveStrokes([], 10, 10);
    engine.moveStrokes([0], 0, 0);
    assert.deepEqual(engine.state, movedState);
    for (const [indices, dx, dy] of [
      [[-1], 1, 1], [[afterMove.length], 1, 1], [[0.5], 1, 1],
      [[0], Infinity, 0], [[0], 0, NaN], [[0], 2_000_000, 0],
    ]) {
      assert.throws(() => engine.moveStrokes(indices, dx, dy));
      assert.deepEqual(engine.getStrokes(), afterMove);
      assert.deepEqual(engine.state, movedState);
    }
    engine.undo();
    assert.equal(engine.exportJSON(), beforeMoveJSON);
    const groupEngine = new Calamus(new Surface());
    const groupStrokes = [0, 20, 40].map(x => ({ brush: { color: '#000', size: 5 }, points: [{ x, y: 10, time: 0, pressure: 0.5 }] }));
    groupEngine.setStrokes(groupStrokes);
    const groupHistory = groupEngine.state.undo;
    groupEngine.moveStrokes([0, 2, 0], 7, -3);
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].x), [7, 20, 47]);
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].y), [7, 10, 7]);
    assert.equal(groupEngine.state.undo, groupHistory + 1, 'group movement is one history entry');
    groupEngine.undo();
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points), groupStrokes.map(stroke => stroke.points));
    groupEngine.redo();
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].x), [7, 20, 47]);
    const beforeRemove = groupEngine.exportJSON();
    const removeHistory = groupEngine.state.undo;
    groupEngine.removeStrokes([0, 2, 0]);
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].x), [20]);
    assert.equal(groupEngine.state.undo, removeHistory + 1);
    groupEngine.undo();
    assert.equal(groupEngine.exportJSON(), beforeRemove);
    groupEngine.redo();
    const survivor = groupEngine.exportJSON();
    const survivorState = groupEngine.state;
    groupEngine.removeStrokes([]);
    for (const indices of [[-1], [0, 1], [0.5], [NaN]]) {
      assert.throws(() => groupEngine.removeStrokes(indices), /index/);
      assert.equal(groupEngine.exportJSON(), survivor);
      assert.deepEqual(groupEngine.state, survivorState);
    }
    groupEngine.removeStrokes([0]);
    assert.equal(groupEngine.getStrokes().length, 0);
    groupEngine.undo();
    assert.equal(groupEngine.exportJSON(), survivor);
    const duplicationBefore = groupEngine.exportJSON();
    const duplicationUndo = groupEngine.state.undo;
    groupEngine.duplicateStrokes([0, 0]);
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].x), [20, 36]);
    assert.equal(groupEngine.state.undo, duplicationUndo + 1);
    groupEngine.undo();
    assert.equal(groupEngine.exportJSON(), duplicationBefore);
    groupEngine.redo();
    groupEngine.duplicateStrokes([1, 0], 1, -2);
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].x), [20, 36, 21, 37]);
    assert.notEqual(groupEngine.strokes[0].brush, groupEngine.strokes[2].brush);
    assert.notEqual(groupEngine.strokes[0].points, groupEngine.strokes[2].points);
    assert.notEqual(groupEngine.strokes[0].points[0], groupEngine.strokes[2].points[0]);
    groupEngine.moveStrokes([2], 5, 0);
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].x), [20, 36, 26, 37]);
    groupEngine.undo();
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].x), [20, 36, 21, 37]);
    const duplicateState = groupEngine.state;
    const duplicateJSON = groupEngine.exportJSON();
    groupEngine.duplicateStrokes([]);
    for (const [indices, dx, dy] of [[[4], 1, 1], [[0], Infinity, 0], [[0], 0, NaN], [[0], 2_000_000, 0]]) {
      assert.throws(() => groupEngine.duplicateStrokes(indices, dx, dy));
      assert.equal(groupEngine.exportJSON(), duplicateJSON);
      assert.deepEqual(groupEngine.state, duplicateState);
    }
    assert.ok(groupEngine.state.redo > 0, 'failed duplication leaves an existing redo branch');
    groupEngine.redo();
    assert.deepEqual(groupEngine.getStrokes().map(stroke => stroke.points[0].x), [20, 36, 26, 37]);
    groupEngine.undo();
    assert.equal(groupEngine.exportJSON(), duplicateJSON);
    groupEngine.destroy();
    assert.throws(() => groupEngine.duplicateStrokes([]), /destroyed/);
    assert.throws(() => groupEngine.removeStrokes([]), /destroyed/);
    const exportedCanvas = new Surface();
    surface.ownerDocument.createElement = () => exportedCanvas;
    let encodedSize;
    exportedCanvas.toBlob = callback => {
      encodedSize = [exportedCanvas.width, exportedCanvas.height];
      callback(new Blob(['png'], { type: 'image/png' }));
    };
    const png = await engine.exportPNG({ scale: 2 });
    assert.equal(png.type, 'image/png');
    assert.deepEqual(encodedSize, [2000, 1400]);
    assert.equal(exportedCanvas.width, 0);
    assert.equal(exportedCanvas.height, 0);
    assert.throws(() => engine.exportPNG({ scale: Infinity }), /scale/);
    exportedCanvas.toBlob = callback => callback(null);
    await assert.rejects(engine.exportPNG(), /encode/);
    assert.equal(exportedCanvas.width, 0);
    assert.equal(exportedCanvas.height, 0);
    const originalContext = exportedCanvas.getContext;
    exportedCanvas.getContext = () => null;
    assert.throws(() => engine.exportPNG(), /Canvas 2D/);
    assert.equal(exportedCanvas.width, 0);
    assert.equal(exportedCanvas.height, 0);
    exportedCanvas.getContext = originalContext;
    engine.clear();
    surface.getBoundingClientRect = () => ({ left: -300, top: -140, width: 1000, height: 700 });
    input('pointerdown', { clientX: 200, clientY: 210 });
    input('pointerup', { clientX: 200, clientY: 210 });
    const zoomedPoint = engine.getStrokes()[0].points[0];
    assert.equal(zoomedPoint.x, 500, 'zoomed and scrolled canvas maps to logical x');
    assert.equal(zoomedPoint.y, 350, 'zoomed and scrolled canvas maps to logical y');
    const viewIndependentJSON = engine.exportJSON();
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 350 });
    assert.equal(engine.exportJSON(), viewIndependentJSON, 'view changes cannot mutate document data');
    const rasterSurfaces = [];
    surface.ownerDocument.createElement = () => {
      const canvas = new Surface(); rasterSurfaces.push(canvas); return canvas;
    };
    for (const outcome of ['pointercancel', 'pointerup', 'destroy']) {
      const beforeGesture = engine.getStrokes().length;
      input('pointerdown');
      for (let i = 1; i <= 70; i++) input('pointermove', { clientX: i, clientY: i / 2 });
      scheduled();
      const rasterCanvas = rasterSurfaces.at(-1);
      assert.ok(rasterCanvas.width > 0, 'long opaque gesture allocates raster storage');
      const cachedFills = rasterCanvas.fills;
      observer.callback();
      assert.equal(rasterCanvas.fills, cachedFills, 'unchanged resize does not redraw cached prefix');
      if (outcome === 'destroy') engine.destroy();
      else input(outcome, { clientX: 70, clientY: 35 });
      assert.equal(rasterCanvas.width, 0, 'ending, cancelling or destroying releases raster storage');
      assert.equal(engine.active, null);
      if (outcome !== 'destroy') assert.equal(engine.getStrokes().length, beforeGesture + (outcome === 'pointerup' ? 1 : 0));
    }
    assert.throws(() => engine.undo(), /destroyed/);
    assert.throws(() => engine.setBrush({ size: 6 }), /destroyed/);
    assert.equal(observer.disconnected, true);
    assert.equal(surface.style.touchAction, 'auto');
    const queryCount = queries.length;
    queries.at(-1).dispatchEvent(new Event('change'));
    assert.equal(queries.length, queryCount);
    surface.style.touchAction = 'pan-x';
    engine.destroy();
    assert.equal(surface.style.touchAction, 'pan-x', 'repeated destruction must not override a later owner');
    assert.equal(cache.width, 0, 'committed raster storage must be released');
    assert.equal(cache.height, 0);

    const capacitySurface = new Surface();
    const limits = [];
    const capacityEngine = new Calamus(capacitySurface, { onInputLimit: limit => {
      assert.equal(capacityEngine.active, null, 'limit notification follows cancellation');
      limits.push(limit);
    } });
    const capacityInput = (type, values = {}) => capacitySurface.dispatchEvent(new Pointer(type, {
      pointerId: 7, button: 0, isPrimary: true, clientX: 10, clientY: 10, pointerType: 'mouse', ...values,
    }));
    const dot = { brush: { color: '#000', size: 1 }, points: [{ x: 20, y: 20, time: 0, pressure: null }] };
    capacityEngine.setStrokes(Array.from({ length: 10000 }, () => dot));
    const atCapacity = capacityEngine.exportJSON();
    const capacityState = capacityEngine.state;
    assert.throws(() => capacityEngine.duplicateStrokes([0]), /stroke count/);
    assert.equal(capacityEngine.exportJSON(), atCapacity);
    assert.deepEqual(capacityEngine.state, capacityState);
    assert.equal(capacityEngine.pointCount, 10000);
    capacityInput('pointerdown');
    assert.equal(limits.at(-1), 'strokes');
    assert.equal(capacityEngine.active, null);
    capacityEngine.clear();
    capacityEngine.undo();
    assert.equal(capacityEngine.pointCount, 10000);
    capacityEngine.redo();
    assert.equal(capacityEngine.pointCount, 0);
    // Inject only the cached total to exercise the high point boundary without rasterizing 250k points.
    capacityEngine.pointCount = 250000;
    capacityInput('pointerdown');
    assert.equal(limits.at(-1), 'points');
    capacityEngine.pointCount = 249999;
    for (const terminal of ['pointermove', 'pointerup']) {
      const original = capacityEngine.exportJSON();
      const originalHistory = capacityEngine.state;
      capacityInput('pointerdown');
      capacityInput(terminal, { clientX: 20 });
      assert.equal(capacityEngine.active, null);
      assert.equal(capacityEngine.exportJSON(), original);
      assert.deepEqual(capacityEngine.state, originalHistory);
    }
    capacityEngine.pointCount = 249998;
    capacityInput('pointerdown');
    capacityInput('pointermove', { getCoalescedEvents: () => [
      new Pointer('pointermove', { clientX: 11, clientY: 10, pointerType: 'mouse' }),
      new Pointer('pointermove', { clientX: 12, clientY: 10, pointerType: 'mouse' }),
    ] });
    assert.equal(capacityEngine.active, null, 'coalesced samples cannot bypass the point budget');
    assert.equal(capacityEngine.state.strokes, 0);
    capacityEngine.pointCount = 249999;
    capacityInput('pointerdown');
    capacityInput('pointerup');
    assert.equal(capacityEngine.state.strokes, 1, 'a dot at the final available point can commit');
    assert.equal(capacityEngine.pointCount, 1, 'commit recomputes the count from the real document');
    capacityEngine.pointCount = 250000;
    capacityEngine.setTool('eraser');
    capacityInput('pointerdown');
    for (let i = 0; i < 20; i++) capacityInput('pointermove', { clientX: 10 + i });
    assert.equal(capacityEngine.active.stroke.points.length, 1, 'eraser retains only the latest sweep endpoint');
    capacityInput('pointerup');
    assert.equal(capacityEngine.pointCount, 0, 'erasing releases capacity even when the document was full');
    capacityEngine.destroy();

    const throwingSurface = new Surface();
    const callbackError = new Error('Host callback failed');
    let idleCalls = 0;
    const throwingEngine = new Calamus(throwingSurface, { onReplayChange: state => {
      if (state === 'idle') {
        idleCalls++;
        assert.equal(throwingEngine.controller.signal.aborted, true, 'cleanup precedes host notification');
        throwingSurface.style.touchAction = 'pan-y';
        throwingEngine.destroy();
        throw callbackError;
      }
    } });
    const throwingObserver = observer;
    throwingEngine.setStrokes([{ brush: { color: '#000', size: 6 }, points: [{ x: 1, y: 1, time: 0, pressure: null }] }]);
    throwingEngine.play();
    assert.throws(() => throwingEngine.destroy(), error => error === callbackError);
    assert.equal(throwingObserver.disconnected, true, 'host exceptions must not prevent observer cleanup');
    assert.equal(throwingSurface.style.touchAction, 'pan-y', 'host changes after cleanup must survive');
    assert.equal(throwingEngine.committedCanvas.width, 0);
    assert.equal(throwingEngine.committedCanvas.height, 0);
    assert.equal(throwingEngine.controller.signal.aborted, true);
    assert.equal(throwingEngine.active, null);
    assert.equal(throwingEngine.playback, null);
    assert.equal(frames.has(throwingEngine.playbackFrame), false);
    throwingSurface.dispatchEvent(new Pointer('pointerdown', { pointerId: 9, button: 0, isPrimary: true, clientX: 1, clientY: 1 }));
    assert.equal(throwingEngine.active, null, 'destroyed engine must no longer receive input');
    throwingEngine.destroy();
    assert.equal(idleCalls, 1, 'reentrant and repeated destroy must not notify again');

    for (const action of ['destroy', 'restart', 'restart-and-stop']) {
      const states = [];
      let nested = false;
      const reentrant = new Calamus(new Surface(), {onReplayChange: state => {
        states.push(state);
        if (state !== 'idle' || nested) return;
        nested = true;
        if (action === 'destroy') reentrant.destroy();
        else {
          reentrant.play({speed:0.5});
          if (action === 'restart-and-stop') reentrant.stopReplay();
        }
      }});
      reentrant.setStrokes([{brush:{color:'#000',size:5},points:[{x:0,y:0,time:0,pressure:null}]}]);
      const before = new Set(frames.keys());
      reentrant.play();
      reentrant.play({speed:4});
      const added = [...frames.keys()].filter(id => !before.has(id));
      if (action === 'restart') {
        assert.deepEqual(states,['playing','idle','playing']);
        assert.equal(added.length,1,'only the callback playback may remain scheduled');
        assert.equal(reentrant.playback.speed,0.5,'outer request must not replace callback speed');
      } else {
        assert.equal(reentrant.playback,null);
        assert.equal(added.length,0,'callback stop/destroy must not be followed by another frame');
        assert.deepEqual(states,action === 'destroy' ? ['playing','idle'] : ['playing','idle','playing','idle']);
      }
      reentrant.destroy();
    }


    for (const operation of ['set','load','clear','undo','redo']) {
      const states=[];
      const editing=new Calamus(new Surface(),{onReplayChange:state=>{
        states.push(state);
        if(state==='idle') editing.play();
      }});
      const make=x=>[{brush:{color:'#000',size:5},points:[{x,y:0,time:0,pressure:null}]}];
      editing.setStrokes(make(1));editing.setStrokes(make(2));
      if(operation==='redo')editing.undo();
      editing.play();
      if(operation==='set')editing.setStrokes(make(3));
      if(operation==='load')editing.loadJSON(JSON.stringify({schemaVersion:1,width:1000,height:700,strokes:make(3)}),{resetHistory:true});
      if(operation==='clear')editing.clear();
      if(operation==='undo')editing.undo();
      if(operation==='redo')editing.redo();
      assert.deepEqual(states,['playing','idle']);
      assert.equal(editing.playback,null,'edit callback must not leave a stale timeline');
      assert.equal(editing.getStrokes()[0]?.points[0].x,operation==='clear'?undefined:operation==='undo'?1:operation==='redo'?2:3);
      editing.destroy();
    }
    for(const action of ['destroy','replace']) {
      let notified=false;
      const editing=new Calamus(new Surface(),{onReplayChange:state=>{
        if(state!=='idle'||notified)return;
        notified=true;
        if(action==='destroy')editing.destroy();
        else editing.setStrokes([{brush:{color:'#000',size:5},points:[{x:99,y:0,time:0,pressure:null}]}]);
      }});
      editing.setStrokes([{brush:{color:'#000',size:5},points:[{x:1,y:0,time:0,pressure:null}]}]);
      editing.play();editing.clear();
      assert.equal(editing.getStrokes()[0].points[0].x,action==='destroy'?1:99,'outer clear must not overwrite callback disposal or replacement');
      editing.destroy();
    }

    for (const operation of ['set','load','clear','undo','redo']) {
      const callbackError=new Error('idle callback failed');
      let shouldThrow=false;
      const recovering=new Calamus(new Surface(),{onReplayChange:state=>{
        if(state==='idle'&&shouldThrow)throw callbackError;
      }});
      const make=x=>[{brush:{color:'#000',size:5},points:[{x,y:0,time:0,pressure:null}]}];
      recovering.setStrokes(make(1));recovering.setStrokes(make(2));
      if(operation==='redo')recovering.undo();
      const before=recovering.exportJSON();
      const history=recovering.state;
      recovering.play();shouldThrow=true;
      const edit=()=>{
        if(operation==='set')recovering.setStrokes(make(3));
        if(operation==='load')recovering.loadJSON(JSON.stringify({schemaVersion:1,width:1000,height:700,strokes:make(3)}),{resetHistory:true});
        if(operation==='clear')recovering.clear();
        if(operation==='undo')recovering.undo();
        if(operation==='redo')recovering.redo();
      };
      assert.throws(edit,error=>error===callbackError);
      assert.equal(recovering.exportJSON(),before,'idle failure precedes document mutation');
      assert.deepEqual(recovering.state,history);
      assert.equal(recovering.playback,null);
      assert.equal(frames.has(recovering.playbackFrame),false);
      shouldThrow=false;
      recovering.play();
      assert.ok(recovering.playback,'failed idle callback must release editing guard');
      recovering.stopReplay();edit();
      assert.notEqual(recovering.exportJSON(),before,'retry must apply the edit');
      recovering.destroy();
    }
    {
      const callbackError=new Error('change callback failed');
      let shouldThrow=false;
      const notifying=new Calamus(new Surface(),{onChange:()=>{if(shouldThrow)throw callbackError;}});
      notifying.setStrokes([{brush:{color:'#000',size:5},points:[{x:1,y:0,time:0,pressure:null}]}]);
      const before=notifying.exportJSON();
      shouldThrow=true;
      assert.throws(()=>notifying.clear(),error=>error===callbackError);
      assert.equal(notifying.state.strokes,0,'onChange failure happens after mutation');
      shouldThrow=false;notifying.undo();
      assert.equal(notifying.exportJSON(),before,'committed change remains undoable');
      notifying.play();assert.ok(notifying.playback);notifying.destroy();
    }

  } finally {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
