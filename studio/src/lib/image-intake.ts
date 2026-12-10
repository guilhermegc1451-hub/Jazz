/**
 * Getting pictures into the studio from anywhere: pasted images, images dragged
 * from another tab, image links, and phone screenshots of Instagram posts
 * (where only the photo is wanted, not the app around it).
 */

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|heic)(\?|#|$)/i;

export class IntakeError extends Error {}

export const isInstagramPage = (url: string) => /^https?:\/\/(www\.)?(instagram\.com|instagr\.am)\/(p|reel|reels|tv|stories)\//i.test(url.trim());

function nameFor(type: string, base = 'imagem') {
  const ext = (type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace(/\+.*/, '');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
  return `${base}-${stamp}.${ext}`;
}

/** Downloads an image link. Instagram post links can't be read from a browser. */
export async function fetchImageFile(url: string): Promise<File> {
  const u = url.trim();
  if (isInstagramPage(u))
    throw new IntakeError('O Instagram não deixa baixar a foto pelo link do post. Tire um print do post (ou copie a imagem) e cole aqui — eu recorto só a foto.');
  if (u.startsWith('data:image/')) {
    const blob = await (await fetch(u)).blob();
    return new File([blob], nameFor(blob.type), { type: blob.type });
  }
  if (!/^https?:\/\//i.test(u)) throw new IntakeError('Isso não parece um link de imagem.');
  let res: Response;
  try {
    res = await fetch(u, { mode: 'cors', credentials: 'omit' });
  } catch {
    throw new IntakeError('Esse site não deixa copiar a imagem direto. Salve a imagem ou tire um print e cole aqui (Ctrl+V).');
  }
  if (!res.ok) throw new IntakeError(`Não consegui baixar a imagem (erro ${res.status}).`);
  const blob = await res.blob();
  const ext = u.match(IMAGE_EXT)?.[1].toLowerCase();
  const type = blob.type.startsWith('image/') ? blob.type : ext ? `image/${ext.replace('jpg', 'jpeg')}` : '';
  if (!type) throw new IntakeError('Esse link não é de uma imagem.');
  const base = decodeURIComponent(new URL(u).pathname.split('/').pop() || '').replace(/\.[^.]+$/, '').slice(0, 60) || 'imagem';
  return new File([blob], nameFor(type, base), { type });
}

/** Image files, or failing that image links, carried by a paste or a drop. */
export function readTransfer(dt: DataTransfer | null): { files: File[]; urls: string[]; text: string } {
  if (!dt) return { files: [], urls: [], text: '' };
  const files: File[] = [];
  for (const f of Array.from(dt.files || [])) if (f.type.startsWith('image/') || IMAGE_EXT.test(f.name)) files.push(f);
  if (!files.length)
    for (const item of Array.from(dt.items || [])) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f.name && f.name !== 'image.png' ? f : new File([f], nameFor(f.type, 'colada'), { type: f.type }));
      }
    }
  const urls: string[] = [];
  const html = dt.getData('text/html');
  if (html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('img[src]').forEach((img) => {
      const src = img.getAttribute('src')!;
      if (/^(https?:|data:image\/)/.test(src)) urls.push(src);
    });
  }
  const list = dt.getData('text/uri-list');
  if (!urls.length && list) list.split(/\r?\n/).filter((l) => l && !l.startsWith('#')).forEach((l) => urls.push(l.trim()));
  const text = dt.getData('text/plain').trim();
  if (!urls.length && /^(https?:\/\/\S+|data:image\/\S+)$/.test(text)) urls.push(text);
  return { files, urls, text };
}

/** The async clipboard (the "Colar imagem" button; works on phones too). */
export async function readClipboardImages(): Promise<{ files: File[]; urls: string[] }> {
  if (!navigator.clipboard?.read) {
    const text = navigator.clipboard?.readText ? await navigator.clipboard.readText() : '';
    return { files: [], urls: /^https?:\/\/\S+$/.test(text.trim()) ? [text.trim()] : [] };
  }
  const files: File[] = [];
  const urls: string[] = [];
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((t) => t.startsWith('image/'));
    if (type) {
      const blob = await item.getType(type);
      files.push(new File([blob], nameFor(type, 'colada'), { type }));
    } else if (item.types.includes('text/plain')) {
      const t = (await (await item.getType('text/plain')).text()).trim();
      if (/^https?:\/\/\S+$/.test(t)) urls.push(t);
    }
  }
  return { files, urls };
}

/* ------------------------------------------------------------- screenshots */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Phone screens are ~19.5:9 (2.1+); a real 9:16 story (1.78) or a camera photo (1.33) is left alone. */
export const looksLikeScreenshot = (w: number, h: number) => h / w >= 1.9 && w <= 1600;

/**
 * Finds the photo inside a screenshot. The app around it (status bar, header,
 * buttons, caption) is mostly one background colour — white, or black in dark
 * mode — learnt from the top and bottom strips of the screen. Photo rows are
 * mostly *not* that colour (or are full of detail), so the tallest band of such
 * rows is the photo. Returns a full-width box in 0–1 units, or null.
 */
export function detectPhoto(px: Uint8ClampedArray, width: number, height: number): Box | null {
  // background: most common (quantised) colour in the top and bottom 6% of the screen
  const counts = new Map<number, number>();
  const band = Math.max(1, Math.round(height * 0.06));
  const sample = (y: number) => {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  };
  for (let y = 0; y < band; y++) sample(y);
  for (let y = height - band; y < height; y++) sample(y);
  let bgKey = 0;
  let max = 0;
  counts.forEach((n, k) => n > max && ((max = n), (bgKey = k)));
  const br = ((bgKey >> 8) << 4) + 8;
  const bg = (((bgKey >> 4) & 15) << 4) + 8;
  const bb = ((bgKey & 15) << 4) + 8;

  const busy: boolean[] = new Array(height);
  const step = Math.max(1, Math.floor(width / 160));
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    let off = 0;
    let varied = 0;
    let n = 0;
    for (let x = 0; x < width; x += step) {
      const i = row + x * 4;
      if (Math.abs(px[i] - br) + Math.abs(px[i + 1] - bg) + Math.abs(px[i + 2] - bb) > 40) off++;
      if (x >= step) {
        const j = i - step * 4;
        if (Math.abs(px[i] - px[j]) + Math.abs(px[i + 1] - px[j + 1]) + Math.abs(px[i + 2] - px[j + 2]) > 18) varied++;
      }
      n++;
    }
    busy[y] = off / n > 0.6 || varied / n > 0.35;
  }
  // tallest run of busy rows, bridging short flat strips inside the photo
  const gap = Math.max(3, Math.round(height * 0.02));
  let best = { start: 0, end: -1 };
  let start = -1;
  let last = -1;
  for (let y = 0; y < height; y++) {
    if (!busy[y]) continue;
    if (start < 0 || y - last > gap) start = y;
    last = y;
    if (last - start > best.end - best.start) best = { start, end: last };
  }
  const h = best.end - best.start + 1;
  if (h < height * 0.15 || h > height * 0.95) return null;
  return { x: 0, y: best.start / height, w: 1, h: h / height };
}

/** Crops an image file to a box (0–1 units). Long side capped at 2160px. */
export async function cropFile(file: File, box: Box): Promise<File> {
  const bmp = await loadImage(file);
  const sx = Math.round(box.x * bmp.width);
  const sy = Math.round(box.y * bmp.height);
  const sw = Math.max(1, Math.round(box.w * bmp.width));
  const sh = Math.max(1, Math.round(box.h * bmp.height));
  const scale = Math.min(1, 2160 / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
  if (!blob) throw new IntakeError('Não consegui recortar a imagem.');
  const base = file.name.replace(/\.[^.]+$/, '') || 'imagem';
  return new File([blob], `${base}-recorte.jpg`, { type: 'image/jpeg' });
}

export function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve(img);
      setTimeout(() => URL.revokeObjectURL(url), 0);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new IntakeError('Não consegui abrir essa imagem.'));
    };
    img.src = url;
  });
}

/** Runs detectPhoto on a downscaled copy (fast even for 4K screenshots). */
export async function suggestCrop(file: File): Promise<Box | null> {
  const img = await loadImage(file);
  const scale = Math.min(1, 480 / img.width);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return detectPhoto(ctx.getImageData(0, 0, w, h).data, w, h);
}
