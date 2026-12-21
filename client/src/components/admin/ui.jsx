import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, Info, Loader2, Search, X, XCircle } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useDebounced } from '../../lib/hooks.js';
import { cap } from '../../lib/format.js';

/* ---------- Toasts ---------- */
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, type = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setItems((x) => [...x, { id, message, type }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  const icon = { success: CheckCircle2, error: XCircle, info: Info };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[70] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        {items.map((t) => {
          const I = icon[t.type] || Info;
          return (
            <div key={t.id} className={`flex animate-fade-up items-start gap-3 rounded-2xl border bg-white p-4 text-sm shadow-soft ${t.type === 'error' ? 'border-rose-200' : 'border-brand-100'}`}>
              <I className={`h-5 w-5 shrink-0 ${t.type === 'error' ? 'text-rose-600' : 'text-brand-600'}`} />
              <p className="flex-1 font-medium text-ink">{t.message}</p>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Basics ---------- */
export const Spinner = ({ className = 'h-6 w-6' }) => <Loader2 className={`animate-spin text-brand-600 ${className}`} />;

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-slate-500">
      <Spinner /> {label}
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
      <span className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4" /> {error.message || String(error)}
      </span>
      {onRetry && (
        <button type="button" className="font-semibold underline" onClick={() => onRetry()}>
          Retry
        </button>
      )}
    </div>
  );
}

export function Empty({ icon: I = Info, title = 'Nothing here yet', text, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-400">
        <I className="h-7 w-7" />
      </span>
      <p className="mt-4 font-semibold text-slate-700">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, children }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '', bodyClass = 'p-5' }) {
  return (
    <section className={`admin-card ${className}`}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <h2 className="font-display text-[15px] font-bold text-ink">{title}</h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

const TONES = {
  teal: 'bg-brand-50 text-brand-700 ring-brand-200',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  purple: 'bg-violet-50 text-violet-700 ring-violet-200',
  gray: 'bg-slate-100 text-slate-600 ring-slate-200',
  orange: 'bg-orange-50 text-orange-700 ring-orange-200',
};
export function Badge({ tone = 'gray', children, className = '' }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${TONES[tone]} ${className}`}>{children}</span>;
}

const STATUS = {
  pending: ['sky', 'Scheduled'], // legacy rows: confirmation is no longer used
  scheduled: ['sky', 'Scheduled'],
  confirmed: ['sky', 'Scheduled'],
  visited: ['green', 'Visited'],
  not_visited: ['red', 'Not Visited'],
  cancelled: ['gray', 'Cancelled'],
  rescheduled: ['purple', 'Rescheduled'],
  follow_up: ['orange', 'Follow-up Required'],
  overdue: ['red', 'Overdue'],
  // invoices / payments / patients
  unpaid: ['red', 'Unpaid'],
  partial: ['amber', 'Partially Paid'],
  paid: ['green', 'Paid'],
  success: ['green', 'Success'],
  refunded: ['purple', 'Refunded'],
  reversed: ['gray', 'Reversed'],
  active: ['green', 'Active'],
  inactive: ['gray', 'Inactive'],
  planned: ['sky', 'Planned'],
  in_progress: ['amber', 'In Progress'],
  completed: ['green', 'Completed'],
  email_sent: ['green', 'Sent'],
  email_failed: ['red', 'Failed'],
  // contact enquiries (in_progress above)
  new: ['red', 'New'],
  resolved: ['green', 'Resolved'],
};
export function StatusBadge({ status }) {
  const [tone, label] = STATUS[status] || ['gray', cap(status)];
  return <Badge tone={tone}>{label}</Badge>;
}

const TRACK = { upcoming: ['sky', 'Upcoming'], due_today: ['amber', 'Due Today'], overdue: ['red', 'Overdue'], completed: ['green', 'Completed'], cancelled: ['gray', 'Cancelled'], rescheduled: ['purple', 'Rescheduled'] };
export function TrackingBadge({ tracking }) {
  const [tone, label] = TRACK[tracking] || ['gray', cap(tracking)];
  return <Badge tone={tone}>{label}</Badge>;
}

export function StatCard({ label, value, sub, icon: I, tone = 'teal', onClick }) {
  const tones = {
    teal: 'from-brand-500 to-brand-700',
    sky: 'from-sky-400 to-sky-600',
    green: 'from-emerald-400 to-emerald-600',
    amber: 'from-amber-400 to-orange-500',
    red: 'from-rose-400 to-rose-600',
    purple: 'from-violet-400 to-violet-600',
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={`admin-card group flex min-w-0 flex-col items-start gap-2 p-3 text-left sm:flex-row sm:items-center sm:gap-4 sm:p-4 ${onClick ? 'transition hover:-translate-y-0.5 hover:shadow-card' : ''}`}>
      {I && (
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${tones[tone]} text-white shadow-sm sm:h-12 sm:w-12 sm:rounded-2xl`}>
          <I className="h-5 w-5" />
        </span>
      )}
      <span className="min-w-0 max-w-full">
        <span className="block text-xs font-medium leading-snug text-slate-500">{label}</span>
        <span className="block break-words font-display text-lg sm:text-xl font-extrabold leading-tight text-ink">{value}</span>
        {sub && <span className="block truncate text-[11px] text-slate-400">{sub}</span>}
      </span>
    </Tag>
  );
}

export function Pagination({ page, limit, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (total <= limit) return <p className="px-4 py-3 text-xs text-slate-500">{total} record{total === 1 ? '' : 's'}</p>;
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-slate-500">
      <span>
        {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}
      </span>
      <span className="flex items-center gap-1">
        <button type="button" className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="px-2 font-semibold text-slate-700">
          {page} / {pages}
        </span>
        <button type="button" className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </button>
      </span>
    </div>
  );
}

/* ---------- Modal ---------- */
export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/50 p-0 sm:items-center md:backdrop-blur-sm sm:p-4" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`flex max-h-[94vh] max-h-[94dvh] w-full ${w} animate-fade-up flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl`}>
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-6 sm:py-4">
          <h2 className="min-w-0 break-words font-display text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full hover:bg-slate-100" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        {/* Phones: footer buttons share the full width and stay clear of the home bar. */}
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 [&>*]:flex-1 sm:[&>*]:flex-none">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Form fields ---------- */
export function Field({ label, error, hint, children, className = '', required }) {
  return (
    <div className={className}>
      {label && (
        <span className="label">
          {label}
          {required && <span className="text-rose-500"> *</span>}
        </span>
      )}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

export function Input({ label, error, hint, className = '', required, ...props }) {
  return (
    <Field label={label} error={error} hint={hint} className={className} required={required}>
      {props.type === 'password' ? (
        <PasswordInput invalid={!!error} aria-invalid={!!error} aria-label={typeof label === 'string' ? label : undefined} {...props} />
      ) : (
        <input className={`input ${error ? 'input-error' : ''}`} aria-invalid={!!error} {...props} />
      )}
    </Field>
  );
}

export function Select({ label, error, hint, className = '', children, required, ...props }) {
  return (
    <Field label={label} error={error} hint={hint} className={className} required={required}>
      <select className={`input ${error ? 'input-error' : ''}`} aria-invalid={!!error} {...props}>
        {children}
      </select>
    </Field>
  );
}

export function Textarea({ label, error, hint, className = '', required, ...props }) {
  return (
    <Field label={label} error={error} hint={hint} className={className} required={required}>
      <textarea rows={3} className={`input ${error ? 'input-error' : ''}`} aria-invalid={!!error} {...props} />
    </Field>
  );
}

export function SearchBox({ value, onChange, placeholder = 'Search…', className = '' }) {
  return (
    <label className={`relative block ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input className="input pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="scrollbar-thin -mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)} className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${value === t.key ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          {t.label}
          {t.count != null && <span className={`ml-1.5 rounded-full px-1.5 text-[11px] ${value === t.key ? 'bg-white/20' : 'bg-slate-100'}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------- Confirm dialog ---------- */
export function useConfirm() {
  const [state, setState] = useState(null);
  const resolver = useRef(null);
  const confirm = useCallback((opts) => {
    setState(opts);
    return new Promise((res) => {
      resolver.current = res;
    });
  }, []);
  const close = (v) => {
    setState(null);
    resolver.current?.(v);
  };
  const dialog = (
    <Modal
      open={!!state}
      onClose={() => close(false)}
      title={state?.title || 'Are you sure?'}
      size="sm"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={() => close(false)}>
            Cancel
          </button>
          <button type="button" className={state?.danger ? 'btn-danger' : 'btn-primary'} onClick={() => close(true)}>
            {state?.confirmLabel || 'Confirm'}
          </button>
        </>
      }
    >
      <p className="text-sm text-slate-600">{state?.message}</p>
    </Modal>
  );
  return [confirm, dialog];
}

/* ---------- Patient picker (search by ID, name or mobile) ---------- */
export const PATIENT_CODE_RE = /^S?SDC-\d{4}-\d{3,}$/i;

export function PatientPicker({ value, onChange, error, label = 'Patient', required = true, disabled = false }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const dq = useDebounced(q, 250);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    const code = dq.trim();
    // A full Patient ID (e.g. SSDC-2026-0001) selects that patient straight away and shows their name and mobile.
    const byCode = PATIENT_CODE_RE.test(code) ? api.get(`/patients/by-code/${encodeURIComponent(code)}`).catch(() => null) : Promise.resolve(null);
    byCode
      .then((exact) => {
        if (!live) return null;
        if (exact) {
          onChange(exact);
          setOpen(false);
          setQ('');
          return null;
        }
        return api.get(`/patients?limit=8&search=${encodeURIComponent(dq)}`).then((d) => live && setResults(d.rows));
      })
      .catch(() => live && setResults([]))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq, open]);

  useEffect(() => {
    const onDoc = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <Field label={label} error={error} required={required}>
      <div ref={box} className="relative">
        {value ? (
          <div className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 ${error ? 'border-rose-400' : 'border-brand-200 bg-brand-50/50'}`}>
            <span className="min-w-0 text-sm">
              <b className="font-semibold">{value.full_name}</b> <span className="text-slate-500">· {value.patient_code} · {value.mobile}</span>
            </span>
            {!disabled && (
              <button type="button" className="text-xs font-semibold text-brand-700" onClick={() => { onChange(null); setOpen(true); }}>
                Change
              </button>
            )}
          </div>
        ) : (
          <>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className={`input pl-9 ${error ? 'input-error' : ''}`} placeholder="Enter Patient ID (SSDC-2026-0001), name or mobile" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} disabled={disabled} />
          </>
        )}
        {open && !value && (
          <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-soft">
            {loading && <p className="px-3 py-2 text-sm text-slate-500">Searching…</p>}
            {!loading && results.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">No patients found.</p>}
            {results.map((p) => (
              <button key={p.id} type="button" onClick={() => { onChange(p); setOpen(false); setQ(''); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-brand-50">
                <span>
                  <b className="font-semibold">{p.full_name}</b>
                  <span className="block text-xs text-slate-500">{p.mobile}</span>
                </span>
                <span className="font-mono text-xs text-brand-700">{p.patient_code}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Field>
  );
}

/** A hidden-iframe-free download: navigates the browser to a file endpoint that sets Content-Disposition. */
export function downloadFile(url) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Password field with a show/hide (eye) button inside it.
 *
 * - Always starts hidden (type="password"); it becomes type="text" only while the user has clicked the eye button.
 *   The "shown" state lives only in this component's memory: it is never saved, so a page refresh, a new visit or a
 *   sign-out always brings the field back hidden and empty.
 * - It hides itself again when the form is submitted and when the tab is hidden or left, so a visible password is
 *   never left on screen (or saved by the browser as plain text).
 * - The typed password is kept only in the input's own value, not mirrored into a value="" attribute in the page's
 *   HTML, so it cannot be read from the page source or by CSS/extensions that read attributes.
 * The parent still controls it with value/onChange; setting value to '' clears the field.
 */
// eslint-disable-next-line no-unused-vars
export function PasswordInput({ id: givenId, value, onChange, autoComplete = 'current-password', className = '', invalid = false, type: _type, defaultValue: _dv, ...rest }) {
  const [show, setShow] = useState(false);
  const ref = useRef(null);
  // Only the first value is given to React as defaultValue. React copies a controlled value (and any later
  // defaultValue) into the value="..." attribute of the HTML, which would put the typed password in the page source.
  const [initial] = useState(() => value ?? '');
  const autoId = useId();
  const id = givenId || autoId;

  // Keep the DOM value in step when the parent changes it (for example clearing the form).
  useEffect(() => {
    const el = ref.current;
    if (el && value !== undefined && el.value !== (value ?? '')) el.value = value ?? '';
  }, [value]);

  useEffect(() => {
    const el = ref.current;
    const form = el?.form;
    const hide = () => setShow(false);
    const onVisibility = () => document.visibilityState === 'hidden' && setShow(false);
    form?.addEventListener('submit', hide);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', hide);
    return () => {
      form?.removeEventListener('submit', hide);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', hide);
    };
  }, []);

  return (
    <div className="relative">
      <input
        ref={ref}
        id={id}
        type={show ? 'text' : 'password'}
        className={`input pr-11 ${invalid ? 'input-error' : ''} ${className}`}
        autoComplete={autoComplete}
        defaultValue={initial}
        onChange={onChange}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...rest}
      />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault() /* keep focus and the cursor in the field */}
        onClick={() => setShow((v) => !v)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-slate-500 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        aria-controls={id}
        title={show ? 'Hide password' : 'Show password'}
      >
        {show ? <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" aria-hidden="true" />}
      </button>
    </div>
  );
}
