import { useEffect, useRef, useState } from 'react';
import { api, uploadPhoto, fmtSeconds } from '../api';
import PhotoThumb from '../components/PhotoThumb';
import Guide from '../components/Guide';
import { matchRecipeTags, toggleTagSel, filterLabel } from '../utils/recipeFilter';

function initialTags() {
  try {
    const raw = JSON.parse(localStorage.getItem('bn_recipe_tags') || 'null');
    if (raw && typeof raw === 'object') {
      return { ice: !!raw.ice, hot: !!raw.hot, milk: !!raw.milk };
    }
  } catch { /* 忽略坏缓存 */ }
  return { ice: false, hot: false, milk: false };
}

const blank = {
  name: '', bean_id: '', grind_setting: '', water_temp: '', dose_g: 15, water_g: 225,
  bloom_g: 45, bloom_s: 30, target_seconds: 135, pour_steps: '', notes: '', photo_path: '',
  category: 'recipe',
};

export default function Recipes({ version }) {
  const [rows, setRows] = useState(null);
  const [beans, setBeans] = useState([]);
  const [view, setView] = useState('recipe');
  const [tags, setTags] = useState(initialTags);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');
  const [uploading, setUploading] = useState(false);
  const [guide, setGuide] = useState(null);
  const [expanded, setExpanded] = useState(() => new Set());
  const [menuId, setMenuId] = useState(null);
  const dragId = useRef(null);
  const guideOriginRef = useRef(null); // 记录点开的「开始冲」按钮位置，供关闭时飞回

  function toggleOpen(id) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const load = () => api('/recipes').then(setRows).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    api('/beans').then(setBeans).catch(() => {});
  }, [version]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save() {
    if (!f.name.trim()) return setErr('配方得起个名');
    const body = {
      ...f,
      bean_id: f.bean_id === '' ? null : Number(f.bean_id),
      water_temp: f.water_temp === '' ? null : Number(f.water_temp),
      dose_g: f.dose_g === '' ? null : Number(f.dose_g),
      water_g: f.water_g === '' ? null : Number(f.water_g),
      bloom_g: f.bloom_g === '' ? null : Number(f.bloom_g),
      bloom_s: f.bloom_s === '' ? null : Number(f.bloom_s),
      target_seconds: f.target_seconds === '' ? null : Number(f.target_seconds),
    };
    if (f.id) await api(`/recipes/${f.id}`, { method: 'PATCH', body });
    else await api('/recipes', { method: 'POST', body });
    setF(blank);
    setOpen(false);
    setErr('');
    load();
  }

  async function pickPhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { path } = await uploadPhoto(file);
      setF((prev) => ({ ...prev, photo_path: path }));
      setErr('');
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function persistOrder(arr) {
    // 配方与工具各自维护顺序：配方整体在前、工具整体在后
    const isTool = (r) => r.category === 'tool';
    const shown = (r) => isTool(r) === (view === 'tool');
    const others = rows.filter((r) => !shown(r));
    const ordered = view === 'tool' ? [...others, ...arr] : [...arr, ...others];
    try {
      await api('/recipes/reorder', { method: 'POST', body: { ids: ordered.map((r) => r.id) } });
    } catch (e) {
      setErr(e.message);
      load();
    }
  }

  const visible = rows ? rows.filter((r) => (r.category === 'tool') === (view === 'tool')) : [];
  const isFiltering = view === 'recipe' && (tags.ice || tags.hot || tags.milk);
  const shownList = isFiltering ? visible.filter((r) => matchRecipeTags(r, tags)) : visible;

  function changeTags(next) {
    setTags(next);
    try { localStorage.setItem('bn_recipe_tags', JSON.stringify(next)); } catch { /* noop */ }
  }

  // 把可见列表换序后，重排整张表：当前栏目的项按新顺序，另一栏目的项原样留在后面/前面
  function applyOrder(arr) {
    const ids = new Set(arr.map((r) => r.id));
    const others = rows.filter((r) => !ids.has(r.id));
    setRows(view === 'tool' ? [...others, ...arr] : [...arr, ...others]);
    persistOrder(arr);
  }

  function move(id, dir) {
    if (isFiltering) return;
    const arr = [...visible];
    const i = arr.findIndex((r) => r.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    applyOrder(arr);
  }

  function dropOn(targetId) {
    if (isFiltering) return;
    const from = visible.findIndex((r) => r.id === dragId.current);
    const to = visible.findIndex((r) => r.id === targetId);
    dragId.current = null;
    if (from < 0 || to < 0 || from === to) return;
    const arr = [...visible];
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    applyOrder(arr);
  }

  async function remove(id) {
    if (!confirm('删掉这个配方？')) return;
    await api(`/recipes/${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <>
      <div className="seg">
        <button className={view === 'recipe' ? 'on' : ''} onClick={() => { setView('recipe'); setExpanded(new Set()); }}>
          配方
        </button>
        <button className={view === 'tool' ? 'on' : ''} onClick={() => { setView('tool'); setExpanded(new Set()); }}>
          工具
        </button>
      </div>

      {view === 'recipe' && (
        <div className="rf-bar">
          <div className="rf-chips">
            <button type="button" className={`rf-chip ${tags.ice ? 'on' : ''}`} onClick={() => changeTags(toggleTagSel(tags, 'ice'))}>冰</button>
            <button type="button" className={`rf-chip ${tags.hot ? 'on' : ''}`} onClick={() => changeTags(toggleTagSel(tags, 'hot'))}>热</button>
            <button type="button" className={`rf-chip ${tags.milk ? 'on' : ''}`} onClick={() => changeTags(toggleTagSel(tags, 'milk'))}>奶</button>
            {isFiltering && (
              <button type="button" className="rf-clear" onClick={() => changeTags({ ice: false, hot: false, milk: false })}>清除</button>
            )}
          </div>
          {isFiltering && (
            <div className="rf-summary">筛选：{filterLabel(tags)} · {shownList.length} 个（共 {visible.length} 个）</div>
          )}
        </div>
      )}

      <div className="row between" style={{ marginTop: 8 }}>
        <h2 className="section" style={{ margin: '10px 4px 10px' }}>
          {view === 'tool' ? '工具' : '配方库'} {rows ? `· ${shownList.length}` : ''}
        </h2>
        <button className="small" onClick={() => { setF({ ...blank, category: view }); setOpen(!open); }}>
          {view === 'tool' ? '+ 加工具' : '+ 加配方'}
        </button>
      </div>

      {open && (
        <div className="card">
          <div className="field">
            <label>配方名 *</label>
            <input type="text" placeholder="山姆耶加 · 热冲" value={f.name} onChange={set('name')} />
          </div>
          <div className="grid2">
            <div className="field">
              <label>绑定豆子</label>
              <select value={f.bean_id} onChange={set('bean_id')}>
                <option value="">不绑定</option>
                {beans.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>刻度</label>
              <input type="text" placeholder="70 格" value={f.grind_setting} onChange={set('grind_setting')} />
            </div>
            <div className="field">
              <label>水温 ℃</label>
              <input type="number" step="0.5" value={f.water_temp} onChange={set('water_temp')} />
            </div>
            <div className="field">
              <label>目标时长 s</label>
              <input type="number" value={f.target_seconds} onChange={set('target_seconds')} />
            </div>
            <div className="field">
              <label>粉 g</label>
              <input type="number" step="0.1" value={f.dose_g} onChange={set('dose_g')} />
            </div>
            <div className="field">
              <label>水 g</label>
              <input type="number" value={f.water_g} onChange={set('water_g')} />
            </div>
            <div className="field">
              <label>闷蒸 g</label>
              <input type="number" value={f.bloom_g} onChange={set('bloom_g')} />
            </div>
            <div className="field">
              <label>闷蒸 s</label>
              <input type="number" value={f.bloom_s} onChange={set('bloom_s')} />
            </div>
          </div>
          <div className="field">
            <label>分段（一行一段）</label>
            <textarea
              placeholder={'0\'00"-0\'15" 注到 45g\n0\'30"-1\'05" 画圈到 120g\n1\'15"-1\'40" 中心到 225g'}
              value={f.pour_steps}
              onChange={set('pour_steps')}
            />
          </div>
          <div className="field">
            <label>备注</label>
            <textarea placeholder="老豆补偿：水温 +1℃，往细 3 格" value={f.notes} onChange={set('notes')} />
          </div>
          <div className="field">
            <label>配方图（可选）</label>
            <input type="file" accept="image/*" onChange={pickPhoto} />
            {uploading && <p className="tiny" style={{ margin: '6px 0 0' }}>上传中…</p>}
            {f.photo_path && (
              <div style={{ marginTop: 8 }}>
                <img className="photo" src={f.photo_path} alt="配方图" />
                <button
                  className="small ghost"
                  style={{ marginTop: 6 }}
                  onClick={() => setF({ ...f, photo_path: '' })}
                >
                  移除图片
                </button>
              </div>
            )}
          </div>
          {err && <p style={{ color: 'var(--warn)', fontSize: 13 }}>{err}</p>}
          <button style={{ width: '100%' }} onClick={save}>保存</button>
        </div>
      )}

      {!rows ? (
        <p className="empty">加载中…</p>
      ) : shownList.length === 0 ? (
        <p className="empty">
          {view === 'tool'
            ? '还没有工具卡。风味查找、闻香训练这类看一次就够的东西放这里，不跟配方混在一起。'
            : isFiltering
              ? <>这个标签组合暂时没有配方。<button type="button" className="rf-clear rf-clear--inline" onClick={() => changeTags({ ice: false, hot: false, milk: false })}>清除筛选</button></>
              : '还没有配方。把常冲的那套存下来，下次记一杯就能一键带入。'}
        </p>
      ) : (
        shownList.map((r, i) => {
          const isOpen = expanded.has(r.id);
          const peek = (r.notes || r.pour_steps || '').split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
          const sub = view === 'tool'
            ? (r.bean_name || '')
            : [r.bean_name, r.grind_setting, r.water_temp ? `${r.water_temp}℃` : null,
              r.dose_g ? `${r.dose_g}g/${r.water_g}g` : null,
              r.target_seconds ? fmtSeconds(r.target_seconds) : null].filter(Boolean).join(' · ');
          return (
            <div
              className="card recipe-card"
              key={r.id}
              draggable={!isFiltering}
              onDragStart={() => { if (!isFiltering) dragId.current = r.id; }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (!isFiltering) dropOn(r.id); }}
            >
              <div className="rc-compact" onClick={() => toggleOpen(r.id)}>
                <div className="rc-main">
                  <div className="rc-head">
                    <span className="rc-idx">{i + 1}</span>
                    <span className="rc-name">{r.name}</span>
                    {/试做|待验证/.test((r.name || '') + (r.notes || '')) && (
                      <span className="rc-tag rc-tag--test">试做</span>
                    )}
                  </div>
                  <div className={"rc-sub" + (isOpen ? " rc-sub--full" : "")}>{sub || '—'}</div>
                  {!isOpen && peek && <div className="rc-peek">{peek}</div>}
                </div>
                {!isOpen && r.photo_path && !/\.svg(\?|$)/i.test(r.photo_path) && (
                  <div className="rc-thumb"><img src={r.photo_path} alt="配方图" loading="lazy" /></div>
                )}
                <span className={"rc-caret" + (isOpen ? " on" : "")}>˅</span>
              </div>

              {isOpen && (
                <div className="rc-body">
                  <PhotoThumb src={r.photo_path} alt="配方图" full />
                  {(r.pour_steps || r.notes) && (
                    <div className="rc-detail">
                      {r.pour_steps && (r.photo_path
                        ? (
                          <details className="rc-steps">
                            <summary>步骤文字</summary>
                            <pre>{r.pour_steps}</pre>
                          </details>
                        )
                        : <pre>{r.pour_steps}</pre>)}
                      {r.notes && <p>{r.notes}</p>}
                    </div>
                  )}
                </div>
              )}

              <div className="rc-foot">
                {view === 'tool' ? (
                  <button className="btn-brew" onClick={() => toggleOpen(r.id)}>
                    {isOpen ? '收起' : '展开看图'}
                  </button>
                ) : (
                  <button className="btn-brew" onClick={(e) => { guideOriginRef.current = e.currentTarget.getBoundingClientRect(); setGuide(r); }} disabled={!r.pour_steps}>▶ 开始冲</button>
                )}
                <button
                  className={"rc-more" + (menuId === r.id ? " on" : "")}
                  aria-label="更多操作"
                  onClick={() => setMenuId(menuId === r.id ? null : r.id)}
                >⋯</button>
              </div>

              {menuId === r.id && (
                <div className="rc-menu">
                  {!isFiltering && (
                    <>
                      <button onClick={() => { move(r.id, -1); setMenuId(null); }} disabled={i === 0}>↑ 上移</button>
                      <button onClick={() => { move(r.id, 1); setMenuId(null); }} disabled={i === shownList.length - 1}>↓ 下移</button>
                    </>
                  )}
                  <button onClick={() => {
                    setF({ ...r, bean_id: r.bean_id ?? '' });
                    setOpen(true); setMenuId(null);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}>编辑</button>
                  <button className="danger" onClick={() => { setMenuId(null); remove(r.id); }}>删除</button>
                </div>
              )}
            </div>
          );
        })
      )}

      {guide && <Guide recipe={guide} origin={guideOriginRef.current} onClose={() => setGuide(null)} />}
    </>
  );
}
