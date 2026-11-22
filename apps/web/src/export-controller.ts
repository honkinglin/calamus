export function createExportController(options: {
  download: (blob: Blob, filename: string) => void;
  busy: (value: boolean) => void;
  notify: (message: string) => void;
}) {
  let active = false;
  let disposed = false;
  return {
    async run(render: () => Promise<Blob>, filename: string): Promise<void> {
      if (active || disposed) return;
      active = true;
      options.busy(true);
      try {
        const blob = await render();
        if (disposed) return;
        options.download(blob, filename);
        options.notify('PNG export ready.');
      } catch (error) {
        if (!disposed) options.notify(error instanceof Error ? error.message : 'Unable to export PNG.');
      } finally {
        active = false;
        if (!disposed) options.busy(false);
      }
    },
    dispose() { disposed = true; },
  };
}
