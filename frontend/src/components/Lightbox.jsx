import { useEffect, useRef, useState } from 'react';

const TR = 'transform 280ms cubic-bezier(0.22, 0.61, 0.36, 1)';
const CLOSE_MS = 240; // 收起动画时长，需与 styles.css 里 .lightbox 的过渡时长一致

/**
 * 全屏看图层：图片横向排成轨道，手指拖动时整条轨道跟手移动，
 * 松手按位移量吸附到上一张/下一张，不够则回弹。
 * 点图片、点空白、点叉、按 Esc 都走同一个收起动画再真正卸载。
 * 也支持两侧箭头、键盘 ← →；纵向手势交还给滚动，长图能上下看。
 */
export default function Lightbox({ photos, labels, index, onClose, onIndex, origin }) {
  const list = (Array.isArray(photos) ? photos : [photos]).filter(Boolean);
  const n = list.length;
  const i = Math.min(Math.max(index || 0, 0), Math.max(n - 1, 0));
  const label = (labels && labels[i]) || '';

  const trackRef = useRef(null);
  const gesture = useRef({ x: 0, y: 0, mode: null, dx: 0 });
  const afterSwipe = useRef(false);
  const closeTimer = useRef(null);
  const [closing, setClosing] = useState(false);
  const [fly, setFly] = useState(null);

  // 所有关闭入口都走这里：先播收起动画，动画结束再通知父组件卸载
  const requestClose = () => {
    if (closing) return;
    // 收起方向要合理：朝刚才点开的那张缩略图飞回去
    const el = trackRef.current;
    const slide = el && el.children && el.children[i];
    const img = slide && slide.querySelector('img');
    let tf = 'scale(0.94)';
    if (img && origin && origin.width > 0) {
      const r = img.getBoundingClientRect();
      if (r.width > 0) {
        const s = Math.min(1, Math.max(0.1, origin.width / r.width));
        const cx = origin.left + origin.width / 2 - (r.left + r.width / 2);
        const cy = origin.top + origin.height / 2 - (r.top + r.height / 2);
        tf = `translate(${Math.round(cx)}px, ${Math.round(cy)}px) scale(${s.toFixed(3)})`;
      }
    }
    setFly(tf);
    setClosing(true);
    closeTimer.current = setTimeout(() => onClose(), CLOSE_MS);
  };
  const closeFn = useRef(requestClose);
  closeFn.current = requestClose;

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  // 把轨道移到"第 ti 张 + px 像素"的位置
  const moveTo = (ti, px, animate) => {
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = animate ? TR : 'none';
    el.style.transform = `translate3d(calc(${-ti * 100}% + ${px}px), 0, 0)`;
  };

  // 索引被箭头/键盘改变时，轨道跟着滑过去
  useEffect(() => {
    moveTo(i, 0, true);
  }, [i]);

  const onTouchStart = (e) => {
    if (closing) return;
    const t = e.touches[0];
    if (!t) return;
    gesture.current = { x: t.clientX, y: t.clientY, mode: null, dx: 0 };
    afterSwipe.current = false;
  };

  const onTouchMove = (e) => {
    const g = gesture.current;
    const t = e.touches[0];
    if (closing || !g || !t || n < 2) return;
    const dx = t.clientX - g.x;
    const dy = t.clientY - g.y;

    // 首次判定方向：横向为主才接管，纵向为主就交还给浏览器滚动
    if (!g.mode) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.mode = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'x' : 'y';
    }
    if (g.mode !== 'x') {
      // 纵向滚动过就说明手指不是在点，别再让松手把灯箱关掉
      if (Math.abs(dy) > 10) afterSwipe.current = true;
      return;
    }

    // 已经到头还继续往外拖时加阻尼
    let px = dx;
    if ((i === 0 && dx > 0) || (i === n - 1 && dx < 0)) px = dx * 0.32;
    g.dx = px;
    moveTo(i, px, false);
    afterSwipe.current = Math.abs(px) > 12;
  };

  const onTouchEnd = () => {
    const g = gesture.current;
    gesture.current = { x: 0, y: 0, mode: null, dx: 0 };
    if (closing || !g || g.mode !== 'x' || n < 2) return;

    const el = trackRef.current;
    const w = el ? el.clientWidth : window.innerWidth;
    const th = Math.max(56, Math.min(120, w * 0.2)); // 大约 1/5 屏宽，最少 56px
    const dx = g.dx;
    const dir = dx < 0 ? 1 : -1; // 手指往左滑 -> 下一张
    const canGo = i + dir >= 0 && i + dir <= n - 1;

    if (Math.abs(dx) >= th && canGo) {
      moveTo(i + dir, 0, true); // 顺着手指继续滑到位
      onIndex(i + dir);
    } else {
      moveTo(i, 0, true); // 不够就回弹
    }
  };

  // 拖动结束后浏览器还会补一个 click，别让它把灯箱关掉
  const onBoxClick = () => {
    if (closing) return;
    if (afterSwipe.current) {
      afterSwipe.current = false;
      return;
    }
    requestClose();
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') closeFn.current();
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
  }, [i, n, onIndex]);

  if (!list.length) return null;
  const go = (d) => onIndex((i + d + n) % n);

  return (
    <div
      className={closing ? 'lightbox is-closing' : 'lightbox'}
      onClick={onBoxClick}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <button
        className="lightbox-close"
        onClick={(e) => { e.stopPropagation(); requestClose(); }}
        aria-label="关闭"
      >×</button>

      <div
        className="lb-track"
        ref={trackRef}
        style={{ transform: `translate3d(calc(${-i * 100}% + 0px), 0, 0)` }}
      >
        {/* 点图或点空白都收起；拖动松手补发的 click 由 onBoxClick 里的 afterSwipe 吞掉 */}
        {list.map((src, k) => (
          <div className="lb-slide" key={`${src}-${k}`}>
            <img
              src={src}
              alt={labels && labels[k] ? `放大查看（${labels[k]}）` : '放大查看'}
              style={closing && fly ? { transform: fly } : undefined}
            />
          </div>
        ))}
      </div>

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
