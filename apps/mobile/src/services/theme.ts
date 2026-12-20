import { Emitter } from '@multicam/shared';
import { applyScheme, getScheme, type ColorScheme } from '../ui/theme';
import { kv } from './storage';

/**
 * Chế độ tối bật/tắt (mặc định bật). Lưu trên máy, không đồng bộ với web, không theo hệ thống.
 * Đổi chế độ: ghi đè bảng màu tại chỗ + App dựng lại cây màn hình (key theo scheme).
 */
const KEY = 'ui.theme';

export interface ThemeState {
  scheme: ColorScheme;
}

let state: ThemeState = { scheme: getScheme() };
const emitter = new Emitter<ThemeState>();

function update(next: ColorScheme) {
  applyScheme(next);
  state = { scheme: getScheme() };
  emitter.emit(state);
}

export const themeStore = {
  subscribe: emitter.subscribe,
  getState: (): ThemeState => state,
};

let loaded: Promise<void> | null = null;
/** Đọc lựa chọn đã lưu (gọi một lần lúc mở app, trước khi vẽ màn hình đầu tiên). */
export function loadTheme(): Promise<void> {
  if (!loaded) {
    loaded = (async () => {
      const v = await kv.get(KEY).catch(() => null);
      update(v === 'light' ? 'light' : 'dark');
    })();
  }
  return loaded;
}

/** Đổi trong Cài đặt → sau khi dựng lại màn hình thì quay về tab Cài đặt. */
let returnToSettings = false;
export function consumeReturnToSettings(): boolean {
  const v = returnToSettings;
  returnToSettings = false;
  return v;
}

export async function setDarkMode(on: boolean): Promise<void> {
  const next: ColorScheme = on ? 'dark' : 'light';
  returnToSettings = next !== getScheme();
  update(next);
  await kv.set(KEY, next);
}
