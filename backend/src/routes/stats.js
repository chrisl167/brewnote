const express = require('express');
const { db } = require('../db');

const router = express.Router();

// 趋势：最近 N 杯的核心指标
router.get('/trend', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 30, 200);
  const rows = db
    .prepare(
      `SELECT w.id, w.brewed_at, w.withdraw_seconds, w.acidity, w.sweetness, w.bitterness,
              w.astringency, w.aftertaste, w.grind_setting, w.water_temp, w.dose_g, w.water_g,
              b.name AS bean_name
       FROM brews w LEFT JOIN beans b ON b.id = w.bean_id
       ORDER BY w.brewed_at DESC, w.id DESC LIMIT ?`
    )
    .all(limit)
    .reverse();
  res.json(rows);
});

// 概览：总杯数、平均分、当前均值
router.get('/summary', (req, res) => {
  const total = db.prepare('SELECT COUNT(*) AS n FROM brews').get().n;
  const last10 = db
    .prepare(
      `SELECT AVG(acidity) a, AVG(sweetness) s, AVG(bitterness) b, AVG(astringency) t,
              AVG(withdraw_seconds) w
       FROM (SELECT * FROM brews ORDER BY brewed_at DESC, id DESC LIMIT 10)`
    )
    .get();
  const beans = db.prepare('SELECT COUNT(*) AS n FROM beans WHERE archived = 0').get().n;
  res.json({ total_brews: total, active_beans: beans, last10 });
});

// 按豆子分组，看同一支豆是往好还是往坏走
router.get('/by-bean', (req, res) => {
  const rows = db
    .prepare(
      `SELECT b.id, b.name,
              COUNT(w.id) AS brews,
              AVG(w.acidity) AS acidity, AVG(w.sweetness) AS sweetness,
              AVG(w.astringency) AS astringency, AVG(w.withdraw_seconds) AS withdraw_seconds
       FROM beans b LEFT JOIN brews w ON w.bean_id = b.id
       GROUP BY b.id HAVING brews > 0
       ORDER BY brews DESC`
    )
    .all();
  res.json(rows);
});

module.exports = router;
