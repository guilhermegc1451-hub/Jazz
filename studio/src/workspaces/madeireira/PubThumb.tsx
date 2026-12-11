import { useState, type CSSProperties } from 'react';
import { useFileUrl } from '../../components/ui';
import type { Publication, PublicationFormat } from '../../lib/types';

export const FORMAT_LABEL: Record<PublicationFormat, string> = { feed: 'Feed', reels: 'Reels', story: 'Story', carrossel: 'Carrossel' };

/** Rows from a database without the phase 1 migration have no format: they are feed posts. */
export const pubFormat = (p: Pick<Publication, 'format'>): PublicationFormat => p.format ?? 'feed';

/**
 * Square miniature of a post: the real image, or its initial on the format colour when
 * there is no image (or it fails to load). Fixed box, so nothing moves while it loads.
 */
export function PubThumb({ pub, size }: { pub: Publication; size: number }) {
  const { url, failed } = useFileUrl(pub.media_path);
  const [broken, setBroken] = useState(false);
  const fmt = pubFormat(pub);
  const fallback = !pub.media_path || failed || broken;
  return (
    <span className="pub-thumb" data-format={fmt} data-loading={!fallback && !url} style={{ '--s': `${size}px` } as CSSProperties} aria-hidden>
      {fallback ? (
        <span className="pub-thumb-fallback">{(pub.title.trim()[0] || '·').toUpperCase()}</span>
      ) : (
        url && <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} />
      )}
    </span>
  );
}
