import { useState } from 'react';
import Lightbox from './Lightbox';

/**
 * 九宫格式小缩略图墙：固定 3 列小方块（容器限宽），点一下才全屏看，可左右翻
 * 单张时占两格，稍微大一点但不至于变成大图
 */
export default function PhotoGrid({ photos, alt = '照片', single = false }) {
  const list = (Array.isArray(photos) ? photos : [photos]).filter(Boolean);
  const [zoom, setZoom] = useState(null);
  if (!list.length) return null;
  const cols = single ? 2 : 3;
  const one = !single && list.length === 1;

  return (
    <>
      <div className="photo-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {list.map((src, i) => (
          <button
            key={`${src}-${i}`}
            onClick={() => setZoom(i)}
            aria-label={`${alt} ${i + 1}`}
            style={one ? { gridColumn: 'span 2' } : undefined}
          >
            <img src={src} alt={`${alt} ${i + 1}`} loading="lazy" />
          </button>
        ))}
      </div>
      {zoom != null && (
        <Lightbox photos={list} index={zoom} onClose={() => setZoom(null)} onIndex={setZoom} />
      )}
    </>
  );
}
