import { NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import db from '@/lib/db';
import { getAuthorizedSession } from '@/lib/auth';
import { assertManagedFile, drive, isDriveNotFound } from '@/lib/drive';

interface StoredFile {
  id: number;
  title: string;
  mime_type: string | null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ fileId: string }> },
) {
  if (!(await getAuthorizedSession())) {
    return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const { fileId } = await params;
  const item = db.prepare(
    'SELECT id, title, mime_type FROM items WHERE file_id = ?',
  ).get(fileId) as StoredFile | undefined;
  if (!item) return NextResponse.json({ success: false, error: '파일을 찾을 수 없습니다.' }, { status: 404 });

  try {
    await assertManagedFile(fileId);
    const response = await drive.files.get(
      { fileId, alt: 'media' },
      { responseType: 'stream' },
    );
    db.prepare(
      "UPDATE items SET file_status = 'available', file_checked_at = CURRENT_TIMESTAMP WHERE id = ?",
    ).run(item.id);

    const fileName = encodeURIComponent(item.title || 'download');
    return new Response(Readable.toWeb(response.data) as ReadableStream, {
      headers: {
        'Content-Type': item.mime_type || 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${fileName}`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (isDriveNotFound(error)) {
      db.prepare('DELETE FROM items WHERE id = ?').run(item.id);
      return NextResponse.json({ success: false, error: 'Google Drive에 파일이 없어 DB에서도 정리했습니다.' }, { status: 404 });
    }
    console.error('Drive 다운로드 에러:', error);
    return NextResponse.json({ success: false, error: '다운로드에 실패했습니다.' }, { status: 500 });
  }
}
