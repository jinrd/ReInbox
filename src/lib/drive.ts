// src/lib/drive.ts
import { google } from 'googleapis';

const requiredEnv = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REFRESH_TOKEN',
  'GOOGLE_DRIVE_FOLDER_ID',
] as const;

for (const name of requiredEnv) {
  if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);
}

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET
);

// 💡 방금 .env에 추가한 마스터 키(Refresh Token)를 장착합니다!
oauth2Client.setCredentials({
  refresh_token: process.env.GOOGLE_REFRESH_TOKEN
});

export const drive = google.drive({ version: 'v3', auth: oauth2Client });

class ManagedFileUnavailableError extends Error {}

export async function assertManagedFile(fileId: string) {
  const response = await drive.files.get({ fileId, fields: 'id, parents, trashed' });
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID!;
  if (response.data.trashed || !response.data.parents?.includes(folderId)) {
    throw new ManagedFileUnavailableError('File is not in the managed Drive folder');
  }
}

export async function deleteManagedFile(fileId: string) {
  await assertManagedFile(fileId);
  await drive.files.delete({ fileId });
}

export function isDriveNotFound(error: unknown) {
  if (error instanceof ManagedFileUnavailableError) return true;
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: number; response?: { status?: number } };
  return candidate.code === 404 || candidate.response?.status === 404;
}
