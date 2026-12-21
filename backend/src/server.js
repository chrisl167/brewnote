const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const { db, DATA_DIR } = require('./db');
const { login, requireAuth } = require('./auth');
const beans = require('./routes/beans');
const recipes = require('./routes/recipes');
const brews = require('./routes/brews');
const stats = require('./routes/stats');

const app = express();
const PORT = process.env.PORT || 8080;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, ts: Date.now() }));
app.post('/api/auth/login', login);

app.use('/api/beans', requireAuth, beans);
app.use('/api/recipes', requireAuth, recipes);
app.use('/api/brews', requireAuth, brews);
app.use('/api/stats', requireAuth, stats);

// 粉床照片上传
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(DATA_DIR, 'uploads')),
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const okMime = /^image\//.test(file.mimetype);
    const okExt = /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.originalname || '');
    cb(null, okMime || okExt);
  },
});

app.post('/api/uploads', requireAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: '没有收到图片' });
  res.json({ path: `/uploads/${req.file.filename}` });
});

app.use('/uploads', express.static(path.join(DATA_DIR, 'uploads'), { maxAge: '30d' }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || '服务器错误' });
});

fs.mkdirSync(DATA_DIR, { recursive: true });
app.listen(PORT, () => console.log(`BrewNote API listening on :${PORT}`));
