import { NextResponse } from 'next/server';
import { getAuthorizedSession } from '@/lib/auth';

export async function POST(request: Request) {
  if (!(await getAuthorizedSession())) {
    return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  }
  const body = await request.json();
  const kind = body.kind;
  const pattern = typeof body.pattern === 'string' ? body.pattern.normalize('NFC').toLowerCase().trim() : '';
  const sample = typeof body.sample === 'string' ? body.sample.normalize('NFC').toLowerCase().trim() : '';
  if (!['filename', 'domain', 'mime'].includes(kind) || !pattern || !sample) {
    return NextResponse.json({ success: false, error: '조건과 테스트 값을 입력해 주세요.' }, { status: 400 });
  }
  const matched = kind === 'domain'
    ? sample.replace(/^www\./, '') === pattern.replace(/^\*\./, '') || sample.endsWith(`.${pattern.replace(/^\*\./, '')}`)
    : kind === 'mime' ? sample.startsWith(pattern) : sample.includes(pattern);
  return NextResponse.json({
    success: true,
    matched,
    result: matched ? { category: body.category, subcategory: body.subcategory || null } : null,
  });
}
