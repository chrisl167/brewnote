import { useEffect, useState } from 'react';
import { getToken } from './api';
import Login from './pages/Login';
import Brews from './pages/Brews';
import Beans from './pages/Beans';
import Recipes from './pages/Recipes';
import Trends from './pages/Trends';
import BrewForm from './pages/BrewForm';

const TABS = [
  { k: 'brews', label: '记录', icon: '☕' },
  { k: 'beans', label: '豆库', icon: '🫘' },
  { k: 'recipes', label: '配方', icon: '📋' },
  { k: 'trends', label: '趋势', icon: '📈' },
];

export default function App() {
  const [token, setToken] = useState(getToken());
  const [tab, setTab] = useState('brews');
  const [brewView, setBrewView] = useState(() => localStorage.getItem('bn_brew_view') || 'gallery');
  const switchView = (v) => { setBrewView(v); localStorage.setItem('bn_brew_view', v); };
  const [sheet, setSheet] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const onLogout = () => setToken('');
    window.addEventListener('bn:logout', onLogout);
    return () => window.removeEventListener('bn:logout', onLogout);
  }, []);

  if (!token) return <Login onDone={() => setToken(getToken())} />;

  return (
    <div className="app">
      <div className="header">
        <h1 className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="23" height="23" fill="none">
              <path d="M13 7.2c.9-1.1.9-2 0-3.1M17.5 7.2c.9-1.1.9-2 0-3.1" stroke="#D89A5B" strokeWidth="1.6" strokeLinecap="round"/>
              <path d="M6.5 10.5h19l-5.4 8.5h-8.2L6.5 10.5Z" stroke="#F4EDE3" strokeWidth="1.8" strokeLinejoin="round"/>
              <path d="M5.5 10.5h21" stroke="#D89A5B" strokeWidth="2.2" strokeLinecap="round"/>
              <path d="M11.2 19l1.2 3.8h7.2l1.2-3.8M9.5 24.8h13" stroke="#F4EDE3" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </span>
          <span className="brand-word">Brew<span className="brand-em">Note</span></span>
        </h1>
        <div className="header-right">
          <a
            href="#logout"
            className="tiny logout-a"
            onClick={(e) => {
              e.preventDefault();
              localStorage.removeItem('bn_token');
              setToken('');
            }}
          >
            退出
          </a>
          {tab === 'brews' ? (
            <div className="view-switch" role="group" aria-label="记录视图切换">
              <button type="button" className={brewView === 'gallery' ? 'on' : ''} onClick={() => switchView('gallery')}>图鉴</button>
              <button type="button" className={brewView === 'scale' ? 'on' : ''} onClick={() => switchView('scale')}>刻度</button>
            </div>
          ) : (
            <span className="sub">冲煮日志</span>
          )}
        </div>
      </div>

      {tab === 'brews' && (
        <Brews version={version} view={brewView} onCopy={(b) => setSheet({ initial: b, copy: true })} onEdit={(b) => setSheet({ initial: b })} />
      )}
      {tab === 'beans' && <Beans version={version} />}
      {tab === 'recipes' && <Recipes version={version} />}
      {tab === 'trends' && <Trends version={version} />}

      {tab === 'brews' && (
        <button className="fab" onClick={() => setSheet({ initial: null })}>
          +
        </button>
      )}

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.k} className={tab === t.k ? 'active' : ''} onClick={() => setTab(t.k)}>
            <span className="ico">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>

      {sheet && (
        <BrewForm
          initial={sheet.initial}
          copy={sheet.copy}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
