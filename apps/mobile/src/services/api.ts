import { ApiClient, ApiError, Codes } from '@multicam/shared';
import { getServerUrl, tokenStore } from './storage';

type Listener = () => void;
const expiredListeners = new Set<Listener>();

/** Gọi khi refresh token thất bại (9998 hai lần) → xóa phiên và về màn Đăng nhập. */
export function onSessionExpired(fn: Listener): () => void {
  expiredListeners.add(fn);
  return () => expiredListeners.delete(fn);
}

/** ApiClient dùng chung cho cả app (một instance duy nhất, sống ngoài màn hình). */
const REQUEST_TIMEOUT_MS = 20_000;

/**
 * fetch có giới hạn thời gian: khi không tới được server, request báo lỗi sau 20 giây
 * thay vì treo vô hạn (nút Đăng nhập quay mãi). Request đã có signal riêng thì giữ nguyên.
 */
const fetchWithTimeout: typeof fetch = async (input, init) => {
  // Body nhị phân (mảnh upload 5 MB) có thể lâu trên mạng chậm → không áp giới hạn.
  if (init?.signal || (init?.body !== undefined && typeof init.body !== 'string')) return fetch(input, init);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error(`Không kết nối được máy chủ ${getServerUrl()} (quá ${REQUEST_TIMEOUT_MS / 1000} giây)`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

export const api = new ApiClient({
  baseUrl: getServerUrl,
  fetchImpl: fetchWithTimeout,
  tokens: tokenStore,
  onSessionExpired: () => {
    for (const fn of expiredListeners) fn();
  },
});

/** Thông báo lỗi thân thiện cho người dùng. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'NETWORK') return 'Không kết nối được máy chủ';
    if (e.code === Codes.PARAM_VALUE_INVALID && e.field === 'password') return 'Sai mật khẩu';
    if (e.code === Codes.PARAM_VALUE_INVALID && e.field === 'old_password') return 'Sai mật khẩu';
    return e.userMessage;
  }
  const msg = (e as Error)?.message;
  return msg ? String(msg) : 'Đã xảy ra lỗi';
}

export function isApiError(e: unknown, code?: string): e is ApiError {
  return e instanceof ApiError && (code === undefined || e.code === code);
}
