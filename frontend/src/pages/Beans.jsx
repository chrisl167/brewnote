import { useEffect, useState } from 'react';
import { api } from '../api';

const blank = { name: '', roaster: '', origin: '', process: '', roast_level: '', roast_date: '', weight_g: '', notes: '' };

export default function Beans({ version }) {
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');

  const load = () => api('/beans').then(setRows).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [version]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save() {
    if (!f.name.trim()) return setErr('先给它起个名');
    const body = { ...f, weight_g: f.weight_g === '' ? null : Number(f.weight_g) };
    if (f.id) await api(`/beans/${f.id}`, { method: 'PATCH', body });
    else await api('/beans', { method: 'POST', body });
    setF(blank);
    setOpen(false);
    setErr('');
    load();
  }

  async function remove(id) {
    if (!confirm('删掉这支豆？（已记录的那几杯会保留，只是不再关联豆名）')) return;
    await api(`/beans/${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <>
      <div className="row between" style={{ marginTop: 8 }}>
        <h2 className="section" style={{ margin: '18px 4px 10px' }}>豆库 {rows ? `· ${rows.length}` : ''}</h2>
        <button className="small" onClick={() => { setF(blank); setOpen(!open); }}>+ 加豆</button>
      </div>

      {open && (
        <div className="card">
          <div className="field">
            <label>豆名 *</label>
            <input type="text" placeholder="花魁 / 山姆耶加" value={f.name} onChange={set('name')} />
          </div>
          <div className="grid2">
            <div className="field">
              <label>烘焙商</label>
              <input type="text" value={f.roaster} onChange={set('roaster')} />
            </div>
            <div className="field">
              <label>产地</label>
              <input type="text" value={f.origin} onChange={set('origin')} />
            </div>
            <div className="field">
              <label>处理法</label>
              <input type="text" placeholder="日晒 / 水洗" value={f.process} onChange={set('process')} />
            </div>
            <div className="field">
              <label>烘焙度</label>
              <input type="text" placeholder="浅烘 / 中烘" value={f.roast_level} onChange={set('roast_level')} />
            </div>
            <div className="field">
              <label>烘焙日期</label>
              <input type="date" value={f.roast_date} onChange={set('roast_date')} />
            </div>
            <div className="field">
              <label>规格 g</label>
              <input type="number" value={f.weight_g} onChange={set('weight_g')} />
            </div>
          </div>
          <div className="field">
            <label>备注</label>
            <textarea placeholder="800g 分装 200g/罐，其余冷冻" value={f.notes} onChange={set('notes')} />
          </div>
          {err && <p style={{ color: 'var(--warn)', fontSize: 13 }}>{err}</p>}
          <button style={{ width: '100%' }} onClick={save}>保存</button>
        </div>
      )}

      {!rows ? (
        <p className="empty">加载中…</p>
      ) : rows.length === 0 ? (
        <p className="empty">还没有豆子。</p>
      ) : (
        rows.map((b) => (
          <div className="card tight" key={b.id}>
            <div className="row between">
              <div>
                <div className="strong">{b.name}</div>
                <div className="tiny">
                  {[b.roaster, b.origin, b.process, b.roast_level].filter(Boolean).join(' · ') || '—'}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="strong">{b.brew_count}</div>
                <div className="tiny">杯</div>
              </div>
            </div>
            {b.notes && <p className="tiny" style={{ margin: '8px 0 0' }}>{b.notes}</p>}
            <div className="row" style={{ marginTop: 8 }}>
              <button className="small ghost" onClick={() => { setF({ ...b, roast_date: b.roast_date || '', weight_g: b.weight_g ?? '' }); setOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                编辑
              </button>
              <button className="small ghost" onClick={() => remove(b.id)}>删除</button>
            </div>
          </div>
        ))
      )}
    </>
  );
}
