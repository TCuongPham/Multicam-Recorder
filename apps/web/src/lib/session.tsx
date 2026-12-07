import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { flushPendingLogouts, logoutEverywhereSafe, type CheckVerifyResult, type LoginResult, type UserInfo } from '@multicam/shared';
import { api, clearTabCache, clearUserCache, loadSession, localKv, onSessionExpired, saveSession, type Session } from './platform';
import { resubscribeIfEnabled } from './push';
import { startRemoteRuntime, stopRemoteRuntime, type RemoteRuntime } from './remoteRuntime';

interface SessionContextValue {
  session: Session | null;
  runtime: RemoteRuntime | null;
  notice: string | null;
  setNotice: (msg: string | null) => void;
  signIn: (res: LoginResult | CheckVerifyResult) => void;
  signOut: (opts?: { callApi?: boolean; message?: string }) => Promise<void>;
  /** Cập nhật hồ sơ / tên camera đang lưu trên máy (sau khi server đã nhận). */
  updateSession: (patch: { user?: UserInfo; cameraName?: string }) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/** Trạng thái mạng của trình duyệt (online/offline). */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [notice, setNotice] = useState<string | null>(null);
  const revokedRef = useRef<() => void>(() => undefined);

  // Tạo "máy Remote" ngay trong lần render đầu (idempotent theo deviceId) để màn hình không gặp runtime null.
  const runtime: RemoteRuntime | null = useMemo(
    () =>
      session?.role === 'remote'
        ? startRemoteRuntime({
            deviceId: session.deviceId,
            userId: session.user.id,
            cameraName: session.cameraName,
            onSessionRevoked: () => revokedRef.current(),
          })
        : null,
    // Chỉ tạo lại khi đổi thiết bị/tài khoản, không phải khi sửa hồ sơ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session?.deviceId, session?.role],
  );

  const signOut = useCallback(
    async (opts: { callApi?: boolean; message?: string } = {}) => {
      const s = loadSession();
      if (opts.callApi !== false && s) {
        // Luôn đăng xuất được kể cả khi mất mạng: phiên trên máy bị xóa ngay; server tự rời phòng
        // và gỡ đăng ký thông báo khi nhận được yêu cầu (gửi bù khi có mạng trở lại).
        const { offline } = await logoutEverywhereSafe(api, localKv);
        if (offline && !opts.message) opts = { ...opts, message: 'Đã đăng xuất (ngoại tuyến)' };
      } else {
        await api.logout().catch(() => undefined);
      }
      stopRemoteRuntime();
      saveSession(null);
      // Dữ liệu đã lưu của tài khoản này không được lộ sang tài khoản đăng nhập sau.
      clearTabCache('videos.cache.');
      if (s) clearUserCache(s.user.id);
      queryClient.clear();
      setSession(null);
      if (opts.message) setNotice(opts.message);
    },
    [queryClient],
  );

  useEffect(() => {
    onSessionExpired(() => void signOut({ callApi: false, message: 'Phiên đã hết hạn' }));
  }, [signOut]);

  revokedRef.current = () => void signOut({ callApi: false, message: 'Phiên đã hết hạn' });

  // Gửi bù các lần đăng xuất lúc mất mạng: khi mở trang và mỗi khi có mạng trở lại.
  useEffect(() => {
    const flush = () => void flushPendingLogouts(api, localKv);
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, []);

  // Đã bật thông báo từ trước → đăng ký lại cho tài khoản vừa đăng nhập.
  useEffect(() => {
    if (session) void resubscribeIfEnabled();
  }, [session?.user.id, session?.deviceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = useCallback((res: LoginResult | CheckVerifyResult) => {
    const user = 'user' in res && res.user ? res.user : null;
    const device = res.device;
    if (!user || !device) throw new Error('Thiếu thông tin tài khoản hoặc thiết bị');
    const s: Session = { user, role: res.account_role, deviceId: device.device_id, cameraName: device.camera_name };
    saveSession(s);
    setNotice(null);
    setSession(s);
  }, []);

  const updateSession = useCallback((patch: { user?: UserInfo; cameraName?: string }) => {
    setSession((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...(patch.user ? { user: patch.user } : {}), ...(patch.cameraName ? { cameraName: patch.cameraName } : {}) };
      saveSession(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ session, runtime, notice, setNotice, signIn, signOut, updateSession }),
    [session, runtime, notice, signIn, signOut, updateSession],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
