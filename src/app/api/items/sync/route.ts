import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { getAuthorizedSession } from '@/lib/auth';
import { assertManagedFile, isDriveNotFound } from '@/lib/drive';

interface FileItem {
  id: number;
  file_id: string;
}

async function synchronizeDrive() {
  const items = db.prepare(
    'SELECT id, file_id FROM items WHERE file_id IS NOT NULL',
  ).all() as FileItem[];
  const markAvailable = db.prepare(
    "UPDATE items SET file_status = 'available', file_checked_at = CURRENT_TIMESTAMP WHERE id = ?",
  );
  const missingIds: number[] = [];

  for (const item of items) {
    try {
      await assertManagedFile(item.file_id);
      markAvailable.run(item.id);
    } catch (error) {
      if (!isDriveNotFound(error)) throw error;
      missingIds.push(item.id);
    }
  }

  const removeMissing = db.transaction((ids: number[]) => {
    const remove = db.prepare('DELETE FROM items WHERE id = ?');
    for (const id of ids) remove.run(id);
  });
  removeMissing(missingIds);

  return { checked: items.length, deleted: missingIds.length };
}

async function respond() {
  try {
    const result = await synchronizeDrive();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('Drive 동기화 에러:', error);
    return NextResponse.json({ success: false, error: 'Drive 동기화에 실패했습니다.' }, { status: 500 });
  }
}

export async function POST() {
  if (!(await getAuthorizedSession())) {
    return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  }
  return respond();
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get('authorization');
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, error: '허용되지 않은 요청입니다.' }, { status: 401 });
  }
  return respond();
}
