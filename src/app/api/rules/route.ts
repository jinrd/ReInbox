import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getAuthorizedSession } from '@/lib/auth';

const RULE_KINDS = new Set(['domain', 'mime', 'filename']);

export async function GET() {
  if (!(await getAuthorizedSession())) {
    return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  }
  const rules = db.prepare(
    'SELECT * FROM classification_rules ORDER BY priority DESC, created_at DESC',
  ).all();
  return NextResponse.json({ success: true, rules });
}

export async function POST(request: Request) {
  const auth = await getAuthorizedSession();
  if (!auth) return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });

  const body = await request.json();
  const kind = typeof body.kind === 'string' ? body.kind : '';
  const pattern = typeof body.pattern === 'string' ? body.pattern.normalize('NFC').trim().toLowerCase() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const subcategory = typeof body.subcategory === 'string' ? body.subcategory.trim() : '';
  if (!RULE_KINDS.has(kind) || !pattern || !category || pattern.length > 200) {
    return NextResponse.json({ success: false, error: '규칙 입력값이 올바르지 않습니다.' }, { status: 400 });
  }

  const existing = db.prepare(
    'SELECT id, category, subcategory FROM classification_rules WHERE kind = ? AND pattern = ? COLLATE NOCASE',
  ).get(kind, pattern) as { id: number; category: string; subcategory: string | null } | undefined;
  if (existing) {
    const same = existing.category === category && (existing.subcategory || '') === subcategory;
    return NextResponse.json({
      success: false,
      error: same ? '동일한 규칙이 이미 있습니다.' : `같은 조건이 이미 ${existing.category}${existing.subcategory ? ` / ${existing.subcategory}` : ''} 분류에 사용 중입니다.`,
      existingId: existing.id,
    }, { status: 409 });
  }

  const info = db.prepare(`
    INSERT INTO classification_rules (kind, pattern, category, subcategory, priority, created_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(kind, pattern, category.slice(0, 50), subcategory.slice(0, 50) || null, Number(body.priority) || 100, auth.email);
  return NextResponse.json({ success: true, id: info.lastInsertRowid });
}
