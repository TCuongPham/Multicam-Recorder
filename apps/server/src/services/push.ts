import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';
import type { NotifyMessage } from '@multicam/shared';
import { prisma } from '../db';
import { env } from '../env';
import { emitNotify, isAppActive } from './realtime';

/**
 * Push notification:
 * - Web Push (chuẩn VAPID) cho trình duyệt: khóa VAPID tự sinh lần đầu và lưu ở storage/vapid.json.
 * - Expo Push cho app di động: gửi tới https://exp.host (server cần Internet; app cần cấu hình EAS + FCM/APNs).
 * - Socket 'notify': app đang chạy tự hiện thông báo cục bộ (không cần Internet / Firebase / APNs).
 *   App đang mở trên màn hình thì không gửi Expo Push nữa để không bị trùng.
 * Gửi lỗi không bao giờ làm hỏng API gọi nó; địa chỉ đã hết hạn (404/410, DeviceNotRegistered) bị xóa.
 */

export type PushMessage = NotifyMessage;

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let vapid: VapidKeys | null = null;

function loadVapid(): VapidKeys | null {
  if (vapid) return vapid;
  try {
    const file = path.join(env.storageDir, 'vapid.json');
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
      vapid = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    } else if (existsSync(file)) {
      vapid = JSON.parse(readFileSync(file, 'utf8')) as VapidKeys;
    } else {
      vapid = webpush.generateVAPIDKeys();
      writeFileSync(file, JSON.stringify(vapid, null, 2));
    }
    webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:admin@multicam.local', vapid.publicKey, vapid.privateKey);
    return vapid;
  } catch (e) {
    console.error('[push] không tạo được khóa VAPID', e);
    return null;
  }
}

export function vapidPublicKey(): string | null {
  return loadVapid()?.publicKey ?? null;
}

async function sendWeb(sub: { id: string; endpoint: string; p256dh: string | null; auth: string | null }, msg: PushMessage) {
  if (!loadVapid() || !sub.p256dh || !sub.auth) return;
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(msg), { TTL: 3600 });
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
  }
}

async function sendExpo(all: { id: string; endpoint: string; deviceId: string | null }[], msg: PushMessage) {
  const subs = all.filter((s) => !isAppActive(s.deviceId));
  if (!subs.length) return;
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(subs.map((s) => ({ to: s.endpoint, title: msg.title, body: msg.body, sound: 'default', data: { url: msg.url, tag: msg.tag } }))),
      signal: AbortSignal.timeout(8000),
    });
    const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
    await Promise.all(
      (json.data ?? []).map((r, i) =>
        r.status === 'error' && r.details?.error === 'DeviceNotRegistered'
          ? prisma.pushSubscription.delete({ where: { id: subs[i].id } }).catch(() => undefined)
          : undefined,
      ),
    );
  } catch {
    // Server không có Internet: bỏ qua.
  }
}

/** Gửi tới mọi thiết bị đã bật thông báo của các tài khoản (trừ thiết bị gây ra sự kiện nếu có). */
export function notifyUsers(userIds: string[], msg: PushMessage, opts: { exceptDeviceId?: string | null } = {}) {
  if (!userIds.length) return;
  emitNotify({ userIds: [...new Set(userIds)], exceptDeviceId: opts.exceptDeviceId }, msg);
  void (async () => {
    const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: [...new Set(userIds)] } } });
    const targets = subs.filter((s) => !opts.exceptDeviceId || s.deviceId !== opts.exceptDeviceId);
    await Promise.all(targets.filter((s) => s.kind === 'web').map((s) => sendWeb(s, msg)));
    await sendExpo(targets.filter((s) => s.kind === 'expo'), msg);
  })().catch((e) => console.error('[push]', e));
}

/** Gửi tới chủ các thiết bị (máy Remote). */
export function notifyDevices(deviceIds: string[], msg: PushMessage) {
  if (!deviceIds.length) return;
  emitNotify({ deviceIds }, msg);
  void (async () => {
    const subs = await prisma.pushSubscription.findMany({ where: { deviceId: { in: deviceIds } } });
    await Promise.all(subs.filter((s) => s.kind === 'web').map((s) => sendWeb(s, msg)));
    await sendExpo(subs.filter((s) => s.kind === 'expo'), msg);
  })().catch((e) => console.error('[push]', e));
}

/** Mọi tài khoản Controller (dùng khi clip mới được tải lên). */
export async function controllerIds(): Promise<string[]> {
  return (await prisma.user.findMany({ where: { role: 'controller' }, select: { id: true } })).map((u) => u.id);
}
