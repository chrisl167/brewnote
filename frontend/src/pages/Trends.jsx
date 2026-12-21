import { useEffect, useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { api, fmtSeconds } from '../api';

export default function Trends({ version }) {
  const [trend, setTrend] = useState([]);
  const [summary, setSummary] = useState(null);
  const [byBean, setByBean] = useState([]);

  useEffect(() => {
    api('/stats/trend?limit=30').then(setTrend).catch(() => {});
    api('/stats/summary').then(setSummary).catch(() => {});
    api('/stats/by-bean').then(setByBean).catch(() => {});
  }, [version]);

  if (!summary) return <p className="empty">加载中…</p>;

  if (!summary.total_brews)
    return <p className="empty">还没有数据，记一杯之后这里就会长出趋势。</p>;

  const data = trend.map((t, i) => ({
    name: `${i + 1}`,
    label: `${(t.brewed_at || '').slice(5, 10)} ${t.bean_name || ''}`.trim(),
    甜: t.sweetness,
    涩: t.astringency,
    酸: t.acidity,
    余韵: t.aftertaste,
    时长: t.withdraw_seconds ? Math.round(t.withdraw_seconds / 5) / 12 : null,
  }));

  const l10 = summary.last10 || {};
  const avg = (v) => (v == null ? '—' : Number(v).toFixed(1));

  return (
    <>
      <h2 className="section">概览</h2>
      <div className="card">
        <div className="grid3" style={{ textAlign: 'center' }}>
          <div>
            <div className="strong" style={{ fontSize: 22 }}>{summary.total_brews}</div>
            <div className="tiny">总杯数</div>
          </div>
          <div>
            <div className="strong" style={{ fontSize: 22 }}>{avg(l10.s)}</div>
            <div className="tiny">近10杯甜</div>
          </div>
          <div>
            <div className="strong" style={{ fontSize: 22 }}>{avg(l10.t)}</div>
            <div className="tiny">近10杯涩</div>
          </div>
        </div>
        <div className="divider" />
        <div className="row between tiny">
          <span>近10杯平均撤杯</span>
          <b>{l10.w ? fmtSeconds(Math.round(l10.w)) : '—'}</b>
        </div>
        <div className="row between tiny" style={{ marginTop: 4 }}>
          <span>平均酸 / 苦 / 余韵</span>
          <b>{avg(l10.a)} / {avg(l10.b)} / —</b>
        </div>
      </div>

      <h2 className="section">风味趋势（近 {data.length} 杯）</h2>
      <div className="card">
        <ResponsiveContainer width="100%" height={230}>
          <LineChart data={data} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
            <CartesianGrid stroke="#EDE2D3" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#7A6A5C' }} />
            <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 11, fill: '#7A6A5C' }} />
            <Tooltip
              contentStyle={{ borderRadius: 10, border: '1px solid #E3D6C6', fontSize: 12 }}
              labelFormatter={(v, p) => p?.[0]?.payload?.label || v}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="甜" stroke="#B87333" strokeWidth={2} dot={{ r: 3 }} />
            <Line type="monotone" dataKey="涩" stroke="#C25B3F" strokeWidth={2} dot={{ r: 3 }} />
            <Line type="monotone" dataKey="酸" stroke="#5B8C5A" strokeWidth={1.5} dot={{ r: 2 }} strokeDasharray="4 3" />
          </LineChart>
        </ResponsiveContainer>
        <p className="tiny" style={{ marginBottom: 0 }}>
          甜往上、涩往下，就是参数在往对的方向走。
        </p>
      </div>

      <h2 className="section">撤杯时长</h2>
      <div className="card">
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={data} margin={{ top: 8, right: 8, left: -28, bottom: 0 }}>
            <CartesianGrid stroke="#EDE2D3" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#7A6A5C' }} />
            <YAxis tick={{ fontSize: 11, fill: '#7A6A5C' }} unit="'" />
            <Tooltip
              contentStyle={{ borderRadius: 10, border: '1px solid #E3D6C6', fontSize: 12 }}
              labelFormatter={(v, p) => p?.[0]?.payload?.label || v}
            />
            <Line type="monotone" dataKey="时长" stroke="#7A6A5C" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
        <p className="tiny" style={{ marginBottom: 0 }}>图上单位是分钟。目标区间 2'10"–2'30"。</p>
      </div>

      {byBean.length > 0 && (
        <>
          <h2 className="section">按豆子看</h2>
          {byBean.map((b) => (
            <div className="card tight" key={b.id}>
              <div className="row between">
                <span className="strong">{b.name}</span>
                <span className="tiny">{b.brews} 杯</span>
              </div>
              <div className="tiny" style={{ marginTop: 4 }}>
                甜 {Number(b.sweetness || 0).toFixed(1)} · 涩 {Number(b.astringency || 0).toFixed(1)} · 酸{' '}
                {Number(b.acidity || 0).toFixed(1)} · 平均撤杯 {b.withdraw_seconds ? fmtSeconds(Math.round(b.withdraw_seconds)) : '—'}
              </div>
            </div>
          ))}
        </>
      )}
    </>
  );
}
