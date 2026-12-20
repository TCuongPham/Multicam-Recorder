import { useEffect, useState } from 'react';

/** Chế độ màu: theo hệ thống, sáng hoặc tối. Lưu trên trình duyệt (không theo tài khoản, không đồng bộ với app). */
export type ThemePref = 'system' | 'light' | 'dark';

const KEY = 'ui.theme';
const listeners = new Set<(p: ThemePref) => void>();
const media = window.matchMedia('(prefers-color-scheme: light)');

export function getThemePref(): ThemePref {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

/** Chế độ đang hiển thị thực tế (đã tính "theo hệ thống"). */
export function resolvedTheme(pref = getThemePref()): 'light' | 'dark' {
  return pref === 'system' ? (media.matches ? 'light' : 'dark') : pref;
}

function apply(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
  // Màu thanh trình duyệt (điện thoại) theo chế độ đang hiển thị.
  const color = resolvedTheme(pref) === 'light' ? '#f4f5fa' : '#0e1015';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
}

export function setThemePref(pref: ThemePref) {
  if (pref === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, pref);
  apply(pref);
  listeners.forEach((l) => l(pref));
}

/** Gọi một lần lúc khởi động (index.html đã đặt data-theme sớm để không nháy màu). */
export function initTheme() {
  apply(getThemePref());
  media.addEventListener('change', () => {
    if (getThemePref() === 'system') {
      apply('system');
      listeners.forEach((l) => l('system'));
    }
  });
  // Đổi ở tab khác.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      apply(getThemePref());
      listeners.forEach((l) => l(getThemePref()));
    }
  });
}

export function useTheme() {
  const [pref, setPref] = useState(getThemePref);
  const [, force] = useState(0);
  useEffect(() => {
    const l = (p: ThemePref) => {
      setPref(p);
      force((n) => n + 1);
    };
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return { pref, resolved: resolvedTheme(pref), setPref: setThemePref };
}
