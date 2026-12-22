import { useEffect, useState } from 'react';
import { api, fmtSeconds, parsePhotos } from '../api';
import PhotoGrid from '../components/PhotoGrid';

function ScoreBars({ b }) {
  const items = [
    ['酸', b.acidity],
    ['甜', b.sweetness],
    ['苦', b.bitterness],
    ['涩', b.astringency],
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 14px', marginTop: 10 }}>
      {items.map(([name, v]) => (
        <div key={name}>
          <div className="row between">
            <span className="tiny">{name}</span>
            <span className="tiny">{v ?? '—'}</span>
          </div>
          <div className="bar">
            <i style={{ width: `${((v || 0) / 5) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Brews({ version, onCopy, onEdit }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');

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

  return (
    <>
      <h2 className="section">最近 {rows.length} 杯</h2>
      {rows.map((b) => (
        <div className="card" key={b.id}>
          <div className="row between">
            <div>
              <span className="strong">{b.bean_name || '未选豆子'}</span>
              <div className="tiny">
                {(b.brewed_at || '').slice(5, 16)} · {b.grind_setting || '—'} · {b.water_temp ?? '—'}℃ ·{' '}
                {b.dose_g ?? '—'}g/{b.water_g ?? '—'}g
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="strong" style={{ fontSize: 17 }}>{fmtSeconds(b.withdraw_seconds)}</div>
              <div className="tiny">撤杯</div>
            </div>
          </div>

          <ScoreBars b={b} />

          {b.anchor_note && <p className="tiny" style={{ margin: '10px 0 0' }}>锚：{b.anchor_note}</p>}
          {b.overall_note && <p style={{ margin: '6px 0 0', fontSize: 14 }}>{b.overall_note}</p>}

          {b.next_change && (
            <div
              style={{
                marginTop: 10, padding: '9px 12px', background: 'var(--accent-soft)',
                borderRadius: 10, fontSize: 13, color: '#7A4E1A',
              }}
            >
              <b>下次改：</b>
              {b.next_change}
            </div>
          )}

          <PhotoGrid photos={parsePhotos(b)} alt="粉床" />

          <div className="row" style={{ marginTop: 10 }}>
            <button className="small ghost" onClick={() => onCopy(b)}>照这杯再来</button>
            <button className="small ghost" onClick={() => onEdit(b)}>修改</button>
            <button className="small ghost" onClick={() => remove(b.id)}>删除</button>
          </div>
        </div>
      ))}
    </>
  );
}
