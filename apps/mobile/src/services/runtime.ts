import { AppState, type AppStateStatus } from 'react-native';
import { Emitter, connectRealtime, logoutEverywhereSafe, type RealtimeConnection } from '@multicam/shared';
import { api } from './api';
import { isOnline } from './network';
import { showLocalNotification, unsubscribePushForLogout } from './push';
import { kv } from './storage';
import { registerBackgroundUpload, unregisterBackgroundUpload } from './background';
import { previewStore } from './previews';
import { remoteAgent } from './remote';
import { session, type SessionState } from './session';
import { uploadManager } from './upload';

/** Controller: server báo phòng vừa đổi (qua socket) → màn Phòng làm mới ngay. */
export const roomChanged = new Emitter<{ room_id: string; revision: number }>();

let realtime: RealtimeConnection | null = null;
let activeKey: string | null = null;

function stopAll() {
  remoteAgent.stop();
  selfLeftAt = Date.now();
  remoteAgent.markLeftRoom(); // không giữ trạng thái phòng của phiên cũ
  realtime?.();
  realtime = null;
  previewStore.clear();
}

/** Remote: gửi một khung hình xem trước (JPEG data URL) tới Controller qua socket. */
export function sendPreviewFrame(dataUrl: string) {
  realtime?.sendPreview(dataUrl);
}

export function isRealtimeConnected(): boolean {
  return realtime?.isConnected() ?? false;
}

function applySession(s: SessionState) {
  const key = s.status === 'signedIn' && s.info ? `${s.info.role}:${s.info.deviceId}` : null;
  if (key === activeKey) return;
  activeKey = key;
  stopAll();
  if (!key || !s.info) {
    void unregisterBackgroundUpload();
    return;
  }

  const info = s.info;
  if (info.role === 'remote') {
    if (info.deviceId) void remoteAgent.start(info.deviceId);
    realtime = connectRealtime({
      baseUrl: api.baseUrl,
      getToken: () => api.getAccessToken(),
      onCommand: (cmd) => remoteAgent.handlePushedCommand(cmd),
      onSessionRevoked: () => void session.clear('Phiên đã hết hạn'),
      onNotify: (msg) => void showLocalNotification(msg),
      appActive: () => AppState.currentState === 'active',
    });
    uploadManager.kick({ force: true });
    void registerBackgroundUpload();
  } else {
    realtime = connectRealtime({
      baseUrl: api.baseUrl,
      getToken: () => api.getAccessToken(),
      onRoomChanged: (p) => roomChanged.emit(p),
      onPreview: (frame) => previewStore.push(frame),
      onSessionRevoked: () => void session.clear('Phiên đã hết hạn'),
      onNotify: (msg) => void showLocalNotification(msg),
      appActive: () => AppState.currentState === 'active',
    });
  }
}

let started = false;
/** Gắn vòng đời phiên + AppState. Gọi một lần ở App. */
export function startRuntime() {
  if (started) return;
  started = true;
  session.subscribe(applySession);
  applySession(session.getState());

  let last: AppStateStatus = AppState.currentState;
  AppState.addEventListener('change', (next) => {
    const info = session.getState().info;
    if ((next === 'active') !== (last === 'active')) realtime?.setAppActive(next === 'active');
    if (next === 'active' && last !== 'active') {
      if (info?.role === 'remote') {
        remoteAgent.resume();
        uploadManager.kick();
      }
    } else if (next === 'background') {
      // Bộ đếm nhịp sync tạm dừng khi ứng dụng vào nền.
      remoteAgent.pause();
    }
    last = next;
  });
}

let selfLeftAt = 0;
/** Máy vừa tự rời phòng (để màn Quay không báo nhầm là bị loại). */
export function leftByUserRecently(): boolean {
  return Date.now() - selfLeftAt < 5000;
}

/** Rời phòng hiện tại (nếu có). Dừng quay trước nếu đang quay. */
export async function leaveCurrentRoom(): Promise<void> {
  selfLeftAt = Date.now();
  const st = remoteAgent.getState();
  const deviceId = session.getState().info?.deviceId;
  if (st.recordingState === 'recording') await remoteAgent.stopRecording();
  if (st.inRoom && st.roomId && deviceId) {
    try {
      await api.leaveRoom(st.roomId, deviceId);
    } finally {
      selfLeftAt = Date.now();
      remoteAgent.markLeftRoom();
    }
  }
}

/** Chờ tối đa `ms` rồi bỏ qua (tác vụ vẫn chạy tiếp ở nền, lỗi bị nuốt). */
function capped(task: Promise<unknown>, ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    task.then(
      () => {
        clearTimeout(t);
        resolve();
      },
      () => {
        clearTimeout(t);
        resolve();
      },
    );
  });
}

/**
 * Đăng xuất: LUÔN thành công trên máy và nhanh (kể cả mất mạng / máy chủ không phản hồi).
 * 1) Có mạng: rời phòng + hủy đăng ký thông báo (cố gắng, tối đa ~2 giây, cần access token nên làm trước).
 * 2) Xóa token ngay; refresh token chưa thu hồi được thì xếp hàng gửi bù (flushPendingLogouts).
 * 3) Xóa phiên + cache của tài khoản → về màn Đăng nhập.
 */
export async function signOut(): Promise<void> {
  const info = session.getState().info;
  try {
    if (isOnline()) {
      const tasks: Promise<unknown>[] = [unsubscribePushForLogout()];
      if (info?.role === 'remote') tasks.push(leaveCurrentRoom());
      await capped(Promise.allSettled(tasks), 2000);
    } else if (info?.role === 'remote' && remoteAgent.getState().recordingState === 'recording') {
      await capped(remoteAgent.stopRecording(), 2000); // giữ clip đang quay
    }
    // logout() xóa token ngay rồi mới báo server (≤ 4 giây) — không chờ quá 1.5 giây.
    await capped(logoutEverywhereSafe(api, kv), 1500);
  } catch {
    // Không để lỗi nào chặn việc xóa phiên trên máy.
  } finally {
    await session.clear(null);
  }
}

/** Xóa tài khoản vĩnh viễn (chỉ Remote). Rời phòng trước. */
export async function deleteAccount(password: string): Promise<void> {
  await leaveCurrentRoom().catch(() => undefined);
  await api.deleteAccount(password);
  await session.clear('Đã xóa tài khoản');
}
