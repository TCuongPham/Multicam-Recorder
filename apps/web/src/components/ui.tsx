import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '@multicam/shared';
import { IconEye, IconEyeOff, IconLock, IconX } from './icons';

export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.userMessage;
  return (e as Error)?.message ?? String(e);
}

export function Field(props: {
  label: string;
  name: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: 'text' | 'numeric' | 'tel' | 'email';
  maxLength?: number;
  /** Thông tin cố định (email, số điện thoại): hiện nhưng không cho sửa. */
  readOnly?: boolean;
  hint?: ReactNode;
}) {
  const isPassword = props.type === 'password';
  const [shown, setShown] = useState(false);
  return (
    <label className={`field ${props.error ? 'has-error' : ''}`}>
      <span className={props.readOnly ? 'lock-hint' : undefined}>
        {props.label}
        {props.readOnly ? <IconLock size={12} /> : null}
      </span>
      <span className="field-box">
        <input
          name={props.name}
          type={isPassword && shown ? 'text' : (props.type ?? 'text')}
          value={props.value}
          placeholder={props.placeholder}
          autoComplete={props.autoComplete}
          inputMode={props.inputMode}
          maxLength={props.maxLength}
          readOnly={props.readOnly}
          aria-label={props.label}
          aria-invalid={!!props.error}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {isPassword ? (
          <button type="button" className="field-eye" aria-label={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShown(!shown)}>
            {shown ? <IconEyeOff /> : <IconEye />}
          </button>
        ) : null}
      </span>
      {props.error ? <small className="error-text">{props.error}</small> : props.hint ? <small className="muted">{props.hint}</small> : null}
    </label>
  );
}

/** Nút chính mờ khi chưa điền đủ (vẫn bấm được để hiện lỗi), sáng khi sẵn sàng. */
export function idle(ready: boolean): string {
  return ready ? '' : 'is-idle';
}

/** Ảnh đại diện; chưa có ảnh thì hiện chữ cái đầu của họ tên. */
export function Avatar({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <span className="avatar" style={{ ['--size' as string]: `${size}px` }}>
      {src && !broken ? <img src={src} alt="" onError={() => setBroken(true)} /> : letters || '?'}
    </span>
  );
}

export function Banner({ kind = 'info', children }: { kind?: 'info' | 'error' | 'success' | 'danger'; children: ReactNode }) {
  return <div className={`banner banner-${kind}`}>{children}</div>;
}

export function ProgressBar({ percent, label }: { percent: number; label?: string }) {
  return (
    <div className="progress" title={label}>
      <div className="progress-fill" style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Đóng">
            <IconX />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-footer">{footer}</footer> : null}
      </div>
    </div>
  );
}

/** Hộp thoại xác nhận dùng chung (xóa clip, loại máy, đóng phòng...). */
export function useConfirm() {
  const [state, setState] = useState<{ title: string; message: ReactNode; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  const confirm = (title: string, message: ReactNode, danger = true) =>
    new Promise<boolean>((resolve) => setState({ title, message, danger, resolve }));
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const dialog = state ? (
    <Modal
      title={state.title}
      onClose={() => close(false)}
      footer={
        <>
          <button className="btn" onClick={() => close(false)}>
            Hủy
          </button>
          <button className={`btn ${state.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>
            Đồng ý
          </button>
        </>
      }
    >
      {state.message}
    </Modal>
  ) : null;
  return { confirm, dialog };
}

/** Đếm ngược theo giây (nút "Gửi lại mã"). */
export function useCountdown(): [number, (seconds: number) => void] {
  const [left, setLeft] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);
  const start = (seconds: number) => {
    if (timer.current) clearInterval(timer.current);
    const until = Date.now() + seconds * 1000;
    setLeft(seconds);
    timer.current = setInterval(() => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && timer.current) clearInterval(timer.current);
    }, 250);
  };
  return [left, start];
}

/** Chạy một hiệu ứng CSS một lần mỗi lần bấm (vd. icon lật xoay nửa vòng). */
export function useOneShot(className: string, durationMs = 600): [string, () => void] {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const trigger = () => {
    setOn(false);
    // Bỏ class rồi gắn lại ở frame sau để animation chạy lại cả khi bấm liên tiếp.
    requestAnimationFrame(() => {
      setOn(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setOn(false), durationMs);
    });
  };
  return [on ? className : '', trigger];
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
    </div>
  );
}
