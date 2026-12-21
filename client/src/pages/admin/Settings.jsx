import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Download, Plus, RefreshCw, Save, Trash2, Upload, Send, ShieldCheck, Star, X } from 'lucide-react';
import { api, fileUrl } from '../../lib/api.js';
import { useApi } from '../../lib/hooks.js';
import { cap, DAY_NAMES, fmtDate, fmtDateTime, inr } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { GALLERY_CATEGORIES } from '../../data/content.js';
import { Badge, Card, Empty, ErrorBox, Input, Loading, Modal, PageHeader, Pagination, Select, StatusBadge, Textarea, downloadFile, useConfirm, useToast } from '../../components/admin/ui.jsx';
import { qs } from '../../lib/api.js';

const ALL_TABS = [
  { key: 'clinic', label: 'Clinic info', admin: true },
  { key: 'hours', label: 'Working hours', admin: true },
  { key: 'doctor', label: 'Doctor profile', admin: true },
  { key: 'billing', label: 'Billing items', admin: true },
  { key: 'gallery', label: 'Gallery' },
  { key: 'testimonials', label: 'Testimonials' },
  { key: 'sms', label: 'SMS', admin: true },
  { key: 'email', label: 'Email (SMTP)', admin: true },
  { key: 'users', label: 'Users', admin: true },
  { key: 'sessions', label: 'Login sessions', admin: true },
  { key: 'system', label: 'Backup & audit', admin: true },
];

export default function Settings() {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const tabs = ALL_TABS.filter((t) => isAdmin || !t.admin);
  const tab = tabs.find((t) => t.key === params.get('tab'))?.key || tabs[0].key;
  const all = useApi('/admin/settings');
  // Enquiries moved to their own page (Contact Enquiries); old links still land there.
  if (params.get('tab') === 'messages') return <Navigate to="/admin/enquiries" replace />;

  return (
    <div className="space-y-6">
      <PageHeader title="Backup & Settings" subtitle="Everything shown on the public website can be edited here" />
      <div className="scrollbar-thin -mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {tabs.map((t) => (
          <button key={t.key} type="button" onClick={() => setParams({ tab: t.key })} className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition ${tab === t.key ? 'bg-brand-700 text-white shadow-sm' : 'border border-line bg-white text-ink-soft hover:bg-brand-50 hover:text-brand-700'}`}>
            {t.label}
          </button>
        ))}
      </div>
      <ErrorBox error={all.error} onRetry={all.reload} />
      {['clinic', 'hours', 'doctor', 'sms'].includes(tab) && !all.data ? (
        <Loading />
      ) : (
        <>
          {tab === 'clinic' && <ClinicTab initial={all.data.clinic} onSaved={all.reload} />}
          {tab === 'hours' && <HoursTab initial={all.data.hours} onSaved={all.reload} />}
          {tab === 'doctor' && <DoctorTab initial={all.data.doctor} doctors={all.data.doctors} onSaved={all.reload} />}
          {tab === 'billing' && <BillingCatalogTab />}
          {tab === 'gallery' && <GalleryTab />}
          {tab === 'testimonials' && <TestimonialsTab />}
          {tab === 'sms' && <SmsTab initial={all.data.sms} meta={all.data._meta} onSaved={all.reload} />}
          {tab === 'email' && <SmtpTab />}
          {tab === 'users' && <UsersTab />}
          {tab === 'sessions' && <SessionsTab />}
          {tab === 'system' && <SystemTab />}
        </>
      )}
    </div>
  );
}

function useSaver(key, onSaved) {
  const toast = useToast();
  const { reload } = useSettings();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async (value, k = key) => {
    setSaving(true);
    setError('');
    try {
      await api.put(`/admin/settings/${k}`, value);
      toast('Settings saved. The website now shows the new details.');
      reload();
      onSaved?.(true);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { save, saving, error };
}

const SaveBar = ({ saving, error, onClick }) => (
  <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4">
    {error && <p className="text-sm text-rose-600">{error}</p>}
    <button type="button" className="btn-primary" disabled={saving} onClick={onClick}><Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save changes'}</button>
  </div>
);

function ClinicTab({ initial, onSaved }) {
  const [c, setC] = useState(initial);
  const { save, saving, error } = useSaver('clinic', onSaved);
  const set = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const setR = (k, v) => setC((x) => ({ ...x, rating: { ...x.rating, [k]: v } }));
  const setS = (k, v) => setC((x) => ({ ...x, social: { ...x.social, [k]: v } }));
  return (
    <Card title="Clinic information">
      <div className="grid gap-4 md:grid-cols-2">
        <Input label="Clinic name" value={c.name} onChange={(e) => set('name', e.target.value)} />
        <Input label="Lead doctor" value={c.doctor} onChange={(e) => set('doctor', e.target.value)} />
        <Textarea className="md:col-span-2" label="Address" rows={2} value={c.address} onChange={(e) => set('address', e.target.value)} />
        <Input label="Phone (for calling)" value={c.phone} onChange={(e) => set('phone', e.target.value)} hint="Shown first everywhere on the website, e.g. 09555405839 (kept exactly as typed, leading zero included)" />
        <Input label="Phone (as displayed)" value={c.phoneDisplay} onChange={(e) => set('phoneDisplay', e.target.value)} />
        <Input label="Second phone (for calling, with country code)" value={c.phone2 || ''} onChange={(e) => set('phone2', e.target.value)} hint="Shown second, e.g. +918076536165. Leave blank to show one number." />
        <Input label="Second phone (as displayed)" value={c.phone2Display || ''} onChange={(e) => set('phone2Display', e.target.value)} />
        <Input label="Email (optional)" type="email" value={c.email || ''} onChange={(e) => set('email', e.target.value)} hint="Left blank, no email is shown on the website" />
        <Input
          label="Verified WhatsApp number (optional)"
          value={c.whatsapp || ''}
          onChange={(e) => set('whatsapp', e.target.value)}
          hint="Enter only after confirming this number uses WhatsApp. While empty, the WhatsApp button is hidden on the website."
        />
        <Input
          label="Administrator email"
          type="email"
          value={c.adminEmail || ''}
          onChange={(e) => set('adminEmail', e.target.value)}
          hint="Not shown on the website. New Contact Us enquiries are emailed here, and patients' replies to invoice emails come here (Reply-To). The admin's login email is changed under Users."
        />
        <label className="flex items-start gap-2 self-end pb-2 text-sm text-ink-soft">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-700" checked={!!c.enquiryNotifyStaff} onChange={(e) => set('enquiryNotifyStaff', e.target.checked)} />
          Also email new Contact Us enquiries to every active staff account (staff always see them under Contact Enquiries)
        </label>
        <Input className="md:col-span-2" label="Google Maps search text" value={c.mapQuery} onChange={(e) => set('mapQuery', e.target.value)} hint="Used for the map embed and directions link" />
      </div>
      <h3 className="mt-8 font-display text-base font-bold">Google rating</h3>
      <GoogleRatingPanel />
      <p className="mt-4 text-xs text-slate-500">Fallback figures, shown only until the live Google rating is connected (or if Google has never answered):</p>
      <div className="mt-3 grid gap-4 md:grid-cols-4">
        <Input label="Rating" type="number" step="0.1" min="0" max="5" value={c.rating?.value ?? ''} onChange={(e) => setR('value', e.target.value === '' ? null : Number(e.target.value))} />
        <Input label="Number of reviews" type="number" min="0" value={c.rating?.count ?? ''} onChange={(e) => setR('count', e.target.value === '' ? null : Number(e.target.value))} />
        <Input className="md:col-span-2" label="Google Business Profile link" value={c.rating?.googleUrl || ''} onChange={(e) => setR('googleUrl', e.target.value)} />
        <label className="flex items-center gap-2 text-sm md:col-span-4">
          <input type="checkbox" checked={!!c.rating?.verified} onChange={(e) => setR('verified', e.target.checked)} />
          I have checked these figures against the clinic’s current Google listing (removes the “reference information” note on the website)
        </label>
      </div>
      <h3 className="mt-8 font-display text-base font-bold">Social media links</h3>
      <p className="text-xs text-slate-500">Only links filled in here appear in the website footer.</p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        {['facebook', 'instagram', 'youtube', 'x', 'linkedin'].map((k) => (
          <Input key={k} label={k === 'x' ? 'X (Twitter)' : cap(k)} placeholder="https://" value={c.social?.[k] || ''} onChange={(e) => setS(k, e.target.value)} />
        ))}
      </div>
      <div className="mt-6"><SaveBar saving={saving} error={error} onClick={() => save(c)} /></div>
    </Card>
  );
}

function HoursTab({ initial, onSaved }) {
  const [h, setH] = useState(initial);
  const [newClosed, setNewClosed] = useState('');
  const { save, saving, error } = useSaver('hours', onSaved);
  const setDay = (d, patch) => setH((x) => ({ ...x, days: { ...x.days, [d]: { ...x.days[d], ...patch } } }));
  const setSession = (d, i, k, v) => setDay(d, { sessions: h.days[d].sessions.map((s, j) => (j === i ? { ...s, [k]: v } : s)) });
  return (
    <Card title="Working hours">
      <p className="mb-4 text-sm text-slate-500">Online bookings are only accepted inside these sessions. A closed day can show a note, for example “Please call to confirm availability.”</p>
      <div className="space-y-3">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const day = h.days[d] || { open: false, note: '', sessions: [] };
          return (
            <div key={d} className="rounded-2xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center gap-4">
                <p className="w-28 font-semibold">{DAY_NAMES[d]}</p>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={day.open} onChange={(e) => setDay(d, { open: e.target.checked, sessions: e.target.checked && !day.sessions.length ? [{ start: '10:00', end: '13:30' }] : day.sessions })} />
                  Open for bookings
                </label>
                {day.open && day.sessions.length < 4 && (
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setDay(d, { sessions: [...day.sessions, { start: '17:00', end: '21:00' }] })}><Plus className="h-4 w-4" /> Add session</button>
                )}
              </div>
              {day.open && (
                <div className="mt-3 flex flex-wrap gap-3">
                  {day.sessions.map((s, i) => (
                    <div key={i} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
                      <input type="time" className="input w-auto py-1" value={s.start} onChange={(e) => setSession(d, i, 'start', e.target.value)} aria-label="Start" />
                      <span className="text-slate-400">to</span>
                      <input type="time" className="input w-auto py-1" value={s.end} onChange={(e) => setSession(d, i, 'end', e.target.value)} aria-label="End" />
                      <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setDay(d, { sessions: day.sessions.filter((_, j) => j !== i) })} aria-label="Remove session"><X className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
              )}
              <input className="input mt-3" placeholder="Note shown on the website (optional)" value={day.note || ''} onChange={(e) => setDay(d, { note: e.target.value })} />
            </div>
          );
        })}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div>
          <span className="label">Appointment interval</span>
          <p className="rounded-lg border border-line bg-page px-3.5 py-2.5 text-sm text-ink-soft">Every 10 minutes (09:00, 09:10, 09:20 …). Fixed for admin, staff and the website.</p>
        </div>
        <Input label="How many days ahead patients can book" type="number" min="1" max="365" value={h.maxDaysAhead} onChange={(e) => setH({ ...h, maxDaysAhead: Number(e.target.value) })} />
      </div>
      <h3 className="mt-6 font-display text-base font-bold">Holidays and closed dates</h3>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {h.closedDates.map((d) => (
          <span key={d} className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-sm text-rose-700">
            {fmtDate(d)}
            <button type="button" onClick={() => setH({ ...h, closedDates: h.closedDates.filter((x) => x !== d) })} aria-label="Remove date"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        <input type="date" className="input w-auto py-1.5" value={newClosed} onChange={(e) => setNewClosed(e.target.value)} aria-label="Closed date" />
        <button type="button" className="btn-secondary btn-sm" disabled={!newClosed} onClick={() => { setH({ ...h, closedDates: [...new Set([...h.closedDates, newClosed])].sort() }); setNewClosed(''); }}>Add closed date</button>
      </div>
      <div className="mt-6"><SaveBar saving={saving} error={error} onClick={() => save(h)} /></div>
    </Card>
  );
}

function DoctorTab({ initial, doctors: initialDoctors, onSaved }) {
  const [d, setD] = useState(initial);
  const [doctors, setDoctors] = useState(initialDoctors || []);
  const [newDoc, setNewDoc] = useState('');
  const [uploading, setUploading] = useState(false);
  const { save, saving, error } = useSaver('doctor', onSaved);
  const docs = useSaver('doctors', onSaved);
  const toast = useToast();
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const upload = async (file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    setUploading(true);
    try {
      const r = await api.upload('/admin/uploads', fd);
      set('photo', r.url);
      toast('Photo uploaded. Save changes to publish it.');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setUploading(false);
    }
  };
  return (
    <div className="space-y-6">
      <Card title="Doctor profile (shown on the Our Doctor page)">
        <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Fill in qualifications, experience and registration number only from the doctor’s own documents. Empty fields are simply not shown on the website.</p>
        <div className="grid gap-6 md:grid-cols-[180px_1fr]">
          <div>
            <div className="aspect-[4/5] overflow-hidden rounded-2xl bg-slate-100">
              {d.photo ? <img src={d.photo} alt="Doctor" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-xs text-slate-400">No photo yet</div>}
            </div>
            <label className="btn-secondary btn-sm mt-3 w-full cursor-pointer justify-center">
              <Upload className="h-4 w-4" /> {uploading ? 'Uploading…' : 'Upload photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files[0])} />
            </label>
            {d.photo && <button type="button" className="btn-ghost btn-sm mt-1 w-full justify-center text-rose-600" onClick={() => set('photo', '')}>Remove photo</button>}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Name" value={d.name} onChange={(e) => set('name', e.target.value)} />
            <Input label="Qualifications" value={d.qualifications} onChange={(e) => set('qualifications', e.target.value)} placeholder="e.g. as on the doctor's degree certificate" />
            <Input label="Specialisation" value={d.specialization} onChange={(e) => set('specialization', e.target.value)} />
            <Input label="Experience" value={d.experience} onChange={(e) => set('experience', e.target.value)} />
            <Input label="Dental Council registration number" value={d.registrationNumber || ''} onChange={(e) => set('registrationNumber', e.target.value)} />
            <div />
            <Textarea className="md:col-span-2" rows={3} label="Biography" value={d.bio} onChange={(e) => set('bio', e.target.value)} />
            <Textarea className="md:col-span-2" rows={3} label="Treatment philosophy" value={d.philosophy} onChange={(e) => set('philosophy', e.target.value)} />
            <Textarea className="md:col-span-2" rows={2} label="Consultation information" value={d.consultation} onChange={(e) => set('consultation', e.target.value)} />
          </div>
        </div>
        <div className="mt-6"><SaveBar saving={saving} error={error} onClick={() => save(d)} /></div>
      </Card>
      <Card title="Dentists available for appointments">
        <p className="mb-3 text-sm text-slate-500">These names appear in the dentist dropdown when booking. Double-booking is checked per dentist.</p>
        <ul className="space-y-2">
          {doctors.map((name, i) => (
            <li key={i} className="flex items-center gap-2">
              <input className="input" value={name} onChange={(e) => setDoctors(doctors.map((x, j) => (j === i ? e.target.value : x)))} />
              <button type="button" className="btn-ghost btn-sm text-rose-600" disabled={doctors.length === 1} onClick={() => setDoctors(doctors.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <input className="input" placeholder="Add a dentist" value={newDoc} onChange={(e) => setNewDoc(e.target.value)} />
          <button type="button" className="btn-secondary" disabled={newDoc.trim().length < 2} onClick={() => { setDoctors([...doctors, newDoc.trim()]); setNewDoc(''); }}><Plus className="h-4 w-4" /> Add</button>
        </div>
        <div className="mt-6"><SaveBar saving={docs.saving} error={docs.error} onClick={() => docs.save(doctors.map((x) => x.trim()).filter(Boolean))} /></div>
      </Card>
    </div>
  );
}

function GalleryTab() {
  const { data, error, loading, reload } = useApi('/admin/gallery');
  const toast = useToast();
  const [confirm, confirmDialog] = useConfirm();
  const [form, setForm] = useState({ category: 'interior', caption: '', file: null });
  const [busy, setBusy] = useState(false);
  const add = async () => {
    const fd = new FormData();
    fd.append('image', form.file);
    fd.append('category', form.category);
    if (form.caption) fd.append('caption', form.caption);
    setBusy(true);
    try {
      await api.upload('/admin/gallery', fd);
      toast('Photo added to the gallery');
      setForm({ ...form, caption: '', file: null });
      reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (g) => {
    if (!(await confirm({ title: 'Delete this photo?', message: 'It will be removed from the website gallery.', confirmLabel: 'Delete', danger: true }))) return;
    await api.del(`/admin/gallery/${g.id}`);
    reload(true);
  };
  return (
    <div className="space-y-6">
      <Card title="Upload a clinic photo">
        <p className="mb-4 text-sm text-slate-500">Until real clinic photos are added, the website shows representative stock images labelled as such. Once you upload at least one photo, only your photos are shown.</p>
        <div className="grid gap-4 md:grid-cols-4">
          <label className="md:col-span-1">
            <span className="mb-1 block text-xs font-medium text-slate-600">Image (JPG, PNG or WebP, up to 5 MB)</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" onChange={(e) => setForm({ ...form, file: e.target.files[0] || null })} />
          </label>
          <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {GALLERY_CATEGORIES.filter((c) => c.key !== 'all').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </Select>
          <Input label="Caption (optional)" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} />
          <div className="flex items-end"><button type="button" className="btn-primary w-full justify-center" disabled={!form.file || busy} onClick={add}><Upload className="h-4 w-4" /> {busy ? 'Uploading…' : 'Upload'}</button></div>
        </div>
      </Card>
      <Card title="Gallery photos">
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Loading /> : !data?.length ? <Empty title="No clinic photos uploaded yet" /> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.map((g) => (
              <div key={g.id} className="overflow-hidden rounded-2xl border border-slate-200">
                <img src={g.url} alt={g.caption || ''} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                <div className="space-y-2 p-3">
                  <select className="input py-1 text-sm" value={g.category} onChange={(e) => api.patch(`/admin/gallery/${g.id}`, { category: e.target.value }).then(() => reload(true))} aria-label="Category">
                    {GALLERY_CATEGORIES.filter((c) => c.key !== 'all').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                  <input className="input py-1 text-sm" defaultValue={g.caption || ''} placeholder="Caption" onBlur={(e) => e.target.value !== (g.caption || '') && api.patch(`/admin/gallery/${g.id}`, { caption: e.target.value }).then(() => reload(true))} />
                  <button type="button" className="btn-ghost btn-sm w-full justify-center text-rose-600" onClick={() => remove(g)}><Trash2 className="h-4 w-4" /> Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      {confirmDialog}
    </div>
  );
}

const EMPTY_T = { author_name: '', rating: 5, content: '', source: 'Google', source_url: '', review_date: '', verified: false, published: false };

function TestimonialsTab() {
  const { data, error, loading, reload } = useApi('/admin/testimonials');
  const [confirm, confirmDialog] = useConfirm();
  const [edit, setEdit] = useState(null);
  const [errs, setErrs] = useState({});
  const save = async () => {
    try {
      const body = { ...edit, rating: edit.rating ? Number(edit.rating) : null, review_date: edit.review_date || null };
      if (edit.id) await api.put(`/admin/testimonials/${edit.id}`, body);
      else await api.post('/admin/testimonials', body);
      setEdit(null);
      reload(true);
    } catch (e) {
      setErrs({ ...e.fields, _: e.message });
    }
  };
  const remove = async (t) => {
    if (!(await confirm({ title: 'Delete testimonial?', confirmLabel: 'Delete', danger: true }))) return;
    await api.del(`/admin/testimonials/${t.id}`);
    reload(true);
  };
  return (
    <Card title="Patient testimonials" actions={<button type="button" className="btn-primary btn-sm" onClick={() => { setErrs({}); setEdit(EMPTY_T); }}><Plus className="h-4 w-4" /> Add testimonial</button>}>
      <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Add only genuine reviews (for example copied from the clinic’s Google listing, with the patient’s consent). A testimonial appears on the website only when it is marked both <b>verified</b> and <b>published</b>.</p>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty icon={Star} title="No testimonials yet" text="The website shows a link to the clinic’s Google reviews until verified testimonials are added." /> : (
        <ul className="divide-y divide-slate-100">
          {data.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start gap-4 py-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t.author_name} {t.rating && <span className="text-amber-500">{'★'.repeat(t.rating)}</span>}</p>
                <p className="mt-1 text-sm text-slate-600">{t.content}</p>
                <p className="mt-1 text-xs text-slate-400">{[t.source, t.review_date && fmtDate(t.review_date)].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex items-center gap-2">
                {t.verified ? <Badge tone="green"><ShieldCheck className="mr-1 h-3 w-3" />Verified</Badge> : <Badge tone="amber">Not verified</Badge>}
                {t.published && t.verified ? <Badge tone="sky">On website</Badge> : <Badge tone="gray">Hidden</Badge>}
                <button type="button" className="btn-ghost btn-sm" onClick={() => { setErrs({}); setEdit({ ...EMPTY_T, ...t, source_url: t.source_url || '', review_date: t.review_date || '', source: t.source || '' }); }}>Edit</button>
                <button type="button" className="btn-ghost btn-sm text-rose-600" onClick={() => remove(t)} aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit testimonial' : 'Add testimonial'} footer={<button type="button" className="btn-primary" onClick={save}>Save</button>}>
        {edit && (
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Patient name (as on the review)" required value={edit.author_name} error={errs.author_name} onChange={(e) => setEdit({ ...edit, author_name: e.target.value })} />
            <Select label="Rating" value={edit.rating || ''} onChange={(e) => setEdit({ ...edit, rating: e.target.value })}>
              <option value="">No rating</option>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}
            </Select>
            <Textarea className="md:col-span-2" rows={4} label="Review text" required value={edit.content} error={errs.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
            <Input label="Source" value={edit.source} onChange={(e) => setEdit({ ...edit, source: e.target.value })} />
            <Input label="Review date" type="date" value={edit.review_date} onChange={(e) => setEdit({ ...edit, review_date: e.target.value })} />
            <Input className="md:col-span-2" label="Link to the original review (optional)" value={edit.source_url} error={errs.source_url} onChange={(e) => setEdit({ ...edit, source_url: e.target.value })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.verified} onChange={(e) => setEdit({ ...edit, verified: e.target.checked, published: e.target.checked && edit.published })} /> I have verified this is a genuine review</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!edit.verified} checked={edit.published} onChange={(e) => setEdit({ ...edit, published: e.target.checked })} /> Show on website</label>
            {errs._ && <p className="text-sm text-rose-600 md:col-span-2">{errs._}</p>}
          </div>
        )}
      </Modal>
      {confirmDialog}
    </Card>
  );
}

function SmsTab({ initial, meta, onSaved }) {
  const [s, setS] = useState(initial);
  const [test, setTest] = useState('');
  const [testResult, setTestResult] = useState(null);
  const { save, saving, error } = useSaver('sms', onSaved);
  const logs = useApi('/admin/sms-logs');
  const runTest = async () => {
    try {
      setTestResult(await api.post('/admin/sms-test', { mobile: test }));
      logs.reload(true);
    } catch (e) {
      setTestResult({ status: 'failed', response: e.message });
    }
  };
  return (
    <div className="space-y-6">
      <Card title="Patient SMS acknowledgements">
        <p className="mb-4 text-sm text-slate-600">
          Provider: <b>{meta?.smsProvider || 'log'}</b>.{' '}
          {meta?.smsProvider === 'log' ? 'Messages are recorded in the log below but not sent. Set SMS_PROVIDER and its keys in server/.env to send real SMS (Indian senders need DLT-approved templates).' : 'Messages are sent through this provider.'}
        </p>
        <label className="mb-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> Send SMS to patients for booking updates</label>
        <label className="mb-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={s.sendReminders} onChange={(e) => setS({ ...s, sendReminders: e.target.checked })} /> Also send a reminder SMS the day before scheduled appointments</label>
        <p className="mb-3 text-xs text-slate-500">Placeholders: {'{name} {date} {time} {phone}'}</p>
        <div className="grid gap-4 md:grid-cols-2">
          {[['booking', 'Appointment booked'], ['confirmed', 'Follow-up / appointment scheduled by staff'], ['rescheduled', 'Appointment rescheduled'], ['cancelled', 'Appointment cancelled'], ['reminder', 'Reminder']].map(([k, label]) => (
            <Textarea key={k} label={label} rows={3} value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} hint={`${s[k]?.length || 0} characters`} />
          ))}
        </div>
        <div className="mt-6"><SaveBar saving={saving} error={error} onClick={() => save(s)} /></div>
      </Card>
      <Card title="Send a test SMS">
        <div className="flex flex-wrap gap-2">
          <input className="input max-w-xs" placeholder="10-digit mobile number" value={test} onChange={(e) => setTest(e.target.value)} />
          <button type="button" className="btn-secondary" disabled={test.length < 10} onClick={runTest}><Send className="h-4 w-4" /> Send test</button>
        </div>
        {testResult && <p className="mt-2 text-sm">Result: <b>{testResult.status}</b> {testResult.response && <span className="text-slate-500">· {String(testResult.response).slice(0, 200)}</span>}</p>}
      </Card>
      <Card title="SMS log (latest 200)" bodyClass="p-0">
        {!logs.data ? <Loading /> : !logs.data.length ? <Empty title="No SMS yet" /> : (
          <div className="table-wrap max-h-96 overflow-auto">
            <table className="tbl">
              <thead><tr><th>Time</th><th>To</th><th>Type</th><th>Status</th><th>Message</th></tr></thead>
              <tbody>
                {logs.data.map((l) => (
                  <tr key={l.id}><td className="whitespace-nowrap">{fmtDateTime(l.created_at)}</td><td>{l.to_number}</td><td>{cap(l.context)}</td><td><StatusBadge status={l.status} /></td><td className="max-w-md truncate" title={l.message}>{l.message}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

const GMAIL = { host: 'smtp.gmail.com', port: 587, secure: false };

/** SMTP settings. The password is write-only: the server never sends it back to the browser. */
function SmtpTab() {
  const toast = useToast();
  const cfg = useApi('/admin/smtp');
  const [f, setF] = useState(null);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null);
  const [testTo, setTestTo] = useState('');
  const data = cfg.data;
  const form = f || (data && { host: data.host, port: data.port, secure: data.secure, user: data.user, password: '', fromEmail: data.fromEmail, fromName: data.fromName });
  const set = (k, v) => setF({ ...form, [k]: v });
  const run = async (key, fn) => {
    setBusy(key);
    setResult(null);
    setErrs({});
    try {
      await fn();
    } catch (e) {
      setErrs(e.fields || {});
      setResult({ ok: false, text: e.message });
    } finally {
      setBusy('');
    }
  };
  const save = () =>
    run('save', async () => {
      await api.put('/admin/smtp', { ...form, port: Number(form.port) });
      setF(null);
      await cfg.reload(true);
      setResult({ ok: true, text: 'Email settings saved. Use "Verify connection" to check them.' });
      toast('Email settings saved');
    });
  const verify = () =>
    run('verify', async () => {
      const r = await api.post('/admin/smtp/verify', {});
      await cfg.reload(true);
      setResult({ ok: true, text: `Connected and signed in to ${r.host}:${r.port} as ${r.user}.` });
    });
  const test = () =>
    run('test', async () => {
      await api.post('/admin/smtp/test', { to: testTo });
      setResult({ ok: true, text: `Test email sent to ${testTo}. Check that inbox (and its spam folder).` });
    });

  if (cfg.error) return <ErrorBox error={cfg.error} onRetry={cfg.reload} />;
  if (!form) return <Loading />;
  return (
    <div className="space-y-6">
      <Card title="Email (SMTP) for invoices and password resets" actions={data.configured ? <Badge tone="green">Configured · {data.activeSource}</Badge> : <Badge tone="amber">Not set up</Badge>}>
        <div className="mb-5 rounded-lg bg-brand-50 p-4 text-sm text-ink-soft">
          <p className="font-semibold text-brand-800">Using Gmail</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            <li>Turn on 2-Step Verification for the clinic&apos;s Google account.</li>
            <li>Open Google Account → Security → App passwords and create one (for example named &quot;Clinic CRM&quot;).</li>
            <li>Paste the 16-character App Password below. Do not use the normal Gmail password.</li>
          </ol>
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => setF({ ...form, ...GMAIL })}>Fill in Gmail server settings</button>
        </div>
        {!data.host && data.envConfigured && <p className="mb-4 text-sm text-slate-600">Email currently uses the SMTP_* settings from the server&apos;s .env file. Saving here overrides them.</p>}
        <div className="grid gap-4 md:grid-cols-2">
          <Input label="SMTP host" required value={form.host} error={errs.host} placeholder="smtp.gmail.com" onChange={(e) => set('host', e.target.value)} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Port" required type="number" value={form.port} error={errs.port} onChange={(e) => set('port', e.target.value)} hint="587 (TLS) or 465 (SSL)" />
            <label className="mt-7 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.secure} onChange={(e) => set('secure', e.target.checked)} /> Use SSL (port 465)</label>
          </div>
          <Input label="Username" required value={form.user} error={errs.user} placeholder="clinic@gmail.com" autoComplete="off" onChange={(e) => set('user', e.target.value)} />
          <Input
            label="Password / App Password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            error={errs.password}
            placeholder={data.passwordSet ? '•••••••• (saved, leave blank to keep)' : 'Paste the App Password'}
            hint="Stored encrypted on the server and never shown again."
            onChange={(e) => set('password', e.target.value)}
          />
          <Input label="From email (optional)" type="email" value={form.fromEmail} error={errs.fromEmail} hint="Defaults to the username. Gmail sends only from your own address." onChange={(e) => set('fromEmail', e.target.value)} />
          <Input label="From name" value={form.fromName} onChange={(e) => set('fromName', e.target.value)} />
        </div>
        {result && <p className={`mt-4 rounded-lg px-3 py-2 text-sm ${result.ok ? 'bg-success-light text-success' : 'bg-danger-light text-danger'}`} role="status">{result.text}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary" disabled={!!busy} onClick={save}><Save className="h-4 w-4" /> {busy === 'save' ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn-secondary" disabled={!!busy || !data.configured} onClick={verify}><ShieldCheck className="h-4 w-4" /> {busy === 'verify' ? 'Checking…' : 'Verify connection'}</button>
          {data.lastVerified && <span className="text-xs text-slate-500">Last verified {fmtDateTime(data.lastVerified)}</span>}
        </div>
      </Card>
      <Card title="Send a test email">
        <div className="flex flex-wrap gap-2">
          <input className="input max-w-xs" type="email" placeholder="you@example.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} aria-label="Test email address" />
          <button type="button" className="btn-secondary" disabled={!!busy || !data.configured || !testTo.includes('@')} onClick={test}><Send className="h-4 w-4" /> {busy === 'test' ? 'Sending…' : 'Send test'}</button>
        </div>
      </Card>
    </div>
  );
}

function UsersTab() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi('/auth/users');
  const toast = useToast();
  const [edit, setEdit] = useState(null);
  const [errs, setErrs] = useState({});
  const save = async () => {
    try {
      if (edit.id) {
        const body = { name: edit.name, email: edit.email, role: edit.role, active: edit.active };
        if (edit.password) body.password = edit.password;
        await api.patch(`/auth/users/${edit.id}`, body);
      } else await api.post('/auth/users', edit);
      toast('User saved');
      setEdit(null);
      reload(true);
    } catch (e) {
      setErrs({ ...e.fields, _: e.message });
    }
  };
  return (
    <Card title="Admin and staff accounts" bodyClass="p-0" actions={<button type="button" className="btn-primary btn-sm" onClick={() => { setErrs({}); setEdit({ name: '', email: '', role: 'staff', password: '', active: true }); }}><Plus className="h-4 w-4" /> Add user</button>}>
      <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500">Staff sign in from the “User-Staff” link and can manage patients, appointments, treatments, billing and payments. Only admins can change settings, delete records, refund payments and manage users.</p>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last login</th><th /></tr></thead>
            <tbody>
              {data?.map((u) => (
                <tr key={u.id}>
                  <td className="font-semibold">{u.name}{u.id === user.id && <span className="ml-1 text-xs text-slate-400">(you)</span>}</td>
                  <td>{u.email}</td>
                  <td><Badge tone={u.role === 'admin' ? 'purple' : 'sky'}>{cap(u.role)}</Badge></td>
                  <td>{u.active ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Disabled</Badge>}</td>
                  <td>{u.last_login_at ? fmtDateTime(u.last_login_at) : '—'}</td>
                  <td className="text-right"><button type="button" className="btn-ghost btn-sm" onClick={() => { setErrs({}); setEdit({ ...u, password: '' }); }}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit user' : 'Add user'} size="sm" footer={<button type="button" className="btn-primary" onClick={save}>Save</button>}>
        {edit && (
          <div className="space-y-4">
            <Input label="Name" required value={edit.name} error={errs.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <Input label="Email" required type="email" value={edit.email} error={errs.email} hint={edit.role === 'admin' ? 'Password reset links are sent to this address. Use a real inbox.' : undefined} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
            <Select label="Role" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </Select>
            <Input label={edit.id ? 'New password (leave blank to keep)' : 'Password'} type="password" autoComplete="new-password" required={!edit.id} value={edit.password} error={errs.password} hint="At least 8 characters" onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
            {edit.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Account active</label>}
            {errs._ && <p className="text-sm text-rose-600">{errs._}</p>}
          </div>
        )}
      </Modal>
    </Card>
  );
}

function SystemTab() {
  const sys = useApi('/admin/system');
  const audit = useApi('/admin/audit?limit=100');
  return (
    <div className="space-y-6">
      <Card title="Backup">
        <p className="text-sm text-slate-600">Download a complete copy of the clinic’s data (patients, appointments, treatments, invoices, payments, settings and logs) as a JSON file. Password hashes are not included. Keep backups somewhere safe: they contain patient health information.</p>
        <button type="button" className="btn-primary mt-4" onClick={() => downloadFile(fileUrl('/admin/backup'))}><Download className="h-4 w-4" /> Download full backup</button>
        <p className="mt-3 text-xs text-slate-500">For production PostgreSQL, also schedule regular <code>pg_dump</code> backups on the server (see README).</p>
      </Card>
      <Card title="System status">
        {!sys.data ? <Loading /> : (
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Database</dt><dd className="font-semibold">{sys.data.database === 'pglite' ? 'Embedded (development)' : 'PostgreSQL'}</dd></div>
            <div><dt className="text-xs text-slate-500">SMS provider</dt><dd className="font-semibold">{sys.data.smsProvider}</dd></div>
            <div><dt className="text-xs text-slate-500">Image storage</dt><dd className="font-semibold">{cap(sys.data.imageStorage)}</dd></div>
            <div><dt className="text-xs text-slate-500">Timezone</dt><dd className="font-semibold">{sys.data.timezone}</dd></div>
            {Object.entries(sys.data.counts).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{cap(k)}</dt><dd className="font-semibold">{v}</dd></div>)}
          </dl>
        )}
        {sys.data?.database === 'pglite' && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">The app is using the embedded development database. Set DATABASE_URL in server/.env to use PostgreSQL before going live.</p>}
      </Card>
      <Card title="Audit trail (latest 100)" bodyClass="p-0">
        {!audit.data ? <Loading /> : !audit.data.length ? <Empty title="No activity recorded yet" /> : (
          <div className="table-wrap max-h-[28rem] overflow-auto">
            <table className="tbl">
              <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
              <tbody>
                {audit.data.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap">{fmtDateTime(a.created_at)}</td>
                    <td>{a.user_name || 'System'}</td>
                    <td>{cap(a.action)}</td>
                    <td>{cap(a.entity)} {a.entity_id && <span className="text-slate-400">#{a.entity_id}</span>}</td>
                    <td className="max-w-md truncate text-xs text-slate-500" title={a.details ? JSON.stringify(a.details) : ''}>{a.details ? JSON.stringify(a.details) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/** Live Google rating (Places API) status, with a manual refresh. The API key itself never reaches the browser. */
function GoogleRatingPanel() {
  const { data, error, loading, reload } = useApi('/admin/google-rating');
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const refresh = async () => {
    setBusy(true);
    setMsg('');
    try {
      await api.post('/admin/google-rating/refresh', {});
      toast('Google rating updated');
      reload(true);
    } catch (e) {
      setMsg(e.message);
      reload(true);
    } finally {
      setBusy(false);
    }
  };
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="mt-3 rounded-xl border border-line bg-brand-50/40 p-4 text-sm">
      {data.configured ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-ink">
              {data.rating ? <>Live: {Number(data.rating).toFixed(1)} / 5 from {data.count} Google reviews</> : 'Connected, waiting for the first update'}
            </p>
            <p className="text-xs text-slate-500">
              {data.fetchedAt ? `Last updated ${fmtDateTime(data.fetchedAt)}. ` : ''}Refreshed automatically every {data.cacheHours} hours and daily.
              {data.url && <> <a className="font-semibold text-brand-700 underline" href={data.url} target="_blank" rel="noreferrer">Open listing</a></>}
            </p>
            {data.lastError && <p className="mt-1 text-xs text-danger">Last attempt failed: {data.lastError}{data.rating ? ' (the last good rating is still shown)' : ''}</p>}
          </div>
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={refresh}><RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> Refresh now</button>
        </div>
      ) : (
        <p className="text-slate-600">
          Not connected. Add <code className="rounded bg-white px-1">GOOGLE_PLACES_API_KEY</code> (and optionally <code className="rounded bg-white px-1">GOOGLE_PLACE_ID</code>) to the server&apos;s environment variables; the website then shows the live Google rating and review count automatically. Setup steps are in README.md.
        </p>
      )}
      {msg && <p className="mt-2 text-xs text-danger" role="alert">{msg}</p>}
    </div>
  );
}

const SESSION_TONE = { active: 'green', logged_out: 'gray', expired: 'amber', revoked: 'red' };
const END_REASON = { logout: 'Signed out', website: 'Left for the website', password_changed: 'Password changed', revoked: 'Revoked', expired: 'Expired' };

/** Admin and staff login sessions: who signed in, when, from which device, and whether the session is still valid. */
function SessionsTab() {
  const [f, setF] = useState({ role: '', status: '' });
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(`/auth/sessions${qs({ ...f, page, limit: 25 })}`);
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const revoke = async (s) => {
    if (!(await confirm({ title: 'End this session?', message: `${s.user_name} will be signed out on ${s.device || 'that device'} and must sign in again.`, danger: true, confirmLabel: 'End session' }))) return;
    try {
      const r = await api.post(`/auth/sessions/${encodeURIComponent(s.key)}/revoke`, {});
      toast('Session ended');
      if (r.current) window.dispatchEvent(new CustomEvent('auth:expired'));
      else reload(true);
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <Card title="Login sessions" bodyClass="p-0">
      <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500">
        Every admin and staff sign-in is recorded here. Signing out, leaving the dashboard for the website, a password change or ending a session below makes that session&apos;s token useless at once. Passwords and tokens are never stored in this log.
      </p>
      <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-3">
        <Select label="Role" value={f.role} onChange={(e) => { setPage(1); setF({ ...f, role: e.target.value }); }}>
          <option value="">Admin and staff</option>
          <option value="admin">Admin</option>
          <option value="staff">Staff</option>
        </Select>
        <Select label="Status" value={f.status} onChange={(e) => { setPage(1); setF({ ...f, status: e.target.value }); }}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="logged_out">Signed out</option>
          <option value="expired">Expired</option>
          <option value="revoked">Revoked</option>
        </Select>
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : !data?.rows.length ? <Empty title="No sessions" /> : (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>User</th><th>Role</th><th>Signed in</th><th>Last activity</th><th>Signed out</th><th>Status</th><th>Device</th><th>Remember me</th><th /></tr></thead>
            <tbody>
              {data.rows.map((s) => (
                <tr key={s.key}>
                  <td><span className="font-semibold">{s.user_name}</span>{s.current && <span className="ml-1 text-xs text-slate-400">(this browser)</span>}<span className="block text-xs text-slate-500">{s.user_email}</span></td>
                  <td><Badge tone={s.role === 'admin' ? 'purple' : 'sky'}>{cap(s.role)}</Badge></td>
                  <td>{fmtDateTime(s.login_at)}</td>
                  <td>{fmtDateTime(s.last_activity_at)}</td>
                  <td>{s.logout_at ? <>{fmtDateTime(s.logout_at)}<span className="block text-xs text-slate-500">{END_REASON[s.end_reason] || ''}</span></> : <span className="text-xs text-slate-500">Expires {fmtDateTime(s.expires_at)}</span>}</td>
                  <td><Badge tone={SESSION_TONE[s.status]}>{s.status === 'logged_out' ? 'Signed out' : cap(s.status)}</Badge></td>
                  <td className="whitespace-normal text-xs">{s.device}<span className="block text-slate-400">{s.ip} · #{s.ref}</span></td>
                  <td>{s.remember ? 'Yes' : 'No'}</td>
                  <td className="text-right">{s.status === 'active' && <button type="button" className="btn-ghost btn-sm text-danger" onClick={() => revoke(s)}>End</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      {dialog}
    </Card>
  );
}

/* ---------------- Billing items (catalog for the billing dropdowns) ---------------- */
const BLANK_ITEM = { id: null, kind: 'treatment', name: '', description: '', rate: '', active: true };

/**
 * The treatments and other expenses offered in the dropdowns of the billing form. Admin only.
 * Items are deactivated instead of deleted, so names on older invoices stay as they are.
 */
function BillingCatalogTab() {
  const toast = useToast();
  const [kind, setKind] = useState('treatment');
  const [search, setSearch] = useState('');
  const { data, error, loading, reload } = useApi('/billing-catalog?all=1');
  const [edit, setEdit] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const rows = (data || []).filter((r) => r.kind === kind && (!search.trim() || r.name.toLowerCase().includes(search.trim().toLowerCase())));
  const open = (row) => {
    setErrors({});
    setEdit(row ? { ...row, description: row.description || '', rate: row.rate == null ? '' : row.rate } : { ...BLANK_ITEM, kind });
  };
  const save = async () => {
    setBusy(true);
    setErrors({});
    try {
      const body = { name: edit.name, description: edit.description, rate: edit.rate === '' ? null : edit.rate, active: edit.active };
      if (edit.id) await api.put(`/billing-catalog/${edit.id}`, body);
      else await api.post('/billing-catalog', { ...body, kind: edit.kind });
      toast(edit.id ? 'Item updated' : 'Item added');
      setEdit(null);
      reload(true);
    } catch (e) {
      setErrors({ ...e.fields, _: e.message });
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (row) => {
    try {
      await api.put(`/billing-catalog/${row.id}`, { name: row.name, description: row.description, rate: row.rate, active: !row.active });
      toast(row.active ? 'Item hidden from the dropdown' : 'Item shown in the dropdown again');
      reload(true);
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const label = kind === 'treatment' ? 'treatment' : 'expense';
  return (
    <Card
      title="Billing items"
      bodyClass="p-0"
      actions={<button type="button" className="btn-primary btn-sm" onClick={() => open(null)}><Plus className="h-4 w-4" /> Add {label}</button>}
    >
      <p className="border-b border-line px-5 py-3 text-sm text-slate-600">These lists fill the Treatment and Other Expenses dropdowns on bills, for admin and staff. Choosing an item fills in its description and rate per unit; the quantity can still be changed on the bill. Hidden items stay on older bills.</p>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
        <div className="flex gap-1">
          {[['treatment', 'Treatments'], ['expense', 'Other expenses']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`rounded-xl px-3.5 py-1.5 text-sm font-semibold ${kind === k ? 'bg-brand-700 text-white' : 'border border-line bg-white text-ink-soft hover:bg-brand-50'}`}>{l}</button>
          ))}
        </div>
        <input className="input w-full py-1.5 sm:ml-auto sm:w-64" placeholder={`Search ${label}s`} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={`Search ${label}s`} />
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading && !data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty title={search ? 'Nothing matches the search' : `No ${label}s yet`} text={`Add the ${label}s the clinic bills for.`} />
      ) : (
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Name</th><th>Description</th><th className="text-right">Rate/Unit</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.active ? '' : 'opacity-60'}>
                  <td className="whitespace-normal break-words font-semibold text-ink">{r.name}</td>
                  <td className="whitespace-normal break-words text-xs text-slate-600">{r.description || '—'}</td>
                  <td className="text-right tabular-nums">{r.rate == null ? <span className="text-slate-400">Enter on bill</span> : inr(r.rate, 2)}</td>
                  <td>{r.active ? <Badge tone="green">In dropdown</Badge> : <Badge tone="gray">Hidden</Badge>}</td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      <button type="button" className="btn-ghost btn-sm" onClick={() => open(r)}>Edit</button>
                      <button type="button" className="btn-ghost btn-sm" onClick={() => toggle(r)}>{r.active ? 'Hide' : 'Show'}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? `Edit ${edit.kind === 'treatment' ? 'treatment' : 'expense'}` : `Add ${label}`}
        size="sm"
        footer={<><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy} onClick={save}><Save className="h-4 w-4" /> {busy ? 'Saving…' : 'Save'}</button></>}
      >
        {edit && (
          <div className="space-y-4">
            <Input label="Name" required value={edit.name} maxLength={150} onChange={(e) => setEdit({ ...edit, name: e.target.value })} error={errors.name} />
            <Textarea label="Description (filled in on the bill, can be changed there)" value={edit.description} maxLength={500} onChange={(e) => setEdit({ ...edit, description: e.target.value })} error={errors.description} />
            <Input label="Rate per unit (₹)" type="number" inputMode="decimal" min="0" step="0.01" value={edit.rate} onChange={(e) => setEdit({ ...edit, rate: e.target.value })} error={errors.rate} hint="Leave empty if the rate differs each time; it is then entered on the bill." />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Show in the billing dropdown</label>
            {errors._ && <p className="rounded-lg bg-danger-light px-3 py-2 text-sm text-danger" role="alert">{errors._}</p>}
          </div>
        )}
      </Modal>
    </Card>
  );
}
