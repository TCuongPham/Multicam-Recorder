import * as FileSystem from 'expo-file-system/legacy';
import { ApiError, Codes, MAX_AVATAR_BYTES, type ApiEnvelope, type UserInfo } from '@multicam/shared';
import { api } from './api';
import { session } from './session';

/** Đọc thông tin mới nhất từ server và cập nhật phiên (im lặng nếu mất mạng — vẫn dùng bản đã lưu). */
export async function refreshMe(): Promise<void> {
  try {
    const user = await api.getMe();
    if (user && session.getState().status === 'signedIn') await session.updateUser(user);
  } catch {
    // offline: giữ hồ sơ đã lưu trong phiên
  }
}

export async function saveProfile(first_name: string, last_name: string): Promise<UserInfo> {
  const user = await api.updateProfile({ first_name: first_name.trim(), last_name: last_name.trim() });
  await session.updateUser(user);
  return user;
}

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export class AvatarTooLargeError extends Error {
  constructor() {
    super('Ảnh tối đa 2 MB');
  }
}

/**
 * Gửi ảnh đại diện bằng uploader native (fetch của RN không gửi được file uri làm body).
 * Bọc trong api.authed để gặp 9998 thì refresh đúng một lần.
 */
export async function uploadAvatar(uri: string, mimeType?: string | null, knownSize?: number | null): Promise<UserInfo> {
  let size = knownSize ?? null;
  if (size == null) {
    try {
      const info = await FileSystem.getInfoAsync(uri);
      size = info.exists ? (info.size ?? null) : null;
    } catch {
      size = null;
    }
  }
  if (size != null && size > MAX_AVATAR_BYTES) throw new AvatarTooLargeError();
  const contentType = mimeType && AVATAR_TYPES.includes(mimeType) ? mimeType : 'image/jpeg';
  const url = api.url('/users/me/avatar');
  const res = await api.authed<UserInfo>(async (token) => {
    let r: FileSystem.FileSystemUploadResult;
    try {
      r = await FileSystem.uploadAsync(url, uri, {
        httpMethod: 'PUT',
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: {
          Accept: 'application/json',
          'Content-Type': contentType,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
    } catch (e) {
      throw new ApiError('NETWORK', (e as Error)?.message || 'Network error');
    }
    try {
      return JSON.parse(r.body) as ApiEnvelope<UserInfo>;
    } catch {
      throw new ApiError(Codes.EXCEPTION, `HTTP ${r.status}`, null, r.status);
    }
  });
  await session.updateUser(res.data);
  return res.data;
}

export async function removeAvatar(): Promise<UserInfo> {
  const user = await api.removeAvatar();
  await session.updateUser(user);
  return user;
}
