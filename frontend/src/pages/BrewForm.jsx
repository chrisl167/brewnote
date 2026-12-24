import { useEffect, useRef, useState } from 'react';
import { api, uploadPhoto, fmtSeconds, parseSeconds, todayLocal, parsePhotos, photosToStore, VIEWS } from '../api';

const SCORES = [
  { k: 'acidity', name: '酸' },
  { k: 'sweetness', name: '甜' },
  { k: 'bitterness', name: '苦' },
  { k: 'astringency', name: '涩' },
  { k: 'aftertaste', name: '余韵' },
];

const blank = () => ({
  bean_id: '',
  recipe_id: '',
  brewed_at: todayLocal(),
  grind_setting: '',
  water_temp: '',
  dose_g: 15,
  water_g: 225,
  bloom_g: 45,
  bloom_s: 30,
  actual_steps: '',
  withdraw_text: '',
  acidity: 3,
  sweetness: 3,
  bitterness: 2,
  astringency: 2,
  aftertaste: 3,
  anchor_note: '',
  overall_note: '',
  next_change: '',
  photo_path: '',
  photos: '[]',
});

export default function BrewForm({ initial, copy, onClose, onSaved }) {
  const [f, setF] = useState(() => {
    if (!initial) return blank();
    return {
      ...blank(),
      ...initial,
      brewed_at: copy ? todayLocal() : (initial.brewed_at || '').replace(' ', 'T').slice(0, 16),
      withdraw_text: initial.withdraw_seconds != null ? fmtSeconds(initial.withdraw_seconds) : '',
      bean_id: initial.bean_id || '',
      recipe_id: copy ? initial.recipe_id || '' : initial.recipe_id || '',
      photo_path: copy ? '' : initial.photo_path || '',
    };
  });
  const [beans, setBeans] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [photoList, setPhotoList] = useState(() => (initial && !copy ? parsePhotos(initial) : []));
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  const MAX_PHOTOS = 9;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    api('/beans').then(setBeans).catch(() => {});
    api('/recipes').then(setRecipes).catch(() => {});
  }, []);

  function applyRecipe(id) {
    const r = recipes.find((x) => String(x.id) === String(id));
    setF((prev) => ({
      ...prev,
      recipe_id: id,
      grind_setting: r?.grind_setting ?? prev.grind_setting,
      water_temp: r?.water_temp ?? prev.water_temp,
      dose_g: r?.dose_g ?? prev.dose_g,
      water_g: r?.water_g ?? prev.water_g,
      bloom_g: r?.bloom_g ?? prev.bloom_g,
      bloom_s: r?.bloom_s ?? prev.bloom_s,
      bean_id: r?.bean_id ?? prev.bean_id,
      actual_steps: r?.pour_steps
        ? typeof r.pour_steps === 'string'
          ? r.pour_steps
          : r.pour_steps.map((s) => `${s.at} ${s.to}`).join('\n')
        : prev.actual_steps,
    }));
  }

  async function addPhotos(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    e.target.value = '';
    setErr('');
    setUploading(true);
    try {
      const added = [];
      for (const file of files) {
        if (photoList.length + added.length >= MAX_PHOTOS) break;
        const { path } = await uploadPhoto(file);
        added.push({ src: path, view: '' });
      }
      setPhotoList((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
    } catch (e2) {
      setErr(`照片上传失败：${e2.message}`);
    } finally {
      setUploading(false);
    }
  }

  const setView = (i, view) =>
    setPhotoList((l) => l.map((p, j) => (j === i ? { ...p, view } : p)));

  async function save() {
    setBusy(true);
    setErr('');
    try {
      const payload = {
        bean_id: f.bean_id === '' ? null : Number(f.bean_id),
        recipe_id: f.recipe_id === '' ? null : Number(f.recipe_id),
        brewed_at: f.brewed_at ? f.brewed_at.replace('T', ' ') : undefined,
        grind_setting: f.grind_setting,
        water_temp: f.water_temp === '' ? null : Number(f.water_temp),
        dose_g: f.dose_g === '' ? null : Number(f.dose_g),
        water_g: f.water_g === '' ? null : Number(f.water_g),
        bloom_g: f.bloom_g === '' ? null : Number(f.bloom_g),
        bloom_s: f.bloom_s === '' ? null : Number(f.bloom_s),
        actual_steps: f.actual_steps,
        withdraw_seconds: parseSeconds(f.withdraw_text),
        acidity: Number(f.acidity),
        sweetness: Number(f.sweetness),
        bitterness: Number(f.bitterness),
        astringency: Number(f.astringency),
        aftertaste: Number(f.aftertaste),
        anchor_note: f.anchor_note,
        overall_note: f.overall_note,
        next_change: f.next_change,
        photo_path: photoList[0]?.src || '',
        photos: JSON.stringify(photosToStore(photoList)),
      };
      if (initial?.id && !copy) await api(`/brews/${initial.id}`, { method: 'PATCH', body: payload });
      else await api('/brews', { method: 'POST', body: payload });
      onSaved();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const ratio =
    Number(f.dose_g) > 0 && Number(f.water_g) > 0 ? (Number(f.water_g) / Number(f.dose_g)).toFixed(1) : '—';

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'var(--bg)', zIndex: 60,
        overflowY: 'auto', paddingBottom: 40,
      }}
    >
      <div className="app">
        <div className="header">
          <h1 style={{ fontSize: 17 }}>{initial?.id && !copy ? '改这一杯' : '记一杯'}</h1>
          <button className="ghost" onClick={onClose}>取消</button>
        </div>

        <div className="card">
          <div className="field">
            <label>豆子</label>
            <select value={f.bean_id} onChange={set('bean_id')}>
              <option value="">选一支豆</option>
              {beans.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.roast_level ? ` · ${b.roast_level}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>配方（可选，选中自动带入参数）</label>
            <select value={f.recipe_id} onChange={(e) => applyRecipe(e.target.value)}>
              <option value="">不用配方</option>
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.grind_setting ? ` · ${r.grind_setting}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>时间</label>
            <input type="datetime-local" value={f.brewed_at} onChange={set('brewed_at')} />
          </div>
        </div>

        <h2 className="section">参数</h2>
        <div className="card">
          <div className="grid2">
            <div className="field">
              <label>刻度 / 格数</label>
              <input type="text" placeholder="70 格" value={f.grind_setting} onChange={set('grind_setting')} />
            </div>
            <div className="field">
              <label>水温 ℃</label>
              <input type="number" step="0.5" value={f.water_temp} onChange={set('water_temp')} />
            </div>
            <div className="field">
              <label>粉量 g</label>
              <input type="number" step="0.1" value={f.dose_g} onChange={set('dose_g')} />
            </div>
            <div className="field">
              <label>总水 g</label>
              <input type="number" step="1" value={f.water_g} onChange={set('water_g')} />
            </div>
            <div className="field">
              <label>闷蒸水 g</label>
              <input type="number" step="1" value={f.bloom_g} onChange={set('bloom_g')} />
            </div>
            <div className="field">
              <label>闷蒸 s</label>
              <input type="number" step="1" value={f.bloom_s} onChange={set('bloom_s')} />
            </div>
          </div>
          <div className="row between">
            <span className="tiny">粉水比 1:{ratio}</span>
            <span className="tiny">闷蒸 {f.bloom_g}g / {f.bloom_s}s</span>
          </div>
        </div>

        <h2 className="section">分段实况</h2>
        <div className="card">
          <div className="field">
            <label>实际怎么注的（一行一段）</label>
            <textarea
              placeholder={'0\'00"-0\'15" 注到 45g\n0\'30"-1\'05" 画圈到 120g\n1\'15"-1\'40" 中心到 225g'}
              value={f.actual_steps || ''}
              onChange={set('actual_steps')}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>撤杯时刻（如 2'25" 或 145）</label>
            <input type="text" placeholder={'2\'25"'} value={f.withdraw_text} onChange={set('withdraw_text')} />
          </div>
        </div>

        <h2 className="section">喝起来的味道</h2>
        <div className="card">
          {SCORES.map((s) => (
            <div className="score-row" key={s.k}>
              <span className="name">{s.name}</span>
              <input
                type="range" min="1" max="5" step="1"
                value={f[s.k]}
                onChange={(e) => setF({ ...f, [s.k]: e.target.value })}
              />
              <span className="val">{f[s.k]}</span>
            </div>
          ))}
          <div className="divider" />
          <div className="field">
            <label>锚（拿什么做参照）</label>
            <input type="text" placeholder="涩 ≈ 红茶 5 分钟那个级别" value={f.anchor_note} onChange={set('anchor_note')} />
          </div>
          <div className="field">
            <label>整体一句话</label>
            <input type="text" placeholder="香气足、有果香、有甜；收尾砸了个洞" value={f.overall_note} onChange={set('overall_note')} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>下次只改一件</label>
            <input type="text" placeholder="收尾用最细流，点三下" value={f.next_change} onChange={set('next_change')} />
          </div>
        </div>

        <h2 className="section">粉床照片</h2>
        <div className="card">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: 'none' }}
            onChange={addPhotos}
          />
          {photoList.length ? (
            <>
              <div className="photo-grid">
                {photoList.map((p, i) => (
                  <div className="photo-pick" key={`${p.src}-${i}`}>
                    <img src={p.src} alt={`粉床 ${i + 1}`} />
                    <button
                      className="x"
                      onClick={() => setPhotoList((l) => l.filter((_, j) => j !== i))}
                      aria-label="移除这张"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <button
                  className="small ghost"
                  disabled={uploading || photoList.length >= MAX_PHOTOS}
                  onClick={() => fileRef.current?.click()}
                >
                  {uploading ? '上传中…' : '+ 再加'}
                </button>
                <button className="small ghost" onClick={() => setPhotoList([])}>全清</button>
              </div>
              <div className="view-rows">
                {photoList.map((p, i) => (
                  <div className="view-row" key={`v-${p.src}-${i}`}>
                    <span className="tiny">第 {i + 1} 张</span>
                    <div className="view-chips">
                      {VIEWS.map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          className={`chip-v${p.view === k ? ' on' : ''}`}
                          onClick={() => setView(i, p.view === k ? '' : k)}
                        >
                          {label}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={`chip-v${!p.view ? ' on' : ''}`}
                        onClick={() => setView(i, '')}
                      >
                        不标
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <p className="tiny" style={{ margin: '8px 0 0' }}>
                机位可以不标。标了会在记录里显示小角标（俯视/侧视/平视），以后回看不用猜角度。
              </p>
            </>
          ) : (
            <button
              className="ghost"
              style={{ width: '100%', padding: 22, border: '1px dashed var(--line)', borderRadius: 12 }}
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? '上传中…' : '+ 加照片（可多选，最多 9 张）'}
            </button>
          )}
        </div>

        {err && <p style={{ color: 'var(--warn)', fontSize: 13 }}>{err}</p>}

        <button style={{ width: '100%' }} disabled={busy} onClick={save}>
          {busy ? '保存中…' : '保存这一杯'}
        </button>
      </div>
    </div>
  );
}
