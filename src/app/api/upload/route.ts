// src/app/api/upload/route.ts
import { NextResponse } from 'next/server';
import { deleteManagedFile, drive } from '@/lib/drive';
import { Readable } from 'stream';
import { getAuthorizedSession } from '@/lib/auth';

const MAX_FILE_SIZE = 25 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    if (!(await getAuthorizedSession())) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const formData = await request.formData();
    // 프론트엔드에서 'file'이라는 이름으로 넘어온 첨부파일을 꺼냅니다.
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: '업로드할 파일이 없습니다.' }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { success: false, error: '파일 크기는 1바이트 이상 25MB 이하여야 합니다.' },
        { status: 413 },
      );
    }

    const safeName = file.name.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
    if (!safeName) {
      return NextResponse.json({ success: false, error: '파일 이름이 올바르지 않습니다.' }, { status: 400 });
    }

    // 1. 파일을 구글 드라이브가 좋아하는 '스트림(Stream)' 형태로 변환
    const buffer = Buffer.from(await file.arrayBuffer());
    const stream = new Readable();
    stream.push(buffer);
    stream.push(null);

    // 2. .env 파일에 저장해둔 구글 드라이브 폴더 ID 가져오기
    const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;

    // 3. 봇 권한으로 구글 드라이브에 파일 강제 업로드!
    const response = await drive.files.create({
      requestBody: {
        name: safeName,
        parents: [folderId!],
      },
      media: {
        mimeType: file.type,
        body: stream,
      },
      fields: 'id, name, webViewLink', // 업로드 성공 후 돌려받고 싶은 데이터들
    });

    // 4. 업로드된 파일의 구글 드라이브 고유 ID를 반환합니다. (이걸 SQLite에 저장할 겁니다)
    return NextResponse.json({ 
      success: true, 
      fileId: response.data.id, 
      link: response.data.webViewLink,
      mimeType: file.type || 'application/octet-stream',
      fileName: safeName,
    });

  } catch (error) {
    console.error('구글 드라이브 업로드 에러:', error);
    return NextResponse.json({ success: false, error: '업로드에 실패했습니다.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    if (!(await getAuthorizedSession())) {
      return NextResponse.json({ success: false, error: '로그인이 필요합니다.' }, { status: 401 });
    }
    const body = await request.json();
    if (!body || typeof body.fileId !== 'string' || !body.fileId) {
      return NextResponse.json({ success: false, error: '올바른 파일 ID가 필요합니다.' }, { status: 400 });
    }
    await deleteManagedFile(body.fileId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('구글 드라이브 파일 정리 에러:', error);
    return NextResponse.json({ success: false, error: '파일 삭제에 실패했습니다.' }, { status: 500 });
  }
}
