import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getAuthorizedSession } from '@/lib/auth';
import { applyTagToExistingItems } from '@/lib/tags';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAuthorizedSession())) return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  const id = Number((await params).id);
  const body = await request.json();
  const name = typeof body.name === 'string' ? body.name.normalize('NFC').trim().replace(/^#/, '').slice(0, 40) : '';
  if (!Number.isSafeInteger(id) || id < 1 || !name) return NextResponse.json({ success: false, error: '올바르지 않은 입력입니다.' }, { status: 400 });
  try {
    const info = db.prepare('UPDATE tags SET name = ?, auto_apply = ? WHERE id = ?').run(name, body.auto_apply === false ? 0 : 1, id);
    if (info.changes && body.auto_apply !== false) applyTagToExistingItems(id, name);
    return info.changes ? NextResponse.json({ success: true }) : NextResponse.json({ success: false, error: '태그를 찾을 수 없습니다.' }, { status: 404 });
  } catch {
    return NextResponse.json({ success: false, error: '같은 이름의 태그가 이미 있습니다.' }, { status: 409 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAuthorizedSession())) return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ success: false, error: '올바르지 않은 ID입니다.' }, { status: 400 });
  const info = db.prepare('DELETE FROM tags WHERE id = ?').run(id);
  return info.changes ? NextResponse.json({ success: true }) : NextResponse.json({ success: false, error: '태그를 찾을 수 없습니다.' }, { status: 404 });
}
