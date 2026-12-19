import { Link, useLocation } from 'react-router-dom';
import { SITE_NAME, pageMeta } from '../../seo/meta.js';
import { Activity as IActivity, AlignCenter as IAlignCenter, Anchor as IAnchor, CalendarCheck as ICalendarCheck, Circle as ICircle, Crown as ICrown, HeartHandshake as IHeartHandshake, Layers as ILayers, LayoutGrid as ILayoutGrid, Link as ILink, MapPin as IMapPin, Minus as IMinus, Scissors as IScissors, ShieldCheck as IShieldCheck, Smile as ISmile, Sparkles as ISparkles, Square as ISquare, Zap as IZap } from 'lucide-react';

// Only the icons the content uses are bundled.
const Icons = { Activity: IActivity, AlignCenter: IAlignCenter, Anchor: IAnchor, CalendarCheck: ICalendarCheck, Circle: ICircle, Crown: ICrown, HeartHandshake: IHeartHandshake, Layers: ILayers, LayoutGrid: ILayoutGrid, Link: ILink, MapPin: IMapPin, Minus: IMinus, Scissors: IScissors, ShieldCheck: IShieldCheck, Smile: ISmile, Sparkles: ISparkles, Square: ISquare, Zap: IZap };
import { ArrowRight, Star, UserRound } from 'lucide-react';
import { useReveal } from '../../lib/hooks.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { DAY_NAMES, fmtTime, mapEmbed } from '../../lib/format.js';
import { img as photo } from '../../data/content.js';

export function Icon({ name, ...props }) {
  const C = Icons[name] || Icons.Circle;
  return <C {...props} />;
}

/**
 * Page title, description, canonical URL, Open Graph / Twitter tags and structured data (React 19 hoists them into <head>).
 * Defaults come from src/seo/meta.js for the current path, the same source the build uses for the pre-rendered pages.
 */
export function Seo({ title, description, noindex = false, schema }) {
  const { settings } = useSettings();
  const { pathname } = useLocation();
  const meta = noindex ? null : pageMeta(pathname, settings);
  const full = title ? `${title} | ${SITE_NAME}` : meta?.title || SITE_NAME;
  const desc = description || meta?.description || settings.seo?.description || '';
  const ld = schema || meta?.schema || [];
  return (
    <>
      <title>{full}</title>
      <meta name="description" content={desc} />
      {noindex ? <meta name="robots" content="noindex, nofollow" /> : <meta name="robots" content="index, follow, max-image-preview:large" />}
      {meta && <link rel="canonical" href={meta.canonical} />}
      <meta property="og:type" content={pathname === '/' ? 'website' : 'article'} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content="en_IN" />
      <meta property="og:title" content={full} />
      <meta property="og:description" content={desc} />
      {meta && <meta property="og:url" content={meta.canonical} />}
      {meta && <meta property="og:image" content={meta.image} />}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={full} />
      <meta name="twitter:description" content={desc} />
      {meta && <meta name="twitter:image" content={meta.image} />}
      {ld.map((obj, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(obj).replace(/</g, '\\u003c') }} />
      ))}
    </>
  );
}

export function Logo({ light = false, compact = false }) {
  return (
    <span className="flex items-center gap-2.5">
      <img
        src="/logo.png"
        alt={compact ? 'Stay Smile Dental Care' : ''}
        width="56"
        height="56"
        className={`${compact ? 'h-11 w-11' : 'h-14 w-14'} shrink-0 rounded-full bg-white object-contain ${light ? 'p-0.5 ring-2 ring-white/40' : 'shadow-sm'}`}
      />
      {!compact && (
        <span className="leading-tight">
          <span className={`block font-display text-[17px] font-extrabold ${light ? 'text-white' : 'text-ink'}`}>Stay Smile</span>
          <span className={`block text-[11px] font-semibold uppercase tracking-[0.18em] ${light ? 'text-brand-200' : 'text-brand-700'}`}>Dental Care</span>
        </span>
      )}
    </span>
  );
}

export function Reveal({ as: Tag = 'div', className = '', delay = 0, children, ...rest }) {
  const ref = useReveal();
  return (
    <Tag ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }} {...rest}>
      {children}
    </Tag>
  );
}

export function SectionHeading({ eyebrow, title, text, center = true, className = '' }) {
  return (
    <Reveal className={`${center ? 'mx-auto text-center' : ''} max-w-2xl ${className}`}>
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">{title}</h2>
      {text && <p className="mt-4 text-base leading-relaxed text-ink-soft sm:text-lg">{text}</p>}
    </Reveal>
  );
}

export function PageHero({ eyebrow, title, text, image, children }) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-sky-50 via-white to-brand-50">
      <div className="pointer-events-none absolute -right-24 -top-24 hidden md:block h-80 w-80 rounded-full bg-brand-100/60 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-20 hidden md:block h-72 w-72 rounded-full bg-sky-100 blur-3xl" />
      <div className="container-x relative grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-2">
        <div className="md:animate-fade-up">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h1 className="mt-4 text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>
          {text && <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-soft">{text}</p>}
          {children}
        </div>
        {image && (
          <div className="relative hidden lg:block">
            <img src={image} alt={typeof title === 'string' ? title : ''} className="h-80 w-full rounded-4xl object-cover shadow-soft" loading="lazy" decoding="async" width="1200" height="800" />
          </div>
        )}
      </div>
    </section>
  );
}

export function RatingBadge({ dark = false }) {
  const { rating: r } = useSettings();
  if (!r?.value) return null;
  const Wrap = r.url ? 'a' : 'div';
  return (
    <Wrap
      {...(r.url ? { href: r.url, target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={`inline-flex items-center gap-3 rounded-2xl ${dark ? 'bg-white/10 text-white' : 'bg-white text-ink shadow-card'} px-4 py-2.5`}
      title={r.live ? 'Live Google rating' : 'Rating entered by the clinic (live Google rating not connected yet)'}
    >
      <span className="flex text-amber-400" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} className="h-4 w-4" fill={i <= Math.round(r.value) ? 'currentColor' : 'none'} />
        ))}
      </span>
      <span className="text-sm">
        <b className="font-display text-base">{Number(r.value).toFixed(1)}/5</b> <span className={dark ? 'text-white/80' : 'text-ink-muted'}>Google rating · {r.count} reviews</span>
      </span>
    </Wrap>
  );
}

export function HoursTable({ compact = false, light = false }) {
  const { settings } = useSettings();
  const order = [2, 3, 4, 5, 6, 0, 1];
  // Group consecutive days with identical hours, e.g. "Tuesday – Sunday".
  const groups = [];
  for (const d of order) {
    const day = settings.hours.days[d] || { open: false };
    const key = day.open ? day.sessions.map((s) => `${s.start}-${s.end}`).join('|') : `closed:${day.note}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.days.push(d);
    else groups.push({ key, days: [d], day });
  }
  return (
    <ul className={`space-y-3 text-sm ${light ? 'text-white/85' : 'text-ink-soft'}`}>
      {groups.map((g) => (
        <li key={g.key + g.days[0]} className={`flex ${compact ? 'flex-col' : 'flex-col sm:flex-row sm:justify-between'} gap-1`}>
          <span className={`font-semibold ${light ? 'text-white' : 'text-ink'}`}>
            {g.days.length > 1 ? `${DAY_NAMES[g.days[0]]} – ${DAY_NAMES[g.days[g.days.length - 1]]}` : DAY_NAMES[g.days[0]]}
          </span>
          {g.day.open ? (
            <span className="sm:text-right">
              {g.day.sessions.map((s, i) => (
                <span key={i} className="block">
                  {i === 0 ? 'Morning' : 'Evening'}: {fmtTime(s.start)} – {fmtTime(s.end)}
                </span>
              ))}
            </span>
          ) : (
            <span className={`sm:text-right ${light ? 'text-amber-200' : 'text-amber-700'}`}>{g.day.note || 'Closed'}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function MapEmbed({ className = '' }) {
  const { settings } = useSettings();
  return (
    <iframe
      title="Stay Smile Dental Care location on Google Maps"
      src={mapEmbed(settings.clinic.mapQuery || settings.clinic.address)}
      className={`w-full border-0 ${className}`}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
      allowFullScreen
    />
  );
}

export function TreatmentCard({ t, delay = 0 }) {
  return (
    <Reveal delay={delay} className="card card-hover group flex flex-col overflow-hidden">
      <Link to={`/treatments/${t.slug}`} className="relative block aspect-[16/10] overflow-hidden">
        <img src={photo(t.photo, 700)} alt={t.name} loading="lazy" decoding="async" width="640" height="400" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
        <span className="absolute left-4 top-4 grid h-11 w-11 place-items-center rounded-2xl bg-white/95 text-brand-700 shadow-card">
          <Icon name={t.icon} className="h-5 w-5" />
        </span>
      </Link>
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-lg font-bold">{t.name}</h3>
        <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-soft">{t.short}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link to={`/treatments/${t.slug}`} className="btn-secondary btn-sm">
            Learn More <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link to={`/appointment?treatment=${encodeURIComponent(t.name)}`} className="btn-ghost btn-sm text-brand-700">
            Book Appointment
          </Link>
        </div>
      </div>
    </Reveal>
  );
}

export function DoctorPhoto({ className = '' }) {
  const { settings } = useSettings();
  const src = settings.doctor?.photo;
  if (src) return <img src={src} alt={settings.doctor.name} className={`object-cover ${className}`} loading="lazy" />;
  return (
    <div className={`grid place-items-center bg-gradient-to-br from-brand-50 via-white to-brand-50 ${className}`} role="img" aria-label="Portrait of Dr. Bandana Kumari (photo coming soon)">
      <div className="text-center">
        <span className="mx-auto grid h-28 w-28 place-items-center rounded-full bg-white shadow-card">
          <UserRound className="h-14 w-14 text-brand-600" />
        </span>
        <p className="mt-4 font-display text-lg font-bold text-ink">{settings.doctor?.name}</p>
        <p className="text-xs text-ink-muted">Portrait coming soon</p>
      </div>
    </div>
  );
}

