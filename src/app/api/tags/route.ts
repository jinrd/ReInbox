import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getAuthorizedSession } from '@/lib/auth';
import { applyTagToExistingItems } from '@/lib/tags';

export async function GET() {
  if (!(await getAuthorizedSession())) {
    return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  }
  const tags = db.prepare(`
    SELECT tags.*, COUNT(item_tags.item_id) AS item_count
    FROM tags LEFT JOIN item_tags ON item_tags.tag_id = tags.id
    GROUP BY tags.id ORDER BY tags.name COLLATE NOCASE
  `).all();
  return NextResponse.json({ success: true, tags });
}

export async function POST(request: Request) {
  const auth = await getAuthorizedSession();
  if (!auth) return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  const body = await request.json();
  const name = typeof body.name === 'string' ? body.name.normalize('NFC').trim().replace(/^#/, '').slice(0, 40) : '';
  if (!name) return NextResponse.json({ success: false, error: '태그 이름을 입력해 주세요.' }, { status: 400 });
  try {
    const info = db.prepare('INSERT INTO tags (name, created_by) VALUES (?, ?)').run(name, auth.email);
    applyTagToExistingItems(info.lastInsertRowid, name);
    return NextResponse.json({ success: true, tag: { id: Number(info.lastInsertRowid), name, item_count: 0, auto_apply: 1 } });
  } catch {
    return NextResponse.json({ success: false, error: '같은 이름의 태그가 이미 있습니다.' }, { status: 409 });
  }
}
