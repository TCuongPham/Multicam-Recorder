import crypto from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const storageDir = path.resolve(root, process.env.STORAGE_DIR ?? './storage');

/**
 * Khóa ký JWT và URL media. Biết khóa này là tự ký được token Controller, nên không dùng giá trị mẫu
 * công khai trong repo: chưa cấu hình thì sinh ngẫu nhiên một lần và lưu ở storage/jwt-secret.
 */
function loadJwtSecret(): string {
  const configured = process.env.JWT_SECRET;
  if (configured && configured !== 'change-me') return configured;
  const file = path.join(storageDir, 'jwt-secret');
  if (existsSync(file)) return readFileSync(file, 'utf8');
  const secret = crypto.randomBytes(32).toString('hex');
  mkdirSync(storageDir, { recursive: true });
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

export const env = {
  root,
  port: Number(process.env.PORT ?? 3000),
  httpsPort: Number(process.env.HTTPS_PORT ?? 3443),
  jwtSecret: loadJwtSecret(),
  storageDir,
  certDir: path.resolve(root, 'certs'),
  webDist: path.resolve(root, '../web/dist'),
  accessTtlSeconds: 3600,
  refreshTtlDays: 30,
  inviteTtlMinutes: 10,
  uploadTtlHours: 2,
  downloadTicketMinutes: 10,
  signedUrlSeconds: 6 * 3600,
};

export const dirs = {
  uploads: path.join(env.storageDir, 'uploads'),
  videos: path.join(env.storageDir, 'videos'),
  avatars: path.join(env.storageDir, 'avatars'),
};
