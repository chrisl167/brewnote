import { useEffect, useMemo, useRef, useState } from 'react';
import { api, fmtSeconds, parsePhotos, VIEW_LABEL } from '../api';
import Lightbox from '../components/Lightbox';

const DIMS = [
  ['酸', 'acidity'],
  ['甜', 'sweetness'],
  ['苦', 'bitterness'],
  ['涩', 'astringency'],
  ['回甘', 'aftertaste'],
];

function shortBean(name) {
  return String(name || '未选豆子')
    .replace(/山姆\s*/g, '')
    .replace(/Member's\s*Mark\s*/gi, '')
    .replace(/辛鹿\s*/g, '')
    .trim() || name || '未选豆子';
}

function shortTag(recipeName, beanName) {
  const r = String(recipeName || '');
  if (r.includes('冰球')) return '冰球';
  if (r.includes('冰') || r.includes('冰冲')) return '冰冲';
  if (r.includes('奶咖') || r.includes('欧蕾')) return '奶咖';
  if (r.includes('热')) return '热冲';
  return '';
}

function firstSentence(text, max = 56) {
  const clean = String(text || '')
    .replace(/【[^】]*】/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  const idx = clean.indexOf('。');
  const seg = idx > 0 ? clean.slice(0, idx) : clean;
  return seg.length > max ? seg.slice(0, max) + '…' : seg;
}

function summaryOf(b) {
  const ov = String(b.overall_note || '');
  if (ov) {
    const segs = ov.split(/(?=【)/).filter((s) => s.trim());
    const pick =
      segs.find((s) => s.includes('【风味判读】') || s.includes('【补充口味')) ||
      segs.find((s) => !s.startsWith('【粉床】')) ||
      segs[0];
    const t = firstSentence(pick);
    if (t) return t;
  }
  return (
    firstSentence(String(b.anchor_note || '').replace(/^用户原话：/, '')) ||
    firstSentence(b.next_change) ||
    '这次还没写判读，点展开补充。'
  );
}

function paramLine(b) {
  const parts = [];
  if (b.grind_setting) parts.push(b.grind_setting);
  if (b.water_temp != null) parts.push(`${b.water_temp}℃`);
  if (b.dose_g != null && b.water_g != null) parts.push(`${b.dose_g}/${b.water_g}g`);
  else if (b.dose_g != null) parts.push(`${b.dose_g}g`);
  if (b.withdraw_seconds != null) parts.push(`撤 ${fmtSeconds(b.withdraw_seconds)}`);
  return parts.join(' · ') || '参数未记';
}

function fmtDay(brewedAt) {
  const s = String(brewedAt || '');
  if (!s) return '';
  const today = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const tStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const hm = s.slice(11, 16);
  if (s.slice(0, 10) === tStr) return `今天 ${hm}`;
  return s.slice(5, 10).replace('-', '/') + ` ${hm}`;
}

function ScorePills({ b }) {
  const items = [
    ['甜', b.sweetness],
    ['酸', b.acidity],
    ['涩', b.astringency],
    ['苦', b.bitterness],
    ['回甘', b.aftertaste],
  ].filter(([, v]) => v != null && v !== '');
  if (!items.length) return <div className="bn-noscore">未打分 · 参数记录杯</div>;
  return (
    <div className="bn-pills">
      {items.map(([k, v]) => {
        const cls = k === '回甘' ? (Number(v) >= 3 ? 'bn-pill hot' : 'bn-pill hg') : k === '涩' && Number(v) >= 3 ? 'bn-pill warn' : 'bn-pill';
        return (
          <span className={cls} key={k}>
            {k} <b>{v}</b>
          </span>
        );
      })}
    </div>
  );
}

function ScaleBars({ b }) {
  return (
    <div className="bn-cols">
      {DIMS.map(([lab, key]) => {
        const v = b[key];
        const has = v != null && v !== '';
        const isHui = key === 'aftertaste';
        const pct = has ? (Number(v) / 5) * 100 : 0;
        return (
          <div className="bn-col" key={key}>
            <div className={`bn-cv${!has ? ' none' : isHui && Number(v) >= 3 ? ' hi' : ''}`}>{has ? v : '·'}</div>
            <div className="bn-trk">
              {has && <i className={isHui ? 'dot hui' : 'dot'} style={{ bottom: `${pct}%` }} />}
            </div>
            <div className={`bn-cl${isHui ? ' hi' : ''}`}>{lab}</div>
          </div>
        );
      })}
    </div>
  );
}

function BrewCard({ b, view, onCopy, onEdit, onRemove }) {
  const photos = useMemo(() => parsePhotos(b), [b]);
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [origin, setOrigin] = useState(null);
  const refs = useRef({});

  const openAt = (idx) => {
    if (idx == null || idx < 0) return;
    const el = refs.current[idx];
    setOrigin(el ? el.getBoundingClientRect() : null);
    setZoom(idx);
  };
  const changeIndex = (idx) => {
    const el = refs.current[idx];
    if (el) setOrigin(el.getBoundingClientRect());
    setZoom(idx);
  };

  const topIdx = photos.findIndex((p) => p.view === 'top');
  const mainIdx = topIdx >= 0 ? topIdx : 0;
  const frontIdx = photos.findIndex((p) => p.view === 'front');
  const secondIdx = frontIdx >= 0 && frontIdx !== mainIdx ? frontIdx : photos.findIndex((_, i) => i !== mainIdx);

  // 统一缩略图顺序：图一（俯视优先）固定在第 0 位、图二在第 1 位；
  // 缩略图渲染、点击索引、Lightbox 图片数组、收起落点全部用同一份顺序，点图一打开就是 1/2。
  const orderedPhotos = useMemo(() => {
    if (!photos.length) return [];
    const second = secondIdx >= 0 && secondIdx !== mainIdx ? secondIdx : -1;
    const rest = photos.filter((_, idx) => idx !== mainIdx && idx !== second);
    return [photos[mainIdx], ...(second >= 0 ? [photos[second]] : []), ...rest];
  }, [photos, mainIdx, secondIdx]);

  const summary = summaryOf(b);
  const tag = shortTag(b.recipe_name, b.bean_name);

  return (
    <div className={`bn-card${view === 'scale' ? ' scale' : ''}`}>
      {view === 'gallery' ? (
        <>
          <div className="bn-r1">
            <div className="bn-titlewrap">
              <span className="bn-name">{shortBean(b.bean_name)}</span>
              {tag && <span className="bn-tag">{tag}</span>}
            </div>
            <span className="bn-time">{fmtDay(b.brewed_at)}</span>
          </div>
          <div className="bn-mid">
            {photos.length > 0 && (
              <button
                type="button"
                className="bn-ph"
                ref={(el) => { refs.current[mainIdx] = el; }}
                onClick={() => openAt(mainIdx)}
                aria-label="看粉床大图"
              >
                <img src={photos[mainIdx].src} alt="粉床" />
                {photos.length > 1 && <span className="bn-cnt">{photos.length} 图</span>}
              </button>
            )}
            <div className="bn-info">
              <div className="bn-param">{paramLine(b)}</div>
              <ScorePills b={b} />
              <div className="bn-sum">{summary}</div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="bn-h2">
            <div>
              <div className="bn-name2">
                {shortBean(b.bean_name)} <span className="bn-t2">{fmtDay(b.brewed_at)}</span>
              </div>
              <div className="bn-sb">{paramLine(b)}</div>
            </div>
            <div className="bn-rt">
              <span className="bn-rl">回甘</span>
              <span className="bn-rv">{b.aftertaste != null && b.aftertaste !== '' ? b.aftertaste : '—'}</span>
            </div>
          </div>
          <ScaleBars b={b} />
          <div className="bn-concl">{summary}</div>
          {orderedPhotos.length > 0 && (
            <div className="bn-ths">
              <button
                type="button"
                ref={(el) => { refs.current[0] = el; }}
                onClick={() => openAt(0)}
                aria-label={`看粉床图一 ${VIEW_LABEL[orderedPhotos[0].view] || ''}`}
              >
                <img src={orderedPhotos[0].src} alt={VIEW_LABEL[orderedPhotos[0].view] || '图一'} />
                {VIEW_LABEL[orderedPhotos[0].view] && <span>{VIEW_LABEL[orderedPhotos[0].view]}</span>}
              </button>
              {orderedPhotos.length > 1 && (
                <button
                  type="button"
                  ref={(el) => { refs.current[1] = el; }}
                  onClick={() => openAt(1)}
                  aria-label={`看粉床图二 ${VIEW_LABEL[orderedPhotos[1].view] || ''}`}
                >
                  <img src={orderedPhotos[1].src} alt={VIEW_LABEL[orderedPhotos[1].view] || '图二'} />
                  {VIEW_LABEL[orderedPhotos[1].view] && <span>{VIEW_LABEL[orderedPhotos[1].view]}</span>}
                </button>
              )}
            </div>
          )}
        </>
      )}

      <div className="bn-ft">
        <button type="button" className="bn-again" onClick={() => onCopy(b)}>照这杯冲</button>
        <button type="button" className="bn-exp" onClick={() => setExpanded((v) => !v)}>
          {expanded ? '收起 ▴' : '完整记录 ▾'}
        </button>
      </div>

      {expanded && (
        <div className="bn-full">
          {b.anchor_note && <p className="bn-f-anchor">{b.anchor_note}</p>}
          {b.overall_note && <p className="bn-f-ov">{b.overall_note}</p>}
          {b.actual_steps && b.actual_steps !== b.overall_note && (
            <p className="bn-f-muted">冲煮记录：{b.actual_steps}</p>
          )}
          {b.next_change && (
            <div className="bn-f-next"><b>下次改：</b>{b.next_change}</div>
          )}
          <div className="bn-ops">
            <button type="button" className="small ghost" onClick={() => onEdit(b)}>修改</button>
            <button type="button" className="small ghost danger" onClick={() => onRemove(b.id)}>删除</button>
          </div>
        </div>
      )}

      {zoom != null && orderedPhotos.length > 0 && (
        <Lightbox
          photos={orderedPhotos.map((p) => p.src)}
          labels={orderedPhotos.map((p) => VIEW_LABEL[p.view] || '')}
          index={zoom}
          origin={origin}
          onClose={() => setZoom(null)}
          onIndex={changeIndex}
        />
      )}
    </div>
  );
}

export default function Brews({ version, view = 'gallery', onCopy, onEdit }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [beanFilter, setBeanFilter] = useState('all');

  const load = () =>
    api('/brews')
      .then(setRows)
      .catch((e) => setErr(e.message));

  useEffect(() => {
    load();
  }, [version]);

  async function remove(id) {
    if (!confirm('删掉这一杯？')) return;
    await api(`/brews/${id}`, { method: 'DELETE' });
    load();
  }

  const beanOptions = useMemo(() => {
    const map = new Map();
    (rows || []).forEach((b) => {
      const key = b.bean_id || b.bean_name || 'none';
      if (!map.has(key)) map.set(key, shortBean(b.bean_name));
    });
    return [...map.entries()];
  }, [rows]);

  if (err) return <p className="empty">{err}</p>;
  if (!rows) return <p className="empty">加载中…</p>;
  if (!rows.length)
    return (
      <div className="empty">
        还没有记录。
        <br />
        点右下角的 +，把刚才那杯记下来。
      </div>
    );

  const shown = beanFilter === 'all' ? rows : rows.filter((b) => (b.bean_id || b.bean_name || 'none') === beanFilter);

  return (
    <>
      {beanOptions.length > 1 && (
        <div className="bn-chips">
          <button type="button" className={`bn-chip${beanFilter === 'all' ? ' on' : ''}`} onClick={() => setBeanFilter('all')}>
            全部 {rows.length}
          </button>
          {beanOptions.map(([k, label]) => (
            <button
              type="button"
              key={k}
              className={`bn-chip${beanFilter === k ? ' on' : ''}`}
              onClick={() => setBeanFilter(k)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <p className="empty">这个豆子还没有记录。</p>
      ) : (
        shown.map((b) => (
          <BrewCard
            key={b.id}
            b={b}
            view={view}
            onCopy={onCopy}
            onEdit={onEdit}
            onRemove={remove}
          />
        ))
      )}
    </>
  );
}
