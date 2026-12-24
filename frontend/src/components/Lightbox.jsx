import { useEffect } from 'react';

/** 全屏看图层：支持多图左右切换、Esc 关闭、长图滚动；labels 可显示每张的机位 */
export default function Lightbox({ photos, labels, index, onClose, onIndex }) {
  const list = (Array.isArray(photos) ? photos : [photos]).filter(Boolean);
  const n = list.length;
  const i = Math.min(Math.max(index || 0, 0), Math.max(n - 1, 0));
  const src = list[i];
  const label = (labels && labels[i]) || '';

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && n > 1) onIndex((i + 1) % n);
      else if (e.key === 'ArrowLeft' && n > 1) onIndex((i - 1 + n) % n);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [i, n, onClose, onIndex]);

  if (!src) return null;
  const go = (d) => onIndex((i + d + n) % n);

  return (
    <div className="lightbox" onClick={onClose}>
      <button className="lightbox-close" onClick={onClose} aria-label="关闭">×</button>
      <img src={src} alt="放大查看" onClick={(e) => e.stopPropagation()} />
      {n > 1 && (
        <>
          <button className="lightbox-nav prev" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="上一张">‹</button>
          <button className="lightbox-nav next" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="下一张">›</button>
          <div className="lightbox-count">{label ? `${label} · ` : ''}{i + 1} / {n}</div>
        </>
      )}
      {n === 1 && label && <div className="lightbox-count">{label}</div>}
    </div>
  );
}
