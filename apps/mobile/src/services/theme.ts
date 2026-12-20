import { Appearance } from 'react-native';
import { Emitter } from '@multicam/shared';
import { applyScheme, getScheme, resolveScheme, type ColorScheme, type ThemePref } from '../ui/theme';
import { kv } from './storage';

/**
 * Chế độ sáng/tối của app: theo hệ thống, sáng hoặc tối. Lưu trên máy (không đồng bộ với web).
 * Đổi chế độ: ghi đè bảng màu tại chỗ + App dựng lại cây màn hình (key theo scheme).
 */
const KEY = 'ui.theme';

export interface ThemeState {
  pref: ThemePref;
  scheme: ColorScheme;
}

let state: ThemeState = { pref: 'system', scheme: getScheme() };
const emitter = new Emitter<ThemeState>();

function update(pref: ThemePref) {
  applyScheme(resolveScheme(pref));
  state = { pref, scheme: getScheme() };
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
      update(v === 'light' || v === 'dark' ? v : 'system');
      Appearance.addChangeListener(() => {
        if (state.pref === 'system') update('system');
      });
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

export async function setThemePref(pref: ThemePref): Promise<void> {
  returnToSettings = resolveScheme(pref) !== getScheme();
  update(pref);
  if (pref === 'system') await kv.remove(KEY);
  else await kv.set(KEY, pref);
}
