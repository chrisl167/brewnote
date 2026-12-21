const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || 'change-me-in-env';
const PASSWORD = process.env.APP_PASSWORD || 'coffee';
const TTL = '30d';

function login(req, res) {
  const { password } = req.body || {};
  if (typeof password !== 'string' || password !== PASSWORD) {
    return res.status(401).json({ error: '密码不对' });
  }
  const token = jwt.sign({ sub: 'owner' }, SECRET, { expiresIn: TTL });
  res.json({ token });
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: '需要登录' });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch (e) {
    res.status(401).json({ error: '登录已失效，请重新登录' });
  }
}

module.exports = { login, requireAuth, PASSWORD };
