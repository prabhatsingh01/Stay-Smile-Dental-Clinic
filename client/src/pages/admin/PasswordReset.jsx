import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, MailCheck } from 'lucide-react';
import { api } from '../../lib/api.js';
import { Logo } from '../../components/site/ui.jsx';
import { PasswordInput } from '../../components/admin/ui.jsx';

const LOGIN = { admin: ['/admin/login', 'Admin login'], staff: ['/staff/login', 'User-Staff login'] };

function Shell({ title, portal = 'admin', children }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-page p-6">
      <title>{`${title} | Stay Smile Dental Care`}</title>
      <meta name="robots" content="noindex" />
      <meta name="referrer" content="no-referrer" />
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Logo />
          <Link to={LOGIN[portal][0]} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-brand-700">
            <ArrowLeft className="h-4 w-4" /> {LOGIN[portal][1]}
          </Link>
        </div>
        <div className="admin-card p-6 sm:p-8">{children}</div>
      </div>
    </div>
  );
}

/** Asks for the account email (admin or staff). The answer is the same whether or not the email has an account. */
export function ForgotPassword({ portal = 'admin' }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    setBusy(true);
    setError('');
    try {
      const r = await api.post('/auth/forgot-password', { email: email.trim(), portal });
      setDone(r.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title="Forgot password" portal={portal}>
      {done ? (
        <div className="text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-success-light text-success"><MailCheck className="h-6 w-6" /></span>
          <h1 className="mt-4 text-xl font-extrabold">Check your email</h1>
          <p className="mt-2 text-sm text-slate-600">{done}</p>
          <p className="mt-3 text-xs text-slate-500">Didn&apos;t get it? Check the spam folder, or try again in a few minutes.</p>
          <Link to={LOGIN[portal][0]} className="btn-primary mt-6 w-full">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-brand-50 text-brand-700"><KeyRound className="h-6 w-6" /></span>
          <h1 className="mt-5 text-2xl font-extrabold">Forgot your password?</h1>
          <p className="mt-1 text-sm text-slate-500">Enter the email address of your {portal === 'admin' ? 'admin' : 'staff'} account. If it matches, we&apos;ll email you a link to set a new password. The link expires in 20 minutes and works once.</p>
          <label className="label mt-6" htmlFor="fp-email">{portal === 'admin' ? 'Admin email' : 'Staff email'}</label>
          <input id="fp-email" type="email" className="input" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <p className="mt-3 rounded-lg bg-danger-light px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
          <button className="btn-primary mt-5 w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Send reset link</button>
        </form>
      )}
    </Shell>
  );
}

/** Opened from the emailed link: checks the token, then sets the new password. */
export function ResetPassword({ portal = 'admin' }) {
  const [params] = useSearchParams();
  // Keep the token in memory and take it out of the address bar, so it is not left in history.
  const [token] = useState(() => params.get('token') || '');
  const [state, setState] = useState('checking');
  const [error, setError] = useState('');
  const [f, setF] = useState({ password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    if (!token) {
      setState('invalid');
      setError('This reset link is incomplete. Please request a new one.');
      return;
    }
    api
      .post('/auth/reset-password/check', { token })
      .then(() => setState('ready'))
      .catch((e) => {
        setState('invalid');
        setError(e.message);
      });
  }, [token]);

  async function submit(e) {
    e.preventDefault();
    if (f.password.length < 8) return setError('Use at least 8 characters.');
    if (f.password !== f.confirm) return setError('The two passwords do not match.');
    setBusy(true);
    setError('');
    try {
      const r = await api.post('/auth/reset-password', { token, password: f.password });
      setMessage(r.message);
      setState('done');
    } catch (err) {
      setError(err.message);
      if (err.status === 400 && !err.fields?.password) setState('invalid');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title="Set a new password" portal={portal}>
      {state === 'checking' && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Checking your link…</p>}
      {state === 'invalid' && (
        <div className="text-center">
          <h1 className="text-xl font-extrabold">Link not valid</h1>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <Link to={`/${portal}/forgot-password`} className="btn-primary mt-6 w-full">Request a new link</Link>
        </div>
      )}
      {state === 'done' && (
        <div className="text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-success-light text-success"><CheckCircle2 className="h-6 w-6" /></span>
          <h1 className="mt-4 text-xl font-extrabold">Password changed</h1>
          <p className="mt-2 text-sm text-slate-600">{message}</p>
          <Link to={LOGIN[portal][0]} className="btn-primary mt-6 w-full">Sign in</Link>
        </div>
      )}
      {state === 'ready' && (
        <form onSubmit={submit} noValidate>
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-brand-50 text-brand-700"><KeyRound className="h-6 w-6" /></span>
          <h1 className="mt-5 text-2xl font-extrabold">Set a new password</h1>
          <p className="mt-1 text-sm text-slate-500">Choose a password of at least 8 characters. You will be signed out everywhere and asked to sign in again.</p>
          <label className="label mt-6" htmlFor="rp-pass">New password</label>
          <PasswordInput id="rp-pass" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <label className="label mt-4" htmlFor="rp-confirm">Confirm new password</label>
          <PasswordInput id="rp-confirm" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
          {error && <p className="mt-3 rounded-lg bg-danger-light px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
          <button className="btn-primary mt-5 w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Save new password</button>
        </form>
      )}
    </Shell>
  );
}
