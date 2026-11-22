export function createExportController(options: {
  download: (blob: Blob, filename: string) => void;
  busy: (value: boolean, filename: string) => void;
  notify: (message: string) => void;
}) {
  let active: { cancelled: boolean; filename: string } | null = null;
  let disposed = false;
  return {
    async run(render: () => Promise<Blob>, filename: string): Promise<void> {
      if (active || disposed) return;
      const task = { cancelled: false, filename };
      active = task;
      options.busy(true, filename);
      try {
        const blob = await render();
        if (disposed || task.cancelled) return;
        options.download(blob, filename);
        options.notify(`PNG export ready: ${filename}`);
      } catch (error) {
        if (!disposed && !task.cancelled) options.notify(`Unable to export ${filename}: ${error instanceof Error ? error.message : 'PNG encoding failed.'}`);
      } finally {
        active = null;
        if (!disposed) {
          if (task.cancelled) options.notify(`PNG download cancelled: ${filename}`);
          options.busy(false, filename);
        }
      }
    },
    cancel(): boolean {
      if (!active || active.cancelled || disposed) return false;
      active.cancelled = true;
      options.notify(`PNG download cancelled: ${active.filename}. Finishing image processing…`);
      return true;
    },
    dispose() { disposed = true; },
  };
}
