import { useEffect, useRef, useState } from 'react';

const TR = 'transform 280ms cubic-bezier(0.22, 0.61, 0.36, 1)';
const CLOSE_MS = 420; // 收起动画时长，需与 styles.css 里 .lightbox 的透明度过渡时长一致（缓入缓出自然节奏）
const MAX_SCALE = 5;
const SNAP = 1.06; // 松手时低于这个倍数就弹回原大小
const DOUBLE_MS = 220; // 判断双击的最大间隔，也是单击延迟执行关闭的时长

/**
 * 全屏看图层：图片横向排成轨道，手指拖动时整条轨道跟手移动，
 * 松手按位移量吸附到上一张/下一张，不够则回弹。
 * 点图片、点空白、按 Esc 都走同一个收起动画再真正卸载（不放右上角叉号，免得挡画面）。
 * 也支持两侧箭头、键盘 ← →；纵向手势交还给滚动，长图能上下看。
 * 双指捏合可放大到 5 倍，放大后单指拖动平移，缩回 1 倍才恢复翻页。
 */
export default function Lightbox({ photos, labels, index, onClose, onIndex, origin }) {
  const list = (Array.isArray(photos) ? photos : [photos]).filter(Boolean);
  const n = list.length;
  const i = Math.min(Math.max(index || 0, 0), Math.max(n - 1, 0));
  const label = (labels && labels[i]) || '';

  const boxRef = useRef(null);
  const trackRef = useRef(null);
  const closeTimer = useRef(null);
  const closingRef = useRef(false);
  const [closing, setClosing] = useState(false);

  const iRef = useRef(i);
  const nRef = useRef(n);
  const onIndexRef = useRef(onIndex);
  iRef.current = i;
  nRef.current = n;
  onIndexRef.current = onIndex;

  // 当前缩放状态：s 倍数，tx/ty 平移像素
  const zoom = useRef({ s: 1, tx: 0, ty: 0 });
  const gest = useRef({ mode: null, x: 0, y: 0, dx: 0, tx0: 0, ty0: 0, s0: 1, d0: 1, px: 0, py: 0, o0: null });
  const afterSwipe = useRef(false);
  const tapTimer = useRef(null);
  const lastTapAt = useRef(0);
  const tapPos = useRef({ x: 0, y: 0 });

  const slideAt = (k) => {
    const el = trackRef.current;
    return el && el.children ? el.children[k] : null;
  };
  const imgAt = (k) => {
    const s = slideAt(k);
    return s ? s.querySelector('img') : null;
  };

  const applyZoom = (anim) => {
    const img = imgAt(iRef.current);
    if (!img) return;
    const { s, tx, ty } = zoom.current;
    img.style.transition = anim ? 'transform 220ms ease-out' : 'none';
    img.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${s})`;
  };

  const resetZoom = () => {
    zoom.current = { s: 1, tx: 0, ty: 0 };
    const el = trackRef.current;
    if (!el) return;
    Array.from(el.querySelectorAll('img')).forEach((im) => {
      im.style.transition = 'none';
      im.style.transform = '';
    });
  };

  // 缩得不够就弹回原大小
  const settleBack = () => {
    zoom.current = { s: 1, tx: 0, ty: 0 };
    const img = imgAt(iRef.current);
    if (img) {
      img.style.transition = 'transform 220ms ease-out';
      img.style.transform = '';
    }
  };

  // 放大后别把图拖出屏幕：可拖范围按「显示尺寸 - 视口尺寸」的一半算
  const clampPan = (s, tx, ty) => {
    if (s <= 1.001) return { tx: 0, ty: 0 };
    const img = imgAt(iRef.current);
    const box = boxRef.current;
    if (!img || !box) return { tx, ty };
    const vw = box.clientWidth;
    const vh = box.clientHeight;
    // 图还没加载出来时 clientHeight 是 0，退回视口尺寸，免得把纵向拖动锁死
    const bw = img.clientWidth || vw;
    const bh = img.clientHeight || vh;
    const mx = Math.max(0, (bw * s - vw) / 2);
    const my = Math.max(0, (bh * s - vh) / 2);
    return {
      tx: Math.max(-mx, Math.min(mx, tx)),
      ty: Math.max(-my, Math.min(my, ty)),
    };
  };

  // 所有关闭入口都走这里：照片 FLIP 精确飞回原缩略图矩形，黑底匀速同步淡出，落地无缝交接给缩略图后再卸载
  const requestClose = () => {
    if (closingRef.current) return;
    clearTapTimer();
    closingRef.current = true;
    const el = trackRef.current;
    const slide = el && el.children && el.children[i];
    const img = slide && slide.querySelector('img');
    if (img) {
      // 关键：清掉 resetZoom/捏合缩放留下的内联 transition:'none'，否则图片会瞬移到落点、只剩背景淡出
      img.style.transition = 'none';
      img.style.transform = '';
      zoom.current = { s: 1, tx: 0, ty: 0 };
      void img.offsetWidth; // 强制重排，先提交无变换的起始矩形
      const r = img.getBoundingClientRect();
      let tf = 'scale(0.92)';
      if (origin && origin.width > 0 && origin.height > 0 && r.width > 0 && r.height > 0) {
        const sx = origin.width / r.width;
        const sy = origin.height / r.height;
        const tx = origin.left + origin.width / 2 - (r.left + r.width / 2);
        const ty = origin.top + origin.height / 2 - (r.top + r.height / 2);
        tf = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      }
      // 下一帧再挂过渡与目标 transform，确保浏览器从基准帧开始插值（不被合并成瞬移）
      requestAnimationFrame(() => {
        img.style.transition = 'transform 420ms cubic-bezier(0.4, 0, 0.2, 1)';
        img.style.transform = tf;
      });
    }
    setClosing(true);
    closeTimer.current = setTimeout(() => onClose(), CLOSE_MS);
  };
  const closeFn = useRef(requestClose);
  closeFn.current = requestClose;

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  // 把轨道移到"第 ti 张 + px 像素"的位置
  const moveTo = (ti, px, animate) => {
    const el = trackRef.current;
    if (!el) return;
    el.style.transition = animate ? TR : 'none';
    el.style.transform = `translate3d(calc(${-ti * 100}% + ${px}px), 0, 0)`;
  };

  // 索引被箭头/键盘改变时，轨道跟着滑过去；换图同时把缩放复位
  useEffect(() => {
    resetZoom();
    moveTo(i, 0, true);
  }, [i]);

  // 手势：单指横滑翻页、纵向滚动看长图；双指捏合缩放；放大后单指平移
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;

    const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const mid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });

    const beginPinch = (touches) => {
      const g = gest.current;
      const img = imgAt(iRef.current);
      if (!img || touches.length < 2) return false;
      const [a, b] = touches;
      const r = img.getBoundingClientRect();
      g.mode = 'pinch';
      g.d0 = dist(a, b) || 1;
      g.s0 = zoom.current.s;
      g.tx0 = zoom.current.tx;
      g.ty0 = zoom.current.ty;
      const m = mid(a, b);
      g.px = m.x;
      g.py = m.y;
      g.o0 = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      return true;
    };

    const onStart = (e) => {
      if (closingRef.current) return;
      // 注意：手指一落下不能取消上一次单击挂起的关闭！否则轻点后 220ms 内手指再碰一下就永远关不掉。
      // 只有确认开始拖动/捏合（在 onMove 里）或真的进入双指缩放时才取消关闭计时。
      const g = gest.current;
      if (e.touches.length >= 2) {
        clearTapTimer();
        afterSwipe.current = true;
        beginPinch(e.touches);
        return;
      }
      const t = e.touches[0];
      if (!t) return;
      afterSwipe.current = false; // 单指新一次触摸复位滑动标记；注意不动 tapTimer（不取消上一次单击关闭）
      g.mode = zoom.current.s > 1.01 ? 'pan' : null;
      g.x = t.clientX;
      g.y = t.clientY;
      g.dx = 0;
      g.tx0 = zoom.current.tx;
      g.ty0 = zoom.current.ty;
    };

    const onMove = (e) => {
      if (closingRef.current) return;
      const g = gest.current;
      if (e.touches.length >= 2) clearTapTimer();

      // 双指：捏合缩放，以两指中点为焦点
      if (e.touches.length >= 2) {
        if (g.mode !== 'pinch' && !beginPinch(e.touches)) return;
        if (e.cancelable) e.preventDefault();
        const [a, b] = e.touches;
        const d = dist(a, b);
        const m = mid(a, b);
        let s = g.s0 * (d / g.d0);
        s = Math.max(0.85, Math.min(MAX_SCALE, s));
        const k = s / g.s0;
        // 焦点不漂移 + 两指整体移动带动图片
        const tx = g.tx0 + (g.px - g.o0.x) * (1 - k) + (m.x - g.px);
        const ty = g.ty0 + (g.py - g.o0.y) * (1 - k) + (m.y - g.py);
        const c = clampPan(s, tx, ty);
        zoom.current = { s, tx: c.tx, ty: c.ty };
        applyZoom(false);
        afterSwipe.current = true;
        return;
      }

      const t = e.touches[0];
      if (!t) return;

      // 放大状态：单指平移，不再翻页
      if (g.mode === 'pan') {
        if (e.cancelable) e.preventDefault();
        const c = clampPan(zoom.current.s, g.tx0 + (t.clientX - g.x), g.ty0 + (t.clientY - g.y));
        zoom.current = { s: zoom.current.s, tx: c.tx, ty: c.ty };
        applyZoom(false);
        afterSwipe.current = true;
        return;
      }
      if (g.mode === 'pinch') return; // 两指抬起一指，这一下不当作拖动

      if (nRef.current < 2) {
        if (Math.hypot(t.clientX - g.x, t.clientY - g.y) > 12) clearTapTimer();
        return;
      }
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (Math.hypot(dx, dy) > 12) clearTapTimer();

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

      const cur = iRef.current;
      const total = nRef.current;
      // 已经到头还继续往外拖时加阻尼
      let px = dx;
      if ((cur === 0 && dx > 0) || (cur === total - 1 && dx < 0)) px = dx * 0.32;
      g.dx = px;
      moveTo(cur, px, false);
      afterSwipe.current = Math.abs(px) > 12;
    };

    const onEnd = (e) => {
      if (closingRef.current) return;
      const g = gest.current;

      // 两指松掉一指：缩太小就当场弹回，否则转成平移，别让它接着翻页
      if (e.touches && e.touches.length > 0) {
        if (g.mode === 'pinch' && e.touches.length === 1) {
          if (zoom.current.s <= SNAP) {
            settleBack();
            g.mode = null;
            return;
          }
          const t = e.touches[0];
          g.mode = 'pan';
          g.x = t.clientX;
          g.y = t.clientY;
          g.tx0 = zoom.current.tx;
          g.ty0 = zoom.current.ty;
        }
        return;
      }

      if (g.mode === 'pinch') {
        g.mode = null;
        if (zoom.current.s <= SNAP) {
          settleBack();
        } else {
          const c = clampPan(zoom.current.s, zoom.current.tx, zoom.current.ty);
          zoom.current = { s: zoom.current.s, tx: c.tx, ty: c.ty };
          applyZoom(true);
        }
        return;
      }

      if (g.mode === 'pan') {
        g.mode = null;
        const c = clampPan(zoom.current.s, zoom.current.tx, zoom.current.ty);
        if (Math.abs(c.tx - zoom.current.tx) > 0.5 || Math.abs(c.ty - zoom.current.ty) > 0.5) {
          zoom.current = { s: zoom.current.s, tx: c.tx, ty: c.ty };
          applyZoom(true);
        }
        return;
      }

      if (g.mode !== 'x' || nRef.current < 2) {
        g.mode = null;
        return;
      }

      const cur = iRef.current;
      const total = nRef.current;
      const el = trackRef.current;
      const w = el ? el.clientWidth : window.innerWidth;
      const th = Math.max(56, Math.min(120, w * 0.2)); // 大约 1/5 屏宽，最少 56px
      const dx = g.dx;
      const dir = dx < 0 ? 1 : -1; // 手指往左滑 -> 下一张
      const canGo = cur + dir >= 0 && cur + dir <= total - 1;

      if (Math.abs(dx) >= th && canGo) {
        moveTo(cur + dir, 0, true); // 顺着手指继续滑到位
        onIndexRef.current(cur + dir);
      } else {
        moveTo(cur, 0, true); // 不够就回弹
      }
      g.mode = null;
      g.dx = 0;
    };

    box.addEventListener('touchstart', onStart, { passive: false });
    box.addEventListener('touchmove', onMove, { passive: false });
    box.addEventListener('touchend', onEnd, { passive: false });
    box.addEventListener('touchcancel', onEnd, { passive: false });
    return () => {
      box.removeEventListener('touchstart', onStart);
      box.removeEventListener('touchmove', onMove);
      box.removeEventListener('touchend', onEnd);
      box.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  // 双击缩放到最大（以点击处为焦点），再双击缩回原大小
  const zoomToMax = (clientX, clientY) => {
    const img = imgAt(iRef.current);
    if (!img) return;
    const r = img.getBoundingClientRect();
    const { s, tx, ty } = zoom.current;
    // 图片未变换时的中心点：rect 中心减去当前平移量
    const cx = r.left + r.width / 2 - tx;
    const cy = r.top + r.height / 2 - ty;
    const s2 = MAX_SCALE;
    const k = s2 / s;
    const nx = (clientX - cx) * (1 - k) + tx * k;
    const ny = (clientY - cy) * (1 - k) + ty * k;
    const c = clampPan(s2, nx, ny);
    zoom.current = { s: s2, tx: c.tx, ty: c.ty };
    applyZoom(true);
  };

  const clearTapTimer = () => {
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
    }
  };

  // 拖动/捏合结束后浏览器还会补一个 click，吞掉。
  // 单击延迟 220ms 执行关闭：这 220ms 内再来一下就算双击（放大到最大 / 缩回），不关闭灯箱
  const onBoxClick = (e) => {
    if (closingRef.current) return;
    if (afterSwipe.current) {
      afterSwipe.current = false;
      clearTapTimer();
      lastTapAt.current = 0;
      return;
    }
    const now = Date.now();
    const near = Math.hypot((e.clientX || 0) - tapPos.current.x, (e.clientY || 0) - tapPos.current.y) < 60;
    if (now - lastTapAt.current < DOUBLE_MS && near) {
      clearTapTimer();
      lastTapAt.current = 0;
      if (zoom.current.s > 1.01) settleBack();
      else zoomToMax(e.clientX || window.innerWidth / 2, e.clientY || window.innerHeight / 2);
      afterSwipe.current = true; // 吞掉紧接着补发的第三次合成事件
      return;
    }
    clearTapTimer();
    lastTapAt.current = now;
    tapPos.current = { x: e.clientX || 0, y: e.clientY || 0 };
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      lastTapAt.current = 0;
      if (closingRef.current) return;
      requestClose();
    }, DOUBLE_MS);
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
      ref={boxRef}
      className={closing ? 'lightbox is-closing' : 'lightbox'}
      onClick={onBoxClick}
    >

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
