/* eslint-disable @typescript-eslint/no-require-imports */
// scripts/initDb.js
const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, '..', 'data.db');
const db = new Database(dbPath);

console.log('데이터베이스 초기화를 시작합니다...');

// 테이블 생성 쿼리 (전문 검색을 위한 FTS5 가상 테이블 포함)
db.exec(`
  -- 일반 아이템 저장 테이블
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL, -- 나중에 A와 B를 구분하기 위한 구글 이메일
    type TEXT NOT NULL CHECK(type IN ('link', 'note')),
    url TEXT,
    title TEXT NOT NULL,
    content TEXT,
    domain TEXT,
    status TEXT NOT NULL DEFAULT 'inbox' CHECK(status IN ('inbox', 'later', 'done', 'archive')),
    category TEXT,
    file_id TEXT, -- 나중에 구글 드라이브 파일 ID를 저장
    mime_type TEXT,
    subcategory TEXT,
    file_status TEXT NOT NULL DEFAULT 'available' CHECK(file_status IN ('available', 'missing')),
    file_checked_at DATETIME,
    classification_source TEXT NOT NULL DEFAULT 'default' CHECK(classification_source IN ('default', 'rule', 'manual')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_viewed_at DATETIME
  );

  -- 전문 검색(Full-Text Search)을 위한 가상 테이블
  CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
    title, 
    content, 
    url, 
    domain, 
    content='items', 
    content_rowid='id'
  );

  -- 트리거: items 테이블에 데이터가 추가될 때 FTS 테이블에도 자동 반영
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

  -- 규칙 테이블 (도메인 기반 자동 분류용)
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
    ,enabled INTEGER NOT NULL DEFAULT 1
  );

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
`);

console.log('데이터베이스 초기화 완료! (data.db 파일 생성됨)');
