/**
 * Reads the public Jazzbit website (its index.html) and pulls out what the
 * Pessoal workspace can use: the services it offers and the portfolio projects,
 * with their pictures. Parsing goes through DOMParser, which never runs the
 * page's scripts. Prices are never invented: the site has none, so everything
 * comes in as "preço a definir".
 */
import { PRICING_CATEGORIES } from './types';

export interface SiteService {
  name: string;
  description: string;
  category: (typeof PRICING_CATEGORIES)[number];
  isNew: boolean;
}

export interface SiteProject {
  name: string;
  segment: string;
  description: string;
  tag: string;
  /** data: URL or absolute URL of the cover picture, if the site has one */
  image: string | null;
}

export interface SiteContent {
  title: string;
  services: SiteService[];
  projects: SiteProject[];
  whatsapp: string | null;
  note: string | null;
}

const clean = (s: string | null | undefined, max = 600) => (s || '').replace(/\s+/g, ' ').trim().slice(0, max);

export function serviceCategory(name: string): SiteService['category'] {
  const n = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/landing/.test(n)) return 'Landing Pages';
  if (/institucion/.test(n)) return 'Sites Institucionais';
  if (/comercia|loja|e-?commerce|vend/.test(n)) return 'Lojas Virtuais';
  if (/manuten/.test(n)) return 'Manutenção';
  if (/redesign|personaliz|sob medida/.test(n)) return 'Sites Personalizados';
  return 'Serviços Adicionais';
}

/** Finds the section whose id matches, or whose heading mentions one of the words. */
function section(doc: Document, ids: string[], words: RegExp): Element | null {
  for (const id of ids) {
    const el = doc.getElementById(id);
    if (el) return el;
  }
  for (const s of Array.from(doc.querySelectorAll('section'))) {
    if (words.test(clean(s.querySelector('h1,h2')?.textContent).toLowerCase())) return s;
  }
  return null;
}

/** CSS background pictures: `.im1{background-image:url(data:...)}` */
function cssImages(doc: Document): Map<string, string> {
  const map = new Map<string, string>();
  const css = Array.from(doc.querySelectorAll('style')).map((s) => s.textContent || '').join('\n');
  const re = /\.([\w-]+)\s*\{[^{}]*?background(?:-image)?\s*:[^;{}]*?url\(\s*(['"]?)([^'")]+)\2\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) if (!map.has(m[1])) map.set(m[1], m[3]);
  return map;
}

function absolute(url: string, base: string | null): string | null {
  if (url.startsWith('data:image/')) return url;
  try {
    return base ? new URL(url, base).href : /^https?:/.test(url) ? url : null;
  } catch {
    return null;
  }
}

export function parseSite(html: string, baseUrl: string | null = null): SiteContent {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const images = cssImages(doc);

  const services: SiteService[] = [];
  const svc = section(doc, ['servicos', 'services', 'servicos-lista'], /servi|desenvolvemos|fazemos/);
  if (svc) {
    const seen = new Set<string>();
    for (const h of Array.from(svc.querySelectorAll('h3'))) {
      const name = clean(h.textContent, 120);
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      const item = h.closest('li,article') || h.parentElement;
      const p = item?.querySelector('p') || h.nextElementSibling;
      services.push({ name, description: clean(p?.textContent), category: serviceCategory(name), isNew: !!item?.classList.contains('new') });
    }
  }

  const projects: SiteProject[] = [];
  const pj = section(doc, ['projetos', 'portfolio', 'trabalhos'], /projeto|portf|trabalho/);
  if (pj) {
    for (const a of Array.from(pj.querySelectorAll('article'))) {
      const name = clean((a.querySelector('b,strong,h3,h4') || a.querySelector('[aria-label]'))?.textContent, 120);
      if (!name) continue;
      const segment = clean(a.querySelector('small')?.textContent, 120);
      const description = clean(a.querySelector('figcaption p, p')?.textContent);
      const tag = clean(a.querySelector('.tag')?.textContent, 60);
      let image: string | null = null;
      const img = a.querySelector('img');
      if (img?.getAttribute('src')) image = absolute(img.getAttribute('src')!, baseUrl);
      if (!image)
        for (const el of Array.from(a.querySelectorAll('[class]'))) {
          for (const c of Array.from(el.classList)) {
            const u = images.get(c);
            if (u) image = absolute(u, baseUrl);
            if (image) break;
          }
          if (image) break;
        }
      projects.push({ name, segment, description, tag, image });
    }
  }

  const wa = doc.querySelector<HTMLAnchorElement>('a[href*="wa.me/"], a[href*="api.whatsapp.com"]');
  const digits = wa?.getAttribute('href')?.match(/wa\.me\/(\d{8,15})|phone=(\d{8,15})/);
  const contact = section(doc, ['contato', 'contact'], /contato|conversar/);
  const note = clean(Array.from(contact?.querySelectorAll('small,p') || []).find((e) => /valor|prazo|pre[cç]o/i.test(e.textContent || ''))?.textContent, 200);

  return {
    title: clean(doc.title, 160),
    services,
    projects,
    whatsapp: digits ? digits[1] || digits[2] : null,
    note: note || null,
  };
}

/** Turns a picture reference from the site into an uploadable Blob. */
export async function imageBlob(src: string): Promise<Blob> {
  const data = src.match(/^data:(image\/[\w.+-]+);base64,(.*)$/s);
  if (data) {
    const bin = atob(data[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: data[1] });
  }
  const res = await fetch(src);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  if (!blob.type.startsWith('image/')) throw new Error('não é uma imagem');
  return blob;
}

export const extFor = (type: string) => (type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace(/\+.*/, '');

export const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'imagem';
