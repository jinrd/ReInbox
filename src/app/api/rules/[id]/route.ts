import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getAuthorizedSession } from '@/lib/auth';

function parseId(value: string) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAuthorizedSession())) {
    return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  }
  const id = parseId((await params).id);
  const body = await request.json();
  if (!id || typeof body.pattern !== 'string' || typeof body.category !== 'string') {
    return NextResponse.json({ success: false, error: '규칙 입력값이 올바르지 않습니다.' }, { status: 400 });
  }
  const pattern = body.pattern.normalize('NFC').trim().toLowerCase().slice(0, 200);
  const current = db.prepare('SELECT kind FROM classification_rules WHERE id = ?').get(id) as { kind: string } | undefined;
  if (!current) return NextResponse.json({ success: false, error: '규칙을 찾을 수 없습니다.' }, { status: 404 });
  const conflict = db.prepare(
    'SELECT id FROM classification_rules WHERE kind = ? AND pattern = ? COLLATE NOCASE AND id != ?',
  ).get(current.kind, pattern, id);
  if (conflict) return NextResponse.json({ success: false, error: '같은 조건의 규칙이 이미 있습니다.' }, { status: 409 });
  const info = db.prepare(`
    UPDATE classification_rules
    SET pattern = ?, category = ?, subcategory = ?, priority = ?, enabled = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(pattern, body.category.trim().slice(0, 50),
    typeof body.subcategory === 'string' ? body.subcategory.trim().slice(0, 50) || null : null,
    Number(body.priority) || 100, body.enabled === false ? 0 : 1, id);
  return info.changes
    ? NextResponse.json({ success: true })
    : NextResponse.json({ success: false, error: '규칙을 찾을 수 없습니다.' }, { status: 404 });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAuthorizedSession())) {
    return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  }
  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ success: false, error: '올바르지 않은 ID입니다.' }, { status: 400 });
  const info = db.prepare('DELETE FROM classification_rules WHERE id = ?').run(id);
  return info.changes
    ? NextResponse.json({ success: true })
    : NextResponse.json({ success: false, error: '규칙을 찾을 수 없습니다.' }, { status: 404 });
}
