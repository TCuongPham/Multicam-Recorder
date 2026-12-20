import { ONLINE_TIMEOUT_MS } from '@multicam/shared';
import { prisma } from '../db';
import { notifyUsers } from './push';

/**
 * Thông báo cho Controller chủ phòng về các máy Remote:
 * - "Máy rời phòng": Remote tự rời, đăng xuất hoặc xóa tài khoản.
 * - "Máy mất kết nối": máy không còn sync quá ONLINE_TIMEOUT_MS trong lúc phòng đang quay.
 */

/** "Cam Trái · Nguyễn An (realme 13+ 5G)" — tên camera, tài khoản và thiết bị gây ra sự kiện. */
export async function describeDevice(deviceId: string, cameraName?: string | null): Promise<string> {
  const d = await prisma.device.findUnique({
    where: { id: deviceId },
    select: { cameraName: true, deviceName: true, user: { select: { firstName: true, lastName: true, username: true, email: true, phone: true } } },
  });
  if (!d) return cameraName || 'Camera';
  const u = d.user;
  const who = `${u.lastName} ${u.firstName}`.trim() || u.username || u.email || u.phone || '';
  const camera = cameraName || d.cameraName || 'Camera';
  const extra = [who, d.deviceName ? `(${d.deviceName})` : ''].filter(Boolean).join(' ');
  return extra ? `${camera} · ${extra}` : camera;
}

export function alertMemberLeft(m: { roomId: string; deviceId: string; cameraName: string }) {
  void (async () => {
    const room = await prisma.room.findUnique({ where: { id: m.roomId }, select: { ownerId: true, name: true, status: true } });
    if (!room || room.status === 'closed') return;
    notifyUsers([room.ownerId], {
      title: 'Máy rời phòng',
      body: await describeDevice(m.deviceId, m.cameraName),
      tag: `room:${m.roomId}:left:${m.deviceId}`,
      url: '/room',
    });
  })().catch((e) => console.error('[alerts] left', e));
}

/** memberId:sessionId đã báo mất kết nối (báo một lần mỗi phiên; máy kết nối lại thì được báo lại lần sau). */
const offlineAlerted = new Set<string>();

export async function checkOfflineRecorders() {
  const members = await prisma.roomMember.findMany({
    where: { leftAt: null, room: { status: 'recording', currentSessionId: { not: null } } },
    select: {
      id: true,
      roomId: true,
      deviceId: true,
      cameraName: true,
      device: { select: { lastSeen: true, recordingState: true } },
      room: { select: { ownerId: true, currentSessionId: true } },
    },
  });
  const seen = new Set<string>();
  const now = Date.now();
  for (const m of members) {
    const key = `${m.id}:${m.room.currentSessionId}`;
    seen.add(key);
    const offline = !m.device.lastSeen || now - m.device.lastSeen.getTime() >= ONLINE_TIMEOUT_MS;
    if (!offline) {
      offlineAlerted.delete(key);
      continue;
    }
    // Chỉ báo máy đang quay dở (máy đã offline từ lúc bấm quay thì Controller đã thấy trong danh sách bị từ chối).
    if (m.device.recordingState !== 'recording' || offlineAlerted.has(key)) continue;
    offlineAlerted.add(key);
    notifyUsers([m.room.ownerId], {
      title: 'Máy mất kết nối',
      body: await describeDevice(m.deviceId, m.cameraName),
      tag: `room:${m.roomId}:offline:${m.deviceId}`,
      url: '/room',
    });
  }
  // Phiên đã dừng / máy đã rời: bỏ khỏi bộ nhớ.
  for (const key of offlineAlerted) if (!seen.has(key)) offlineAlerted.delete(key);
}
