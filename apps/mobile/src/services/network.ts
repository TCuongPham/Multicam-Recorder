import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { Emitter, flushPendingLogouts } from '@multicam/shared';
import { api } from './api';
import { kv } from './storage';

/**
 * Trạng thái mạng (NetInfo). Chỉ dựa vào isConnected: máy chủ thường ở trong LAN không có Internet,
 * nên isInternetReachable = false không có nghĩa là mất kết nối tới máy chủ.
 */
const emitter = new Emitter<boolean>();
let online = true;

export const network = {
  subscribe: emitter.subscribe,
  /** true = đang có mạng. */
  getState: (): boolean => online,
};

export function isOnline(): boolean {
  return online;
}

/** Gửi bù các lần đăng xuất lúc mất mạng (thu hồi refresh token cũ). */
export function flushLogouts() {
  void flushPendingLogouts(api, kv).catch(() => undefined);
}

function apply(s: NetInfoState) {
  const next = s.isConnected !== false;
  if (next === online) return;
  const cameBack = !online && next;
  online = next;
  emitter.emit(online);
  if (cameBack) flushLogouts();
}

let started = false;
/** Gọi một lần lúc khởi động ứng dụng. */
export function startNetwork() {
  if (started) return;
  started = true;
  NetInfo.addEventListener(apply);
  void NetInfo.fetch()
    .then(apply)
    .catch(() => undefined);
  flushLogouts();
}
