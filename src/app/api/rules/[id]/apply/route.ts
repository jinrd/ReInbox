import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getAuthorizedSession } from '@/lib/auth';

interface Rule { kind: string; pattern: string; category: string; subcategory: string | null }
interface Item { id: number; title: string; domain: string | null; mime_type: string | null }

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAuthorizedSession())) {
    return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  }
  const id = Number((await params).id);
  const rule = db.prepare('SELECT kind, pattern, category, subcategory FROM classification_rules WHERE id = ? AND enabled = 1').get(id) as Rule | undefined;
  if (!rule) return NextResponse.json({ success: false, error: '활성 규칙을 찾을 수 없습니다.' }, { status: 404 });
  const pattern = rule.pattern.normalize('NFC').toLowerCase();
  const items = db.prepare(
    "SELECT id, title, domain, mime_type FROM items WHERE classification_source != 'manual'",
  ).all() as Item[];
  const matched = items.filter((item) => {
    if (rule.kind === 'filename') return item.title.normalize('NFC').toLowerCase().includes(pattern);
    if (rule.kind === 'mime') return item.mime_type?.toLowerCase().startsWith(pattern);
    const domain = item.domain?.toLowerCase().replace(/^www\./, '');
    const target = pattern.replace(/^\*\./, '');
    return domain === target || domain?.endsWith(`.${target}`);
  });
  const apply = db.transaction(() => {
    const update = db.prepare("UPDATE items SET category = ?, subcategory = ?, classification_source = 'rule', updated_at = CURRENT_TIMESTAMP WHERE id = ?");
    for (const item of matched) update.run(rule.category, rule.subcategory, item.id);
  });
  apply();
  return NextResponse.json({ success: true, updated: matched.length });
}
