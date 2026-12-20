// Tạo chứng chỉ HTTPS cho mạng LAN (kèm mọi IP hiện có của máy).
// - Có mkcert (https://github.com/FiloSottile/mkcert): chứng chỉ do CA riêng của máy ký → trình duyệt tin cậy,
//   không còn cảnh báo và Web Push chạy được qua https. File rootCA.pem (chỉ phần công khai) được chép vào certs/
//   và phát ở /ca.pem để cài lên điện thoại / máy khác.
// - Không có mkcert: tạo chứng chỉ tự ký như trước (vẫn dùng được HTTPS, nhưng có cảnh báo và không có Web Push).
// Ép dùng tự ký: npm run cert -w @multicam/server -- --self-signed
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import selfsigned from 'selfsigned';

const certDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../certs');
fs.mkdirSync(certDir, { recursive: true });
const keyFile = path.join(certDir, 'key.pem');
const certFile = path.join(certDir, 'cert.pem');
const caFile = path.join(certDir, 'rootCA.pem');

const ips = Object.values(os.networkInterfaces())
  .flat()
  .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === 'IPv4')
  .map((i) => i.address);
const names = ['localhost', 'multicam.local', ...ips];

const mkcertBin = process.env.MKCERT ?? 'mkcert';
// Chỉ cài CA vào kho hệ thống + Firefox (bỏ Java keystore: thường thiếu quyền ghi và dự án không cần).
const run = (args: string[]) =>
  spawnSync(mkcertBin, args, { encoding: 'utf8', env: { ...process.env, TRUST_STORES: process.env.TRUST_STORES ?? 'system,nss' } });

function withMkcert(): boolean {
  if (process.argv.includes('--self-signed')) return false;
  const probe = run(['-CAROOT']);
  if (probe.status !== 0 || !probe.stdout.trim()) return false;

  // Cài CA vào kho tin cậy của máy này (lần đầu Windows sẽ hỏi xác nhận).
  const install = run(['-install']);
  if (install.status !== 0) {
    console.error('mkcert -install lỗi:\n' + (install.stderr || install.stdout));
    return false;
  }
  const make = run(['-cert-file', certFile, '-key-file', keyFile, ...names]);
  if (make.status !== 0) {
    console.error('mkcert lỗi:\n' + (make.stderr || make.stdout));
    return false;
  }
  // Chỉ chép rootCA.pem (công khai). TUYỆT ĐỐI không chép rootCA-key.pem.
  const caroot = run(['-CAROOT']).stdout.trim();
  fs.copyFileSync(path.join(caroot, 'rootCA.pem'), caFile);
  return true;
}

if (withMkcert()) {
  console.log(`Đã tạo chứng chỉ bằng mkcert tại ${certDir} cho: ${names.join(', ')}`);
  console.log('Máy này đã tin cậy chứng chỉ. Máy khác: mở http://<IP>:3000/ca.pem để tải và cài CA (xem README).');
} else {
  if (fs.existsSync(caFile)) fs.rmSync(caFile);
  const pems = selfsigned.generate([{ name: 'commonName', value: 'multicam.local' }], {
    keySize: 2048,
    days: 825,
    algorithm: 'sha256',
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [{ type: 2, value: 'localhost' }, { type: 2, value: 'multicam.local' }, ...ips.map((ip) => ({ type: 7, ip }))],
      },
    ],
  });
  fs.writeFileSync(keyFile, pems.private);
  fs.writeFileSync(certFile, pems.cert);
  console.log(`Đã tạo chứng chỉ TỰ KÝ tại ${certDir} cho: localhost, ${ips.join(', ')}`);
  console.log('Trình duyệt sẽ cảnh báo và Web Push không chạy qua https. Cài mkcert (winget install FiloSottile.mkcert) rồi chạy lại để có chứng chỉ được tin cậy.');
}
