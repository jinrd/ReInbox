// src/app/api/items/route.ts
import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getAuthorizedSession } from '@/lib/auth';
import { assertManagedFile } from '@/lib/drive';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { classifyItem, classifySubcategory, hasCustomClassificationMatch } from '@/lib/classify';
import { applyAutomaticTagsToItem } from '@/lib/tags';

const ITEM_TYPES = new Set(['link', 'note']);
const ITEM_STATUSES = new Set(['inbox', 'later', 'done', 'archive']);

function isPrivateIp(address: string) {
  if (address === '::1' || /^(fc|fd|fe80:)/i.test(address)) return true;
  const octets = address.split('.').map(Number);
  if (octets.length !== 4) return false;
  return octets[0] === 0 || octets[0] === 10 || octets[0] === 127 ||
    (octets[0] === 169 && octets[1] === 254) ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168);
}

async function assertSafeUrl(value: string) {
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Unsupported URL');
  }
  if (parsed.hostname === 'localhost') throw new Error('Private URL');
  const addresses = isIP(parsed.hostname)
    ? [{ address: parsed.hostname }]
    : await lookup(parsed.hostname, { all: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateIp(address))) throw new Error('Private URL');
  return parsed;
}

// POST: 새로운 링크나 메모를 저장하는 API
// src/app/api/items/route.ts 의 POST 함수 전체 교체
export async function POST(request: Request) {
  try {
    const auth = await getAuthorizedSession();
    if (!auth) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const body = await request.json();
    // 💡 변경점 1: file_id 를 추가로 받아오고, category를 변경 가능하도록 let으로 변경합니다.
    const { type, url, content, file_id, mime_type } = body;
    let { title } = body;
    let domain = '';

    if (!ITEM_TYPES.has(type)) {
      return NextResponse.json({ success: false, error: '올바르지 않은 아이템 종류입니다.' }, { status: 400 });
    }
    if (file_id !== null && file_id !== undefined && typeof file_id !== 'string') {
      return NextResponse.json({ success: false, error: '올바르지 않은 파일 ID입니다.' }, { status: 400 });
    }
    if (mime_type !== null && mime_type !== undefined && typeof mime_type !== 'string') {
      return NextResponse.json({ success: false, error: '올바르지 않은 MIME type입니다.' }, { status: 400 });
    }
    if (body.subcategory !== null && body.subcategory !== undefined && typeof body.subcategory !== 'string') {
      return NextResponse.json({ success: false, error: '올바르지 않은 소분류입니다.' }, { status: 400 });
    }
    if (type === 'link' && (typeof url !== 'string' || !url)) {
      return NextResponse.json({ success: false, error: '링크 URL이 필요합니다.' }, { status: 400 });
    }
    if (file_id) {
      try {
        await assertManagedFile(file_id);
      } catch {
        return NextResponse.json({ success: false, error: '관리 폴더에 없는 파일입니다.' }, { status: 400 });
      }
    }

    const user_id = auth.email;

    if (type === 'link' && url) {
      try {
        const urlObj = await assertSafeUrl(url);
        domain = urlObj.hostname;

        if (!title) {
          const res = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Reindex/1.0)' },
            signal: AbortSignal.timeout(5_000),
            redirect: 'error',
          });
          if (!res.ok) throw new Error(`Title fetch failed: ${res.status}`);
          const contentLength = Number(res.headers.get('content-length') ?? 0);
          if (contentLength > 1_000_000) throw new Error('Response is too large');
          const html = (await res.text()).slice(0, 1_000_000);
          const titleMatch = html.match(/<title>(.*?)<\/title>/i);
          title = titleMatch && titleMatch[1] ? titleMatch[1] : url; 
        }
      } catch {
        if (!title) title = url;
      }
    }

    if (!title && type === 'note') title = '제목 없는 메모';

    const category = classifyItem({ category: body.category, mimeType: mime_type, domain, title });
    const subcategory = classifySubcategory({ category, title, subcategory: body.subcategory, mimeType: mime_type, domain });
    const classificationSource = body.category
      ? 'manual'
      : hasCustomClassificationMatch({ title, mimeType: mime_type, domain }) ? 'rule' : 'default';

    // 💡 변경점 2: file_id 를 DB에 함께 저장하도록 쿼리를 수정했습니다.
    const stmt = db.prepare(`
      INSERT INTO items (user_id, type, url, title, content, domain, category, subcategory, file_id, mime_type, classification_source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const info = stmt.run(user_id, type, url || null, title, content || null, domain || null, category, subcategory, file_id || null, mime_type || null, classificationSource);

    // 새 태그를 임의로 만들지 않고, 자동 적용이 켜진 기존 태그만 파일명과 비교합니다.
    if (file_id && typeof title === 'string') {
      applyAutomaticTagsToItem(info.lastInsertRowid, title);
    }

    return NextResponse.json({ success: true, id: info.lastInsertRowid });
  } catch (error) {
    console.error('아이템 저장 에러:', error);
    return NextResponse.json({ success: false, error: '저장에 실패했습니다.' }, { status: 500 });
  }
}


// GET: 저장된 아이템 목록을 불러오고, 검색(FTS5)하는 API
export async function GET(request: Request) {
  try {
    if (!(await getAuthorizedSession())) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q'); // 검색어 파라미터 (?q=애플)
    const status = searchParams.get('status') || 'inbox'; // 기본 상태는 inbox
    const category = searchParams.get('category');
    const subcategory = searchParams.get('subcategory');
    const kind = searchParams.get('kind');
    const tagIds = searchParams.getAll('tag').map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
    if (!ITEM_STATUSES.has(status)) {
      return NextResponse.json({ success: false, error: '올바르지 않은 상태입니다.' }, { status: 400 });
    }

    if (kind && !['file', 'link', 'note'].includes(kind)) {
      return NextResponse.json({ success: false, error: '올바르지 않은 유형입니다.' }, { status: 400 });
    }

    const conditions = ['items.status = ?'];
    const values: unknown[] = [status];
    let from = 'items';
    if (query?.trim()) {
      from = 'items_fts JOIN items ON items_fts.rowid = items.id';
      conditions.unshift('items_fts MATCH ?');
      const safeQuery = query.trim().replace(/"/g, '""');
      values.unshift(`"${safeQuery}"*`);
    }
    if (category) { conditions.push('items.category = ?'); values.push(category); }
    if (subcategory) { conditions.push('items.subcategory = ?'); values.push(subcategory); }
    if (kind === 'file') conditions.push('items.file_id IS NOT NULL');
    if (kind === 'link') conditions.push('items.url IS NOT NULL');
    if (kind === 'note') conditions.push('items.type = \'note\' AND items.file_id IS NULL');
    for (const tagId of tagIds) {
      conditions.push('EXISTS (SELECT 1 FROM item_tags WHERE item_tags.item_id = items.id AND item_tags.tag_id = ?)');
      values.push(tagId);
    }

    const rawItems = db.prepare(`SELECT items.* FROM ${from} WHERE ${conditions.join(' AND ')} ORDER BY items.created_at DESC`).all(...values) as Array<Record<string, unknown> & { id: number }>;
    const itemIds = rawItems.map((item) => item.id);
    const tagRows = itemIds.length ? db.prepare(`
      SELECT item_tags.item_id, tags.id, tags.name FROM item_tags
      JOIN tags ON tags.id = item_tags.tag_id
      WHERE item_tags.item_id IN (${itemIds.map(() => '?').join(',')}) ORDER BY tags.name COLLATE NOCASE
    `).all(...itemIds) as Array<{ item_id: number; id: number; name: string }> : [];
    const items = rawItems.map((item) => ({ ...item, tags: tagRows.filter((tag) => tag.item_id === item.id).map(({ id, name }) => ({ id, name })) }));
    const categories = db.prepare('SELECT category AS value, COUNT(*) AS count FROM items WHERE status = ? AND category IS NOT NULL GROUP BY category ORDER BY count DESC').all(status);
    const subcategories = db.prepare('SELECT category, subcategory AS value, COUNT(*) AS count FROM items WHERE status = ? AND subcategory IS NOT NULL GROUP BY category, subcategory ORDER BY count DESC').all(status);
    const kinds = db.prepare(`SELECT
      SUM(CASE WHEN file_id IS NOT NULL THEN 1 ELSE 0 END) AS file,
      SUM(CASE WHEN url IS NOT NULL THEN 1 ELSE 0 END) AS link,
      SUM(CASE WHEN type = 'note' AND file_id IS NULL THEN 1 ELSE 0 END) AS note
      FROM items WHERE status = ?`).get(status);
    const tags = db.prepare(`SELECT tags.id, tags.name, COUNT(item_tags.item_id) AS count
      FROM tags JOIN item_tags ON item_tags.tag_id = tags.id
      JOIN items ON items.id = item_tags.item_id WHERE items.status = ?
      GROUP BY tags.id ORDER BY tags.name COLLATE NOCASE`).all(status);

    return NextResponse.json({ success: true, items, facets: { categories, subcategories, kinds, tags } });
  } catch (error) {
    console.error('아이템 불러오기 에러:', error);
    return NextResponse.json({ success: false, error: '불러오기에 실패했습니다.' }, { status: 500 });
  }
}
