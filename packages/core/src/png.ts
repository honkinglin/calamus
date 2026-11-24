/** Release the temporary raster on every encoding exit; ignore late callbacks. */
export function encodePNG(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (blob: Blob | null, error?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      canvas.width = canvas.height = 0;
      if (error !== undefined) reject(error);
      else if (blob) resolve(blob);
      else reject(new Error('Unable to encode PNG.'));
    };
    const timer = setTimeout(() => finish(null, new Error('PNG encoding timed out. Try a smaller export.')), 30_000);
    try { canvas.toBlob(blob => finish(blob), 'image/png'); }
    catch (error) { finish(null, error); }
  });
}
