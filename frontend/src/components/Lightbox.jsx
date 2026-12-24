import { useEffect, useRef } from 'react';

/** 全屏看图层：多图左右切换（按钮 / 键盘 / 手机左右滑动）、Esc 关闭、长图滚动；labels 可显示每张的机位 */
export default function Lightbox({ photos, labels, index, onClose, onIndex }) {
  const list = (Array.isArray(photos) ? photos : [photos]).filter(Boolean);
  const n = list.length;
  const i = Math.min(Math.max(index || 0, 0), Math.max(n - 1, 0));
  const src = list[i];
  const label = (labels && labels[i]) || '';

  // 触摸滑动切图：只在横向位移明显大于纵向时触发，避免跟长图上下滚动打架
  const touch = useRef(null);
  const afterSwipe = useRef(false);

  const onTouchStart = (e) => {
    const t = e.touches[0];
    touch.current = t ? { x: t.clientX, y: t.clientY } : null;
    afterSwipe.current = false;
  };

  const onTouchEnd = (e) => {
    const s = touch.current;
    touch.current = null;
    if (!s || n < 2) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    // 横向 ≥ 45px 且横向明显大于纵向，才算一次滑动
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    afterSwipe.current = true;
    onIndex((i + (dx < 0 ? 1 : -1) + n) % n);
  };

  // 滑动结束后浏览器还会补一个 click，别让那次 click 把灯箱关掉
  const onBoxClick = () => {
    if (afterSwipe.current) {
      afterSwipe.current = false;
      return;
    }
    onClose();
  };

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
    <div className="lightbox" onClick={onBoxClick} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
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
