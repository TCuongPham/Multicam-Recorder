import { emailSchema, phoneSchema } from '@multicam/shared';

const USERNAME_RE = /^[A-Za-z0-9._-]{3,50}$/;
const PHONE_LIKE_RE = /^\+?\d[\d\s]*$/;

/**
 * Kiểm tra ô tài khoản trước khi gọi API: email, số điện thoại 10 số bắt đầu bằng 0,
 * hoặc (khi `allowUsername`) tên đăng nhập thường (vd. tài khoản Controller `admin`).
 * Trả về thông báo lỗi, hoặc null nếu hợp lệ.
 */
export function validateAccount(raw: string, allowUsername = false): string | null {
  const v = raw.trim();
  if (!v) return allowUsername ? 'Nhập tài khoản' : 'Nhập email hoặc số điện thoại';
  if (PHONE_LIKE_RE.test(v)) {
    return phoneSchema.safeParse(v.replace(/\s/g, '')).success ? null : 'Số điện thoại gồm 10 số, bắt đầu bằng 0';
  }
  if (v.includes('@')) return emailSchema.safeParse(v).success ? null : 'Email không hợp lệ';
  if (allowUsername && USERNAME_RE.test(v)) return null;
  return allowUsername ? 'Tài khoản không hợp lệ' : 'Email không hợp lệ';
}

/** Mật khẩu khi đăng nhập: chỉ bắt buộc và ≤ 20 ký tự (tài khoản mẫu `admin`/`admin` ngắn hơn 6). */
export function validateLoginPassword(v: string): string | null {
  if (!v) return 'Nhập mật khẩu';
  if (v.length > 20) return 'Tối đa 20 ký tự';
  return null;
}

/** Lỗi đầu tiên của một schema zod (dùng cho ô nhập đơn lẻ). */
export function firstIssue(result: { success: boolean; error?: { issues: { message: string }[] } }, fallback: string): string | null {
  if (result.success) return null;
  return result.error?.issues[0]?.message ?? fallback;
}
