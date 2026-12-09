export interface ImageMeta {
  width: number;
  height: number;
}
export function readImageMeta(file: Blob): Promise<ImageMeta | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}
export function orientation(w?: number | null, h?: number | null): 'retrato' | 'quadrado' | 'paisagem' | null {
  if (!w || !h) return null;
  const r = w / h;
  if (Math.abs(r - 1) < 0.03) return 'quadrado';
  return r < 1 ? 'retrato' : 'paisagem';
}
