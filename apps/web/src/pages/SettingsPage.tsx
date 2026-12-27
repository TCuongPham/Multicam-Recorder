import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, Codes, MAX_AVATAR_BYTES, cameraNameSchema, changePasswordSchema, confirmPasswordErrors, fieldErrors, updateProfileSchema } from '@multicam/shared';
import { IconBell, IconMoon, IconPencil, IconTrash } from '../components/icons';
import { useTheme } from '../lib/theme';
import { Avatar, Banner, Field, Modal, errorText, idle, useConfirm } from '../components/ui';
import { api } from '../lib/platform';
import { disablePush, enablePush, isPushEnabled, pushSupported } from '../lib/push';
import { useOnline, useSession } from '../lib/session';

/** Thu nhỏ ảnh về tối đa 512×512 (cắt vuông giữa ảnh), JPEG — gọn nhẹ cho ảnh đại diện. */
async function squareJpeg(file: File, size = 512): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(size, side);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không đọc được ảnh'))), 'image/jpeg', 0.85));
}

export function SettingsPage() {
  const { session, signOut, runtime } = useSession();
  const online = useOnline();
  const isController = session?.role === 'controller';
  const { confirm, dialog } = useConfirm();

  // Hỏi lại trước khi đăng xuất; máy Remote đang ở trong phòng thì báo sẽ rời phòng.
  const askSignOut = async () => {
    const agent = runtime?.agent.getState();
    const note = agent?.recordingState === 'recording' ? 'Máy đang quay sẽ dừng và rời phòng.' : agent?.inRoom ? 'Máy sẽ rời phòng đang tham gia.' : null;
    const ok = await confirm(
      'Đăng xuất?',
      <p>
        {note ? `${note} ` : ''}Bạn cần đăng nhập lại để dùng tiếp.
      </p>,
    );
    if (ok) void signOut();
  };

  return session ? (
    <div className="page narrow">
      {dialog}
      <h1>Cài đặt</h1>
      <ProfileCard key={session.user.id} />
      {!isController && runtime ? <CameraNameCard /> : null}
      <ThemeCard />
      <NotificationCard />
      <PasswordCard />
      <section className="card">
        <button className="btn btn-block" onClick={() => void askSignOut()}>
          Đăng xuất{!online ? ' (ngoại tuyến)' : ''}
        </button>
      </section>
      {/* Ẩn mục xóa tài khoản khi account_role = controller. */}
      {!isController ? <DeleteAccountCard /> : null}
    </div>
  ) : null;
}

// ---------- Hồ sơ: họ tên + ảnh đại diện; email / số điện thoại / vai trò cố định ----------
function ProfileCard() {
  const { session, updateSession } = useSession();
  const user = session!.user;
  const [form, setForm] = useState({ last_name: user.last_name, first_name: user.first_name });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const changed = form.last_name.trim() !== user.last_name || form.first_name.trim() !== user.first_name;
  const ready = changed && !!form.last_name.trim() && !!form.first_name.trim();

  // Làm mới hồ sơ từ server (đổi ở máy khác); mất mạng thì giữ bản đã lưu.
  useEffect(() => {
    void api
      .getMe()
      .then((u) => updateSession({ user: u }))
      .catch(() => undefined);
  }, [updateSession]);

  const set = (k: 'last_name' | 'first_name') => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors({});
    setMsg(null);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = updateProfileSchema.safeParse(form);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    if (!changed) return;
    setBusy(true);
    try {
      const u = await api.updateProfile(parsed.data);
      updateSession({ user: u });
      setForm({ last_name: u.last_name, first_name: u.first_name });
      setMsg({ kind: 'success', text: 'Đã lưu' });
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const pickAvatar = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    if (!/^image\//.test(file.type)) return setMsg({ kind: 'error', text: 'Chọn một tệp ảnh' });
    setAvatarBusy(true);
    try {
      const blob = await squareJpeg(file);
      if (blob.size > MAX_AVATAR_BYTES) throw new Error('Ảnh quá lớn');
      updateSession({ user: await api.uploadAvatar(blob, 'image/jpeg') });
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeAvatar = async () => {
    setAvatarBusy(true);
    try {
      updateSession({ user: await api.removeAvatar() });
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setAvatarBusy(false);
    }
  };

  const fullName = `${user.last_name} ${user.first_name}`;
  return (
    <section className="card">
      <div className="profile-head">
        <button className="avatar-edit" onClick={() => fileRef.current?.click()} disabled={avatarBusy} title="Đổi ảnh" aria-label="Đổi ảnh đại diện">
          <Avatar src={user.avatar_url} name={fullName} size={72} />
          <span className="avatar-badge">
            <IconPencil size={14} />
          </span>
        </button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void pickAvatar(e.target.files?.[0])} />
        <div className="who">
          <strong>{fullName}</strong>
          <span className={`role role-${session!.role}`} style={{ alignSelf: 'flex-start' }}>
            {session!.role === 'controller' ? 'Controller' : 'Remote'}
          </span>
          {user.avatar_url ? (
            <button className="btn btn-sm btn-ghost" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={() => void removeAvatar()} disabled={avatarBusy}>
              <IconTrash size={14} /> Xóa ảnh
            </button>
          ) : null}
        </div>
      </div>
      {msg ? <Banner kind={msg.kind}>{msg.text}</Banner> : null}
      <form className="form" onSubmit={save}>
        <div className="row-2">
          <Field label="Họ" name="last_name" value={form.last_name} onChange={set('last_name')} error={errors.last_name} autoComplete="family-name" maxLength={50} />
          <Field label="Tên" name="first_name" value={form.first_name} onChange={set('first_name')} error={errors.first_name} autoComplete="given-name" maxLength={50} />
        </div>
        {user.email ? <Field label="Email" name="email" value={user.email} onChange={() => undefined} readOnly /> : null}
        {user.phone ? <Field label="Số điện thoại" name="phone" value={user.phone} onChange={() => undefined} readOnly /> : null}
        <button className={`btn btn-primary ${idle(ready)}`} disabled={busy}>
          Lưu
        </button>
      </form>
    </section>
  );
}

// ---------- Tên camera (máy Remote): một nguồn duy nhất, đồng bộ với server và phòng đang tham gia ----------
function CameraNameCard() {
  const { session, runtime, updateSession } = useSession();
  const current = runtime?.getCameraName() || session!.cameraName;
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const ready = !!name.trim() && name.trim() !== current;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = cameraNameSchema.safeParse(name);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Không hợp lệ');
    if (parsed.data === current) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.renameDevice(session!.deviceId, parsed.data);
      runtime?.setCameraName(res.camera_name);
      updateSession({ cameraName: res.camera_name });
      setName(res.camera_name);
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'NETWORK' ? 'Cần có mạng để đổi tên' : errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>Tên camera</h2>
      <form className="form" onSubmit={save}>
        <Field
          label="Tên hiển thị trong phòng"
          name="camera_name"
          value={name}
          onChange={(v) => {
            setName(v);
            setSaved(false);
            setError(null);
          }}
          error={error}
          hint={saved ? 'Đã lưu' : null}
          maxLength={40}
        />
        <button className={`btn btn-primary ${idle(ready)}`} disabled={busy}>
          Lưu
        </button>
      </form>
    </section>
  );
}

// ---------- Chế độ tối ----------
function ThemeCard() {
  const { theme, setTheme } = useTheme();
  const dark = theme === 'dark';
  return (
    <section className="card">
      <div className="setting-row">
        <IconMoon size={20} />
        <div className="text">
          <strong>Chế độ tối</strong>
          <div className="muted small">Chỉ áp dụng cho trình duyệt này</div>
        </div>
        <button className={`switch ${dark ? 'on' : ''}`} role="switch" aria-checked={dark} aria-label="Chế độ tối" onClick={() => setTheme(dark ? 'light' : 'dark')} />
      </div>
    </section>
  );
}

// ---------- Thông báo đẩy ----------
function NotificationCard() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const supported = pushSupported();

  useEffect(() => {
    void isPushEnabled().then(setOn);
  }, []);

  const toggle = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (on) {
        await disablePush();
        setOn(false);
      } else {
        const r = await enablePush();
        if (r === 'ok') setOn(true);
        else setMsg(r === 'denied' ? 'Trình duyệt đang chặn thông báo' : r === 'unsupported' ? 'Cần mở trang qua https://' : r === 'cert' ? 'Chứng chỉ HTTPS chưa được tin cậy — cài CA tại /ca.pem (xem README)' : 'Không bật được thông báo');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="setting-row">
        <IconBell size={20} />
        <div className="text">
          <strong>Thông báo</strong>
          <div className="muted small">{msg ?? (supported ? (on ? 'Đang bật' : 'Đang tắt') : 'Cần mở trang qua https://')}</div>
        </div>
        <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label="Thông báo" disabled={busy || !supported} onClick={() => void toggle()} />
      </div>
    </section>
  );
}

// ---------- Đổi mật khẩu ----------
function PasswordCard() {
  const [pw, setPw] = useState({ old_password: '', new_password: '' });
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = !!pw.old_password && pw.new_password.length >= 6 && !!confirm;

  const set = (k: 'old_password' | 'new_password') => (v: string) => {
    setPw((p) => ({ ...p, [k]: v }));
    setErrors({});
    setMsg(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = changePasswordSchema.safeParse(pw);
    const mismatch = confirmPasswordErrors(pw.new_password, confirm);
    if (!parsed.success || mismatch.confirm_password) {
      return setErrors({ ...(parsed.success ? {} : fieldErrors(parsed.error)), ...mismatch });
    }
    setBusy(true);
    try {
      await api.changePassword(parsed.data);
      // Không lưu mật khẩu mới vào thiết bị; các máy khác bị đăng xuất ở lần gọi API kế tiếp.
      setPw({ old_password: '', new_password: '' });
      setConfirm('');
      setMsg({ kind: 'success', text: 'Đã đổi mật khẩu' });
    } catch (err) {
      if (err instanceof ApiError && err.field === 'old_password') setErrors({ old_password: 'Mật khẩu cũ không đúng' });
      else setMsg({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>Đổi mật khẩu</h2>
      {msg ? <Banner kind={msg.kind}>{msg.text}</Banner> : null}
      <form className="form" onSubmit={submit}>
        <Field label="Mật khẩu hiện tại" name="old_password" type="password" value={pw.old_password} onChange={set('old_password')} error={errors.old_password} autoComplete="current-password" />
        <Field label="Mật khẩu mới" placeholder="6–20 ký tự" name="new_password" type="password" value={pw.new_password} onChange={set('new_password')} error={errors.new_password} autoComplete="new-password" maxLength={20} />
        <Field label="Xác nhận mật khẩu mới" name="confirm_password" type="password" value={confirm} onChange={(v) => (setConfirm(v), setErrors(({ confirm_password: _drop, ...rest }) => rest))} error={errors.confirm_password} autoComplete="new-password" maxLength={20} />
        <button className={`btn btn-primary ${idle(ready)}`} disabled={busy}>
          Lưu
        </button>
      </form>
    </section>
  );
}

// ---------- Xóa tài khoản (chỉ Remote) ----------
function DeleteAccountCard() {
  const { session, signOut, runtime } = useSession();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setStep(0);
    setPassword('');
    setError(null);
  };

  const deleteAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      const roomId = runtime?.agent.getState().roomId;
      if (roomId) await api.leaveRoom(roomId, session!.deviceId).catch(() => undefined);
      await api.deleteAccount(password);
      await signOut({ callApi: false, message: 'Đã xóa tài khoản' });
    } catch (err) {
      if (err instanceof ApiError && err.field === 'password') {
        setError('Sai mật khẩu');
        setStep(1);
      } else setError(err instanceof ApiError && err.code === Codes.NOT_ACCESS ? 'Không thể xóa tài khoản này' : errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card danger-zone">
      <h2>Xóa tài khoản</h2>
      <p className="muted">Xóa vĩnh viễn tài khoản và video.</p>
      <button className="btn btn-danger" onClick={() => setStep(1)}>
        Xóa tài khoản
      </button>
      {step === 1 ? (
        <Modal
          title="Nhập mật khẩu"
          onClose={close}
          footer={
            <>
              <button className="btn" onClick={close}>
                Hủy
              </button>
              <button className={`btn btn-danger ${idle(!!password)}`} onClick={() => (password ? setStep(2) : setError('Nhập mật khẩu'))}>
                Tiếp tục
              </button>
            </>
          }
        >
          <Field label="Mật khẩu" name="delete_password" type="password" value={password} onChange={(v) => (setPassword(v), setError(null))} error={error} autoComplete="current-password" />
        </Modal>
      ) : null}
      {step === 2 ? (
        <Modal
          title="Xóa vĩnh viễn?"
          onClose={close}
          footer={
            <>
              <button className="btn" onClick={close}>
                Hủy
              </button>
              <button className="btn btn-danger" disabled={busy} onClick={() => void deleteAccount()}>
                Xóa
              </button>
            </>
          }
        >
          {error ? <Banner kind="error">{error}</Banner> : null}
          <p className="muted">Không thể hoàn tác.</p>
        </Modal>
      ) : null}
    </section>
  );
}
