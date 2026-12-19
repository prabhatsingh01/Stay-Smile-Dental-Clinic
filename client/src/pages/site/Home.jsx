import { Link } from 'react-router-dom';
import { ArrowRight, CalendarPlus, CheckCircle2, HeartPulse, ShieldCheck, Sparkles, Stethoscope } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext.jsx';
import { PHOTOS, TREATMENTS, img, imgSet } from '../../data/content.js';
import { RatingBadge, Reveal, SectionHeading, Seo, TreatmentCard } from '../../components/site/ui.jsx';
import { BookingSection, DoctorIntro, GalleryPreview, LocationStrip, Testimonials, WhyChooseUs } from '../../components/site/Sections.jsx';

function Hero() {
  const { rating: r } = useSettings();
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-sky-50 via-white to-brand-50">
      <div className="pointer-events-none absolute -right-32 -top-40 hidden md:block h-[30rem] w-[30rem] rounded-full bg-brand-100/70 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -left-32 hidden md:block h-96 w-96 rounded-full bg-sky-100 blur-3xl" />
      <div className="container-x relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-2 lg:py-24">
        <div className="md:animate-fade-up">
          <span className="eyebrow">
            <Sparkles className="h-3.5 w-3.5" /> Dental Clinic · Mayur Vihar Phase III, Delhi
          </span>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] sm:text-5xl lg:text-6xl">
            Your Smile Deserves the <span className="bg-gradient-to-r from-brand-600 to-sky-600 bg-clip-text text-transparent">Best Care</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
            Experience comfortable, reliable and personalized dental care at Stay Smile Dental Care with Dr. Bandana Kumari.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/appointment" className="btn-primary btn-lg">
              <CalendarPlus className="h-5 w-5" /> Book an Appointment
            </Link>
            <Link to="/treatments" className="btn-secondary btn-lg">
              Explore Treatments <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
          <ul className="mt-10 grid gap-3 sm:grid-cols-3">
            {[
              r?.value ? [ShieldCheck, `${Number(r.value).toFixed(1)}/5 Google rating`, `${r.count} reviews`] : [ShieldCheck, 'Google reviews', 'See what patients say'],
              [Stethoscope, 'Experienced dental care', 'Led by Dr. Bandana Kumari'],
              [HeartPulse, 'Patient-focused treatment', 'Personalised for you'],
            ].map(([I, a, b]) => (
              <li key={a} className="flex items-start gap-3 rounded-2xl bg-white/90 p-3.5 shadow-card md:bg-white/80 md:backdrop-blur">
                <I className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
                <span className="text-sm leading-tight">
                  <b className="block font-semibold text-ink">{a}</b>
                  <span className="text-ink-muted">{b}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative md:animate-fade-up md:[animation-delay:150ms]">
          <div className="relative overflow-hidden rounded-[2.5rem] shadow-soft">
            <img
              src={img(PHOTOS.hero, 1200)}
              srcSet={imgSet(PHOTOS.hero)}
              sizes="(min-width: 1024px) 50vw, 100vw"
              width="1200"
              height="1080"
              decoding="async"
              alt="Bright, modern dental clinic treatment area"
              className="aspect-[4/3.6] w-full object-cover"
              fetchPriority="high"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-brand-950/40 via-transparent" />
          </div>
          <div className="absolute -bottom-6 left-4 md:animate-float sm:-left-6">
            <RatingBadge />
          </div>
          <div className="absolute -right-2 top-8 hidden rounded-2xl bg-white p-4 shadow-soft sm:block">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Appointments</p>
            <p className="mt-1 flex items-center gap-2 font-display font-bold text-ink">
              <CheckCircle2 className="h-5 w-5 text-brand-600" /> Book online in a minute
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function About() {
  return (
    <section className="section">
      <div className="container-x grid items-center gap-12 lg:grid-cols-2">
        <Reveal className="grid grid-cols-2 gap-4">
          <img src={img(PHOTOS.consult, 700)} alt="Dentist consulting with a patient" loading="lazy" className="aspect-[3/4] w-full rounded-3xl object-cover shadow-card" />
          <div className="space-y-4 pt-10">
            <img src={img(PHOTOS.room, 600)} alt="Clean dental treatment room" loading="lazy" className="aspect-square w-full rounded-3xl object-cover shadow-card" />
            <div className="rounded-3xl bg-gradient-to-br from-brand-700 to-sky-700 p-5 text-white shadow-glow">
              <p className="font-display text-3xl font-extrabold">12</p>
              <p className="text-sm text-brand-50">dental treatments under one roof</p>
            </div>
          </div>
        </Reveal>
        <Reveal delay={100}>
          <span className="eyebrow">About the clinic</span>
          <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">Welcome to Stay Smile Dental Care</h2>
          <p className="mt-5 text-lg leading-relaxed text-ink-soft">
            Stay Smile Dental Care, led by Dr. Bandana Kumari, is dedicated to providing patient-focused dental care in Mayur Vihar Phase III, Delhi. Our goal is to help patients maintain healthy teeth and confident smiles through personalized dental treatments.
          </p>
          <ul className="mt-6 space-y-3">
            {[
              ['Patient-focused approach', 'We listen first, explain your options clearly and plan care around you.'],
              ['Treatment-focused care', 'From routine cleaning to root canals, dentures, crowns and implants.'],
              ['Family friendly', 'Care for children, adults and seniors in a calm, welcoming setting.'],
            ].map(([a, b]) => (
              <li key={a} className="flex gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                <span>
                  <b className="font-semibold">{a}.</b> <span className="text-ink-soft">{b}</span>
                </span>
              </li>
            ))}
          </ul>
          <Link to="/about" className="btn-secondary mt-8">
            More about us <ArrowRight className="h-4 w-4" />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <Seo />
      <Hero />
      <About />
      <section className="section bg-slate-50/70">
        <div className="container-x">
          <SectionHeading eyebrow="Our Treatments" title="Complete dental care for the whole family" text="Explore the treatments available at the clinic. Your dentist will recommend what suits your needs after an examination." />
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {TREATMENTS.map((t, i) => (
              <TreatmentCard key={t.slug} t={t} delay={(i % 4) * 60} />
            ))}
          </div>
        </div>
      </section>
      <DoctorIntro />
      <WhyChooseUs />
      <GalleryPreview />
      <Testimonials />
      <BookingSection />
      <div className="pt-16 sm:pt-20" />
      <LocationStrip />
    </>
  );
}
