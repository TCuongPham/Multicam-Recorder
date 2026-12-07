import * as Network from 'expo-network';
import { Codes } from '@multicam/shared';

export const SERVER_PORT = 3000;
const PROBE_TIMEOUT_MS = 1500;
const CONCURRENCY = 48;

/** true nếu IP thuộc dải mạng nội bộ (192.168.x.x, 10.x.x.x, 172.16–31.x.x). */
function isPrivateIPv4(ip: string): boolean {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return p[0] === 10 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31);
}

/** Gọi /health của một địa chỉ; true nếu đó đúng là server Multi-Cam (code 1000 + server_time). */
async function probe(url: string, outer: AbortSignal): Promise<boolean> {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  outer.addEventListener('abort', onAbort);
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/health`, { signal: ctrl.signal });
    const json = (await res.json()) as { code?: string; data?: { server_time?: string } };
    return json.code === Codes.OK && typeof json.data?.server_time === 'string';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    outer.removeEventListener('abort', onAbort);
  }
}

/**
 * Tìm máy chủ trong cùng mạng Wi-Fi: lấy IP của điện thoại, rồi dò cổng 3000 trên cả dải /24
 * (x.x.x.1 → x.x.x.254). Trả về URL của máy đầu tiên trả lời đúng, hoặc null nếu không thấy.
 * Ném lỗi khi điện thoại không ở trong mạng LAN (đang dùng 4G, chưa bắt Wi-Fi…).
 */
export async function discoverServer(port = SERVER_PORT): Promise<string | null> {
  const ip = await Network.getIpAddressAsync();
  if (!isPrivateIPv4(ip)) throw new Error(`Điện thoại chưa ở trong mạng Wi-Fi nội bộ (IP: ${ip || 'không có'})`);
  const prefix = ip.split('.').slice(0, 3).join('.');
  const self = Number(ip.split('.')[3]);
  const hosts = Array.from({ length: 254 }, (_, i) => i + 1).filter((h) => h !== self);

  const stop = new AbortController();
  let found: string | null = null;
  let next = 0;
  async function worker() {
    while (!found && next < hosts.length) {
      const url = `http://${prefix}.${hosts[next++]}:${port}`;
      if (await probe(url, stop.signal)) {
        found ??= url;
        stop.abort(); // thấy rồi → hủy các lượt dò còn lại
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return found;
}
