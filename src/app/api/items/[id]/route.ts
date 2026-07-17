// src/app/api/items/[id]/route.ts
import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { deleteManagedFile, isDriveNotFound } from '@/lib/drive';
import { getAuthorizedSession } from '@/lib/auth';

const ITEM_STATUSES = new Set(['inbox', 'later', 'done', 'archive']);

function parseId(value: string) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// PATCH: 아이템의 상태(inbox -> later -> archive 등)나 카테고리를 변경합니다.
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await getAuthorizedSession())) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }
    const id = parseId((await params).id);
    if (!id) return NextResponse.json({ success: false, error: '올바르지 않은 ID입니다.' }, { status: 400 });
    const body = await request.json();
    const { status, category, subcategory, tag_ids } = body;

    // 업데이트할 항목들을 동적으로 구성합니다.
    const updates: string[] = [];
    const values: Array<string | number | null> = [];

    if (status) {
      if (!ITEM_STATUSES.has(status)) {
        return NextResponse.json({ success: false, error: '올바르지 않은 상태입니다.' }, { status: 400 });
      }
      updates.push('status = ?');
      values.push(status as string);
    }
    if (category !== undefined) { // 카테고리는 비워둘 수도 있으므로 undefined 체크
      if (typeof category !== 'string' || !category.trim()) {
        return NextResponse.json({ success: false, error: '올바르지 않은 대분류입니다.' }, { status: 400 });
      }
      updates.push('category = ?');
      values.push(category.trim().slice(0, 50));
      updates.push("classification_source = 'manual'");
    }
    if (subcategory !== undefined) {
      if (subcategory !== null && typeof subcategory !== 'string') {
        return NextResponse.json({ success: false, error: '올바르지 않은 소분류입니다.' }, { status: 400 });
      }
      updates.push('subcategory = ?');
      values.push(subcategory || null);
    }

    if (tag_ids !== undefined && (!Array.isArray(tag_ids) || tag_ids.some((value) => !Number.isSafeInteger(value) || value < 1))) {
      return NextResponse.json({ success: false, error: '올바르지 않은 태그 목록입니다.' }, { status: 400 });
    }

    if (updates.length === 0 && tag_ids === undefined) {
      return NextResponse.json({ success: false, error: '변경할 내용이 없습니다.' }, { status: 400 });
    }

    const updateItem = db.transaction(() => {
      let changes = 1;
      if (updates.length) {
        updates.push('updated_at = CURRENT_TIMESTAMP');
        values.push(id);
        changes = db.prepare(`UPDATE items SET ${updates.join(', ')} WHERE id = ?`).run(...values).changes;
      }
      if (tag_ids !== undefined) {
        db.prepare('DELETE FROM item_tags WHERE item_id = ?').run(id);
        const insert = db.prepare('INSERT INTO item_tags (item_id, tag_id) VALUES (?, ?)');
        for (const tagId of [...new Set(tag_ids as number[])]) insert.run(id, tagId);
      }
      return changes;
    });
    const changes = updateItem();

    if (changes === 0) {
      return NextResponse.json({ success: false, error: '아이템을 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('아이템 수정 에러:', error);
    return NextResponse.json({ success: false, error: '수정에 실패했습니다.' }, { status: 500 });
  }
}

// DELETE: 아이템을 완전히 삭제합니다. (휴지통 기능 대신 영구 삭제)
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await getAuthorizedSession())) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }
    const id = parseId((await params).id);
    if (!id) return NextResponse.json({ success: false, error: '올바르지 않은 ID입니다.' }, { status: 400 });

    const item = db.prepare('SELECT file_id FROM items WHERE id = ?').get(id) as { file_id: string | null } | undefined;
    if (!item) {
      return NextResponse.json({ success: false, error: '삭제할 아이템을 찾을 수 없습니다.' }, { status: 404 });
    }

    // A의 Drive에 저장된 첨부파일도 함께 삭제합니다. Drive 삭제가 실패하면
    // DB 행을 남겨 재시도할 수 있도록 합니다.
    if (item.file_id) {
      try {
        await deleteManagedFile(item.file_id);
      } catch (error) {
        // Drive에서 이미 삭제된 파일이면 DB 항목 정리는 계속 진행합니다.
        if (!isDriveNotFound(error)) throw error;
      }
    }

    const info = db.prepare('DELETE FROM items WHERE id = ?').run(id);

    if (info.changes === 0) {
      return NextResponse.json({ success: false, error: '삭제할 아이템을 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('아이템 삭제 에러:', error);
    return NextResponse.json({ success: false, error: '삭제에 실패했습니다.' }, { status: 500 });
  }
}
