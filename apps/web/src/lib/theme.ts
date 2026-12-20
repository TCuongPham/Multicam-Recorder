import { useEffect, useState } from 'react';

/** Chế độ tối bật/tắt (mặc định bật). Lưu trên trình duyệt (không theo tài khoản, không đồng bộ với app). */
export type Theme = 'light' | 'dark';

const KEY = 'ui.theme';
const listeners = new Set<(t: Theme) => void>();

export function getTheme(): Theme {
  return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
}

function apply(t: Theme) {
  document.documentElement.setAttribute('data-theme', t);
  // Màu thanh trình duyệt (điện thoại).
  const color = t === 'light' ? '#f4f5fa' : '#0e1015';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
}

export function setTheme(t: Theme) {
  localStorage.setItem(KEY, t);
  apply(t);
  listeners.forEach((l) => l(t));
}

/** Gọi một lần lúc khởi động (index.html đã đặt data-theme sớm để không nháy màu). */
export function initTheme() {
  apply(getTheme());
  // Đổi ở tab khác.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      const t = getTheme();
      apply(t);
      listeners.forEach((l) => l(t));
    }
  });
}

export function useTheme() {
  const [theme, setState] = useState(getTheme);
  useEffect(() => {
    listeners.add(setState);
    return () => void listeners.delete(setState);
  }, []);
  return { theme, setTheme };
}
