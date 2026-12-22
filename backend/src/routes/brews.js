const express = require('express');
const { db } = require('../db');

const router = express.Router();

const FIELDS = [
  'bean_id', 'recipe_id', 'brewed_at', 'grind_setting', 'water_temp', 'dose_g', 'water_g',
  'bloom_g', 'bloom_s', 'actual_steps', 'withdraw_seconds', 'acidity', 'sweetness',
  'bitterness', 'astringency', 'aftertaste', 'anchor_note', 'overall_note', 'next_change', 'photo_path',
  'photos',
];

function serialize(body) {
  const out = { ...body };
  if (out.actual_steps && typeof out.actual_steps !== 'string') out.actual_steps = JSON.stringify(out.actual_steps);
  return out;
}

const SELECT = `
  SELECT w.*, b.name AS bean_name, r.name AS recipe_name
  FROM brews w
  LEFT JOIN beans b ON b.id = w.bean_id
  LEFT JOIN recipes r ON r.id = w.recipe_id
`;

router.get('/', (req, res) => {
  const { bean_id, limit } = req.query;
  const where = bean_id ? 'WHERE w.bean_id = @bean_id' : '';
  const rows = db
    .prepare(`${SELECT} ${where} ORDER BY w.brewed_at DESC, w.id DESC LIMIT @limit`)
    .all({ bean_id: bean_id ? Number(bean_id) : null, limit: Number(limit) || 200 });
  res.json(rows);
});

router.get('/:id', (req, res) => {
  const row = db.prepare(`${SELECT} WHERE w.id = ?`).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: '找不到这一杯' });
  res.json(row);
});

router.post('/', (req, res) => {
  const payload = serialize(req.body || {});
  const cols = FIELDS.filter((f) => payload[f] !== undefined);
  if (!cols.length) return res.status(400).json({ error: '没有内容' });
  const info = db
    .prepare(`INSERT INTO brews (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`)
    .run(Object.fromEntries(cols.map((c) => [c, payload[c]])));
  res.status(201).json(db.prepare(`${SELECT} WHERE w.id = ?`).get(info.lastInsertRowid));
});

router.patch('/:id', (req, res) => {
  const payload = serialize(req.body || {});
  const cols = FIELDS.filter((f) => payload[f] !== undefined);
  if (!cols.length) return res.status(400).json({ error: '没有要改的字段' });
  db.prepare(`UPDATE brews SET ${cols.map((c) => `${c} = @${c}`).join(', ')} WHERE id = @id`).run({
    ...Object.fromEntries(cols.map((c) => [c, payload[c]])),
    id: Number(req.params.id),
  });
  res.json(db.prepare(`${SELECT} WHERE w.id = ?`).get(Number(req.params.id)));
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM brews WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

module.exports = router;
