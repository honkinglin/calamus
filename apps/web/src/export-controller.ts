export function createExportController(options: {
  download: (blob: Blob, filename: string) => void;
  busy: (value: boolean) => void;
  notify: (message: string) => void;
}) {
  let active: { cancelled: boolean } | null = null;
  let disposed = false;
  return {
    async run(render: () => Promise<Blob>, filename: string): Promise<void> {
      if (active || disposed) return;
      const task = { cancelled: false };
      active = task;
      options.busy(true);
      try {
        const blob = await render();
        if (disposed || task.cancelled) return;
        options.download(blob, filename);
        options.notify('PNG export ready.');
      } catch (error) {
        if (!disposed && !task.cancelled) options.notify(error instanceof Error ? error.message : 'Unable to export PNG.');
      } finally {
        active = null;
        if (!disposed) {
          if (task.cancelled) options.notify('PNG download cancelled.');
          options.busy(false);
        }
      }
    },
    cancel(): boolean {
      if (!active || active.cancelled || disposed) return false;
      active.cancelled = true;
      options.notify('PNG download cancelled. Finishing image processing…');
      return true;
    },
    dispose() { disposed = true; },
  };
}
