import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { MAX_PREVIEW_BYTES, type ClientToServerEvents, type NotifyMessage, type PendingCommand, type ServerToClientEvents } from '@multicam/shared';
import { prisma } from '../db';
import { resolveToken } from '../middleware/auth';

let io: Server<ClientToServerEvents, ServerToClientEvents> | null = null;

interface MembershipInfo {
  roomId: string;
  memberId: string;
  ownerId: string;
}
/** socket.id → thiết bị + app có đang hiện trên màn hình không (app di động tự báo qua 'app_state'). */
const appSockets = new Map<string, { deviceId: string; active: boolean }>();
const membershipCache = new Map<string, { at: number; info: MembershipInfo | null }>();

/** Phòng đang tham gia của một thiết bị (cache 5 giây để không truy vấn CSDL cho từng khung hình). */
async function membershipOf(deviceId: string): Promise<MembershipInfo | null> {
  const hit = membershipCache.get(deviceId);
  if (hit && Date.now() - hit.at < 5000) return hit.info;
  const m = await prisma.roomMember.findFirst({
    where: { deviceId, leftAt: null, room: { status: { not: 'closed' } } },
    select: { id: true, roomId: true, room: { select: { ownerId: true } } },
  });
  const info = m ? { roomId: m.roomId, memberId: m.id, ownerId: m.room.ownerId } : null;
  membershipCache.set(deviceId, { at: Date.now(), info });
  return info;
}

/** Socket đẩy lệnh: máy Remote nhận lệnh quay trong dưới 1 giây; Controller được báo phòng thay đổi và xem trước camera. */
export function attachRealtime(servers: HttpServer[]) {
  io = new Server({ cors: { origin: true, credentials: true }, serveClient: false, maxHttpBufferSize: MAX_PREVIEW_BYTES + 10_000 });
  for (const s of servers) io.attach(s);

  io.use(async (socket, next) => {
    const token = (socket.handshake.auth as { token?: string })?.token;
    const auth = await resolveToken(token);
    if (!auth) return next(new Error('9998'));
    socket.data.auth = auth;
    next();
  });

  io.on('connection', (socket) => {
    const auth = socket.data.auth as { userId: string; deviceId: string | null; sessionId: string; role: string };
    void socket.join([`user:${auth.userId}`, `session:${auth.sessionId}`]);
    if (auth.deviceId) void socket.join(`device:${auth.deviceId}`);

    socket.on('app_state', (active) => {
      if (auth.deviceId) appSockets.set(socket.id, { deviceId: auth.deviceId, active: active === true });
    });
    socket.on('disconnect', () => {
      appSockets.delete(socket.id);
      if (auth.deviceId && !deviceConnected(auth.deviceId)) onDeviceOffline?.(auth.deviceId);
    });

    // Máy Remote gửi khung hình xem trước → chuyển tiếp cho Controller chủ phòng (không lưu lại).
    let lastFrameAt = 0;
    socket.on('preview_frame', async (image) => {
      if (!auth.deviceId || typeof image !== 'string' || image.length > MAX_PREVIEW_BYTES) return;
      if (!image.startsWith('data:image/jpeg;base64,')) return;
      const now = Date.now();
      if (now - lastFrameAt < 400) return; // tối đa ~2 khung/giây mỗi máy
      lastFrameAt = now;
      const m = await membershipOf(auth.deviceId).catch(() => null);
      if (!m) return;
      io?.to(`user:${m.ownerId}`).volatile.emit('preview', {
        room_id: m.roomId,
        member_id: m.memberId,
        device_id: auth.deviceId,
        image,
        at: now,
      });
    });
  });
}

/** Thành viên rời/vào phòng → bỏ cache để khung hình không gửi nhầm phòng. */
let onDeviceOffline: ((deviceId: string) => void) | null = null;
/** Gọi khi một thiết bị không còn socket nào (đóng tab, tắt app, mất mạng). */
export function setOnDeviceOffline(fn: (deviceId: string) => void) {
  onDeviceOffline = fn;
}

/** Thiết bị còn ít nhất một socket đang mở. */
export function deviceConnected(deviceId: string): boolean {
  return (io?.sockets.adapter.rooms.get(`device:${deviceId}`)?.size ?? 0) > 0;
}

export function forgetMembership(deviceId: string) {
  membershipCache.delete(deviceId);
}

export function pushCommand(deviceId: string, cmd: PendingCommand) {
  io?.to(`device:${deviceId}`).emit('command', cmd);
}

export function notifyRoomChanged(ownerId: string, roomId: string, revision: number) {
  io?.to(`user:${ownerId}`).emit('room_changed', { room_id: roomId, revision });
}

export function notifySessionRevoked(userId: string) {
  io?.to(`user:${userId}`).emit('session_revoked');
}

/** Phiên đăng nhập đã bị thu hồi: ngắt đúng socket của phiên đó để không nhận thêm lệnh và thông báo. */
export function disconnectSession(sessionId: string) {
  io?.in(`session:${sessionId}`).disconnectSockets(true);
}

/** Gửi thông báo qua socket (app đang chạy tự hiện thông báo cục bộ, kể cả khi mạng LAN không có Internet). */
export function emitNotify(target: { userIds?: string[]; deviceIds?: string[]; exceptDeviceId?: string | null }, msg: NotifyMessage) {
  if (!io) return;
  const rooms = [...(target.userIds ?? []).map((id) => `user:${id}`), ...(target.deviceIds ?? []).map((id) => `device:${id}`)];
  if (!rooms.length) return;
  let op = io.to(rooms);
  if (target.exceptDeviceId) op = op.except(`device:${target.exceptDeviceId}`);
  op.emit('notify', msg);
}

/** App trên thiết bị này đang mở trên màn hình (đã tự hiện thông báo cục bộ) → không cần Expo Push. */
export function isAppActive(deviceId: string | null): boolean {
  if (!deviceId) return false;
  for (const s of appSockets.values()) if (s.deviceId === deviceId && s.active) return true;
  return false;
}
