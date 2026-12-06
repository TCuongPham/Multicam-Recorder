import type { ApiClient } from './api';
import type { KeyValueStore } from './utils';

// ---------------------------------------------------------------------------
// Đăng xuất khi mất mạng: phiên trên máy bị xóa ngay; refresh token chưa thu hồi được
// thì lưu lại và gửi bù cho server ở lần có mạng kế tiếp.
// ---------------------------------------------------------------------------

const PENDING_LOGOUT_KEY = 'auth.pending_logouts';

async function readPending(kv: KeyValueStore): Promise<string[]> {
  try {
    const v = JSON.parse((await kv.get(PENDING_LOGOUT_KEY)) || '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function queuePendingLogout(kv: KeyValueStore, refreshToken: string): Promise<void> {
  const list = await readPending(kv);
  if (!list.includes(refreshToken)) list.push(refreshToken);
  await kv.set(PENDING_LOGOUT_KEY, JSON.stringify(list.slice(-20)));
}

/** Gửi bù các lần đăng xuất lúc mất mạng. Gọi khi mở ứng dụng và khi có mạng trở lại. */
export async function flushPendingLogouts(api: ApiClient, kv: KeyValueStore): Promise<void> {
  const list = await readPending(kv);
  if (!list.length) return;
  const left: string[] = [];
  for (const token of list) if (!(await api.revokeRefreshToken(token))) left.push(token);
  if (left.length) await kv.set(PENDING_LOGOUT_KEY, JSON.stringify(left));
  else await kv.remove(PENDING_LOGOUT_KEY);
}

/** Đăng xuất: luôn thành công trên máy; nếu chưa báo được server thì xếp hàng gửi bù. */
export async function logoutEverywhereSafe(api: ApiClient, kv: KeyValueStore): Promise<{ offline: boolean }> {
  const { pendingRefreshToken } = await api.logout();
  if (pendingRefreshToken) await queuePendingLogout(kv, pendingRefreshToken);
  return { offline: !!pendingRefreshToken };
}

// ---------------------------------------------------------------------------
// Bộ nhớ đệm dữ liệu để hiển thị khi không có mạng (JSON + thời điểm lưu).
// ---------------------------------------------------------------------------

export interface Cached<T> {
  data: T;
  savedAt: number;
}

export async function readCache<T>(kv: KeyValueStore, key: string): Promise<Cached<T> | null> {
  try {
    const raw = await kv.get(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as Cached<T>;
    return v && typeof v.savedAt === 'number' ? v : null;
  } catch {
    return null;
  }
}

export async function writeCache<T>(kv: KeyValueStore, key: string, data: T): Promise<void> {
  try {
    await kv.set(key, JSON.stringify({ data, savedAt: Date.now() } satisfies Cached<T>));
  } catch {
    // Bộ nhớ đầy hoặc bị chặn: bỏ qua, chỉ mất khả năng xem khi offline.
  }
}

/** Đường dẫn tương đối của server (avatar…) → URL đầy đủ. */
export function resolveServerUrl(baseUrl: string, path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path) || path.startsWith('data:')) return path;
  return `${baseUrl.replace(/\/+$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** Chữ cái đầu cho avatar mặc định: "Nguyễn An" → "NA". */
export function initials(firstName?: string | null, lastName?: string | null): string {
  const a = (lastName ?? '').trim().charAt(0);
  const b = (firstName ?? '').trim().charAt(0);
  return (a + b).toUpperCase() || '?';
}

/**
 * Kiểm tra ô "Email hoặc số điện thoại" trước khi gọi API đăng nhập / quên mật khẩu.
 * Chấp nhận email, số điện thoại 10 số bắt đầu bằng 0, hoặc tên đăng nhập (vd. tài khoản Controller "admin").
 */
export function accountInputError(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Nhập email hoặc số điện thoại';
  if (v.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : 'Email không hợp lệ';
  if (/^\+?\d[\d\s]*$/.test(v)) return /^0\d{9}$/.test(v.replace(/\s/g, '')) ? null : 'Số điện thoại gồm 10 số, bắt đầu bằng 0';
  return /^[A-Za-z0-9_.]{3,32}$/.test(v) ? null : 'Email hoặc số điện thoại không hợp lệ';
}
