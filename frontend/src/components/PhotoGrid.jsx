import { useState } from 'react';
import Lightbox from './Lightbox';

/**
 * 九宫格式小缩略图墙：固定 3 列小方块（容器限宽），点一下才全屏看，可左右翻
 * 不管一张还是九张，每格都是同样大小的小方块
 */
export default function PhotoGrid({ photos, alt = '照片' }) {
  const list = (Array.isArray(photos) ? photos : [photos]).filter(Boolean);
  const [zoom, setZoom] = useState(null);
  if (!list.length) return null;

  return (
    <>
      <div className="photo-grid">
        {list.map((src, i) => (
          <button key={`${src}-${i}`} onClick={() => setZoom(i)} aria-label={`${alt} ${i + 1}`}>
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
