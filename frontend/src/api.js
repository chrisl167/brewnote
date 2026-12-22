const KEY = 'bn_token';

export const getToken = () => localStorage.getItem(KEY) || '';
export const setToken = (t) => localStorage.setItem(KEY, t);
export const clearToken = () => localStorage.removeItem(KEY);

export async function api(path, { method = 'GET', body, raw } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !raw) headers['Content-Type'] = 'application/json';

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401) {
    clearToken();
    window.dispatchEvent(new Event('bn:logout'));
    throw new Error('需要重新登录');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

export async function uploadPhoto(file) {
  const fd = new FormData();
  fd.append('file', file);
  return api('/uploads', { method: 'POST', body: fd, raw: true });
}

/** 把一条记录的 photos（JSON 字符串/数组）和旧的 photo_path 合成图片列表 */
export function parsePhotos(row) {
  let arr = [];
  const raw = row?.photos;
  if (raw) {
    try {
      const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(v)) arr = v.filter(Boolean);
    } catch {
      arr = [];
    }
  }
  if (!arr.length && row?.photo_path) arr = [row.photo_path];
  return arr;
}

export const fmtSeconds = (s) => {
  if (s == null || s === '') return '—';
  const m = Math.floor(s / 60);
  const sec = String(s % 60).padStart(2, '0');
  return `${m}'${sec}"`;
};

export const parseSeconds = (txt) => {
  if (!txt) return null;
  const t = String(txt).trim();
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(\d+)\s*[':：]\s*(\d{1,2})"?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const only = t.match(/^(\d+)\s*['"]?$/);
  return only ? Number(only[1]) : null;
};

export const todayLocal = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
