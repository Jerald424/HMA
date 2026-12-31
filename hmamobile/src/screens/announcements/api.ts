import AsyncStorage from '@react-native-async-storage/async-storage';
import { fromByteArray } from 'base64-js';
import RNFS from 'react-native-fs';
import axiosInstance from 'src/services/axiosInstance';
import { BASE_URL, TOKEN } from 'src/utils/variables';
import type { HRAnnouncement } from './types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export async function getAnnouncements(): Promise<HRAnnouncement[]> {
  const response: unknown = await axiosInstance.get('/api/announcements');
  console.log('response: ', response);
  if (!isRecord(response) || !Array.isArray(response.announcements)) {
    throw new Error(
      'The announcements response did not contain an announcements list.',
    );
  }
  return response.announcements as HRAnnouncement[];
}

export async function acknowledgeAnnouncement(
  announcementId: number,
): Promise<{ acknowledged_at: string }> {
  const response: unknown = await axiosInstance.post(
    `/api/announcements/${announcementId}/ack`,
    {},
  );
  if (!isRecord(response) || response.status !== 'acknowledged') {
    throw new Error('The announcement acknowledgment could not be confirmed.');
  }
  return {
    acknowledged_at:
      typeof response.acknowledged_at === 'string'
        ? response.acknowledged_at
        : '',
  };
}

export function getAnnouncementErrorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) return error;
  if (isRecord(error)) {
    if (typeof error.message === 'string' && error.message.trim()) {
      return error.message;
    }
    if (typeof error.detail === 'string' && error.detail.trim()) {
      return error.detail;
    }
  }
  return 'Something went wrong. Please try again.';
}

export async function getAnnouncementAttachmentSource(
  announcementId: number,
  attachmentId: number,
): Promise<{ uri: string; headers: Record<string, string> }> {
  const [baseUrl, token] = await Promise.all([
    AsyncStorage.getItem(BASE_URL),
    AsyncStorage.getItem(TOKEN),
  ]);
  const uri = `${(baseUrl ?? '').replace(
    /\/$/,
    '',
  )}/api/announcements/${announcementId}/attachments/${attachmentId}`;
  return {
    uri,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  };
}

export async function downloadAnnouncementAttachment({
  announcementId,
  attachmentId,
  fileName,
}: {
  announcementId: number;
  attachmentId: number;
  fileName: string;
}): Promise<string> {
  const data: unknown = await axiosInstance.get(
    `/api/announcements/${announcementId}/attachments/${attachmentId}`,
    { responseType: 'arraybuffer' },
  );

  let base64Data: string | undefined;
  if (typeof data === 'string') {
    base64Data = data;
  } else if (data instanceof ArrayBuffer) {
    base64Data = fromByteArray(new Uint8Array(data));
  }

  if (!base64Data) {
    throw new Error('The attachment response could not be downloaded.');
  }

  const safeName =
    fileName.replace(/[^\w.-]/g, '_') || `attachment_${attachmentId}`;
  const toFile = `${RNFS.DocumentDirectoryPath}/${safeName}`;
  await RNFS.writeFile(toFile, base64Data, 'base64');
  return toFile;
}
