import { useEffect, useState } from 'react';

function Lightbox({ src, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="lightbox" onClick={onClose}>
      <button className="lightbox-close" onClick={onClose} aria-label="关闭">×</button>
      <img src={src} alt="放大查看" onClick={(e) => e.stopPropagation()} />
    </div>
  );
}

/** 缩略图 + 点击全屏查看，冲煮照片和配方图共用 */
export default function PhotoThumb({ src, alt = '照片' }) {
  const [zoom, setZoom] = useState(null);
  if (!src) return null;
  return (
    <>
      <div className="photo-thumb" onClick={() => setZoom(src)}>
        <img src={src} alt={alt} loading="lazy" />
      </div>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </>
  );
}
