const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });

const db = new Database(path.join(DATA_DIR, 'brewnote.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS beans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  roaster TEXT,
  origin TEXT,
  process TEXT,
  roast_level TEXT,
  roast_date TEXT,
  weight_g REAL,
  notes TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  bean_id INTEGER REFERENCES beans(id) ON DELETE SET NULL,
  grind_setting TEXT,
  water_temp REAL,
  dose_g REAL,
  water_g REAL,
  bloom_g REAL,
  bloom_s INTEGER,
  target_seconds INTEGER,
  pour_steps TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS brews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bean_id INTEGER REFERENCES beans(id) ON DELETE SET NULL,
  recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
  brewed_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  grind_setting TEXT,
  water_temp REAL,
  dose_g REAL,
  water_g REAL,
  bloom_g REAL,
  bloom_s INTEGER,
  actual_steps TEXT,
  withdraw_seconds INTEGER,
  acidity INTEGER,
  sweetness INTEGER,
  bitterness INTEGER,
  astringency INTEGER,
  aftertaste INTEGER,
  anchor_note TEXT,
  overall_note TEXT,
  next_change TEXT,
  photo_path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_brews_time ON brews(brewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_brews_bean ON brews(bean_id);
`);

// 轻量迁移：老库补齐新增列，避免重建表丢数据
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('recipes', 'photo_path', 'TEXT');
ensureColumn('recipes', 'sort_order', 'INTEGER');
// 配方库里混着两类东西：真正能照着冲的配方（recipe）和查看用的工具卡（tool，如风味查找、闻香训练）
ensureColumn('recipes', 'category', "TEXT NOT NULL DEFAULT 'recipe'");
// 首次迁移：按原来的 id DESC 顺序填上排序值，保证上线后顺序不变
db.exec(`UPDATE recipes SET sort_order = (SELECT COUNT(*) FROM recipes r2 WHERE r2.id >= recipes.id)
         WHERE sort_order IS NULL`);

ensureColumn('beans', 'photo_path', 'TEXT');
// 一杯可挂多张粉床照，存 JSON 数组字符串；photo_path 保留作首图兼容
ensureColumn('brews', 'photos', 'TEXT');

module.exports = { db, DATA_DIR };
