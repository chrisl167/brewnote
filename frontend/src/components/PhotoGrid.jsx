import { useRef, useState } from 'react';
import Lightbox from './Lightbox';
import { VIEW_LABEL } from '../api';

/**
 * 九宫格式小缩略图墙：固定 3 列小方块（容器限宽），点一下才全屏看，可左右翻
 * 不管一张还是九张，每格都是同样大小的小方块
 * 照片可带机位（俯视/侧视/平视），标了就在右下角显示小角标
 * 记下被点那一格的位置，收起时全图朝它飞回去
 */
export default function PhotoGrid({ photos, alt = '照片' }) {
  const list = (Array.isArray(photos) ? photos : [photos])
    .map((p) => (typeof p === 'string' ? { src: p, view: '' } : p))
    .filter((p) => p && p.src);
  const [zoom, setZoom] = useState(null);
  const [origin, setOrigin] = useState(null);
  const btns = useRef([]);
  if (!list.length) return null;

  const open = (i) => {
    const el = btns.current[i];
    setOrigin(el ? el.getBoundingClientRect() : null);
    setZoom(i);
  };

  // 灯箱里翻到别的图，收起时的落点也跟着换成那一格
  const changeIndex = (i) => {
    const el = btns.current[i];
    if (el) setOrigin(el.getBoundingClientRect());
    setZoom(i);
  };

  return (
    <>
      <div className="photo-grid">
        {list.map((p, i) => (
          <button
            key={`${p.src}-${i}`}
            ref={(el) => { btns.current[i] = el; }}
            onClick={() => open(i)}
            aria-label={`${alt} ${i + 1}`}
          >
            <img src={p.src} alt={`${alt} ${i + 1}`} loading="lazy" />
            {p.view && VIEW_LABEL[p.view] && <span className="pg-tag">{VIEW_LABEL[p.view]}</span>}
          </button>
        ))}
      </div>
      {zoom != null && (
        <Lightbox
          photos={list.map((p) => p.src)}
          labels={list.map((p) => VIEW_LABEL[p.view] || '')}
          index={zoom}
          origin={origin}
          onClose={() => setZoom(null)}
          onIndex={changeIndex}
        />
      )}
    </>
  );
}
