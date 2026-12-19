import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Inbox, Mail, MessageSquareText, Phone, StickyNote, Trash2 } from 'lucide-react';
import { api, qs } from '../../lib/api.js';
import { useApi, useDebounced } from '../../lib/hooks.js';
import { fmtDateTime, telHref, waHref } from '../../lib/format.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { Badge, Empty, ErrorBox, Loading, Modal, PageHeader, Pagination, SearchBox, StatusBadge, Tabs, useConfirm, useToast } from '../../components/admin/ui.jsx';

/**
 * Contact Us enquiries from the website, for admin and staff.
 * Both can read enquiries, change their status and reply (email, phone call or internal note).
 * Only admin sees the Delete button; the server enforces the same rule.
 */
const STATUS_OPTIONS = [
  ['new', 'New'],
  ['in_progress', 'In Progress'],
  ['resolved', 'Resolved'],
];
const CHANNELS = [
  ['email', 'Email reply', Mail],
  ['phone', 'Phone call made', Phone],
  ['note', 'Internal note', StickyNote],
];

export default function Enquiries() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [page, setPage] = useState(1);
  const ds = useDebounced(search);
  const list = useApi(`/enquiries${qs({ search: ds, status, ...range, page, limit: 25 })}`, { interval: 60000 });
  const summary = useApi('/enquiries/summary', { interval: 60000 });
  const openId = params.get('id') ? Number(params.get('id')) : null;
  useEffect(() => setPage(1), [ds, status, range]);

  const open = (id) => setParams((p) => { const n = new URLSearchParams(p); n.set('id', String(id)); return n; });
  const close = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('id'); return n; });
  const refresh = () => {
    list.reload(true);
    summary.reload(true);
  };
  const s = summary.data || {};
  const rows = list.data?.rows || [];

  return (
    <div>
      <PageHeader title="Contact Enquiries" subtitle="Messages sent from the Contact Us page of the website" />
      <div className="admin-card min-w-0">
        <div className="space-y-3 border-b border-line p-4">
          <Tabs
            value={status}
            onChange={setStatus}
            tabs={[{ key: '', label: 'All', count: s.total }, ...STATUS_OPTIONS.map(([key, label]) => ({ key, label, count: s[key] }))]}
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SearchBox value={search} onChange={setSearch} placeholder="Name, mobile, email, subject, message or ENQ ID" className="sm:col-span-2" />
            <label className="block">
              <span className="sr-only">From date</span>
              <input type="date" className="input" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From date" />
            </label>
            <label className="block">
              <span className="sr-only">To date</span>
              <input type="date" className="input" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To date" />
            </label>
          </div>
        </div>
        <ErrorBox error={list.error} onRetry={list.reload} />
        {list.loading && !list.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty icon={Inbox} title={ds || status || range.from || range.to ? 'No enquiries match these filters' : 'No enquiries yet'} text="Messages sent from the website's Contact Us page appear here." />
        ) : (
          <>
            {/* Wide screens: table */}
            <div className="hidden md:block">
              <table className="tbl w-full table-fixed">
                <colgroup><col className="w-[15%]" /><col className="w-[20%]" /><col /><col className="w-[13%]" /><col className="w-[16%]" /></colgroup>
                <thead><tr><th>Enquiry</th><th>Patient</th><th>Subject and message</th><th>Status</th><th>Received</th></tr></thead>
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.id} className={`cursor-pointer ${m.status === 'new' ? 'bg-brand-50/50' : ''}`} onClick={() => open(m.id)}>
                      <td className="font-mono text-xs font-semibold text-brand-700">{m.enquiry_code}</td>
                      <td className="whitespace-normal"><span className="block break-words font-semibold text-ink">{m.name}</span><span className="block text-xs text-slate-500">{m.phone}</span></td>
                      <td className="whitespace-normal"><span className="block truncate font-medium text-ink">{m.subject || '(no subject)'}</span><span className="line-clamp-2 break-words text-xs text-slate-500">{m.message}</span></td>
                      <td className="whitespace-normal"><StatusBadge status={m.status} />{m.reply_count > 0 && <span className="mt-1 block text-[11px] text-slate-500">{m.reply_count} repl{m.reply_count === 1 ? 'y' : 'ies'}</span>}</td>
                      <td className="whitespace-normal text-xs">{fmtDateTime(m.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Phones: cards */}
            <ul className="divide-y divide-line md:hidden">
              {rows.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => open(m.id)} className={`block w-full px-4 py-3 text-left ${m.status === 'new' ? 'bg-brand-50/50' : ''}`}>
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 break-words font-semibold text-ink">{m.name}</p>
                      <StatusBadge status={m.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500"><span className="font-mono text-brand-700">{m.enquiry_code}</span> · {m.phone} · {fmtDateTime(m.created_at)}</p>
                    <p className="mt-1 truncate text-sm font-medium">{m.subject || '(no subject)'}</p>
                    <p className="line-clamp-2 break-words text-xs text-slate-500">{m.message}</p>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {list.data && <Pagination page={page} limit={25} total={list.data.total} onPage={setPage} />}
      </div>
      {openId && <EnquiryModal id={openId} onClose={close} onChanged={refresh} />}
    </div>
  );
}

function EnquiryModal({ id, onClose, onChanged }) {
  const { isAdmin } = useAuth();
  const { settings } = useSettings();
  const toast = useToast();
  const [confirm, confirmDialog] = useConfirm();
  const { data: m, error, loading, reload } = useApi(`/enquiries/${id}`);
  const [reply, setReply] = useState({ channel: 'email', body: '', status: '' });
  const [busy, setBusy] = useState(false);
  const [replyError, setReplyError] = useState('');

  // Without a patient email, an email reply is not possible: default to recording a phone call.
  useEffect(() => {
    if (m && !m.email) setReply((r) => (r.channel === 'email' ? { ...r, channel: 'phone' } : r));
  }, [m]);

  const changeStatus = async (status) => {
    setBusy(true);
    try {
      await api.patch(`/enquiries/${id}`, { status });
      toast(`Marked as ${STATUS_OPTIONS.find(([k]) => k === status)[1]}`);
      reload(true);
      onChanged();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async () => {
    setReplyError('');
    if (reply.body.trim().length < 2) return setReplyError('Write the reply first.');
    setBusy(true);
    try {
      await api.post(`/enquiries/${id}/replies`, { channel: reply.channel, body: reply.body, ...(reply.status ? { status: reply.status } : {}) });
      toast(reply.channel === 'email' ? `Reply emailed to ${m.email}` : 'Saved');
      setReply({ channel: reply.channel, body: '', status: '' });
      reload(true);
      onChanged();
    } catch (e) {
      // Nothing typed is lost when sending fails.
      setReplyError(e.message);
      reload(true);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({ title: 'Delete this enquiry?', message: `${m.enquiry_code} from ${m.name} and its replies will be deleted permanently. This cannot be undone.`, danger: true, confirmLabel: 'Delete enquiry' });
    if (!ok) return;
    try {
      await api.del(`/enquiries/${id}`);
      toast('Enquiry deleted');
      onChanged();
      onClose();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const wa = m ? waHref(m.phone, `Hello ${m.name}, this is ${settings.clinic.name} replying to your enquiry ${m.enquiry_code}.`) : null;

  return (
    <Modal open onClose={onClose} title={m ? `Enquiry ${m.enquiry_code}` : 'Enquiry'} size="lg">
      {loading && !m ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={m.status} />
            <span className="text-xs text-slate-500">Received {fmtDateTime(m.created_at)}</span>
            {m.status_changed_by_name && <span className="text-xs text-slate-500">· last updated by {m.status_changed_by_name}</span>}
          </div>

          <dl className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2">
            <div className="min-w-0"><dt className="text-xs text-slate-500">Patient name</dt><dd className="break-words font-semibold text-ink">{m.name}</dd></div>
            <div className="min-w-0"><dt className="text-xs text-slate-500">Mobile</dt><dd><a className="font-semibold text-brand-700" href={telHref(m.phone)}>{m.phone}</a>{wa && <a className="ml-2 text-xs font-semibold text-success underline" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}</dd></div>
            <div className="min-w-0"><dt className="text-xs text-slate-500">Email</dt><dd className="break-all">{m.email ? <a className="text-brand-700" href={`mailto:${m.email}`}>{m.email}</a> : <span className="text-slate-400">Not given</span>}</dd></div>
            <div className="min-w-0"><dt className="text-xs text-slate-500">Subject</dt><dd className="break-words font-medium">{m.subject || '—'}</dd></div>
            <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Message</dt><dd className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-page p-3 text-ink">{m.message}</dd></div>
          </dl>

          {m.notify_status === 'failed' && (
            <p className="flex items-start gap-2 rounded-lg bg-warn-light px-3 py-2 text-xs text-ink"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" /> The email alert for this enquiry could not be sent ({m.notify_error}). The enquiry itself is safe here.</p>
          )}

          <div>
            <p className="label">Status</p>
            <div className="flex flex-wrap gap-2">
              {STATUS_OPTIONS.map(([k, label]) => (
                <button key={k} type="button" disabled={busy || m.status === k} onClick={() => changeStatus(k)} className={`btn-sm ${m.status === k ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={m.status === k}>{label}</button>
              ))}
            </div>
          </div>

          {m.replies.length > 0 && (
            <div>
              <p className="label">Replies and notes</p>
              <ul className="space-y-2">
                {m.replies.map((r) => {
                  const I = CHANNELS.find(([k]) => k === r.channel)?.[2] || MessageSquareText;
                  return (
                    <li key={r.id} className="rounded-lg border border-line p-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <I className="h-3.5 w-3.5" /> {CHANNELS.find(([k]) => k === r.channel)?.[1]}
                        {r.to_email && <span>to {r.to_email}</span>}
                        {r.status === 'failed' ? <Badge tone="red">Not sent</Badge> : r.status === 'sent' ? <Badge tone="green">Sent</Badge> : null}
                        <span className="ml-auto">{r.created_by_name || 'Staff'} · {fmtDateTime(r.created_at)}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words">{r.body}</p>
                      {r.error && <p className="mt-1 text-xs text-danger">{r.error}</p>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="rounded-xl border border-line bg-brand-50/30 p-4">
            <p className="label">Reply</p>
            <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Reply type">
              {CHANNELS.map(([k, label, I]) => {
                const disabled = k === 'email' && !m.email;
                return (
                  <button key={k} type="button" role="radio" aria-checked={reply.channel === k} disabled={disabled} title={disabled ? 'The patient did not give an email address' : undefined} onClick={() => setReply({ ...reply, channel: k })} className={`btn-sm ${reply.channel === k ? 'btn-primary' : 'btn-secondary'}`}>
                    <I className="h-4 w-4" /> {label}
                  </button>
                );
              })}
            </div>
            <textarea
              className="input min-h-[110px]"
              value={reply.body}
              maxLength={5000}
              onChange={(e) => setReply({ ...reply, body: e.target.value })}
              placeholder={reply.channel === 'email' ? `Write your reply to ${m.email}…` : reply.channel === 'phone' ? 'What was discussed on the call…' : 'A note for the clinic team (not sent to the patient)…'}
              aria-label="Reply text"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-600">
                Then mark as
                <select className="input w-auto py-1.5 text-xs" value={reply.status} onChange={(e) => setReply({ ...reply, status: e.target.value })}>
                  <option value="">{m.status === 'new' && reply.channel !== 'note' ? 'In Progress (default)' : 'Keep current status'}</option>
                  {STATUS_OPTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </label>
              <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={sendReply}>
                {reply.channel === 'email' ? <><Mail className="h-4 w-4" /> {busy ? 'Sending…' : 'Send email'}</> : busy ? 'Saving…' : 'Save'}
              </button>
            </div>
            {replyError && <p className="mt-2 rounded-lg bg-danger-light px-3 py-2 text-xs text-danger" role="alert">{replyError}</p>}
          </div>

          {isAdmin && (
            <div className="flex justify-end border-t border-line pt-4">
              <button type="button" className="btn-ghost btn-sm text-danger" onClick={remove}><Trash2 className="h-4 w-4" /> Delete enquiry</button>
            </div>
          )}
        </div>
      )}
      {confirmDialog}
    </Modal>
  );
}
