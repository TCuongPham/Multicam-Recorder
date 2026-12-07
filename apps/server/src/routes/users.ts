import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import { Codes, MAX_AVATAR_BYTES, pushSubscribeSchema, pushUnsubscribeSchema, updateDeviceSchema, updateProfileSchema } from '@multicam/shared';
import { prisma } from '../db';
import { dirs } from '../env';
import { newId } from '../lib/ids';
import { fail, parse, send } from '../lib/http';
import { auth, requireAuth } from '../middleware/auth';
import { vapidPublicKey } from '../services/push';
import { activeMembership, touchMember } from '../services/rooms';
import { userInfo } from '../services/tokens';

/** Mở rộng ngoài 28 API: sửa hồ sơ, ảnh đại diện, đổi tên camera, đăng ký push notification. */
export const usersRouter = Router();

const AVATAR_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

async function removeAvatarFile(file: string | null) {
  if (file) await fs.rm(path.join(dirs.avatars, path.basename(file)), { force: true }).catch(() => undefined);
}

// Hồ sơ hiện tại (để làm mới thông tin khi mở Cài đặt).
usersRouter.get('/users/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: auth(req).userId } });
  if (!user) throw fail(Codes.USER_NOT_VALIDATED);
  send(res, userInfo(user));
});

// Chỉ đổi họ tên. Email / số điện thoại là tài khoản đăng nhập, vai trò do hệ thống cấp → không cho sửa.
usersRouter.put('/users/me', requireAuth, async (req, res) => {
  const body = parse(updateProfileSchema, req.body);
  const user = await prisma.user.update({ where: { id: auth(req).userId }, data: { firstName: body.first_name, lastName: body.last_name } });
  send(res, userInfo(user));
});

// Ảnh đại diện: thân request là ảnh (JPEG/PNG/WebP) tối đa 2 MB.
usersRouter.put('/users/me/avatar', requireAuth, express.raw({ type: Object.keys(AVATAR_TYPES), limit: MAX_AVATAR_BYTES }), async (req, res) => {
  const a = auth(req);
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim();
  const ext = AVATAR_TYPES[type];
  if (!ext) throw fail(Codes.PARAM_TYPE_INVALID, { field: 'content-type' });
  const data = req.body as Buffer;
  if (!Buffer.isBuffer(data) || data.length < 32) throw fail(Codes.PARAM_VALUE_INVALID, { field: 'image' });
  if (data.length > MAX_AVATAR_BYTES) throw fail(Codes.FILE_TOO_BIG);
  await fs.mkdir(dirs.avatars, { recursive: true });
  const file = `${a.userId}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  await fs.writeFile(path.join(dirs.avatars, file), data);
  const prev = await prisma.user.findUniqueOrThrow({ where: { id: a.userId }, select: { avatarPath: true } });
  const user = await prisma.user.update({ where: { id: a.userId }, data: { avatarPath: file } });
  await removeAvatarFile(prev.avatarPath);
  send(res, userInfo(user));
});

usersRouter.delete('/users/me/avatar', requireAuth, async (req, res) => {
  const a = auth(req);
  const prev = await prisma.user.findUniqueOrThrow({ where: { id: a.userId }, select: { avatarPath: true } });
  const user = await prisma.user.update({ where: { id: a.userId }, data: { avatarPath: null } });
  await removeAvatarFile(prev.avatarPath);
  send(res, userInfo(user));
});

// Ảnh đại diện công khai theo tên file ngẫu nhiên (không đoán được).
usersRouter.get('/avatars/:file', async (req, res) => {
  const file = path.basename(String(req.params.file));
  if (!/^[\w-]+\.(jpg|png|webp)$/.test(file)) return res.status(404).end();
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(path.join(dirs.avatars, file), (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// Đổi tên camera của thiết bị: đồng bộ cả tên đang hiện trong phòng (Controller thấy ngay).
usersRouter.put('/devices/:device_id', requireAuth, async (req, res) => {
  const a = auth(req);
  const body = parse(updateDeviceSchema, req.body);
  const device = await prisma.device.findFirst({ where: { id: String(req.params.device_id), userId: a.userId } });
  if (!device) throw fail(Codes.NOT_ACCESS, { field: 'device_id' });
  await prisma.device.update({ where: { id: device.id }, data: { cameraName: body.camera_name } });
  const membership = await activeMembership(device.id);
  if (membership) await touchMember(membership.roomId, membership.id, (rev) => ({ cameraName: body.camera_name, updatedRev: rev }));
  send(res, { camera_name: body.camera_name });
});

// ---------- Push notification ----------
usersRouter.get('/push/key', requireAuth, (_req, res) => {
  send(res, { public_key: vapidPublicKey() });
});

usersRouter.post('/push/subscribe', requireAuth, async (req, res) => {
  const a = auth(req);
  const body = parse(pushSubscribeSchema, req.body);
  if (body.kind === 'web' && !body.keys) throw fail(Codes.PARAM_NOT_ENOUGH, { field: 'keys' });
  if (body.kind === 'expo' && !/^Expo(nent)?PushToken\[.+\]$/.test(body.endpoint)) throw fail(Codes.PARAM_VALUE_INVALID, { field: 'endpoint' });
  const data = { userId: a.userId, deviceId: a.deviceId, kind: body.kind, p256dh: body.keys?.p256dh ?? null, auth: body.keys?.auth ?? null };
  const sub = await prisma.pushSubscription.upsert({
    where: { endpoint: body.endpoint },
    create: { id: newId('ps', 10), endpoint: body.endpoint, ...data },
    update: data,
  });
  send(res, { id: sub.id });
});

usersRouter.post('/push/unsubscribe', requireAuth, async (req, res) => {
  const body = parse(pushUnsubscribeSchema, req.body);
  await prisma.pushSubscription.deleteMany({ where: { endpoint: body.endpoint, userId: auth(req).userId } });
  send(res, {});
});
