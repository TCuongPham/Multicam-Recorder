import { Link, NavLink, Navigate, Outlet, Route, Routes } from 'react-router';
import { useStore } from '@multicam/shared/react';
import { ForgotPage, LoginPage, SignupPage, VerifyPage } from './pages/AuthPages';
import { CameraPage } from './pages/CameraPage';
import { LibraryPage } from './pages/LibraryPage';
import { RemoteLibraryPage } from './pages/RemoteLibraryPage';
import { RoomPage } from './pages/RoomPage';
import { SettingsPage } from './pages/SettingsPage';
import { useOnline, useSession } from './lib/session';
import { Avatar } from './components/ui';
import { IconMoon, IconSun, Logo } from './components/icons';
import { useTheme } from './lib/theme';
import type { RemoteRuntime } from './lib/remoteRuntime';

function RecordingDot({ runtime }: { runtime: RemoteRuntime }) {
  const s = useStore(runtime.agent);
  if (s.recordingState !== 'recording') return null;
  return <span className="rec-dot" title="Đang quay" />;
}

function Shell() {
  const { session, runtime } = useSession();
  const online = useOnline();
  if (!session) return <Navigate to="/login" replace />;
  const isController = session.role === 'controller';
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          Multi-Cam
          <span className={`role role-${session.role}`}>{isController ? 'Controller' : 'Remote'}</span>
          {runtime ? <RecordingDot runtime={runtime} /> : null}
        </div>
        <nav className="nav">
          {isController ? (
            <>
              <NavLink to="/room">Điều khiển</NavLink>
              <NavLink to="/library">Thư viện</NavLink>
            </>
          ) : (
            <>
              <NavLink to="/camera">Camera</NavLink>
              <NavLink to="/my-library">Thư viện</NavLink>
            </>
          )}
          <NavLink to="/settings">Cài đặt</NavLink>
        </nav>
        {!online ? <span className="offline-pill">Ngoại tuyến</span> : null}
        <ThemeToggle />
        <Link to="/settings" className="user-chip" title="Tài khoản">
          <Avatar src={session.user.avatar_url} name={`${session.user.last_name} ${session.user.first_name}`} size={28} />
          <span className="user-chip-name">{session.user.first_name}</span>
        </Link>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}

/** Nút đổi nhanh sáng ↔ tối ở thanh trên (chọn "Theo hệ thống" trong Cài đặt). */
function ThemeToggle() {
  const { resolved, setPref } = useTheme();
  const next = resolved === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="btn btn-ghost theme-toggle"
      title={next === 'light' ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
      aria-label={next === 'light' ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
      onClick={() => setPref(next)}
    >
      {resolved === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
    </button>
  );
}

function Home() {
  const { session } = useSession();
  if (!session) return <Navigate to="/login" replace />;
  return <Navigate to={session.role === 'controller' ? '/room' : '/camera'} replace />;
}

function RoleRoute({ role, children }: { role: 'controller' | 'remote'; children: React.ReactNode }) {
  const { session } = useSession();
  if (session?.role !== role) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  return session ? <Navigate to="/" replace /> : <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
      <Route path="/signup" element={<PublicOnly><SignupPage /></PublicOnly>} />
      <Route path="/verify" element={<PublicOnly><VerifyPage /></PublicOnly>} />
      <Route path="/forgot" element={<PublicOnly><ForgotPage /></PublicOnly>} />
      <Route element={<Shell />}>
        <Route path="/room" element={<RoleRoute role="controller"><RoomPage /></RoleRoute>} />
        <Route path="/library" element={<RoleRoute role="controller"><LibraryPage /></RoleRoute>} />
        <Route path="/camera" element={<RoleRoute role="remote"><CameraPage /></RoleRoute>} />
        <Route path="/my-library" element={<RoleRoute role="remote"><RemoteLibraryPage /></RoleRoute>} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
