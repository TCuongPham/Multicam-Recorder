import { cameraNameSchema } from '@multicam/shared';
import { api } from './api';
import { session } from './session';
import { setCameraName } from './storage';

/** Ghi tên camera đã được server chấp nhận vào máy + phiên (một nguồn duy nhất cho resolveCameraName). */
export async function storeCameraName(name: string): Promise<void> {
  const v = name.trim();
  if (!v) return;
  await setCameraName(v);
  await session.updateInfo({ cameraName: v });
}

/**
 * Đổi tên camera: gửi server TRƯỚC (đổi cả tên trong phòng đang tham gia → Controller thấy ngay),
 * thành công mới lưu trên máy. Lỗi / mất mạng thì ném lỗi, không lưu.
 */
export async function renameCamera(name: string): Promise<string> {
  const parsed = cameraNameSchema.parse(name);
  const deviceId = session.getState().info?.deviceId;
  if (!deviceId) throw new Error('Hãy đăng nhập lại');
  const res = await api.renameDevice(deviceId, parsed);
  const saved = res?.camera_name || parsed;
  await storeCameraName(saved);
  return saved;
}
