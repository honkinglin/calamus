import { ShapeDrawing } from './ShapeDrawing';
import type { ShapeKind } from '@calamus/core';
import { StrokeSelection } from './StrokeSelection';
import { createExportController } from './export-controller';
import { downloadBlob } from './download';
import { createLibraryBackup, previewLibraryBackup, MAX_BACKUP_BYTES } from './library-backup';
import { watchGestureEnd } from './gesture-events';
import { consumeShortcut, consumeReplayShortcut } from './shortcuts';
import { exportFilename } from './export-filename';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Calamus, parseDocument } from '@calamus/core';
import type { ReplayState } from '@calamus/core';
import { drawingStore } from './storage';
import { createLibrary, filterDrawings, sortDrawings } from './library';
import type { Drawing, DrawingOrder } from './library';
import { createImportController } from './import-controller';
import { createThumbnail } from './thumbnail';
import { clampZoom, zoomScroll } from './viewport';
import { brushColor, readPreferences, savePreferences } from './preferences';
import { StrokeLab } from './StrokeLab';
import { Icon } from './Icon';
import './style.css';

const emptyDocument = JSON.stringify({ schemaVersion: 1, width: 1000, height: 700, strokes: [] });

const palette = ['#253631', '#477c6c', '#b85c4c', '#ba8c46', '#5f6aab'];

function App() {
  const exportMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !exportMenu.current?.contains(event.target)) exportMenu.current?.removeAttribute('open');
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  function closeExportMenu() {
    exportMenu.current?.removeAttribute('open');
    exportMenu.current?.querySelector('summary')?.focus();
  }
  const documentRevision = useRef(0);
  const [labOpen, setLabOpen] = useState(false);
  const labButton = useRef<HTMLButtonElement>(null);
  const wasLabOpen = useRef(false);
  useEffect(() => {
    if (wasLabOpen.current && !labOpen) labButton.current?.focus();
    wasLabOpen.current = labOpen;
  }, [labOpen]);
  const viewport = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const previousZoom = useRef(1);
  const [hand, setHand] = useState(false);
  const [selectionActions, setSelectionActions] = useState<HTMLDivElement | null>(null);
  const [constrainShapes, setConstrainShapes] = useState(false);
  const [shapeTool, setShapeTool] = useState<ShapeKind | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [viewGesture, setViewGesture] = useState(false);
  const gestureId = useRef<number | null>(null);
  const pan = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const view = viewport.current;
    if (view) {
      view.scrollLeft = zoomScroll(view.scrollLeft, view.clientWidth, previousZoom.current, zoom);
      view.scrollTop = zoomScroll(view.scrollTop, view.clientHeight, previousZoom.current, zoom);
      if (zoom === 1) view.scrollTo(0, 0);
    }
    previousZoom.current = zoom;
  }, [zoom]);
  function cancelViewGesture() {
    const panId = pan.current?.id;
    pan.current = null;
    gestureId.current = null;
    setViewGesture(false);
    const view = viewport.current;
    // Clear state before release, which can dispatch lostpointercapture.
    if (panId !== undefined && view?.hasPointerCapture(panId)) view.releasePointerCapture(panId);
  }
  function finishViewGesture(id: number) {
    if (gestureId.current === id) cancelViewGesture();
  }
  useEffect(() => watchGestureEnd(window, document, finishViewGesture, cancelViewGesture), []);
  const library = useRef<ReturnType<typeof createLibrary> | null>(null);
  const changingDrawing = useRef(false);
  const loadingDocument = useRef(false);
  const libraryDialog = useRef<HTMLDialogElement>(null);
  const libraryButton = useRef<HTMLButtonElement>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [activeDrawing, setActiveDrawing] = useState<Drawing | null>(null);
  const [drawingName, setDrawingName] = useState('');
  const [drawingSearch, setDrawingSearch] = useState('');
  const [preferences, setPreferences] = useState(() => readPreferences(() => localStorage));
  const drawingOrder = preferences.drawingOrder;
  const visibleDrawings = useMemo(() => sortDrawings(filterDrawings(drawings, drawingSearch), drawingOrder), [drawings, drawingSearch, drawingOrder]);
  const [libraryMessage, setLibraryMessage] = useState('');
  const [backupPreview, setBackupPreview] = useState<(ReturnType<typeof previewLibraryBackup> & { name: string }) | null>(null);
  const restoreBackupButton = useRef<HTMLButtonElement>(null);
  const backupPreviewHeading = useRef<HTMLHeadingElement>(null);
  const [trash, setTrash] = useState<Drawing[]>([]);
  const thumbnails = useMemo(() => libraryOpen
    ? new Map(visibleDrawings.map(drawing => [drawing.id, createThumbnail(drawing.json)]))
    : new Map<string, string | undefined>(), [libraryOpen, visibleDrawings]);
  useEffect(() => {
    if (libraryOpen) libraryDialog.current?.showModal();
    else libraryDialog.current?.close();
  }, [libraryOpen]);
  const importer = useRef<ReturnType<typeof createImportController> | null>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 720px)').matches);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 720px)');
    const update = () => { setMobile(query.matches); setSettingsOpen(false); };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    const dialog = panel.current;
    if (!dialog) return;
    dialog.close();
    if (!mobile) dialog.show();
    else if (settingsOpen) dialog.showModal();
  }, [mobile, settingsOpen]);

  const [cropExport, setCropExport] = useState(false);
  const [exportPadding, setExportPadding] = useState(12);
  const [transparentPNG, setTransparentPNG] = useState(false);
  const [exportScale, setExportScale] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [pngFilename, setPngFilename] = useState('');
  const [exportCancelled, setExportCancelled] = useState(false);
  const exportProgress = useRef<HTMLDivElement>(null);
  const pngExporter = useRef<ReturnType<typeof createExportController> | null>(null);
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [ready, setReady] = useState(false);
  useEffect(() => { if (ready) { if (backupPreview) backupPreviewHeading.current?.focus(); else if (libraryOpen && document.activeElement === document.body) restoreBackupButton.current?.focus(); } }, [backupPreview, ready]);
  const [saveStatus, setSaveStatus] = useState('Restoring drawing…');
  useEffect(() => {
    const dialog = libraryDialog.current;
    if (ready && libraryOpen && dialog?.open && !dialog.contains(document.activeElement)) {
      dialog.querySelector<HTMLButtonElement>('button')?.focus();
    }
  }, [ready, libraryOpen, labOpen, mobile, settingsOpen, activeDrawing?.name]);
  const replayControls = useRef<HTMLDivElement>(null);
  const [replayState, setReplayState] = useState<ReplayState>('idle');
  const [replaySpeed, setReplaySpeed] = useState(1);
  const backupInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileMessage, setFileMessage] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Calamus | null>(null);
  const [preferenceMessage, setPreferenceMessage] = useState('');
  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
    setPreferenceMessage(savePreferences(preferences, () => localStorage)
      ? '' : 'Preference changes apply for this session only.');
  }, [preferences]);
  const [brushMode, setBrushMode] = useState<'pen' | 'highlighter'>('pen');
  const [color, setColor] = useState(palette[0]);
  const [size, setSize] = useState(6);
  const [smoothing, setSmoothing] = useState(0.55);
  const [stabilizer, setStabilizer] = useState(0);
  const [velocityWidth, setVelocityWidth] = useState(true);
  const paper = preferences.guides;
  const [counts, setCounts] = useState({ strokes: 0, undo: 0, redo: 0 });

  const selectionStrokes = useMemo(() => selecting ? engine.current?.getStrokes() ?? [] : [], [selecting, counts]);

  useEffect(() => {
    if (!canvas.current) return;
    let disposed = false;
    let restoring = true;
    let savingEnabled = false;
    let revision = 0;
    const collection = createLibrary(drawingStore);
    library.current = collection;
    const board = new Calamus(canvas.current, {
      onInputLimit: limit => setFileMessage(`Drawing ${limit === 'strokes' ? 'stroke' : 'point'} limit reached. The new stroke was not saved. Undo, erase, or start a new drawing.`),
      onChange: state => {
        cancelViewGesture();
        documentRevision.current++;
        setCounts(state);
        if (restoring || loadingDocument.current || !savingEnabled) return;
        const json = board.exportJSON();
        const currentRevision = ++revision;
        setSaveStatus('Saving…');
        void collection.save(json).then(() => {
          if (!disposed && currentRevision === revision) setSaveStatus('Saved on this device');
        }).catch(() => {
          if (!disposed && currentRevision === revision) setSaveStatus('Could not save. Export JSON to keep your drawing.');
        });
      },
      onReplayChange: state => {
        if (state === 'playing') cancelViewGesture();
        if (state === 'idle' && replayControls.current?.contains(document.activeElement)) viewport.current?.focus();
        setReplayState(state);
      },
    });
    engine.current = board;
    const exports = createExportController({ download: downloadBlob, busy: (value, filename) => {
      if (value) { setPngFilename(filename); setExportCancelled(false); setFileMessage(''); }
      else if (exportProgress.current?.contains(document.activeElement)) exportMenu.current?.querySelector('summary')?.focus();
      setExporting(value);
    }, notify: setFileMessage });
    pngExporter.current = exports;
    const imports = createImportController({
      revision: () => documentRevision.current,
      load: json => board.loadJSON(json),
      notify: setFileMessage,
    });
    importer.current = imports;
    void collection.restore(emptyDocument).then(drawing => {
      if (disposed) return;
      board.loadJSON(drawing.json, { resetHistory: true });
      setActiveDrawing(drawing);
      setDrawingName(drawing.name);
      setDrawings(collection.list());
      setTrash(collection.trash());
      savingEnabled = true;
      setSaveStatus('Restored from this device');
    }).catch(() => {
      if (!disposed) setSaveStatus('Recovery failed. Automatic saving is disabled; export JSON to keep changes.');
    }).finally(() => {
      if (disposed) return;
      restoring = false;
      setReady(true);
    });
    return () => {
      disposed = true;
      imports.dispose();
      exports.dispose();
      pngExporter.current = null;
      importer.current = null;
      library.current = null;
      engine.current = null;
      board.destroy();
    };
  }, []);

  useEffect(() => {
    engine.current?.setBrush({ color: brushColor(color, brushMode), size, smoothing, stabilizer, velocityWidth });
  }, [color, brushMode, size, smoothing, stabilizer, velocityWidth]);

  useEffect(() => { engine.current?.setTool(tool); }, [tool]);

  async function readLibraryBackup(file: File) {
    const collection = library.current;
    if (!collection || !ready || changingDrawing.current) return;
    changingDrawing.current = true;
    setReady(false);
    setBackupPreview(null);
    setLibraryMessage('Checking backup…');
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('Library backup exceeds 50 MB.');
      const json = await file.text();
      if (library.current !== collection) return;
      setBackupPreview({ ...previewLibraryBackup(json), name: file.name });
      setLibraryMessage('Backup checked. Review the counts before restoring.');
    } catch (error) {
      if (library.current === collection) setLibraryMessage(error instanceof Error ? error.message : 'Unable to read backup.');
    } finally {
      changingDrawing.current = false;
      if (library.current === collection) setReady(true);
    }
  }

  async function restoreLibraryBackup() {
    const collection = library.current;
    if (!collection || !ready || changingDrawing.current) return;
    changingDrawing.current = true;
    setReady(false);
    setLibraryMessage('Restoring backup…');
    try {
      if (!backupPreview) return;
      const count = await collection.importBackup(backupPreview.json);
      if (library.current !== collection) return;
      setDrawings(collection.list());
      setTrash(collection.trash());
      setBackupPreview(null);
      setDrawingSearch('');
      setLibraryMessage(`Restored ${count} drawings as new copies, including deleted entries. Your current drawing is unchanged.`);
    } catch (error) {
      if (library.current === collection) setLibraryMessage(error instanceof Error ? error.message : 'Unable to restore backup.');
    } finally {
      changingDrawing.current = false;
      if (library.current === collection) setReady(true);
    }
  }

  function exportLibraryBackup() {
    const collection = library.current;
    const board = engine.current;
    if (!collection || !board || !ready || changingDrawing.current) return;
    try {
      const items = [...collection.list(), ...collection.trash()];
      const json = createLibraryBackup(items, { id: collection.current().id, json: board.exportJSON() });
      downloadBlob(new Blob([json], { type: 'application/json' }), 'calamus-library-backup.json');
      setLibraryMessage(`Backup download requested: ${items.length} drawings, including deleted drawings.`);
    } catch (error) {
      setLibraryMessage(error instanceof Error ? error.message : 'Unable to export library backup.');
    }
  }

  async function changeDrawing(action: 'create' | 'open' | 'rename' | 'duplicate' | 'remove' | 'recover', id?: string) {
    const collection = library.current;
    const board = engine.current;
    if (!collection || !board || !activeDrawing || changingDrawing.current) return;
    changingDrawing.current = true;
    documentRevision.current++;
    setReady(false);
    setLibraryMessage('Saving drawing…');
    try {
      if (action === 'open') {
        const target = collection.list().find(item => item.id === id);
        if (!target) throw new Error('Drawing no longer exists.');
        const parsed = parseDocument(target.json);
        if (parsed.width !== 1000 || parsed.height !== 700) throw new Error('Unsupported drawing dimensions.');
      }
      // Retry the latest snapshot before leaving; a failed save keeps this drawing open.
      await collection.save(board.exportJSON());
      const drawing = action === 'create' ? await collection.create(emptyDocument)
        : action === 'rename' ? await collection.rename(drawingName)
        : action === 'duplicate' ? await collection.duplicate()
        : action === 'remove' ? await collection.remove(emptyDocument)
        : action === 'recover' ? await collection.recover(id!)
        : await collection.open(id!);
      if (engine.current !== board) return;
      if (action !== 'rename' && action !== 'recover') {
        loadingDocument.current = true;
        try { board.loadJSON(drawing.json, { resetHistory: true }); }
        finally { loadingDocument.current = false; }
        setFileMessage('');
        setZoom(1);
      }
      setActiveDrawing(drawing);
      setDrawingName(drawing.name);
      setSaveStatus('Saved on this device');
      setLibraryMessage(action === 'rename' ? 'Drawing renamed.'
        : action === 'remove' ? 'Moved to deleted drawings. A blank drawing is now open.'
        : action === 'recover' ? 'Drawing restored to your list.' : 'Drawing opened.');
      if (action === 'open' || action === 'create' || action === 'duplicate') setLibraryOpen(false);
    } catch (error) {
      setLibraryMessage(error instanceof Error ? error.message : 'Unable to update drawings.');
    } finally {
      changingDrawing.current = false;
      if (engine.current === board) {
        setDrawings(collection.list());
        setTrash(collection.trash());
        setReady(true);
      }
    }
  }

  function selectionEdit(action: (board: Calamus) => void): number | null {
    const board = engine.current;
    if (!board) return null;
    const before = documentRevision.current;
    action(board);
    return documentRevision.current === before + 1 ? documentRevision.current : null;
  }

  function step(redo: boolean) {
    if (redo) engine.current?.redo();
    else engine.current?.undo();
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!ready || libraryOpen || labOpen || (mobile && settingsOpen)) return;
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select'))) return;
      const replayCommand = consumeReplayShortcut(event, replayState !== 'idle', event.target === viewport.current);
      if (replayCommand === 'stop') { engine.current?.stopReplay(); return; }
      if (replayCommand === 'toggle') {
        if (replayState === 'paused') engine.current?.resumeReplay();
        else engine.current?.pauseReplay();
        return;
      }
      const command = consumeShortcut(event);
      if (!command) return;
      if (command === 'save') { exportFile('JSON'); return; }
      if (command === 'undo' || command === 'redo') { step(command === 'redo'); return; }
      if (gestureId.current !== null || (replayState !== 'idle' && (command === 'pen' || command === 'eraser'))) return;
      setShapeTool(null); setSelecting(false);
      setHand(command === 'hand');
      if (command !== 'hand') setTool(command);

    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ready, libraryOpen, labOpen, mobile, settingsOpen, activeDrawing?.name, replayState]);

  function exportFile(format: 'SVG' | 'JSON') {
    const board = engine.current;
    if (!board) return;
    try {
      const content = format === 'SVG'
        ? board.exportSVG({ crop: cropExport, padding: exportPadding })
        : board.exportJSON();
      const blob = new Blob([content], { type: format === 'SVG' ? 'image/svg+xml' : 'application/json' });
      downloadBlob(blob, exportFilename(activeDrawing?.name, format === 'SVG' ? 'svg' : 'json'));
      setFileMessage(`${format} export ready.`);
    } catch (error) {
      setFileMessage(error instanceof Error ? error.message : `Unable to export ${format}.`);
    }
  }

  async function exportImage() {
    const board = engine.current;
    const exporter = pngExporter.current;
    if (!board || !exporter) return;
    const filename = exportFilename(activeDrawing?.name, 'png');
    const options = {
      scale: exportScale,
      crop: cropExport,
      padding: exportPadding,
      background: transparentPNG ? undefined : preferences.paperColor,
    };
    await exporter.run(() => board.exportPNG(options), filename);
  }

  return (
    <>
      <div inert={!ready}>
      <header className="app-header">
        <div className="flex min-w-0 items-center gap-5">
          <a className="brand" href="./" aria-label="Calamus home"><span className="brand-mark"><Icon name="pen" /></span><span>Calamus</span></a>
          <span className="header-divider" aria-hidden="true" />
          <button aria-label={`Drawings: ${activeDrawing?.name ?? 'Untitled drawing'}`} className="document-switch" ref={libraryButton} disabled={!activeDrawing} aria-haspopup="dialog"
            onClick={() => { setDrawingName(activeDrawing?.name ?? ''); setDrawings(library.current?.list() ?? []); setTrash(library.current?.trash() ?? []); setLibraryMessage(''); setDrawingSearch(''); setLibraryOpen(true); }}>
            <Icon name="folder" /><span className="truncate">{activeDrawing?.name ?? 'Untitled drawing'}</span><Icon name="chevron" />
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <input ref={fileInput} type="file" accept=".json,application/json" hidden
            onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void importer.current?.read(file); event.currentTarget.value = ''; }} />
          <button className="quiet-button import-button" aria-label="Import JSON" title="Import JSON" onClick={() => fileInput.current?.click()}><Icon name="upload" /><span>Import</span></button>
          <details ref={exportMenu} className="export-menu" onKeyDown={event => {
            if (event.key === 'Escape') { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); }
          }} onBlur={event => {
            if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}>
            <summary className="primary"><Icon name="download" />Export<Icon name="chevron" /></summary>
            <div className="export-popover">
              <p className="eyebrow">SAVE A COPY</p>
              <button aria-label={exporting ? 'Exporting PNG image' : 'Export PNG image'} disabled={exporting} onClick={() => { closeExportMenu(); void exportImage(); }}>{exporting ? 'Exporting…' : 'PNG image'}<span>Raster</span></button>
              <button aria-label="Export SVG image" onClick={() => { closeExportMenu(); exportFile('SVG'); }}>SVG image<span>Vector</span></button>
              <button aria-label="Export Calamus document as JSON" aria-keyshortcuts="Control+S Meta+S" title="Save JSON backup (Ctrl/Cmd + S)" onClick={() => { closeExportMenu(); exportFile('JSON'); }}>Calamus document<span>JSON</span></button>
            </div>
          </details>
        </div>
      </header>
      <main className="studio-layout">
        <section className="workspace" aria-label="Drawing workspace">
          <div className="workspace-heading">
            <div><p className="eyebrow">YOUR CREATIVE SPACE</p><h1>Make room for an idea.</h1></div>
            <button ref={labButton} className="quiet-button lab-launch" aria-label="Stroke lab" title="Stroke lab" aria-haspopup="dialog" onClick={() => setLabOpen(true)}><Icon name="lab" /><span>Stroke lab</span></button>
          </div>
          <div className="toolbar-row">
            <div className="tool-dock" role="group" aria-label="Drawing tools">
              <button title="Pen (B)" aria-label="Pen" aria-keyshortcuts="B" disabled={viewGesture || replayState !== 'idle'} aria-pressed={!shapeTool && !selecting && !hand && tool === 'pen'} onClick={() => { setShapeTool(null); setSelecting(false); setHand(false); setTool('pen'); }}><Icon name="pen" /><kbd>B</kbd></button>
              <button title="Eraser (E)" aria-label="Eraser" aria-keyshortcuts="E" disabled={viewGesture || replayState !== 'idle'} aria-pressed={!shapeTool && !selecting && !hand && tool === 'eraser'} onClick={() => { setShapeTool(null); setSelecting(false); setHand(false); setTool('eraser'); }}><Icon name="eraser" /><kbd>E</kbd></button>
              <button disabled={viewGesture} aria-pressed={hand} aria-keyshortcuts="H" title="Pan view (H)" aria-label="Hand" onClick={() => { setShapeTool(null); setSelecting(false); setHand(value => !value); }}><Icon name="hand" /><kbd>H</kbd></button>
              <button aria-label="Select and move stroke" title="Select and move stroke" aria-pressed={selecting} disabled={viewGesture || replayState !== 'idle'} onClick={() => { setShapeTool(null); setHand(false); setSelecting(value => !value); }}><Icon name="fit" /></button>
              <span className="dock-divider" />
              <button title="Undo" aria-label="Undo" disabled={!counts.undo} onClick={() => step(false)}><Icon name="undo" /></button>
              <button title="Redo" aria-label="Redo" disabled={!counts.redo} onClick={() => step(true)}><Icon name="redo" /></button>
              <span className="dock-divider" />
              <button className="danger-button" title="Clear canvas" aria-label="Clear canvas" disabled={!counts.strokes} onClick={() => engine.current?.clear()}><Icon name="trash" /></button>
            </div>
            {mobile && <button ref={settingsButton} className="settings-toggle" aria-label="Drawing settings" aria-haspopup="dialog" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(true)}><Icon name="settings" /></button>}
          </div>
          {selecting && replayState === 'idle' && <p className="setting-note" role="status">Drag empty paper to enclose whole strokes. Shift click or enable Multiple selection to add strokes. Turn it off to drag the group. Focus the canvas and press Enter to select one. Arrows move 1 unit; Shift moves 10. Escape cancels.</p>}
          <div className="shape-tools" role="group" aria-label="Shape tools">
            {(['line', 'rectangle', 'ellipse'] as const).map(kind => <button key={kind} disabled={viewGesture || replayState !== 'idle'} aria-pressed={shapeTool === kind}
              onClick={() => { setSelecting(false); setHand(false); setShapeTool(current => current === kind ? null : kind); }}>{kind[0].toUpperCase() + kind.slice(1)}</button>)}
            {shapeTool && <button aria-pressed={constrainShapes} disabled={viewGesture || replayState !== 'idle'}
              title="Draw squares, circles and lines at 45° angles" onClick={() => setConstrainShapes(value => !value)}>Constrain shapes</button>}
          </div>
          {shapeTool && replayState === 'idle' && <p className="setting-note">Drag to draw a {shapeTool}. Hold Shift or enable Constrain shapes for a square, circle or 45° line. Escape cancels. Uses the current color and width.</p>}
          <p className="file-message" role="status">{fileMessage}</p>
          {exporting && <div ref={exportProgress} className="export-progress" role="group" aria-label="PNG export progress">
            <span role="status">{exportCancelled ? 'Finishing image processing…' : 'Preparing PNG…'}<strong className="export-task-name">{pngFilename}</strong></span>
            <button disabled={exportCancelled} onClick={() => {
              if (pngExporter.current?.cancel()) setExportCancelled(true);
            }}>{exportCancelled ? 'Download cancelled' : 'Cancel download'}</button>
          </div>}
          {replayState !== 'idle' && <div ref={replayControls} className="replay-controls" role="group" aria-label="Active replay controls">
            <span role="status">{replayState === 'paused' ? 'Replay paused' : 'Replaying drawing'} · {replaySpeed}×</span>
            <small className="replay-key-hint">Stop replay to draw. Focus canvas: Space to pause/resume · Esc to stop</small>
            <div className="actions">
              <button onClick={() => replayState === 'paused' ? engine.current?.resumeReplay() : engine.current?.pauseReplay()}>
                {replayState === 'paused' ? 'Resume replay' : 'Pause replay'}
              </button>
              <button onClick={() => engine.current?.stopReplay()}>Stop replay</button>
            </div>
          </div>}
          {selecting && replayState === 'idle' && <div ref={setSelectionActions} />}
          <div ref={viewport} className={'canvas-viewport' + (hand ? ' hand-view' : '') + (replayState !== 'idle' ? ' replay-view' : '')} tabIndex={0}
            aria-label="Canvas viewport" aria-keyshortcuts={replayState === 'idle' ? undefined : 'Space Escape'} onPointerDownCapture={event => {
              if ((selecting || shapeTool) && replayState === 'idle') return;
              if (replayState !== 'idle' && !hand) {
                event.stopPropagation();
                event.currentTarget.focus({ preventScroll: true });
                return;
              }
              if (hand) { event.stopPropagation(); event.preventDefault(); }
              if (gestureId.current !== null || !event.isPrimary || event.button !== 0) return;
              gestureId.current = event.pointerId;
              setViewGesture(true);
              if (!hand) return;
              const view = event.currentTarget;
              pan.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: view.scrollLeft, top: view.scrollTop };
              view.setPointerCapture(event.pointerId);
            }} onPointerMoveCapture={event => {
              const start = pan.current;
              if (!start || start.id !== event.pointerId) return;
              event.stopPropagation();
              event.currentTarget.scrollLeft = start.left - (event.clientX - start.x);
              event.currentTarget.scrollTop = start.top - (event.clientY - start.y);
            }} onPointerUpCapture={event => {
              if (pan.current?.id === event.pointerId) event.stopPropagation();
              finishViewGesture(event.pointerId);
            }} onPointerCancelCapture={event => finishViewGesture(event.pointerId)}
            onLostPointerCapture={event => finishViewGesture(event.pointerId)}>
            <div className={'paper ' + paper} style={{ width: `${zoom * 100}%`, backgroundColor: preferences.paperColor }}>
              <canvas ref={canvas} aria-label="Drawing canvas" onPointerDownCapture={() => { documentRevision.current++; }} />
              {shapeTool && replayState === 'idle' && <ShapeDrawing key={shapeTool} revision={documentRevision.current} kind={shapeTool} constrained={constrainShapes}
                brush={{ color: brushColor(color, brushMode), size }} busy={setViewGesture} notify={setFileMessage}
                commit={stroke => { const board = engine.current; if (board) board.setStrokes([...board.getStrokes(), stroke]); }} />}
              {selecting && replayState === 'idle' && <StrokeSelection revision={documentRevision.current} actionsTarget={selectionActions} strokes={selectionStrokes} busy={setViewGesture}
                duplicate={indices => selectionEdit(board => board.duplicateStrokes(indices))}
                remove={indices => engine.current?.removeStrokes(indices)}
                move={(indices, dx, dy) => selectionEdit(board => board.moveStrokes(indices, dx, dy))} notify={setFileMessage} />}
              {!counts.strokes && !viewGesture && !shapeTool && !selecting && <div className="paper-hint"><span className="hint-icon"><Icon name="pen" width="26" height="26" /></span><span>Your next idea starts here</span><small>Pick a color. Make your mark.</small></div>}
            </div>
          </div>
          <div className="canvas-footer">
            <p className="status"><span className="status-dot" />{counts.strokes} {counts.strokes === 1 ? 'stroke' : 'strokes'}<span className="dimension-label">1000 × 700</span></p>
            <div className="view-controls" role="group" aria-label="Canvas view">
              <button disabled={viewGesture || zoom <= 1} onClick={() => setZoom(value => clampZoom(value - 0.25))} aria-label="Zoom out"><Icon name="minus" /></button>
              <output aria-live="polite">{Math.round(zoom * 100)}%</output>
              <button disabled={viewGesture || zoom >= 3} onClick={() => setZoom(value => clampZoom(value + 0.25))} aria-label="Zoom in"><Icon name="plus" /></button>
              <span className="dock-divider" /><button title="Fit view" aria-label="Fit view" disabled={viewGesture} onClick={() => { setZoom(1); viewport.current?.scrollTo(0, 0); }}><Icon name="fit" /></button>
            </div>
          </div>
        </section>
        <dialog ref={panel} className="settings-panel" aria-label="Drawing settings"
          onCancel={() => setSettingsOpen(false)}
          onClose={() => {
            if (mobile && !panel.current?.open) settingsButton.current?.focus();
          }}>
          <div className="panel-heading"><div><p className="eyebrow">MAKE IT YOURS</p><h2>Brush studio</h2></div>
            {mobile ? <button className="icon-button" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><Icon name="close" /></button> : <Icon name="settings" />}</div>
          <section className="brush-section">
            {tool === 'eraser' && <p>Touch a stroke to erase it. Undo restores the whole gesture.</p>}
            {tool === 'pen' && <>
            <h3 className="section-label">Brush type</h3>
            <div className="segmented-control" role="group" aria-label="Brush preset">
              <button aria-pressed={brushMode === 'pen'} onClick={() => {
                setBrushMode('pen'); setColor(palette[0]); setSize(6); setVelocityWidth(true);
              }}><Icon name="pen" />Ink</button>
              <button aria-pressed={brushMode === 'highlighter'} onClick={() => {
                setBrushMode('highlighter'); setColor('#eab308'); setSize(24); setVelocityWidth(false);
              }}><span className="marker-icon" aria-hidden="true" />Marker</button>
            </div>
            <div className="brush-preview" aria-label="Brush color and width preview">
              <svg viewBox="0 0 240 60" aria-hidden="true"><path d="M18 41C50 41 38 15 75 18S102 48 130 32 167 14 186 24 212 35 222 21" fill="none" stroke={color} strokeWidth={Math.min(size, 28)} strokeLinecap="round" opacity={brushMode === 'highlighter' ? 0.4 : 1} /></svg>
            </div>
            <p className="setting-note">{brushMode === 'highlighter' ? '40% opacity. Separate strokes build up color.' : 'Opaque ink. Adjust width response below.'}</p>
            <div className="color-heading"><h3 className="section-label">Ink color</h3><label className="custom-color" title="Choose custom color"><span>{color.toUpperCase()}</span><input aria-label="Custom color" type="color" value={color} onChange={event => setColor(event.currentTarget.value)} /></label></div>
            <div className="swatches" role="group" aria-label="Brush color">
              {palette.map(value => <button key={value} className="swatch" style={{ background: value }}
                aria-label={'Color ' + value} aria-pressed={color === value} onClick={() => setColor(value)}>{color === value && <Icon name="check" width="15" height="15" />}</button>)}
            </div>
            <label>Size <output>{size} px</output><input type="range" min="1" max="48" value={size}
              onChange={event => setSize(Number(event.currentTarget.value))} /></label>
            <label>Smoothing <output>{Math.round(smoothing * 100)}%</output>
              <input type="range" min="0" max="1" step="0.05" value={smoothing}
                onChange={event => setSmoothing(Number(event.currentTarget.value))} />
            </label>
            <label>Stabilizer <output>{stabilizer} px</output>
              <input type="range" min="0" max="24" value={stabilizer}
                onChange={event => setStabilizer(Number(event.currentTarget.value))} />
            </label>
            <label><input type="checkbox" checked={velocityWidth}
              onChange={event => setVelocityWidth(event.currentTarget.checked)} /> Speed-sensitive width</label>
            </>}
          </section>
          <details className="setting-group">
            <summary>Export settings<Icon name="chevron" /></summary>
            <label><input type="checkbox" checked={cropExport}
              onChange={event => setCropExport(event.currentTarget.checked)} /> Crop to drawing</label>
            <label>Padding <output>{exportPadding} px</output>
              <input type="range" min="0" max="64" disabled={!cropExport} value={exportPadding}
                onChange={event => setExportPadding(Number(event.currentTarget.value))} />
            </label>
            <label><input type="checkbox" checked={transparentPNG}
              onChange={event => setTransparentPNG(event.currentTarget.checked)} /> Transparent background</label>
            <label>Resolution
              <select value={exportScale} onChange={event => setExportScale(Number(event.currentTarget.value))}>
                {[1, 2, 4].map(scale => <option key={scale} value={scale}>{scale}×</option>)}
              </select>
            </label>
          </details>
          <details className="setting-group">
            <summary>Replay<Icon name="chevron" /></summary>
            <label>Speed
              <select value={replaySpeed} disabled={replayState !== 'idle'}
                onChange={event => setReplaySpeed(Number(event.currentTarget.value))}>
                {[0.5, 1, 2, 4].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
              </select>
            </label>
            <p role="status">{replayState === 'playing' ? 'Playing' : replayState === 'paused' ? 'Paused' : 'Ready'}</p>
            <div className="actions">
              <button disabled={!ready || !counts.strokes} onClick={() => {
                if (replayState === 'playing') engine.current?.pauseReplay();
                else if (replayState === 'paused') engine.current?.resumeReplay();
                else engine.current?.play({ speed: replaySpeed });
                if (mobile) setSettingsOpen(false);
              }}>{replayState === 'playing' ? 'Pause' : replayState === 'paused' ? 'Resume' : 'Play'}</button>
              <button disabled={replayState === 'idle'} onClick={() => engine.current?.stopReplay()}>Stop</button>
            </div>
          </details>
          <details className="setting-group">
            <summary>Canvas<Icon name="chevron" /></summary>
            <label>Paper color
              <select value={preferences.paperColor} onChange={event => {
                const paperColor = event.currentTarget.value as typeof preferences.paperColor;
                setPreferences(value => ({ ...value, paperColor }));
              }}>
                <option value="#fffdf7">Warm</option><option value="#ffffff">White</option><option value="#e9f0e8">Sage</option>
              </select>
            </label>
            <p className="setting-note">Paper color applies to PNG unless transparent. Guides are display only. SVG and JSON contain strokes only.</p>
            <div className="actions" role="group" aria-label="Paper guides">
              <button aria-pressed={paper === 'plain'} onClick={() => setPreferences(value => ({ ...value, guides: 'plain' }))}>Plain</button>
              <button aria-pressed={paper === 'dots'} onClick={() => setPreferences(value => ({ ...value, guides: 'dots' }))}>Dot grid</button>
            </div>
          </details>
          <details className="setting-group">
            <summary>Appearance<Icon name="chevron" /></summary>
            <div className="actions" role="group" aria-label="Interface theme">
              <button aria-pressed={preferences.theme === 'light'} onClick={() => setPreferences(value => ({ ...value, theme: 'light' }))}>Light</button>
              <button aria-pressed={preferences.theme === 'dark'} onClick={() => setPreferences(value => ({ ...value, theme: 'dark' }))}>Dark</button>
            </div>
            <p className="setting-note">Appearance is saved on this device and shared across drawings. Thumbnails use warm paper.</p>
            <p role="status">{preferenceMessage}</p>
          </details>
        </dialog>
      </main>
      </div>
      <dialog ref={libraryDialog} className="library-panel" aria-labelledby="library-title"
        onCancel={event => { if (changingDrawing.current) event.preventDefault(); else setLibraryOpen(false); }}
        onClose={() => { setLibraryOpen(false); setBackupPreview(null); libraryButton.current?.focus(); }}>
        <div className="panel-heading"><h2 id="library-title">Your drawings</h2>
          <button className="icon-button" aria-label="Close drawings" disabled={!ready} onClick={() => setLibraryOpen(false)}><Icon name="close" /></button></div>
        <p>Saved on this device. Back up all drawings to keep their names and deleted status. Restoring a backup adds new copies without replacing your drawings.</p>
        <button className="primary" disabled={!ready} onClick={() => void changeDrawing('create')}><Icon name="plus" />New drawing</button>
        <div className="drawing-search">
          <label htmlFor="drawing-search">Search drawings</label>
          <div className="rename-row">
            <input id="drawing-search" type="search" placeholder="Search by name" value={drawingSearch}
              aria-controls="drawing-results" onChange={event => setDrawingSearch(event.currentTarget.value)} />
            {drawingSearch && <button onClick={() => { setDrawingSearch(''); document.getElementById('drawing-search')?.focus(); }}>Clear search</button>}
          </div>
          <div className="drawing-sort">
            <label htmlFor="drawing-order">Sort by</label>
            <select id="drawing-order" value={drawingOrder} onChange={event => {
              const drawingOrder = event.currentTarget.value as DrawingOrder;
              setPreferences(value => ({ ...value, drawingOrder }));
            }}>
              <option value="recent">Recently modified</option>
              <option value="name">Name</option>
            </select>
          </div>
          {preferenceMessage && <p role="status">{preferenceMessage}</p>}
          <p role="status">{visibleDrawings.length} of {drawings.length} drawings</p>
        </div>
        {visibleDrawings.length === 0 && <p>No drawings match your search. Try another name or clear the search.</p>}
        <ul id="drawing-results" className="drawing-list">
          {visibleDrawings.map(drawing => <li key={drawing.id}>
            <button disabled={!ready || drawing.id === activeDrawing?.id}
              aria-current={drawing.id === activeDrawing?.id ? 'true' : undefined}
              onClick={() => void changeDrawing('open', drawing.id)}>
              {thumbnails.get(drawing.id) ? <img className="drawing-thumbnail" src={thumbnails.get(drawing.id)} alt="" width="80" height="56" />
                : <span className="thumbnail-fallback" aria-hidden="true">—</span>}
              <span>{drawing.name}</span>{drawing.id === activeDrawing?.id && <small>Current</small>}
            </button>
          </li>)}
        </ul>
        <form onSubmit={event => { event.preventDefault(); void changeDrawing('rename'); }}>
          <label htmlFor="drawing-name">Current drawing name</label>
          <div className="rename-row"><input id="drawing-name" value={drawingName} maxLength={80} required disabled={!ready}
            onChange={event => setDrawingName(event.currentTarget.value)} />
            <button disabled={!ready || !drawingName.trim() || drawingName.trim() === activeDrawing?.name}>Rename</button></div>
        </form>
        <div className="actions library-actions">
          <button disabled={!ready} onClick={exportLibraryBackup}>Back up all drawings</button>
          <input ref={backupInput} type="file" accept=".json,application/json" hidden onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void readLibraryBackup(file);
          }} />
          <button ref={restoreBackupButton} disabled={!ready} onClick={() => backupInput.current?.click()}>Restore library backup</button>
          <button disabled={!ready} onClick={() => void changeDrawing('duplicate')}>Duplicate current drawing</button>
          <button disabled={!ready} onClick={() => void changeDrawing('remove')}>Move current to deleted</button>
        </div>
        {backupPreview && <section className="backup-preview" aria-labelledby="backup-preview-title" aria-busy={!ready}>
          <h3 id="backup-preview-title" ref={backupPreviewHeading} tabIndex={-1}>Review library backup</h3>
          <p className="backup-filename">{backupPreview.name}</p>
          <p>{backupPreview.available} available drawings · {backupPreview.deleted} deleted drawings · {backupPreview.total} total</p>
          <p>All entries will be added as new copies. Deleted entries stay in Deleted drawings. Existing drawings and your current canvas stay unchanged.</p>
          <div className="actions">
            <button className="primary" disabled={!ready} onClick={() => void restoreLibraryBackup()}>Restore {backupPreview.total} drawings</button>
            <button disabled={!ready} onClick={() => { setBackupPreview(null); setLibraryMessage('Backup restore cancelled.'); restoreBackupButton.current?.focus(); }}>Cancel restore</button>
          </div>
        </section>}
        <p>Deleted drawings stay on this device and can be restored below.</p>
        {trash.length > 0 && <section aria-label="Deleted drawings">
          <h2>Deleted drawings</h2>
          <ul className="drawing-list">{trash.map(drawing => <li key={drawing.id}>
            <span>{drawing.name}</span>
            <button disabled={!ready} onClick={() => void changeDrawing('recover', drawing.id)} aria-label={`Restore ${drawing.name}`}>Restore</button>
          </li>)}</ul>
        </section>}
        <p role="status">{libraryMessage}</p>
      </dialog>
      {labOpen && <StrokeLab onClose={() => setLabOpen(false)} />}
      <footer className="app-footer"><p className="save-status" role="status"><span className="status-dot" />{saveStatus}</p><span className="footer-note">A little space to create.</span></footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
