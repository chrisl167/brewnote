const express = require('express');
const { db } = require('../db');

const router = express.Router();

const FIELDS = [
  'name', 'bean_id', 'grind_setting', 'water_temp', 'dose_g', 'water_g',
  'bloom_g', 'bloom_s', 'target_seconds', 'pour_steps', 'notes', 'photo_path', 'sort_order',
  'category',
];

function serialize(body) {
  const out = { ...body };
  if (out.pour_steps && typeof out.pour_steps !== 'string') out.pour_steps = JSON.stringify(out.pour_steps);
  return out;
}

router.get('/', (req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, b.name AS bean_name
       FROM recipes r LEFT JOIN beans b ON b.id = r.bean_id
       ORDER BY COALESCE(r.sort_order, 100000) ASC, r.id DESC`
    )
    .all();
  res.json(rows);
});

router.post('/', (req, res) => {
  if (!req.body?.name) return res.status(400).json({ error: '配方名必填' });
  const payload = serialize(req.body);
  if (payload.sort_order === undefined) {
    const max = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM recipes').get().m;
    payload.sort_order = max + 1;
  }
  const cols = FIELDS.filter((f) => payload[f] !== undefined);
  const info = db
    .prepare(`INSERT INTO recipes (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`)
    .run(Object.fromEntries(cols.map((c) => [c, payload[c]])));
  res.status(201).json(db.prepare('SELECT * FROM recipes WHERE id = ?').get(info.lastInsertRowid));
});

// 批量重排：body { ids: [3,1,5] }，按数组顺序写入 sort_order
router.post('/reorder', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isFinite) : [];
  if (!ids.length) return res.status(400).json({ error: 'ids 不能为空' });
  const stmt = db.prepare('UPDATE recipes SET sort_order = ? WHERE id = ?');
  db.transaction(() => ids.forEach((id, i) => stmt.run(i + 1, id)))();
  res.json({ ok: true, order: ids });
});

router.patch('/:id', (req, res) => {
  const payload = serialize(req.body);
  const cols = FIELDS.filter((f) => payload[f] !== undefined);
  if (!cols.length) return res.status(400).json({ error: '没有要改的字段' });
  db.prepare(`UPDATE recipes SET ${cols.map((c) => `${c} = @${c}`).join(', ')} WHERE id = @id`).run({
    ...Object.fromEntries(cols.map((c) => [c, payload[c]])),
    id: Number(req.params.id),
  });
  res.json(db.prepare('SELECT * FROM recipes WHERE id = ?').get(Number(req.params.id)));
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM recipes WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

module.exports = router;
