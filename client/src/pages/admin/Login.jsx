import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, LockKeyhole, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Logo } from '../../components/site/ui.jsx';
import { PasswordInput } from '../../components/admin/ui.jsx';

export default function Login({ portal = 'admin' }) {
  const { user, login, verifyOtp } = useAuth();
  const [otp, setOtp] = useState(null); // { challenge, sent_to } while waiting for the emailed code
  const [code, setCode] = useState('');
  const [form, setForm] = useState({ email: '', password: '', remember: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isAdmin = portal === 'admin';

  if (user) return <Navigate to={location.state?.from || '/admin'} replace />;

  async function submit(e) {
    e.preventDefault();
    if (!form.email || !form.password) return setError('Enter your email and password.');
    setBusy(true);
    setError('');
    try {
      const r = await login(form.email.trim(), form.password, portal, form.remember);
      if (r?.otp_required) {
        setOtp({ challenge: r.challenge, sent_to: r.sent_to });
        setCode('');
        return;
      }
      navigate(location.state?.from || '/admin', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setError('Enter the 6-digit code.');
    setBusy(true);
    setError('');
    try {
      await verifyOtp(otp.challenge, code.trim());
      navigate(location.state?.from || '/admin', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <title>{`${isAdmin ? 'Admin' : 'Staff'} Login | Stay Smile Dental Care`}</title>
      <meta name="robots" content="noindex" />
      <div className="relative hidden overflow-hidden bg-brand-700 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <Logo light />
        <div className="relative">
          <h1 className="text-4xl font-extrabold text-white">Clinic management</h1>
          <p className="mt-4 max-w-md text-brand-100">Patients, appointments, treatments, billing and reports for Stay Smile Dental Care in one secure place.</p>
          <ul className="mt-8 space-y-3 text-sm text-brand-50">
            {['Appointment reminders and follow-ups', 'Invoices, receipts and invoice emails', 'Excel exports and printable records'].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand-300" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-200/70">Authorised clinic staff only.</p>
      </div>
      <div className="flex items-center justify-center bg-page p-4 sm:p-6">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-brand-700">
            <ArrowLeft className="h-4 w-4" /> Back to website
          </Link>
          {otp ? (
            <form onSubmit={submitCode} className="admin-card p-6 sm:p-8" noValidate>
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><ShieldCheck className="h-6 w-6" /></span>
              <h2 className="mt-5 text-2xl font-extrabold">Enter your code</h2>
              <p className="mt-1 text-sm text-slate-500">We emailed a 6-digit code to {otp.sent_to}. It expires in 10 minutes.</p>
              <div className="mt-6 space-y-4">
                <div>
                  <label className="label" htmlFor="l-code">Login code</label>
                  <input id="l-code" className="input text-center text-2xl tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                </div>
                {error && <p className="rounded-lg bg-danger-light px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
                <button className="btn-primary w-full" disabled={busy}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Verify and sign in
                </button>
                <button type="button" className="w-full text-sm font-semibold text-brand-700 hover:underline" onClick={() => { setOtp(null); setCode(''); setError(''); }}>
                  Start over
                </button>
              </div>
            </form>
          ) : (
          <form onSubmit={submit} className="admin-card p-6 sm:p-8" noValidate>
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">{isAdmin ? <LockKeyhole className="h-6 w-6" /> : <Users className="h-6 w-6" />}</span>
            <h2 className="mt-5 text-2xl font-extrabold">{isAdmin ? 'Admin sign in' : 'User-Staff sign in'}</h2>
            <p className="mt-1 text-sm text-slate-500">{isAdmin ? 'For clinic administrators.' : 'For reception and clinic staff.'}</p>
            <div className="mt-6 space-y-4">
              <div>
                <label className="label" htmlFor="l-email">Email</label>
                <input id="l-email" type="email" className="input" autoComplete="username" inputMode="email" autoCapitalize="none" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="label" htmlFor="l-pass">Password</label>
                </div>
                <PasswordInput id="l-pass" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft" htmlFor="l-remember">
                  <input id="l-remember" type="checkbox" className="h-4 w-4 rounded accent-brand-700" checked={form.remember} onChange={(e) => setForm({ ...form, remember: e.target.checked })} />
                  Remember me
                </label>
                <Link to={isAdmin ? '/admin/forgot-password' : '/staff/forgot-password'} className="text-sm font-semibold text-brand-700 hover:underline">
                  Forgot Password?
                </Link>
              </div>
              <p className="-mt-2 text-xs text-slate-500">{form.remember ? 'You will stay signed in on this device for up to 30 days. Use only on a private device.' : 'You will be signed out when the browser closes or after 12 hours.'}</p>
              {error && <p className="rounded-lg bg-danger-light px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
              <button className="btn-primary w-full" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
              </button>
            </div>
            <p className="mt-6 text-center text-sm text-slate-500">
              {isAdmin ? <>Clinic staff? <Link to="/staff/login" className="font-semibold text-brand-700">User-Staff login</Link></> : <>Administrator? <Link to="/admin/login" className="font-semibold text-brand-700">Admin login</Link></>}
            </p>
          </form>
          )}
        </div>
      </div>
    </div>
  );
}
