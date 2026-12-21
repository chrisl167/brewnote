import { useState } from 'react';
import { api, setToken } from '../api';

export default function Login({ onDone }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const { token } = await api('/auth/login', { method: 'POST', body: { password: pw } });
      setToken(token);
      onDone();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app" style={{ paddingTop: 90 }}>
      <div className="card" style={{ textAlign: 'center', padding: 26 }}>
        <div style={{ fontSize: 40, lineHeight: 1 }}>☕</div>
        <h2 style={{ margin: '12px 0 4px', fontSize: 20 }}>BrewNote</h2>
        <p className="muted" style={{ marginTop: 0, marginBottom: 22 }}>
          每一次冲煮，都留一条可回看的证据
        </p>
        <form onSubmit={submit}>
          <div className="field">
            <input
              type="password"
              placeholder="访问密码"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              autoFocus
            />
          </div>
          {err && <p style={{ color: 'var(--warn)', fontSize: 13 }}>{err}</p>}
          <button style={{ width: '100%' }} disabled={busy || !pw}>
            {busy ? '登录中…' : '进入'}
          </button>
        </form>
      </div>
    </div>
  );
}
