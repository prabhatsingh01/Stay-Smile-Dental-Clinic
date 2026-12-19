import { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarPlus, CheckCircle2, ChevronLeft, ChevronRight, Clock, Eye, Home as HomeIcon, Loader2, Mail, MapPin, Phone, Send, Target, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { mapLink, clinicPhones, telHref, waHref } from '../../lib/format.js';
import { checkIndianMobile } from '../../lib/phone.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { GALLERY_CATEGORIES, PHOTOS, TREATMENTS, img } from '../../data/content.js';
import { DoctorPhoto, HoursTable, Icon, MapEmbed, PageHero, Reveal, SectionHeading, Seo, TreatmentCard } from '../../components/site/ui.jsx';
import { BookingSection, DoctorIntro, LocationStrip, Testimonials, WhyChooseUs, useGallery } from '../../components/site/Sections.jsx';
import BookingForm from '../../components/site/BookingForm.jsx';

const newClientRef = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function About() {
  return (
    <>
      <Seo />
      <PageHero eyebrow="About Us" title="Welcome to Stay Smile Dental Care" text="Stay Smile Dental Care, led by Dr. Bandana Kumari, is dedicated to providing patient-focused dental care in Mayur Vihar Phase III, Delhi." image={img(PHOTOS.room, 1100)} />
      <section className="section">
        <div className="container-x grid gap-12 lg:grid-cols-2">
          <Reveal>
            <h2 className="text-3xl font-extrabold">Our clinic</h2>
            <p className="mt-5 text-lg leading-relaxed text-ink-soft">
              Our goal is to help patients maintain healthy teeth and confident smiles through personalized dental treatments. Whether you are coming in for a routine check-up, relief from tooth pain or a planned restorative treatment, we take time to understand your concerns and explain each step.
            </p>
            <p className="mt-4 leading-relaxed text-ink-soft">
              The clinic offers a range of general and restorative treatments, including root canal treatment, fillings, extractions, scaling and cleaning, dentures, crowns, bridges, orthodontics and implants.
            </p>
          </Reveal>
          <div className="grid gap-5 sm:grid-cols-2">
            {[
              [Eye, 'Our Vision', 'To be a trusted neighbourhood dental clinic where families feel comfortable seeking care for every stage of life.'],
              [Target, 'Our Mission', 'To provide clear, honest and personalised dental care that helps patients keep healthy teeth and confident smiles.'],
            ].map(([I, t, d], i) => (
              <Reveal key={t} delay={i * 80} className="card p-7">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                  <I className="h-6 w-6" />
                </span>
                <h3 className="mt-4 text-xl font-bold">{t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{d}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
      <section className="section bg-slate-50/70">
        <div className="container-x grid items-center gap-12 lg:grid-cols-2">
          <Reveal className="grid grid-cols-2 gap-4">
            <img src={img(PHOTOS.consult, 600)} alt="Patient consultation" loading="lazy" className="aspect-[3/4] rounded-3xl object-cover shadow-card" />
            <img src={img(PHOTOS.roomWide, 600)} alt="Treatment room" loading="lazy" className="mt-10 aspect-[3/4] rounded-3xl object-cover shadow-card" />
          </Reveal>
          <Reveal delay={100}>
            <span className="eyebrow">How we care</span>
            <h2 className="mt-4 text-3xl font-extrabold">Patient care philosophy & dental care approach</h2>
            <ul className="mt-6 space-y-4">
              {[
                ['Listen and examine', 'Every visit starts with understanding your concerns and a careful examination.'],
                ['Explain the options', 'We discuss what we find in simple language, including the choices available to you.'],
                ['Plan together', 'Treatment is planned around your needs, comfort and schedule.'],
                ['Prevent and maintain', 'We share practical oral-hygiene advice and recommend follow-up visits when needed.'],
              ].map(([a, b]) => (
                <li key={a} className="flex gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                  <span>
                    <b className="font-semibold">{a}.</b> <span className="text-ink-soft">{b}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </section>
      <WhyChooseUs />
      <LocationStrip />
    </>
  );
}

export function Treatments() {
  return (
    <>
      <Seo />
      <PageHero eyebrow="Treatments" title="Dental treatments we offer" text="Twelve treatments for children, adults and seniors. Your dentist will recommend what is right for you after an examination." image={img(PHOTOS.treating, 1100)}>
        <Link to="/appointment" className="btn-primary mt-8">
          <CalendarPlus className="h-4 w-4" /> Book an Appointment
        </Link>
      </PageHero>
      <section className="section">
        <div className="container-x grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {TREATMENTS.map((t, i) => (
            <TreatmentCard key={t.slug} t={t} delay={(i % 3) * 60} />
          ))}
        </div>
      </section>
      <BookingSection />
    </>
  );
}

export function TreatmentDetail() {
  const { slug } = useParams();
  const index = TREATMENTS.findIndex((t) => t.slug === slug);
  const t = TREATMENTS[index];
  if (!t) return <NotFound />;
  const prev = TREATMENTS[(index + TREATMENTS.length - 1) % TREATMENTS.length];
  const next = TREATMENTS[(index + 1) % TREATMENTS.length];
  return (
    <>
      <Seo />
      <PageHero eyebrow="Treatment" title={t.name} text={t.short} image={img(t.photo, 1100)}>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to={`/appointment?treatment=${encodeURIComponent(t.name)}`} className="btn-primary">
            <CalendarPlus className="h-4 w-4" /> Book Appointment
          </Link>
          <Link to="/treatments" className="btn-secondary">
            <ArrowLeft className="h-4 w-4" /> All treatments
          </Link>
        </div>
      </PageHero>
      <section className="section">
        <div className="container-x grid gap-10 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Reveal>
              <h2 className="text-2xl font-extrabold">About this treatment</h2>
              <p className="mt-4 text-lg leading-relaxed text-ink-soft">{t.description}</p>
            </Reveal>
            <Reveal className="mt-10">
              <h2 className="text-2xl font-extrabold">General benefits</h2>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {t.benefits.map((b) => (
                  <li key={b} className="flex gap-3 rounded-2xl bg-brand-50/60 p-4">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-brand-600" /> <span className="text-sm font-medium">{b}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal className="mt-10">
              <h2 className="text-2xl font-extrabold">What to expect</h2>
              <ol className="mt-5 space-y-3">
                {t.process.map((p, i) => (
                  <li key={p} className="flex items-center gap-4 rounded-2xl border border-slate-100 p-4">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-700 font-display text-sm font-bold text-white">{i + 1}</span>
                    <span className="font-medium">{p}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-5 text-sm text-ink-muted">Every patient is different. The exact steps, number of visits and outcome depend on your examination and are discussed with you before treatment.</p>
            </Reveal>
          </div>
          <aside className="space-y-5 lg:sticky lg:top-28 lg:self-start">
            <div className="card overflow-hidden">
              <div className="bg-brand-700 p-6 text-white">
                <Icon name={t.icon} className="h-8 w-8" />
                <h3 className="mt-3 text-xl font-bold text-white">Interested in {t.name.replace(/ \(.+\)/, '')}?</h3>
                <p className="mt-1 text-sm text-brand-50">Book online in a minute, or call the clinic.</p>
              </div>
              <div className="space-y-3 p-6">
                <Link to={`/appointment?treatment=${encodeURIComponent(t.name)}`} className="btn-primary w-full">
                  <CalendarPlus className="h-4 w-4" /> Appointment Enquiry
                </Link>
                <CallButton className="w-full" />
              </div>
            </div>
            <div className="card p-6">
              <p className="text-sm font-semibold text-ink-muted">Other treatments</p>
              <div className="mt-3 space-y-2">
                {[prev, next].map((x, i) => (
                  <Link key={x.slug} to={`/treatments/${x.slug}`} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-brand-50">
                    {i === 0 && <ChevronLeft className="h-4 w-4 shrink-0 text-brand-600" />}
                    <span className="flex-1">{x.name}</span>
                    {i === 1 && <ChevronRight className="h-4 w-4 shrink-0 text-brand-600" />}
                  </Link>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}

function CallButton({ className = '' }) {
  const { settings } = useSettings();
  return clinicPhones(settings.clinic).map((p) => (
    <a key={p.href} href={p.href} className={`btn-secondary ${className}`}>
      <Phone className="h-4 w-4" /> Call {p.display}
    </a>
  ));
}

export function Doctor() {
  const { settings } = useSettings();
  const d = settings.doctor;
  const rows = [
    ['Name', d.name],
    ['Qualifications', d.qualifications],
    ['Specialization', d.specialization],
    ['Experience', d.experience],
    ['Registration No.', d.registrationNumber],
  ].filter(([, v]) => v);
  return (
    <>
      <Seo />
      <PageHero eyebrow="Doctor Profile" title={d.name} text="Your dentist at Stay Smile Dental Care, Mayur Vihar Phase III, Delhi." />
      <section className="section">
        <div className="container-x grid gap-12 lg:grid-cols-5">
          <Reveal className="lg:col-span-2">
            <DoctorPhoto className="aspect-[4/5] w-full rounded-4xl shadow-soft" />
            <dl className="card mt-6 divide-y divide-slate-100">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-6 py-4 text-sm">
                  <dt className="text-ink-muted">{k}</dt>
                  <dd className="text-right font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
          <Reveal delay={100} className="space-y-8 lg:col-span-3">
            <div>
              <h2 className="text-2xl font-extrabold">Professional biography</h2>
              <p className="mt-4 text-lg leading-relaxed text-ink-soft">{d.bio}</p>
            </div>
            <div className="rounded-3xl bg-brand-50/70 p-7">
              <h2 className="text-xl font-extrabold">Dental care philosophy</h2>
              <p className="mt-3 leading-relaxed text-ink-soft">{d.philosophy}</p>
            </div>
            <div>
              <h2 className="text-xl font-extrabold">Consultation information</h2>
              <p className="mt-3 leading-relaxed text-ink-soft">{d.consultation}</p>
              <div className="card mt-5 p-6">
                <p className="mb-3 flex items-center gap-2 font-semibold">
                  <Clock className="h-5 w-5 text-brand-700" /> Consultation hours
                </p>
                <HoursTable />
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/appointment" className="btn-primary btn-lg">
                <CalendarPlus className="h-5 w-5" /> Book a Consultation
              </Link>
              <CallButton className="btn-lg" />
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}

export function Gallery() {
  const items = useGallery();
  const [cat, setCat] = useState('all');
  const [open, setOpen] = useState(null);
  const list = useMemo(() => (items || []).filter((g) => cat === 'all' || g.category === cat), [items, cat]);
  return (
    <>
      <Seo />
      <PageHero eyebrow="Gallery" title="Inside Stay Smile Dental Care" text="A look at the clinic, treatment rooms and equipment." />
      <section className="section">
        <div className="container-x">
          <div className="flex flex-wrap justify-center gap-2" role="tablist">
            {GALLERY_CATEGORIES.map((c) => (
              <button key={c.key} type="button" role="tab" aria-selected={cat === c.key} onClick={() => setCat(c.key)} className={`rounded-full px-4 py-2 text-sm font-semibold transition ${cat === c.key ? 'bg-brand-700 text-white shadow-glow' : 'bg-slate-100 text-ink-soft hover:bg-brand-50 hover:text-brand-700'}`}>
                {c.label}
              </button>
            ))}
          </div>
          {!items && (
            <div className="mt-16 flex justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
            </div>
          )}
          {items && list.length === 0 && <p className="mt-16 text-center text-ink-muted">Photos for this category will be added soon.</p>}
          <div className="mt-10 columns-1 gap-4 sm:columns-2 lg:columns-3">
            {list.map((g, i) => (
              <button key={g.id} type="button" onClick={() => setOpen(i)} className="group relative mb-4 block w-full overflow-hidden rounded-3xl text-left">
                <img src={g.url} alt={g.caption || 'Clinic photo'} loading="lazy" className="w-full object-cover transition duration-700 group-hover:scale-105" />
                {g.caption && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/70 to-transparent p-4 text-sm font-semibold text-white opacity-0 transition group-hover:opacity-100">{g.caption}</span>}
              </button>
            ))}
          </div>
          {String(items?.[0]?.id || '').startsWith('d') && <p className="mt-6 text-center text-xs text-ink-muted">Representative images. Clinic photographs will be added by the clinic.</p>}
        </div>
      </section>
      {open !== null && list[open] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/90 p-4" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <button type="button" className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white" aria-label="Close">
            <X className="h-6 w-6" />
          </button>
          <button type="button" className="absolute left-3 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white" aria-label="Previous" onClick={(e) => { e.stopPropagation(); setOpen((open + list.length - 1) % list.length); }}>
            <ChevronLeft className="h-6 w-6" />
          </button>
          <figure className="max-h-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <img src={list[open].url} alt={list[open].caption || ''} className="max-h-[80vh] rounded-2xl object-contain" />
            {list[open].caption && <figcaption className="mt-3 text-center text-white/90">{list[open].caption}</figcaption>}
          </figure>
          <button type="button" className="absolute right-3 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white" aria-label="Next" onClick={(e) => { e.stopPropagation(); setOpen((open + 1) % list.length); }}>
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>
      )}
    </>
  );
}

export function TestimonialsPage() {
  return (
    <>
      <Seo />
      <PageHero eyebrow="Testimonials" title="Patient experiences" text="We value every patient's feedback. Only verified reviews are shown here." />
      <Testimonials withHeading={false} />
      <BookingSection />
    </>
  );
}

export function Contact() {
  const { settings } = useSettings();
  const c = settings.clinic;
  const wa = waHref(c.whatsapp, `Hello ${c.name}, I would like to make an enquiry.`);
  const EMPTY = { name: '', phone: '', email: '', subject: '', message: '', website: '' };
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ sending: false, done: '', error: '', id: '' });
  // One reference per message: a double click or a retry after a network error never creates a second enquiry.
  const [ref, setRef] = useState(newClientRef);
  const [startedAt] = useState(() => Date.now());
  const sendingRef = useRef(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const v = {};
    if (form.name.trim().length < 2) v.name = 'Please enter your name';
    const ph = checkIndianMobile(form.phone);
    if (!ph.ok) v.phone = ph.error;
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) v.email = 'Enter a valid email address';
    if (form.subject.trim().length < 2) v.subject = 'Please enter a subject';
    if (form.message.trim().length < 10) v.message = 'Please write at least a few words (10 characters or more)';
    setErrors(v);
    if (Object.keys(v).length) return;
    if (sendingRef.current) return;
    sendingRef.current = true;
    setState({ sending: true, done: '', error: '', id: '' });
    try {
      const r = await api.post('/public/contact', { ...form, phone: ph.value || form.phone, email: form.email.trim() || undefined, client_ref: ref, started_at: startedAt });
      setState({ sending: false, done: r.message, error: '', id: r.id || '' });
      setForm(EMPTY);
      setRef(newClientRef());
    } catch (err) {
      // The typed message stays in the form so the patient does not have to fill it again.
      setErrors(err.fields || {});
      setState({ sending: false, done: '', error: err.status === 0 ? err.message : `${err.message} Your message is still here, so you can try again.`, id: '' });
    } finally {
      sendingRef.current = false;
    }
  }
  const cls = (k) => `input ${errors[k] ? 'input-error' : ''}`;

  return (
    <>
      <Seo />
      <PageHero eyebrow="Contact Us" title="We're here to help" text="Call, visit or send us a message. For appointments, you can also book online." />
      <section className="section">
        <div className="container-x grid gap-8 lg:grid-cols-3">
          <div className="space-y-5">
            <div className="card p-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Clinic</p>
              <p className="mt-1 font-display text-lg font-bold">{c.name}</p>
              <p className="text-sm text-ink-soft">Doctor: {c.doctor}</p>
              <a href={mapLink(c.mapQuery || c.address)} target="_blank" rel="noopener noreferrer" className="mt-4 flex gap-3 text-sm text-ink-soft hover:text-brand-700">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" /> {c.address}
              </a>
              {clinicPhones(c).map((p) => (
                <a key={p.href} href={p.href} className="mt-3 flex items-center gap-3 font-semibold hover:text-brand-700">
                  <Phone className="h-5 w-5 text-brand-700" /> {p.display}
                </a>
              ))}
              {c.email && (
                <a href={`mailto:${c.email}`} className="mt-3 flex items-center gap-3 text-sm">
                  <Mail className="h-5 w-5 text-brand-700" /> {c.email}
                </a>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                <a href={telHref(c.phone)} className="btn-primary btn-sm">
                  <Phone className="h-4 w-4" /> Call now
                </a>
                {wa && (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-sm bg-[#25D366] text-white hover:brightness-95">
                    WhatsApp enquiry
                  </a>
                )}
              </div>
            </div>
            <div className="card p-6" id="hours">
              <p className="mb-4 flex items-center gap-2 font-semibold">
                <Clock className="h-5 w-5 text-brand-700" /> Opening hours
              </p>
              <HoursTable compact />
            </div>
          </div>
          <form onSubmit={submit} noValidate className="card p-6 sm:p-8 lg:col-span-2">
            <h2 className="text-2xl font-extrabold">Send us a message</h2>
            <p className="mt-1 text-sm text-ink-muted">We usually respond during clinic hours.</p>
            {state.done ? (
              <div className="mt-6 flex items-start gap-3 rounded-2xl bg-success-light p-5 text-success" role="status">
                <CheckCircle2 className="h-6 w-6 shrink-0" />
                <div>
                  <p className="font-semibold">{state.done}</p>
                  <button type="button" className="mt-2 text-sm font-semibold underline" onClick={() => setState({ sending: false, done: '', error: '', id: '' })}>
                    Send another message
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="c-name">Patient Name *</label>
                  <input id="c-name" className={cls('name')} value={form.name} onChange={set('name')} autoComplete="name" maxLength={100} aria-invalid={!!errors.name} />
                  {errors.name && <p className="field-error">{errors.name}</p>}
                </div>
                <div>
                  <label className="label" htmlFor="c-phone">Mobile Number *</label>
                  <input id="c-phone" className={cls('phone')} value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" maxLength={16} aria-invalid={!!errors.phone} />
                  {errors.phone && <p className="field-error">{errors.phone}</p>}
                </div>
                <div>
                  <label className="label" htmlFor="c-email">Email Address <span className="font-normal text-ink-muted">(optional, for an email reply)</span></label>
                  <input id="c-email" type="email" className={cls('email')} value={form.email} onChange={set('email')} autoComplete="email" />
                  {errors.email && <p className="field-error">{errors.email}</p>}
                </div>
                <div>
                  <label className="label" htmlFor="c-subject">Subject *</label>
                  <input id="c-subject" className={cls('subject')} value={form.subject} onChange={set('subject')} maxLength={150} aria-invalid={!!errors.subject} />
                  {errors.subject && <p className="field-error">{errors.subject}</p>}
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="c-msg">Message *</label>
                  <textarea id="c-msg" rows={5} className={cls('message')} value={form.message} onChange={set('message')} maxLength={2000} />
                  {errors.message && <p className="field-error">{errors.message}</p>}
                </div>
                <input type="text" className="hidden" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} aria-hidden="true" />
                {state.error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 sm:col-span-2" role="alert">{state.error}</p>}
                <div className="sm:col-span-2">
                  <button className="btn-primary" disabled={state.sending}>
                    {state.sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send Message
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
        <div className="container-x mt-10">
          <div className="overflow-hidden rounded-4xl border border-slate-100 shadow-card">
            <MapEmbed className="h-[420px]" />
          </div>
        </div>
      </section>
    </>
  );
}

export function Appointment() {
  const { settings } = useSettings();
  return (
    <>
      <Seo />
      <section className="bg-gradient-to-br from-sky-50 via-white to-brand-50">
        <div className="container-x grid gap-10 py-14 sm:py-20 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <span className="eyebrow">Appointments</span>
            <h1 className="mt-4 text-4xl font-extrabold sm:text-5xl">Book your appointment</h1>
            <p className="mt-5 text-lg leading-relaxed text-ink-soft">Fill in the form and pick a free time slot. Your appointment is booked as soon as you submit, and the clinic will remind you before your visit.</p>
            <ol className="mt-8 space-y-4">
              {['Choose a treatment and a free time slot', 'Submit the form: your appointment is booked', 'Visit the clinic at your chosen time'].map((s, i) => (
                <li key={s} className="flex items-center gap-4">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-700 font-display font-bold text-white">{i + 1}</span>
                  <span className="font-medium">{s}</span>
                </li>
              ))}
            </ol>
            <div className="card mt-8 p-6">
              <p className="mb-3 flex items-center gap-2 font-semibold">
                <Clock className="h-5 w-5 text-brand-700" /> Clinic hours
              </p>
              <HoursTable />
              {clinicPhones(settings.clinic).map((p, i) => (
                <a key={p.href} href={p.href} className={`btn-secondary w-full ${i ? 'mt-2' : 'mt-5'}`}>
                  <Phone className="h-4 w-4" /> {p.display}
                </a>
              ))}
            </div>
          </div>
          <div className="lg:col-span-3">
            <BookingForm />
          </div>
        </div>
      </section>
    </>
  );
}

export function DoctorPage() {
  return <Doctor />;
}

export function NotFound() {
  return (
    <>
      <Seo title="Page not found" noindex />
      <section className="flex min-h-[60vh] items-center bg-gradient-to-br from-sky-50 via-white to-brand-50">
        <div className="container-x py-20 text-center">
          <p className="font-display text-8xl font-extrabold text-brand-100">404</p>
          <h1 className="mt-2 text-3xl font-extrabold">This page could not be found</h1>
          <p className="mx-auto mt-3 max-w-md text-ink-soft">The page may have moved. Let's get you back to a healthy smile.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/" className="btn-primary">
              <HomeIcon className="h-4 w-4" /> Back to home
            </Link>
            <Link to="/appointment" className="btn-secondary">
              Book an appointment <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

export { DoctorIntro, SectionHeading };
