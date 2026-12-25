import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/security';

const prisma = new PrismaClient();

// Tài khoản Controller duy nhất do nhà phát hành cấp sẵn: admin / admin (dùng cho bài tập lớn).
// Triển khai thật hoặc quên mật khẩu: đặt ADMIN_PASSWORD trong .env rồi chạy lại db:seed.
async function main() {
  const existing = await prisma.user.findFirst({ where: { role: 'controller' } });
  const newPassword = process.env.ADMIN_PASSWORD;
  if (existing && newPassword) {
    await prisma.user.update({ where: { id: existing.id }, data: { passwordHash: await hashPassword(newPassword) } });
    await prisma.authSession.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
    console.log('Đã đặt lại mật khẩu Controller và đăng xuất mọi thiết bị của tài khoản này');
    return;
  }
  if (existing) {
    console.log(`Controller đã tồn tại: ${existing.username}`);
    return;
  }
  await prisma.user.create({
    data: {
      id: 'u_controller',
      username: 'admin',
      firstName: 'Admin',
      lastName: 'Controller',
      email: 'admin@multicam.local',
      passwordHash: await hashPassword(newPassword || 'admin'),
      role: 'controller',
      active: true,
      storageQuota: 500n * 1024n * 1024n * 1024n,
    },
  });
  console.log(`Đã tạo tài khoản Controller: admin / ${newPassword ? '(theo ADMIN_PASSWORD)' : 'admin'}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
