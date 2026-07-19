import Database from "better-sqlite3";
import path from 'path';

// 루트 경로에 data.db 파일을 생성/연결한다.
const dbPath = path.join(process.cwd(), 'data.db');

const db = new Database(dbPath, { timeout: 15000 });

try {
  db.pragma('foreign_keys = ON');

  // WAL(Write-Ahead Logging) 모드 활성화 (성능 향상 및 동시성 문제 방지)
  db.pragma('journal_mode = WAL');

  // 기존 DB도 새 메타데이터를 보존할 수 있도록 안전하게 한 번만 확장합니다.
  const columns = db.pragma('table_info(items)') as Array<{ name: string }>;
  if (columns.length && !columns.some((column) => column.name === 'mime_type')) {
    db.exec('ALTER TABLE items ADD COLUMN mime_type TEXT');
  }
  if (columns.length && !columns.some((column) => column.name === 'subcategory')) {
    db.exec('ALTER TABLE items ADD COLUMN subcategory TEXT');
  }
  if (columns.length && !columns.some((column) => column.name === 'file_status')) {
    db.exec("ALTER TABLE items ADD COLUMN file_status TEXT NOT NULL DEFAULT 'available'");
  }
  if (columns.length && !columns.some((column) => column.name === 'file_checked_at')) {
    db.exec('ALTER TABLE items ADD COLUMN file_checked_at DATETIME');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('link', 'note')),
      url TEXT,
      title TEXT NOT NULL,
      content TEXT,
      domain TEXT,
      status TEXT NOT NULL DEFAULT 'inbox' CHECK(status IN ('inbox', 'later', 'done', 'archive')),
      category TEXT,
      file_id TEXT,
      mime_type TEXT,
      subcategory TEXT,
      file_status TEXT NOT NULL DEFAULT 'available' CHECK(file_status IN ('available', 'missing')),
      file_checked_at DATETIME,
      classification_source TEXT NOT NULL DEFAULT 'default' CHECK(classification_source IN ('default', 'rule', 'manual')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_viewed_at DATETIME
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
      title, 
      content, 
      url, 
      domain, 
      content='items', 
      content_rowid='id'
    );

    CREATE TRIGGER IF NOT EXISTS items_ai AFTER INSERT ON items BEGIN
      INSERT INTO items_fts(rowid, title, content, url, domain)
      VALUES (new.id, new.title, new.content, new.url, new.domain);
    END;

    CREATE TRIGGER IF NOT EXISTS items_au AFTER UPDATE ON items BEGIN
      DELETE FROM items_fts WHERE rowid = old.id;
      INSERT INTO items_fts(rowid, title, content, url, domain)
      VALUES (new.id, new.title, new.content, new.url, new.domain);
    END;

    CREATE TRIGGER IF NOT EXISTS items_ad BEFORE DELETE ON items BEGIN
      DELETE FROM items_fts WHERE rowid = old.id;
    END;

    CREATE TABLE IF NOT EXISTS rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      domain_pattern TEXT NOT NULL,
      target_category TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classification_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK(kind IN ('domain', 'mime', 'filename')),
      pattern TEXT NOT NULL,
      category TEXT NOT NULL,
      subcategory TEXT,
      priority INTEGER NOT NULL DEFAULT 100,
      created_by TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS classification_rules_kind_priority
    ON classification_rules(kind, priority DESC);
    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      created_by TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      auto_apply INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS item_tags (
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (item_id, tag_id)
    );
    CREATE INDEX IF NOT EXISTS item_tags_tag_id ON item_tags(tag_id);
  `);
  const tagColumns = db.pragma('table_info(tags)') as Array<{ name: string }>;
  if (!tagColumns.some((column) => column.name === 'auto_apply')) {
    db.exec('ALTER TABLE tags ADD COLUMN auto_apply INTEGER NOT NULL DEFAULT 1');
  }
  const ruleColumns = db.pragma('table_info(classification_rules)') as Array<{ name: string }>;
  if (!ruleColumns.some((column) => column.name === 'enabled')) {
    db.exec('ALTER TABLE classification_rules ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1');
  }
  if (columns.length && !columns.some((column) => column.name === 'classification_source')) {
    db.exec("ALTER TABLE items ADD COLUMN classification_source TEXT NOT NULL DEFAULT 'default'");
  }
} catch (error: any) {
  if (error.code !== 'SQLITE_BUSY' && error.code !== 'SQLITE_LOCKED') {
    throw error;
  }
  console.warn('DB is busy during setup, skipping migration in this worker.');
}

export default db;
