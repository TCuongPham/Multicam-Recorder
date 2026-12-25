import { PrismaClient } from '@prisma/client';

const databaseUrl = process.env.DATABASE_URL ?? 'file:./dev.db';

// SQLite chỉ cho một kết nối ghi tại một thời điểm. Dùng đúng một kết nối để các lệnh ghi xếp hàng
// trong Prisma, thay vì tranh khóa file rồi timeout (P1008) khi nhiều Remote cùng sync và upload.
// Trong $transaction chỉ được dùng `tx`: gọi `prisma` ở đó sẽ chờ chính kết nối đang bị giữ.
export const prisma = new PrismaClient({
  datasourceUrl: databaseUrl + (databaseUrl.includes('?') ? '&' : '?') + 'connection_limit=1',
});

export async function initDb() {
  await prisma.$connect();
  // WAL: nhiều máy sync 3–5 giây/lần, cho phép đọc song song khi đang ghi.
  await prisma.$queryRawUnsafe('PRAGMA journal_mode=WAL;');
  await prisma.$queryRawUnsafe('PRAGMA busy_timeout=5000;');
}
