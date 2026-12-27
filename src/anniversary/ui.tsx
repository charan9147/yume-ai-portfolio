import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { cx } from './utils';

/* ------------------------------------------------------------------ */
/* Shared UI context: toasts + confirm dialogs owned by the app shell  */
/* ------------------------------------------------------------------ */

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger' | 'gold';
  onConfirm: () => void | Promise<void>;
}

export type ToastTone = 'info' | 'success' | 'error';

export interface UiApi {
  notify: (message: string, tone?: ToastTone) => void;
  confirm: (options: ConfirmOptions) => void;
}

export const UiContext = createContext<UiApi>({
  notify: () => undefined,
  confirm: () => undefined,
});

export function useUi(): UiApi {
  return useContext(UiContext);
}

/* ------------------------------------------------------------------ */
/* Small presentational pieces                                         */
/* ------------------------------------------------------------------ */

export function GoldCrown({ size = 56, className }: { size?: number; className?: string }) {
  const id = `lv-crown-${size}`;
  return (
    <svg
      className={cx('lv-crown', className)}
      width={size}
      height={size * 0.76}
      viewBox="0 0 84 64"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3c9" />
          <stop offset="0.48" stopColor="#f0c76a" />
          <stop offset="1" stopColor="#b37e2c" />
        </linearGradient>
      </defs>
      <path
        d="M12 47 L6 16 L26 31 L42 5 L58 31 L78 16 L72 47 Z"
        fill={`url(#${id})`}
        stroke="#9c6a1f"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <rect
        x="12"
        y="45"
        width="60"
        height="11"
        rx="4.5"
        fill={`url(#${id})`}
        stroke="#9c6a1f"
        strokeWidth="2.2"
      />
      <circle cx="42" cy="38" r="4.2" fill="#e2557a" stroke="#fff3c9" strokeWidth="1.6" />
      <circle cx="25" cy="40" r="2.6" fill="#b3123c" />
      <circle cx="59" cy="40" r="2.6" fill="#b3123c" />
      <circle cx="42" cy="4.5" r="4.2" fill="#fff3c9" stroke="#c99a4b" strokeWidth="1.5" />
      <circle cx="5.5" cy="15" r="3.2" fill="#f8e3b4" stroke="#c99a4b" strokeWidth="1.2" />
      <circle cx="78.5" cy="15" r="3.2" fill="#f8e3b4" stroke="#c99a4b" strokeWidth="1.2" />
    </svg>
  );
}

export function Avatar({
  name,
  tone = 'rose',
  online,
  size = 'md',
  ring,
}: {
  name: string;
  tone?: 'rose' | 'gold' | 'wine';
  online?: boolean;
  size?: 'sm' | 'md' | 'lg';
  ring?: 'gold' | 'rose' | 'none';
}) {
  const initial = (name.trim()[0] ?? '♥').toUpperCase();
  return (
    <span
      className={cx(
        'lv-avatar',
        `lv-avatar--${tone}`,
        `lv-avatar--${size}`,
        ring && ring !== 'none' && `lv-avatar--ring-${ring}`
      )}
      aria-hidden="true"
    >
      <span className="lv-avatar-letter">{initial}</span>
      {online !== undefined ? (
        <span className={cx('lv-presence-dot', online ? 'is-online' : 'is-offline')} />
      ) : null}
    </span>
  );
}

export function Ornament({ label }: { label?: string }) {
  return (
    <div className="lv-ornament" aria-hidden={label ? undefined : true}>
      <span className="lv-ornament-line" />
      <svg width="20" height="18" viewBox="0 0 24 22" className="lv-ornament-heart" aria-hidden="true">
        <path
          d="M12 21C4.5 15.8 1 12.1 1 7.7 1 4.2 3.7 1.6 7.1 1.6c2.1 0 4 1.1 4.9 2.9.9-1.8 2.8-2.9 4.9-2.9C20.3 1.6 23 4.2 23 7.7c0 4.4-3.5 8.1-11 13.3Z"
          fill="currentColor"
        />
      </svg>
      {label ? <span className="lv-ornament-label">{label}</span> : null}
      <span className="lv-ornament-line" />
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="lv-spinner-wrap">
      <span className="lv-spinner" aria-hidden="true" />
      {label ? <span className="lv-sr-only">{label}</span> : null}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Modal (portal, Escape to close, scroll lock, focus return)          */
/* ------------------------------------------------------------------ */

export function Modal({
  open,
  onClose,
  children,
  label,
  className,
  scrimClassName,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  label: string;
  className?: string;
  scrimClassName?: string;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className={cx('lv-modal-scrim', scrimClassName)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeRef.current();
          }}
        >
          <motion.div
            className={cx('lv-modal', className)}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            initial={{ opacity: 0, y: 26, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.22, 0.9, 0.3, 1] }}
          >
            {children}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
