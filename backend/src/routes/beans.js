const express = require('express');
const { db } = require('../db');

const router = express.Router();

const FIELDS = ['name', 'roaster', 'origin', 'process', 'roast_level', 'roast_date', 'weight_g', 'notes', 'archived'];

router.get('/', (req, res) => {
  const rows = db
    .prepare(
      `SELECT b.*,
              (SELECT COUNT(*) FROM brews WHERE bean_id = b.id) AS brew_count,
              (SELECT MAX(brewed_at) FROM brews WHERE bean_id = b.id) AS last_brew
       FROM beans b
       ORDER BY b.archived ASC, b.id DESC`
    )
    .all();
  res.json(rows);
});

router.post('/', (req, res) => {
  if (!req.body?.name) return res.status(400).json({ error: '豆子名必填' });
  const cols = FIELDS.filter((f) => req.body[f] !== undefined);
  const sql = `INSERT INTO beans (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`;
  const info = db.prepare(sql).run(Object.fromEntries(cols.map((c) => [c, req.body[c]])));
  res.status(201).json(db.prepare('SELECT * FROM beans WHERE id = ?').get(info.lastInsertRowid));
});

router.patch('/:id', (req, res) => {
  const cols = FIELDS.filter((f) => req.body[f] !== undefined);
  if (!cols.length) return res.status(400).json({ error: '没有要改的字段' });
  db.prepare(`UPDATE beans SET ${cols.map((c) => `${c} = @${c}`).join(', ')} WHERE id = @id`).run({
    ...Object.fromEntries(cols.map((c) => [c, req.body[c]])),
    id: Number(req.params.id),
  });
  res.json(db.prepare('SELECT * FROM beans WHERE id = ?').get(Number(req.params.id)));
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM beans WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

module.exports = router;
