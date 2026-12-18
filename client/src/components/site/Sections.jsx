import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, CalendarPlus, Clock, ExternalLink, MapPin, MessageSquareQuote, Phone, Quote, Star } from 'lucide-react';
import { api } from '../../lib/api.js';
import { fmtDate, mapLink, clinicPhones } from '../../lib/format.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { DEFAULT_GALLERY, WHY_US } from '../../data/content.js';
import { DoctorPhoto, HoursTable, Icon, MapEmbed, Reveal, SectionHeading } from './ui.jsx';
import BookingForm from './BookingForm.jsx';

export function WhyChooseUs() {
  return (
    <section className="section bg-gradient-to-b from-white to-sky-50/60">
      <div className="container-x">
        <SectionHeading eyebrow="Why choose us" title="Care that puts you first" text="A welcoming clinic where your comfort, questions and long-term oral health come first." />
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {WHY_US.map((w, i) => (
            <Reveal key={w.title} delay={i * 70} className="card card-hover group p-7">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-50 to-sky-100 text-brand-700 transition group-hover:from-brand-600 group-hover:to-sky-600 group-hover:text-white">
                <Icon name={w.icon} className="h-6 w-6" />
              </span>
              <h3 className="mt-5 text-lg font-bold">{w.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{w.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export function DoctorIntro({ full = false }) {
  const { settings } = useSettings();
  const d = settings.doctor;
  return (
    <section className="section">
      <div className="container-x grid items-center gap-12 lg:grid-cols-2">
        <Reveal className="relative">
          <div className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-gradient-to-br from-brand-100 via-sky-100 to-brand-100" />
          <DoctorPhoto className="aspect-[4/5] w-full rounded-4xl" />
          <div className="absolute -bottom-5 left-6 right-6 rounded-2xl bg-white p-4 shadow-soft sm:left-auto sm:w-72">
            <p className="font-display font-bold">{d.name}</p>
            <p className="text-sm text-ink-muted">{d.specialization || 'Dentist · Stay Smile Dental Care'}</p>
          </div>
        </Reveal>
        <Reveal delay={100}>
          <span className="eyebrow">Our Doctor</span>
          <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">Meet Your Dentist – {d.name}</h2>
          {d.bio && <p className="mt-5 text-lg leading-relaxed text-ink-soft">{d.bio}</p>}
          <div className="mt-6 space-y-4">
            <div className="flex gap-4 rounded-2xl bg-brand-50/60 p-5">
              <MessageSquareQuote className="h-6 w-6 shrink-0 text-brand-700" />
              <div>
                <p className="font-semibold">A patient-friendly approach</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">{d.philosophy}</p>
              </div>
            </div>
            {(d.qualifications || d.experience) && (
              <dl className="grid gap-3 sm:grid-cols-2">
                {d.qualifications && (
                  <div className="rounded-2xl border border-slate-100 p-4">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Qualifications</dt>
                    <dd className="mt-1 font-semibold">{d.qualifications}</dd>
                  </div>
                )}
                {d.experience && (
                  <div className="rounded-2xl border border-slate-100 p-4">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Experience</dt>
                    <dd className="mt-1 font-semibold">{d.experience}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/appointment" className="btn-primary">
              <CalendarPlus className="h-4 w-4" /> Book a Consultation
            </Link>
            {!full && (
              <Link to="/doctor" className="btn-secondary">
                View Profile <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function useGallery() {
  const [items, setItems] = useState(null);
  useEffect(() => {
    api
      .get('/public/gallery')
      .then((g) => setItems(g.length ? g : DEFAULT_GALLERY))
      .catch(() => setItems(DEFAULT_GALLERY));
  }, []);
  return items;
}

export function GalleryPreview() {
  const items = useGallery();
  const list = (items || DEFAULT_GALLERY).slice(0, 5);
  return (
    <section className="section">
      <div className="container-x">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading center={false} eyebrow="Clinic Gallery" title="A clean, calm and modern space" text="Take a look inside the clinic before your visit." />
          <Link to="/gallery" className="btn-secondary shrink-0">
            View Gallery <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-10 grid auto-rows-[180px] grid-cols-2 gap-4 md:auto-rows-[220px] md:grid-cols-4">
          {list.map((g, i) => (
            <Reveal key={g.id} delay={i * 60} className={`group relative overflow-hidden rounded-3xl ${i === 0 ? 'col-span-2 row-span-2' : ''}`}>
              <img src={g.url} alt={g.caption || 'Clinic photo'} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
              {g.caption && <span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-ink backdrop-blur">{g.caption}</span>}
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Testimonials({ withHeading = true }) {
  const { settings } = useSettings();
  const r = settings.clinic.rating || {};
  const [items, setItems] = useState(null);
  useEffect(() => {
    api.get('/public/testimonials').then(setItems).catch(() => setItems([]));
  }, []);
  return (
    <section className="section bg-brand-800 text-white">
      <div className="container-x">
        {withHeading && (
          <Reveal className="mx-auto max-w-2xl text-center">
            <span className="eyebrow bg-white/10 text-brand-100">Patient Testimonials</span>
            <h2 className="mt-4 text-3xl font-extrabold text-white sm:text-4xl">What our patients say</h2>
          </Reveal>
        )}
        <Reveal className="mx-auto mt-10 flex max-w-xl flex-col items-center rounded-3xl bg-white/10 p-8 text-center backdrop-blur">
          <p className="font-display text-6xl font-extrabold">{r.value}</p>
          <div className="mt-2 flex text-amber-300">
            {[1, 2, 3, 4, 5].map((i) => (
              <Star key={i} className="h-6 w-6" fill={i <= Math.round(r.value) ? 'currentColor' : 'none'} />
            ))}
          </div>
          <p className="mt-3 text-brand-100">Google rating · {r.count} reviews</p>
          {!r.verified && <p className="mt-2 text-xs text-brand-100/70">Rating as supplied by the clinic for reference.</p>}
          {r.googleUrl && (
            <a href={r.googleUrl} target="_blank" rel="noopener noreferrer" className="btn mt-5 bg-white text-brand-800 hover:bg-brand-50">
              Read reviews on Google <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </Reveal>
        {items && items.length > 0 && (
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((t, i) => (
              <Reveal key={t.id} delay={i * 70} as="figure" className="flex flex-col rounded-3xl bg-white p-7 text-ink shadow-soft">
                <Quote className="h-8 w-8 text-brand-200" />
                {t.rating && (
                  <div className="mt-3 flex text-amber-400">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star key={s} className="h-4 w-4" fill={s <= t.rating ? 'currentColor' : 'none'} />
                    ))}
                  </div>
                )}
                <blockquote className="mt-3 flex-1 leading-relaxed text-ink-soft">“{t.content}”</blockquote>
                <figcaption className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <span>
                    <span className="block font-semibold">{t.author_name}</span>
                    {t.review_date && <span className="text-xs text-ink-muted">{fmtDate(t.review_date)}</span>}
                  </span>
                  <span className="flex items-center gap-1 text-xs font-semibold text-brand-700">
                    <BadgeCheck className="h-4 w-4" /> {t.source || 'Verified review'}
                  </span>
                </figcaption>
              </Reveal>
            ))}
          </div>
        )}
        {items && items.length === 0 && (
          <p className="mx-auto mt-6 max-w-lg text-center text-sm text-brand-100/80">
            Patient reviews will appear here once they have been verified by the clinic.
          </p>
        )}
      </div>
    </section>
  );
}

export function BookingSection() {
  const { settings } = useSettings();
  return (
    <section className="section bg-gradient-to-br from-sky-50 via-white to-brand-50" id="book">
      <div className="container-x grid gap-10 lg:grid-cols-5">
        <Reveal className="lg:col-span-2">
          <span className="eyebrow">Book an appointment</span>
          <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">Schedule your visit</h2>
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">Choose a convenient time and your appointment is booked straight away. To change it later, just call the clinic.</p>
          <div className="mt-8 space-y-4">
            <div className="card p-5">
              <p className="mb-3 flex items-center gap-2 font-semibold">
                <Clock className="h-5 w-5 text-brand-700" /> Clinic hours
              </p>
              <HoursTable />
            </div>
            <div className="card flex items-center gap-4 p-5">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-700 text-white">
                <Phone className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm text-ink-muted">Prefer to call?</span>
                <span className="flex flex-wrap gap-x-4">
                  {clinicPhones(settings.clinic).map((p) => (
                    <a key={p.href} href={p.href} className="font-display text-lg font-bold hover:text-brand-700">{p.display}</a>
                  ))}
                </span>
              </span>
            </div>
          </div>
        </Reveal>
        <Reveal delay={100} className="lg:col-span-3">
          <BookingForm />
        </Reveal>
      </div>
    </section>
  );
}

export function LocationStrip() {
  const { settings } = useSettings();
  const c = settings.clinic;
  return (
    <section className="section pt-0">
      <div className="container-x">
        <div className="grid overflow-hidden rounded-4xl border border-slate-100 bg-white shadow-card lg:grid-cols-2">
          <div className="p-8 sm:p-10">
            <span className="eyebrow">Find us</span>
            <h2 className="mt-4 text-3xl font-extrabold">Visit Stay Smile Dental Care</h2>
            <a href={mapLink(c.mapQuery || c.address)} target="_blank" rel="noopener noreferrer" className="mt-6 flex gap-3 text-ink-soft hover:text-brand-700">
              <MapPin className="mt-1 h-5 w-5 shrink-0 text-brand-700" /> {c.address}
            </a>
            {clinicPhones(c).map((p) => (
              <a key={p.href} href={p.href} className="mt-4 flex items-center gap-3 font-semibold hover:text-brand-700">
                <Phone className="h-5 w-5 text-brand-700" /> {p.display}
              </a>
            ))}
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={mapLink(c.mapQuery || c.address)} target="_blank" rel="noopener noreferrer" className="btn-primary">
                Get Directions
              </a>
              <Link to="/contact" className="btn-secondary">
                Contact Us
              </Link>
            </div>
          </div>
          <MapEmbed className="h-80 lg:h-full" />
        </div>
      </div>
    </section>
  );
}
