import { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { ImageCrop } from './ImageCrop';
import { fetchImageFile, IntakeError, loadImage, looksLikeScreenshot, readClipboardImages, readTransfer, suggestCrop, type Box } from '../lib/image-intake';

type Accept = (files: File[], urls: string[]) => void;

/* One document-level paste listener; the newest drop zone in the front-most layer gets the paste. */
const targets: { el: HTMLElement; fn: Accept }[] = [];
let listening = false;
function onPaste(e: ClipboardEvent) {
  const { files, urls } = readTransfer(e.clipboardData);
  const active = document.activeElement as HTMLElement | null;
  const typing = !!active && (active.isContentEditable || /^(INPUT|TEXTAREA)$/.test(active.tagName));
  // text pasted into a field stays text; only images (or a link pasted outside a field) are taken
  if (!files.length && (typing || !urls.length)) return;
  const overlays = document.querySelectorAll('.overlay');
  const top = overlays[overlays.length - 1];
  const live = targets.filter((t) => (top ? top.contains(t.el) : !t.el.closest('.overlay')));
  const target = live[live.length - 1];
  if (!target) return;
  e.preventDefault();
  target.fn(files, urls);
}

const errorText = (e: unknown) => (e instanceof IntakeError ? e.message : 'Não consegui ler essa imagem.');

/**
 * The intake logic shared by every place pictures come in: links are fetched,
 * screenshots (with `crop`) go through the crop step, and the element given to
 * `pasteRef` makes Ctrl+V land here while it is in the front-most layer.
 * Render `cropUI` somewhere in the component.
 */
export function useImageIntake({ onFiles, multiple, crop }: { onFiles: (files: File[]) => void; multiple?: boolean; crop?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [cropping, setCropping] = useState<{ file: File; natural: { w: number; h: number }; suggested: Box | null } | null>(null);
  const pasteRef = useRef<HTMLElement | null>(null);
  const acceptRef = useRef<Accept>(() => undefined);

  const accept: Accept = async (files, urls) => {
    let list = files;
    if (!list.length && urls.length) {
      setBusy(true);
      try {
        list = [await fetchImageFile(urls[0])];
      } catch (e) {
        toast.error(errorText(e));
        return;
      } finally {
        setBusy(false);
      }
    }
    if (!list.length) return;
    if (!multiple) list = list.slice(0, 1);
    if (crop && list.length === 1) {
      try {
        const img = await loadImage(list[0]);
        if (looksLikeScreenshot(img.naturalWidth, img.naturalHeight)) {
          const suggested = await suggestCrop(list[0]).catch(() => null);
          setCropping({ file: list[0], natural: { w: img.naturalWidth, h: img.naturalHeight }, suggested });
          return;
        }
      } catch {
        /* unreadable here: let the upload report it */
      }
    }
    onFiles(list);
  };
  acceptRef.current = accept;

  useEffect(() => {
    const el = pasteRef.current;
    if (!el) return;
    const entry = { el, fn: (f: File[], u: string[]) => acceptRef.current(f, u) };
    targets.push(entry);
    if (!listening) {
      document.addEventListener('paste', onPaste);
      listening = true;
    }
    return () => {
      targets.splice(targets.indexOf(entry), 1);
    };
  }, []);

  const pasteFromClipboard = async () => {
    try {
      const { files, urls } = await readClipboardImages();
      if (!files.length && !urls.length) {
        toast.message('Não há imagem copiada.', { description: 'Copie uma foto (ou tire um print) e toque em “Colar imagem” de novo.' });
        return;
      }
      accept(files, urls);
    } catch {
      toast.error('O navegador não liberou a área de transferência.', { description: 'Use Ctrl+V, ou toque em “Enviar” e escolha a foto na galeria.' });
    }
  };

  const cropUI = cropping ? (
    <ImageCrop
      file={cropping.file}
      natural={cropping.natural}
      suggested={cropping.suggested}
      onCancel={() => setCropping(null)}
      onDone={(f) => {
        setCropping(null);
        onFiles([f]);
      }}
    />
  ) : null;

  return { accept, busy, pasteRef, pasteFromClipboard, cropUI };
}

export const canReadClipboard = () => typeof navigator !== 'undefined' && !!navigator.clipboard && ('read' in navigator.clipboard || 'readText' in navigator.clipboard);

/**
 * Where pictures come in: click to choose, drag files (or an image from another
 * tab), paste with Ctrl+V or the "Colar imagem" button, or paste an image link.
 * With `crop`, a phone screenshot (e.g. of an Instagram post) opens the crop
 * step with the photo already found.
 */
export function Dropzone({ onFiles, multiple, label = 'Arraste, cole ou clique para enviar', compact, crop }: { onFiles: (files: File[]) => void; multiple?: boolean; label?: string; compact?: boolean; crop?: boolean }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { accept, busy, pasteRef, pasteFromClipboard, cropUI } = useImageIntake({ onFiles, multiple, crop });

  return (
    <>
      <div
        ref={(el) => {
          pasteRef.current = el;
        }}
        className="dropzone"
        data-over={over}
        data-busy={busy}
        role="button"
        tabIndex={0}
        style={compact ? { padding: 14 } : undefined}
        onClick={() => !busy && input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const { files, urls } = readTransfer(e.dataTransfer);
          accept(files, urls);
        }}
        data-testid="dropzone"
      >
        {busy ? <span className="spinner" style={{ width: 18, height: 18 }} /> : <UploadCloud />}
        <div style={{ fontSize: 13 }}>{busy ? 'Buscando imagem…' : label}</div>
        <div className="faint" style={{ fontSize: 12 }}>
          JPG, PNG, WEBP ou GIF · até 25 MB<span className="desktop-hint"> · Ctrl+V cola print ou imagem copiada</span>
        </div>
        {canReadClipboard() && (
          <button
            type="button"
            className="btn sm ghost dropzone-paste"
            onClick={(e) => {
              e.stopPropagation();
              pasteFromClipboard();
            }}
          >
            <ClipboardPaste />
            Colar imagem
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple={multiple}
          hidden
          onChange={(e) => {
            const files = [...(e.target.files || [])];
            e.target.value = '';
            if (files.length) accept(files, []);
          }}
          data-testid="dropzone-input"
        />
      </div>
      {cropUI}
    </>
  );
}
