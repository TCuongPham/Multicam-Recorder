import { AppState, Platform } from 'react-native';
import type { NotifyMessage } from '@multicam/shared';
import Constants from 'expo-constants';
import type * as NotificationsModule from 'expo-notifications';
import { api, errorMessage } from './api';
import { session, type SessionState } from './session';
import { kv } from './storage';
import { colors } from '../ui/theme';

type Notifications = typeof NotificationsModule;

const ENABLED_KEY = 'push.enabled';
const TOKEN_KEY = 'push.token';

/**
 * Nạp expo-notifications khi cần: bản dev build cũ chưa có module native thì tính năng thông báo
 * tự tắt thay vì làm sập ứng dụng.
 */
let mod: Notifications | null | undefined;
function N(): Notifications | null {
  if (mod === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('expo-notifications') as Notifications;
    } catch {
      mod = null;
    }
  }
  return mod;
}

let enabledCache = false;

export type PushResult = { ok: true } | { ok: false; message: string };
const fail = (message: string): PushResult => ({ ok: false, message });

function getProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

/** Gọi một lần lúc khởi động: cách hiển thị khi app đang mở + kênh Android "default". */
export function setupNotifications() {
  const n = N();
  if (!n) return;
  try {
    n.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: enabledCache,
        shouldShowList: enabledCache,
        shouldPlaySound: enabledCache,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      void n
        .setNotificationChannelAsync('default', {
          name: 'Mặc định',
          importance: n.AndroidImportance.HIGH,
          lightColor: colors.primary,
        })
        .catch(() => undefined);
    }
  } catch {
    // module native thiếu / lỗi: bỏ qua
  }
  void kv.get(ENABLED_KEY).then((v) => {
    enabledCache = v === '1';
  });
}

export async function isPushEnabled(): Promise<boolean> {
  return (await kv.get(ENABLED_KEY)) === '1';
}

async function getToken(n: Notifications, projectId: string): Promise<string | null> {
  try {
    return (await n.getExpoPushTokenAsync({ projectId })).data || null;
  } catch {
    return null;
  }
}

/**
 * Bật thông báo: xin quyền → bật thông báo cục bộ (qua socket, chạy được cả Android lẫn iOS, không cần Internet).
 * Có cấu hình EAS thì đăng ký thêm Expo Push để nhận cả khi app đã tắt; lỗi phần này không chặn việc bật.
 * `note`: lý do chỉ có thông báo khi app đang chạy.
 */
export async function enablePush(): Promise<PushResult & { note?: string }> {
  const n = N();
  if (!n) return fail('Cần cập nhật ứng dụng');
  try {
    let perm = await n.getPermissionsAsync();
    if (!perm.granted) perm = await n.requestPermissionsAsync();
    if (!perm.granted) return fail('Chưa cấp quyền thông báo');
  } catch {
    return fail('Chưa cấp quyền thông báo');
  }
  await kv.set(ENABLED_KEY, '1');
  enabledCache = true;

  const localOnly = 'Chỉ nhận thông báo khi ứng dụng đang chạy';
  const projectId = getProjectId();
  if (!projectId) return { ok: true, note: localOnly };
  const token = await getToken(n, projectId);
  if (!token) return { ok: true, note: localOnly };
  try {
    await api.pushSubscribe({ kind: 'expo', endpoint: token });
    await kv.set(TOKEN_KEY, token);
  } catch {
    return { ok: true, note: localOnly };
  }
  return { ok: true };
}

/** Tắt thông báo: hủy đăng ký trên server. Lỗi mạng thì giữ nguyên trạng thái bật. */
export async function disablePush(): Promise<PushResult> {
  const token = await kv.get(TOKEN_KEY);
  if (token) {
    try {
      await api.pushUnsubscribe(token);
    } catch (e) {
      return fail(errorMessage(e));
    }
  }
  await kv.remove(TOKEN_KEY);
  await kv.set(ENABLED_KEY, '0');
  enabledCache = false;
  return { ok: true };
}

/** Đăng xuất: hủy đăng ký token của tài khoản này (cố gắng, không chặn). Giữ cờ bật để đăng ký lại khi đăng nhập. */
export async function unsubscribePushForLogout(): Promise<void> {
  const token = await kv.get(TOKEN_KEY);
  if (!token) return;
  await api.pushUnsubscribe(token).catch(() => undefined);
}

/** Sau khi đăng nhập: nếu trước đó đã bật thì đăng ký lại (không hỏi quyền, im lặng). */
export async function resubscribeIfEnabled(): Promise<void> {
  if (!(await isPushEnabled())) return;
  enabledCache = true;
  const n = N();
  const projectId = getProjectId();
  if (!n || !projectId) return;
  try {
    const perm = await n.getPermissionsAsync();
    if (!perm.granted) return;
  } catch {
    return;
  }
  const token = await getToken(n, projectId);
  if (!token) return;
  try {
    await api.pushSubscribe({ kind: 'expo', endpoint: token });
    await kv.set(TOKEN_KEY, token);
  } catch {
    // thử lại ở lần mở ứng dụng sau
  }
}

/** Nhấn vào thông báo → gọi `onUrl` với data.url ('/library', '/camera', '/room'). */
export function onNotificationUrl(onUrl: (url: string) => void): () => void {
  const n = N();
  if (!n) return () => undefined;
  const pick = (r: NotificationsModule.NotificationResponse | null | undefined) => {
    const url = (r?.notification.request.content.data as { url?: unknown } | undefined)?.url;
    if (typeof url === 'string') onUrl(url);
  };
  let sub: { remove: () => void } | null = null;
  try {
    sub = n.addNotificationResponseReceivedListener(pick);
    // Ứng dụng được mở từ thông báo khi đang tắt hẳn.
    void n
      .getLastNotificationResponseAsync()
      .then(pick)
      .catch(() => undefined);
  } catch {
    // bỏ qua
  }
  return () => sub?.remove();
}

// ----- Thông báo cục bộ (server gửi qua socket) -----

let screenVisible: (url: string | undefined) => boolean = () => false;
/** App cho biết màn hình đang mở có hiển thị sẵn nội dung của thông báo không (vd. đang ở tab Phòng). */
export function setScreenVisibilityCheck(fn: (url: string | undefined) => boolean) {
  screenVisible = fn;
}

/**
 * Server gửi 'notify' qua socket → hiện thông báo trên máy (Android + iOS, không cần Internet/EAS).
 * - Chưa bật thông báo trong Cài đặt: bỏ qua.
 * - App đang mở đúng màn hình liên quan: bỏ qua (người dùng đã thấy).
 * - App ở nền và đã có Expo Push: để Expo Push hiện (server chỉ bỏ Expo Push khi app đang mở) → không trùng.
 * Cùng tag → thay thế thông báo cũ thay vì xếp chồng.
 */
export async function showLocalNotification(msg: NotifyMessage): Promise<void> {
  const n = N();
  if (!n || !enabledCache) return;
  const active = AppState.currentState === 'active';
  if (active && screenVisible(msg.url)) return;
  if (!active && (await kv.get(TOKEN_KEY))) return;
  try {
    await n.scheduleNotificationAsync({
      identifier: msg.tag,
      content: { title: msg.title, body: msg.body, sound: 'default', data: { url: msg.url, tag: msg.tag } },
      trigger: null,
    });
  } catch {
    // thiếu quyền / module native: bỏ qua
  }
}

let started = false;
/** Đăng ký lại token mỗi lần vào phiên đăng nhập. */
export function startPushSync() {
  if (started) return;
  started = true;
  let last: SessionState['status'] = session.getState().status;
  if (last === 'signedIn') void resubscribeIfEnabled();
  session.subscribe((s) => {
    if (s.status === 'signedIn' && last !== 'signedIn') void resubscribeIfEnabled();
    last = s.status;
  });
}
