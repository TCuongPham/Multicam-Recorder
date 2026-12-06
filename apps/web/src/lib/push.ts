import { api, localKv } from './platform';

/** Web Push: cần trình duyệt hỗ trợ và trang chạy trên https:// hoặc localhost. */
export function pushSupported(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

const ENABLED_KEY = 'push.enabled';

function base64UrlToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  return reg;
}

async function sendSubscription(sub: PushSubscription) {
  const json = sub.toJSON() as { endpoint: string; keys?: { p256dh: string; auth: string } };
  await api.pushSubscribe({ kind: 'web', endpoint: json.endpoint, keys: json.keys });
}

export type PushResult = 'ok' | 'denied' | 'unsupported' | 'cert' | 'error';

/**
 * HTTPS dùng chứng chỉ tự ký (npm run cert) mà máy chưa tin cậy: trang vẫn mở được sau khi bấm
 * "Tiếp tục", nhưng trình duyệt KHÔNG cho đăng ký service worker → không có Web Push.
 */
function looksLikeUntrustedCert(e: unknown): boolean {
  const msg = String((e as Error)?.message ?? e);
  return location.protocol === 'https:' && (/ssl|certificate/i.test(msg) || (e as Error)?.name === 'SecurityError');
}

/** Bật thông báo: xin quyền, đăng ký với trình duyệt rồi gửi địa chỉ nhận cho server. */
export async function enablePush(): Promise<PushResult> {
  if (!pushSupported()) return 'unsupported';
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
    const { public_key } = await api.getPushKey();
    if (!public_key) return 'error';
    let reg: ServiceWorkerRegistration;
    try {
      reg = await registration();
    } catch (e) {
      return looksLikeUntrustedCert(e) ? 'cert' : 'error';
    }
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(public_key) });
    await sendSubscription(sub);
    await localKv.set(ENABLED_KEY, '1');
    return 'ok';
  } catch (e) {
    return looksLikeUntrustedCert(e) ? 'cert' : 'error';
  }
}

export async function disablePush(): Promise<void> {
  await localKv.remove(ENABLED_KEY);
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.pushUnsubscribe(sub.endpoint).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

export async function isPushEnabled(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted' || (await localKv.get(ENABLED_KEY)) !== '1') return false;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js').catch(() => undefined);
  return !!(await reg?.pushManager.getSubscription());
}

/** Sau khi đăng nhập: nếu trước đó đã bật thì gửi lại địa chỉ nhận cho tài khoản mới (server xóa khi đăng xuất). */
export async function resubscribeIfEnabled(): Promise<void> {
  if (!(await isPushEnabled())) return;
  try {
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sendSubscription(sub);
  } catch {
    // Mất mạng: thử lại lần đăng nhập sau.
  }
}
