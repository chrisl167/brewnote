import { useState } from 'react';
import Lightbox from './Lightbox';

/**
 * 单图缩略图 + 点击全屏查看
 * full=true 时按原比例完整展示（配方卡这类信息图不能裁），默认裁切填充
 */
export default function PhotoThumb({ src, alt = '照片', full = false, cover = false }) {
  const [zoom, setZoom] = useState(false);
  if (!src) return null;
  return (
    <>
      <div className={`photo-thumb${full ? ' photo-thumb--full' : ''}${cover ? ' photo-thumb--cover' : ''}`} onClick={() => setZoom(true)}>
        <img src={src} alt={alt} loading="lazy" />
      </div>
      {zoom && <Lightbox photos={[src]} index={0} onClose={() => setZoom(false)} onIndex={() => {}} />}
    </>
  );
}
