import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowUp, CalendarPlus, Clock, MapPin, Menu, MessageCircle, Phone, ShieldCheck, UserCog, Users, X } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext.jsx';
import { clinicPhones, telHref, waHref, mapLink, fmtTime, todayStr, weekdayOf } from '../../lib/format.js';
import { TREATMENTS } from '../../data/content.js';
import { Logo, HoursTable } from './ui.jsx';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'About Us' },
  { to: '/treatments', label: 'Treatments' },
  { to: '/doctor', label: 'Our Doctor' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/testimonials', label: 'Testimonials' },
  { to: '/contact', label: 'Contact Us' },
];

function todayLine(hours) {
  const day = hours.days?.[weekdayOf(todayStr())];
  if (!day?.open) return `Today: ${day?.note || 'Closed'}`;
  return `Open today: ${day.sessions.map((x) => `${fmtTime(x.start)} – ${fmtTime(x.end)}`).join(', ')}`;
}

function Navbar() {
  const { settings } = useSettings();
  const phones = clinicPhones(settings.clinic);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
  }, [open]);

  const linkCls = ({ isActive }) =>
    `relative rounded-full px-3 py-2 text-[13.5px] font-semibold transition ${isActive ? 'text-brand-700' : 'text-ink-soft hover:text-brand-700'}`;

  return (
    <header className="sticky top-0 z-40">
      {/* Top bar: today's hours and the clinic's phone numbers (the address is on the Contact page and in the footer). */}
      <div className="bg-brand-800 text-[12.5px] text-white sm:text-[13px]">
        <div className="container-x flex min-h-9 items-center justify-center gap-4 py-1.5 sm:justify-between">
          <span className="hidden items-center gap-2 truncate sm:flex">
            <Clock className="h-3.5 w-3.5 shrink-0 text-brand-200" /> {todayLine(settings.hours)}
          </span>
          <span className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <Phone className="h-3.5 w-3.5 text-brand-200" aria-hidden="true" />
            {phones.map((p, i) => (
              <a key={p.href} href={p.href} className={`font-semibold underline-offset-2 hover:underline ${i ? 'border-l border-white/30 pl-4' : ''}`} aria-label={`Call ${p.display}`}>
                {p.display}
              </a>
            ))}
          </span>
        </div>
      </div>
      <nav className={`border-b transition-all ${scrolled ? 'border-slate-100 bg-white shadow-sm md:bg-white/90 md:backdrop-blur-lg' : 'border-transparent bg-white'}`} aria-label="Main">
        <div className="container-x flex h-[72px] items-center justify-between gap-4">
          <Link to="/" aria-label="Stay Smile Dental Care home">
            <Logo />
          </Link>
          <div className="hidden items-center xl:flex">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}>
                {n.label}
              </NavLink>
            ))}
            <span className="mx-2 h-5 w-px bg-slate-200" />
            <NavLink to="/admin/login" className={linkCls}>
              Admin
            </NavLink>
            <NavLink to="/staff/login" className={linkCls}>
              User-Staff
            </NavLink>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/appointment" className="btn-primary hidden sm:inline-flex">
              <CalendarPlus className="h-4 w-4" /> Book Appointment
            </Link>
            <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-slate-200 xl:hidden" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile drawer */}
      <div className={`fixed inset-0 z-50 xl:hidden transition-[visibility] duration-300 ${open ? 'visible' : 'pointer-events-none invisible'}`} aria-hidden={!open}>
        <div className={`absolute inset-0 bg-ink/50 transition-opacity md:backdrop-blur-sm ${open ? 'opacity-100' : 'opacity-0'}`} onClick={() => setOpen(false)} />
        <div className={`absolute right-0 top-0 flex h-full w-[86%] max-w-sm flex-col bg-white shadow-2xl transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}>
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <Logo />
            <button type="button" onClick={() => setOpen(false)} className="grid h-10 w-10 place-items-center rounded-full bg-slate-100" aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `block rounded-2xl px-4 py-3 text-base font-semibold ${isActive ? 'bg-brand-50 text-brand-700' : 'text-ink hover:bg-slate-50'}`}>
                {n.label}
              </NavLink>
            ))}
            <div className="my-3 h-px bg-slate-100" />
            <NavLink to="/admin/login" className="flex items-center gap-3 rounded-2xl px-4 py-3 font-semibold text-ink-soft hover:bg-slate-50">
              <UserCog className="h-5 w-5" /> Admin
            </NavLink>
            <NavLink to="/staff/login" className="flex items-center gap-3 rounded-2xl px-4 py-3 font-semibold text-ink-soft hover:bg-slate-50">
              <Users className="h-5 w-5" /> User-Staff
            </NavLink>
          </div>
          <div className="space-y-2 border-t border-slate-100 p-4">
            <Link to="/appointment" className="btn-primary w-full">
              <CalendarPlus className="h-4 w-4" /> Book Appointment
            </Link>
            {phones.map((p) => (
              <a key={p.href} href={p.href} className="btn-secondary w-full">
                <Phone className="h-4 w-4" /> Call {p.display}
              </a>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}

// Simple brand glyphs (lucide no longer ships brand logos).
const brand = (d) => function BrandIcon({ className = 'h-4 w-4' }) {
  return <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true"><path d={d} /></svg>;
};
const SOCIAL_ICONS = {
  facebook: brand('M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.6V11H7v4h2.5v9h4v-9h3l.5-4h-3.5V8.8c0-.5.3-.8.5-.8z'),
  instagram: brand('M12 7.2A4.8 4.8 0 1 0 12 16.8 4.8 4.8 0 0 0 12 7.2zm0 7.9a3.1 3.1 0 1 1 0-6.2 3.1 3.1 0 0 1 0 6.2zM17.3 5.5a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2zM12 2c-2.7 0-3 0-4.1.1C4.3 2.3 2.3 4.3 2.1 7.9 2 9 2 9.3 2 12s0 3 .1 4.1c.2 3.6 2.2 5.6 5.8 5.8 1.1.1 1.4.1 4.1.1s3 0 4.1-.1c3.6-.2 5.6-2.2 5.8-5.8.1-1.1.1-1.4.1-4.1s0-3-.1-4.1c-.2-3.6-2.2-5.6-5.8-5.8C15 2 14.7 2 12 2zm0 1.8c2.7 0 3 0 4 .1 2.7.1 3.9 1.4 4 4 .1 1.1.1 1.4.1 4.1s0 3-.1 4c-.1 2.7-1.3 3.9-4 4-1 .1-1.3.1-4 .1s-3 0-4-.1c-2.7-.1-3.9-1.4-4-4-.1-1-.1-1.3-.1-4s0-3 .1-4c.1-2.7 1.3-3.9 4-4 1-.1 1.3-.1 4-.1z'),
  youtube: brand('M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12 31 31 0 0 0 1 16.8a3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.7 15V9l5.8 3-5.8 3z'),
  x: brand('M17.8 3h3.1l-6.8 7.7 8 10.3h-6.2l-4.9-6.3L5.4 21H2.3l7.3-8.3L2 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z'),
  linkedin: brand('M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3V9.5zm6.5 0h3.8v1.6h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.3c0-1.3 0-2.9-1.8-2.9s-2 1.4-2 2.8V21h-4V9.5z'),
};

function Footer() {
  const { settings } = useSettings();
  const c = settings.clinic;
  const socials = Object.entries(c.social || {}).filter(([, url]) => url);
  return (
    <footer className="relative overflow-hidden bg-brand-950 text-brand-50">
      <div className="pointer-events-none absolute -right-20 top-0 hidden md:block h-72 w-72 rounded-full bg-brand-700/30 blur-3xl" />
      <div className="container-x relative grid gap-10 py-16 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo light />
          <p className="mt-5 text-sm leading-relaxed text-brand-100/80">
            Patient-focused dental care with {c.doctor} in Mayur Vihar Phase III, Delhi. Helping families keep healthy teeth and confident smiles.
          </p>
          {socials.length > 0 && (
            <div className="mt-5 flex gap-2">
              {socials.map(([k, url]) => {
                const I = SOCIAL_ICONS[k] || MessageCircle;
                return (
                  <a key={k} href={url} target="_blank" rel="noopener noreferrer" aria-label={k} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-brand-600">
                    <I className="h-4 w-4" />
                  </a>
                );
              })}
            </div>
          )}
        </div>
        <div>
          <h3 className="text-base font-bold text-white">Quick Links</h3>
          <ul className="mt-4 grid grid-cols-2 gap-2 text-sm text-brand-100/80 md:grid-cols-1">
            {[...NAV, { to: '/appointment', label: 'Book Appointment' }].map((n) => (
              <li key={n.to}>
                <Link to={n.to} className="transition hover:text-white">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-base font-bold text-white">Treatments</h3>
          <ul className="mt-4 space-y-2 text-sm text-brand-100/80">
            {TREATMENTS.slice(0, 7).map((t) => (
              <li key={t.slug}>
                <Link to={`/treatments/${t.slug}`} className="transition hover:text-white">
                  {t.name}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/treatments" className="font-semibold text-brand-300 hover:text-white">
                View all treatments →
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <h3 className="text-base font-bold text-white">Visit Us</h3>
          <a href={mapLink(c.mapQuery || c.address)} target="_blank" rel="noopener noreferrer" className="mt-4 flex gap-3 text-sm text-brand-100/80 hover:text-white">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-300" /> {c.address}
          </a>
          {clinicPhones(c).map((p) => (
            <a key={p.href} href={p.href} className="mt-3 flex items-center gap-3 text-sm font-semibold text-white hover:underline">
              <Phone className="h-4 w-4 text-brand-300" /> {p.display}
            </a>
          ))}
          <div className="mt-5 rounded-2xl bg-white/5 p-4">
            <HoursTable compact light />
          </div>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col items-center justify-between gap-3 py-5 text-xs text-brand-100/70 sm:flex-row">
          <p>© {new Date().getFullYear()} {c.name}. All rights reserved.</p>
          <p className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Information on this website is general and is not a substitute for a dental consultation.
          </p>
        </div>
      </div>
    </footer>
  );
}

function FloatingButtons() {
  const { settings } = useSettings();
  const [showTop, setShowTop] = useState(false);
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 600);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // Only shown when the clinic has entered a verified WhatsApp number in the admin settings.
  const wa = waHref(settings.clinic.whatsapp, `Hello ${settings.clinic.name}, I would like to enquire about an appointment.`);
  return (
    <div className="fixed bottom-5 right-4 z-30 flex flex-col items-end gap-3 sm:right-6">
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        className={`grid h-11 w-11 place-items-center rounded-full bg-white text-brand-700 shadow-soft ring-1 ring-slate-200 transition ${showTop ? 'opacity-100' : 'pointer-events-none translate-y-3 opacity-0'}`}
        aria-label="Scroll to top"
      >
        <ArrowUp className="h-5 w-5" />
      </button>
      <a href={telHref(settings.clinic.phone)} className="grid h-14 w-14 place-items-center rounded-full bg-brand-700 text-white shadow-soft md:hidden" aria-label={`Call ${settings.clinic.phoneDisplay}`}>
        <Phone className="h-6 w-6" />
      </a>
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className="group flex h-14 items-center gap-2 rounded-full bg-[#25D366] pl-4 pr-4 text-white shadow-soft transition hover:pr-5" aria-label="Chat on WhatsApp">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true">
            <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.91-2.2-.24-.58-.49-.5-.67-.5h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.48.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.32l-.34-.2-3.56.94.95-3.47-.22-.36A9.38 9.38 0 0 1 2.63 12C2.63 6.8 6.86 2.6 12.06 2.6c2.52 0 4.88.98 6.66 2.76a9.34 9.34 0 0 1 2.75 6.65c0 5.2-4.23 9.43-9.42 9.43zm8.02-17.45A11.27 11.27 0 0 0 12.05.75C5.82.75.75 5.8.75 12.03c0 1.99.52 3.93 1.5 5.65L.65 23.5l5.95-1.56a11.26 11.26 0 0 0 5.44 1.39h.01c6.22 0 11.3-5.06 11.3-11.29 0-3.02-1.18-5.85-3.3-7.99z" />
          </svg>
          <span className="hidden text-sm font-semibold sm:inline">WhatsApp</span>
        </a>
      )}
    </div>
  );
}

export default function SiteLayout() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:shadow">
        Skip to content
      </a>
      <Navbar />
      <main id="main" className="flex-1">
        {/* Inner pages load as a separate chunk; header and footer stay in place while it arrives. */}
        <Suspense fallback={<div className="min-h-[70vh]" aria-busy="true" />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
      <FloatingButtons />
    </div>
  );
}
