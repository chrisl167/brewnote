import { useRef, useState } from 'react';
import Lightbox from './Lightbox';

/**
 * 单图缩略图 + 点击全屏查看
 * full=true 时按原比例完整展示（配方卡这类信息图不能裁），默认裁切填充
 * 收起时全图朝这张缩略图飞回去
 */
export default function PhotoThumb({ src, alt = '照片', full = false, cover = false }) {
  const [zoom, setZoom] = useState(false);
  const [origin, setOrigin] = useState(null);
  const box = useRef(null);
  if (!src) return null;
  // SVG 是信息图卡片，右下角常有关键数据，不放"点击放大"徽标免得遮挡
  const isSvg = /\.svg(\?|$)/i.test(src);

  const open = () => {
    const el = box.current;
    setOrigin(el ? el.getBoundingClientRect() : null);
    setZoom(true);
  };

  return (
    <>
      <div
        ref={box}
        className={`photo-thumb${full ? ' photo-thumb--full' : ''}${cover ? ' photo-thumb--cover' : ''}${isSvg ? ' photo-thumb--noTag' : ''}`}
        onClick={open}
      >
        <img src={src} alt={alt} loading="lazy" />
      </div>
      {zoom && (
        <Lightbox
          photos={[src]}
          index={0}
          origin={origin}
          onClose={() => setZoom(false)}
          onIndex={() => {}}
        />
      )}
    </>
  );
}
