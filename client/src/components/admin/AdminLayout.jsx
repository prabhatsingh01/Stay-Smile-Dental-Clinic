import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, BarChart3, CalendarDays, CalendarClock, ChevronDown, ClipboardList, CreditCard, FileSpreadsheet, FileText, Globe, KeyRound, LayoutDashboard, LogOut,
  Menu, MessageSquareText, PanelLeftClose, PanelLeftOpen, Repeat, Settings, Stethoscope, UserPlus, Users, Wallet, X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi, useStackedTables } from '../../lib/hooks.js';
import { api } from '../../lib/api.js';
import { fmtDateTime } from '../../lib/format.js';
import { Logo } from '../site/ui.jsx';
import { Input, Loading, Modal, useToast } from './ui.jsx';

const MENU = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  {
    label: 'Patients', icon: Users, base: '/admin/patients',
    children: [
      { to: '/admin/patients', label: 'All Patients', end: true },
      { to: '/admin/patients/new', label: 'Add New Patient' },
      { to: '/admin/patient-history', label: 'Patient History' },
    ],
  },
  {
    label: 'Appointments', icon: CalendarDays, base: '/admin/appointments',
    children: [
      { to: '/admin/appointments?view=all', label: 'All Appointments' },
      { to: '/admin/appointments?view=today', label: "Today's Appointments" },
      { to: '/admin/appointments?view=upcoming', label: 'Upcoming Appointments' },
      { to: '/admin/appointments?view=missed', label: 'Missed Appointments' },
      { to: '/admin/appointments?view=pending', label: 'Awaiting Outcome' },
      { to: '/admin/appointments?view=online', label: 'Online Bookings' },
      { to: '/admin/calendar', label: 'Calendar' },
    ],
  },
  { to: '/admin/follow-ups', label: 'Follow-ups', icon: Repeat },
  { to: '/admin/treatments', label: 'Treatments', icon: Stethoscope },
  { to: '/admin/billing', label: 'Billing & Invoices', icon: FileText },
  { to: '/admin/payments', label: 'Payments & Analytics', icon: CreditCard },
  { to: '/admin/outstanding', label: 'Outstanding Payments', icon: Wallet },
  { to: '/admin/reports', label: 'Reports & Export', icon: FileSpreadsheet },
  { to: '/admin/enquiries', label: 'Contact Enquiries', icon: MessageSquareText, badge: 'enquiries' },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell },
  { to: '/admin/settings', label: 'Backup & Settings', icon: Settings },
];

function SideLink({ item, collapsed, onNavigate, badges = {} }) {
  const badge = item.badge ? badges[item.badge] || 0 : 0;
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(() => item.children && pathname.startsWith(item.base));
  const I = item.icon;
  const base = `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold transition`;
  if (!item.children) {
    return (
      <NavLink to={item.to} end={item.end} onClick={onNavigate} title={collapsed ? item.label : undefined} className={({ isActive }) => `${base} ${isActive ? 'bg-brand-700 text-white shadow-sm' : 'text-ink-soft hover:bg-brand-50 hover:text-brand-700'}`}>
        <span className="relative shrink-0">
          <I className="h-[18px] w-[18px]" />
          {collapsed && badge > 0 && <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-white" />}
        </span>
        {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
        {!collapsed && badge > 0 && <span className="rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold leading-none text-white" aria-label={`${badge} new`}>{badge > 99 ? '99+' : badge}</span>}
      </NavLink>
    );
  }
  const active = pathname.startsWith(item.base) || (item.base === '/admin/appointments' && pathname === '/admin/calendar') || (item.base === '/admin/patients' && pathname === '/admin/patient-history');
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} title={collapsed ? item.label : undefined} className={`${base} w-full ${active ? 'bg-brand-50 text-brand-700' : 'text-ink-soft hover:bg-brand-50 hover:text-brand-700'}`} aria-expanded={open}>
        <I className="h-[18px] w-[18px] shrink-0" />
        {!collapsed && (
          <>
            <span className="flex-1 truncate text-left">{item.label}</span>
            <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
          </>
        )}
      </button>
      {open && !collapsed && (
        <div className="ml-[22px] mt-1 space-y-0.5 border-l border-line pl-3">
          {item.children.map((c) => {
            const [path, query] = c.to.split('?');
            const isActive = pathname === path && (!query || search.includes(query) || (query === 'view=all' && !search));
            return (
              <Link key={c.to} to={c.to} onClick={onNavigate} className={`block rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${isActive ? 'bg-brand-700 text-white' : 'text-ink-muted hover:bg-brand-50 hover:text-brand-700'}`}>
                {c.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * "View website" from the dashboard: signs this user out first (the server ends the session and clears the cookie),
 * then opens the public website. Coming back to the dashboard needs a fresh sign-in.
 * Only this deliberate click logs out; switching browser tabs or windows never does.
 */
function WebsiteLink({ className, children, title }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    // Leave the dashboard first: once the user is cleared, the route guard would
    // otherwise redirect to the login page before this navigation runs.
    navigate('/', { replace: true });
    await logout('website');
  };
  return (
    <a href="/" onClick={go} className={className} title={title} aria-busy={busy}>
      {children}
    </a>
  );
}

function Sidebar({ collapsed, mobileOpen, onClose }) {
  const { isAdmin } = useAuth();
  // Staff see payments and collections, not clinic-wide analytics (the API enforces this too).
  // Staff have no export options (Update 5), so their menu says "Reports" rather than "Reports & Export".
  const menu = MENU.map((m) => (m.to === '/admin/payments' && !isAdmin ? { ...m, label: 'Payments & Collections' } : m.to === '/admin/reports' && !isAdmin ? { ...m, label: 'Reports' } : m));
  // New (unanswered) Contact Us enquiries, refreshed every minute.
  const { data: enq } = useApi('/enquiries/summary', { interval: 60000 });
  const badges = { enquiries: enq?.new || 0 };
  const nav = (
    <nav className="scrollbar-thin flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Admin">
      {menu.map((m) => (
        <SideLink key={m.label} item={m} collapsed={collapsed && !mobileOpen} onNavigate={onClose} badges={badges} />
      ))}
    </nav>
  );
  return (
    <>
      <aside className={`no-print sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-white transition-all lg:flex ${collapsed ? 'w-[76px]' : 'w-64'}`}>
        <Link to="/admin" className="flex h-16 items-center border-b border-line px-4">
          <Logo compact={collapsed} />
        </Link>
        {nav}
        <WebsiteLink title="Sign out and open the website" className="m-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-ink-muted hover:bg-brand-50 hover:text-brand-700">
          <Globe className="h-4 w-4" /> {!collapsed && 'View website (signs out)'}
        </WebsiteLink>
      </aside>
      <div className={`fixed inset-0 z-50 lg:hidden ${mobileOpen ? '' : 'pointer-events-none'}`}>
        <div className={`absolute inset-0 bg-ink/40 transition-opacity ${mobileOpen ? 'opacity-100' : 'opacity-0'}`} onClick={onClose} />
        <aside className={`absolute left-0 top-0 flex h-full w-72 flex-col bg-white transition-transform ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="flex h-16 items-center justify-between border-b border-line px-4">
            <Logo />
            <button type="button" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-brand-50 text-brand-700" aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
          </div>
          {nav}
          <WebsiteLink title="Sign out and open the website" className="m-3 flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-muted hover:bg-brand-50 hover:text-brand-700">
            <Globe className="h-4 w-4" /> View website (signs out)
          </WebsiteLink>
        </aside>
      </div>
    </>
  );
}

const NOTIF_TONE = {
  appointment_today: 'bg-amber-500', missed_appointment: 'bg-rose-500', follow_up_missed: 'bg-rose-500', follow_up_due: 'bg-orange-500', appointment_reminder: 'bg-sky-500',
  new_booking: 'bg-brand-600', new_patient: 'bg-emerald-500', payment_pending: 'bg-violet-500', appointment_upcoming: 'bg-sky-400', follow_up_scheduled: 'bg-orange-400', contact_message: 'bg-slate-400',
};
export const notifDot = (type) => NOTIF_TONE[type] || 'bg-slate-400';

function NotificationBell() {
  const { data, reload } = useApi('/notifications?filter=unread&limit=8', { interval: 30000 });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    const onDoc = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  const unread = data?.unread || 0;
  const markAll = async () => {
    await api.post('/notifications/read-all');
    reload(true);
  };
  const openItem = async (n) => {
    await api.post(`/notifications/${n.id}/read`);
    reload(true);
    setOpen(false);
    if (n.appointment_id) navigate(`/admin/appointments?view=all&focus=${n.appointment_id}`);
    else if (n.patient_id) navigate(`/admin/patients/${n.patient_id}`);
    else if (n.type === 'contact_message') navigate('/admin/enquiries');
    else navigate('/admin/notifications');
  };
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="relative grid h-10 w-10 place-items-center rounded-full hover:bg-slate-100" aria-label={`Notifications (${unread} unread)`}>
        <Bell className="h-5 w-5 text-slate-600" />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="font-display font-bold">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={markAll} className="text-xs font-semibold text-brand-700">
                Mark all as read
              </button>
            )}
          </div>
          <div className="scrollbar-thin max-h-96 overflow-y-auto">
            {!data && <Loading />}
            {data?.rows.length === 0 && <p className="px-4 py-10 text-center text-sm text-slate-500">You're all caught up.</p>}
            {data?.rows.map((n) => (
              <button key={n.id} type="button" onClick={() => openItem(n)} className="flex w-full gap-3 border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${notifDot(n.type)}`} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{n.title}</span>
                  <span className="block text-xs leading-snug text-slate-500">{n.message}</span>
                  <span className="mt-0.5 block text-[11px] text-slate-400">{fmtDateTime(n.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
          <Link to="/admin/notifications" onClick={() => setOpen(false)} className="block bg-slate-50 py-2.5 text-center text-sm font-semibold text-brand-700 hover:bg-slate-100">
            View notification history
          </Link>
        </div>
      )}
    </div>
  );
}

function PasswordModal({ open, onClose }) {
  const toast = useToast();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (f.newPassword !== f.confirm) return setErrors({ confirm: 'Passwords do not match' });
    setSaving(true);
    try {
      await api.post('/auth/change-password', { currentPassword: f.currentPassword, newPassword: f.newPassword });
      toast('Password changed');
      onClose();
      setF({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (e) {
      setErrors({ ...e.fields, _: e.message });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Change password" size="sm" footer={<button type="button" className="btn-primary" disabled={saving} onClick={save}>Save password</button>}>
      <div className="space-y-4">
        <Input label="Current password" type="password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} error={errors.currentPassword} autoComplete="current-password" />
        <Input label="New password" type="password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} error={errors.newPassword} hint="At least 8 characters" autoComplete="new-password" />
        <Input label="Confirm new password" type="password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} error={errors.confirm} autoComplete="new-password" />
        {errors._ && <p className="text-sm text-rose-600">{errors._}</p>}
      </div>
    </Modal>
  );
}

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('ssdc-sidebar') === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pwd, setPwd] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => localStorage.setItem('ssdc-sidebar', collapsed ? '1' : '0'), [collapsed]);
  useEffect(() => setMenu(false), [location.pathname]);
  useStackedTables();

  if (user === undefined) return <Loading label="Checking your session…" />;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />;

  return (
    <div className="flex min-h-screen bg-page">
      <title>Admin | Stay Smile Dental Care</title>
      <meta name="robots" content="noindex" />
      <Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 md:bg-white/90 md:backdrop-blur">
          <button type="button" className="grid h-10 w-10 place-items-center rounded-full hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <button type="button" className="hidden h-10 w-10 place-items-center rounded-full hover:bg-slate-100 lg:grid" onClick={() => setCollapsed((c) => !c)} aria-label="Toggle sidebar">
            {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
          <div className="hidden min-w-0 flex-1 sm:block">
            <p className="truncate text-sm font-semibold text-ink">Stay Smile Dental Care</p>
            <p className="truncate text-xs text-slate-500">Clinic management</p>
          </div>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <Link to="/admin/appointments?view=all&new=1" className="btn-primary btn-sm hidden md:inline-flex">
              <CalendarClock className="h-4 w-4" /> Book
            </Link>
            <Link to="/admin/patients/new" className="btn-secondary btn-sm hidden md:inline-flex">
              <UserPlus className="h-4 w-4" /> Patient
            </Link>
            <NotificationBell />
            <div className="relative">
              <button type="button" onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-slate-100" aria-expanded={menu}>
                <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-700 text-sm font-bold text-white">{user.name?.[0]?.toUpperCase()}</span>
                <span className="hidden text-left sm:block">
                  <span className="block text-xs font-semibold leading-tight">{user.name}</span>
                  <span className="block text-[11px] capitalize leading-tight text-slate-500">{user.role}</span>
                </span>
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>
              {menu && (
                <div className="absolute right-0 z-40 mt-2 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-soft">
                  <button type="button" onClick={() => { setMenu(false); setPwd(true); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-slate-50">
                    <KeyRound className="h-4 w-4" /> Change password
                  </button>
                  <WebsiteLink title="Sign out and open the website" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-slate-50">
                    <Globe className="h-4 w-4" /> View website <span className="text-[11px] text-slate-400">(signs out)</span>
                  </WebsiteLink>
                  <button type="button" onClick={async () => { await logout('logout'); navigate(user.role === 'admin' ? '/admin/login' : '/staff/login', { replace: true }); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-rose-600 hover:bg-rose-50">
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <PasswordModal open={pwd} onClose={() => setPwd(false)} />
    </div>
  );
}

export const ADMIN_ICONS = { BarChart3, ClipboardList };
