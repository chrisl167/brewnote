import { useState } from 'react';
import Lightbox from './Lightbox';

/** 九宫格式小缩略图墙：默认小方块，点一下才全屏看，可左右翻 */
export default function PhotoGrid({ photos, alt = '照片', single = false }) {
  const list = (Array.isArray(photos) ? photos : [photos]).filter(Boolean);
  const [zoom, setZoom] = useState(null);
  if (!list.length) return null;
  const cols = single ? 2 : list.length === 1 ? 2 : 3;

  return (
    <>
      <div
        className="photo-grid"
        style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
      >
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
