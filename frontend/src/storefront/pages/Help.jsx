import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiChevronRight,
  FiHelpCircle,
  FiMessageCircle,
  FiPlus,
  FiSend,
  FiArrowLeft,
  FiHeadphones,
  FiPackage,
  FiRefreshCw,
  FiMail,
  FiPhone,
} from 'react-icons/fi';
import api from '../../shared/utils/api';
import CustomerPortalLayout from '../components/CustomerPortalLayout';
import { Button, EmptyState, Input, PortalHeading, Select, Sheet, Spinner, Stamp, Textarea, cx } from '../ui';
import { formatDate } from '../lib/catalog';
import { useStoreSettings } from '../lib/storeSettings';

const STATUS = {
  open: ['Waiting for support', 'amber'],
  in_progress: ['Support is on it', 'ink'],
  resolved: ['Resolved', 'green'],
  closed: ['Closed', 'neutral'],
};

const timeLabel = (t) =>
  new Date(t).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Customer support: open tickets that the team answers in Admin → Support Desk. */
export const HelpPage = () => {
  const { ticketId } = useParams();
  return ticketId ? <TicketThread id={ticketId} /> : <TicketList />;
};

const TicketList = () => {
  const navigate = useNavigate();
  const general = useStoreSettings((st) => st.settings.general);
  const [tickets, setTickets] = useState(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api
      .get('/user/support/tickets')
      .then((res) => setTickets(Array.isArray(res?.data) ? res.data : []))
      .catch(() => setTickets([]));
  }, []);

  return (
    <CustomerPortalLayout activeKey="help" pageTitle="Help & Support">
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-gray-100">
          <div className="min-w-0 flex-1">
            <PortalHeading className="text-lg sm:text-xl font-bold text-gray-900">Customer Support Desk</PortalHeading>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Submit support tickets and get answers on orders, returns, and payments
            </p>
          </div>
          <Button size="sm" icon={FiPlus} onClick={() => setCreating(true)} className="flex-shrink-0">
            New Request
          </Button>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 sm:gap-4">
          <Link to="/orders" className="block group">
            <div className="p-4 rounded-2xl border border-gray-200 hover:border-primary-400 bg-gray-50/50 hover:bg-white transition-colors h-full flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-primary-100/70 text-primary-700 flex items-center justify-center flex-shrink-0 group-hover:bg-primary-600 group-hover:text-white transition-colors">
                <FiPackage className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 group-hover:text-primary-600 transition-colors">
                  Problem with an Order?
                </p>
                <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                  Track delivery progress, cancel orders, or request a return from your orders tab.
                </p>
              </div>
            </div>
          </Link>

          <Link to="/refund-policy" className="block group">
            <div className="p-4 rounded-2xl border border-gray-200 hover:border-primary-400 bg-gray-50/50 hover:bg-white transition-colors h-full flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-emerald-100/70 text-emerald-700 flex items-center justify-center flex-shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                <FiRefreshCw className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 group-hover:text-primary-600 transition-colors">
                  Returns &amp; Refunds Policy
                </p>
                <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                  Learn about our return window and how fast refunds are credited to your account.
                </p>
              </div>
            </div>
          </Link>
        </div>

        <div className="space-y-3">
          <h2 className="text-sm font-bold text-gray-900">Your Support Requests</h2>

          {tickets === null ? (
            <div className="py-8 flex justify-center">
              <Spinner label="Loading tickets..." />
            </div>
          ) : tickets.length === 0 ? (
            <div className="p-6 rounded-2xl border border-dashed border-gray-200 bg-gray-50/40">
              <EmptyState
                icon={FiHeadphones}
                title="No support requests yet"
                body="Need assistance with an order, delivery, or payment? Our care team is here to assist you."
                action={<Button onClick={() => setCreating(true)}>Open New Request</Button>}
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-gray-200/90 overflow-hidden divide-y divide-gray-100 bg-white">
              {tickets.map((t) => {
                const [label, tone] = STATUS[t.status] || STATUS.open;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => navigate(`/help/${t.id}`)}
                    className="w-full flex flex-col sm:flex-row sm:items-center gap-3 p-4 text-left hover:bg-gray-50/80 transition-colors group min-w-0"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <FiMessageCircle className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-gray-900 group-hover:text-primary-600 transition-colors line-clamp-2 break-words">
                          {t.subject}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5 break-words">
                          <span className="font-mono">#{t.ticketNo}</span> · {t.type} · Updated {formatDate(t.updatedAt)}
                          {t.lastReplyFromSupport && t.status !== 'closed' && (
                            <span className="text-primary-600 font-bold ml-1.5">· New reply</span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 pl-12 sm:pl-0 flex-shrink-0">
                      <Stamp tone={tone}>{label}</Stamp>
                      <FiChevronRight className="text-gray-400 group-hover:text-gray-700 flex-shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {(general.contactEmail || general.contactPhone) && (
          <div className="p-4 rounded-2xl bg-gray-50/70 border border-gray-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-gray-600">
            <div className="flex items-center gap-2">
              <FiHeadphones className="w-4 h-4 text-primary-600 flex-shrink-0" />
              <span>Direct Customer Care:</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-semibold text-gray-900 min-w-0">
              {general.contactEmail && (
                <a className="hover:text-primary-600 hover:underline flex items-center gap-1 break-all" href={`mailto:${general.contactEmail}`}>
                  <FiMail className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                  <span>{general.contactEmail}</span>
                </a>
              )}
              {general.contactPhone && (
                <a className="hover:text-primary-600 hover:underline flex items-center gap-1" href={`tel:${general.contactPhone}`}>
                  <FiPhone className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                  <span>{general.contactPhone}</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      <NewTicketSheet
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(t) => {
          setCreating(false);
          toast.success('Request submitted — our team will reply shortly');
          navigate(`/help/${t.id}`);
        }}
      />
    </CustomerPortalLayout>
  );
};

const NewTicketSheet = ({ open, onClose, onCreated }) => {
  const [types, setTypes] = useState([]);
  const [form, setForm] = useState({ subject: '', ticketTypeId: '', priority: 'medium', description: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    api
      .get('/user/support/ticket-types')
      .then((res) => setTypes(Array.isArray(res?.data) ? res.data : []))
      .catch(() => {});
  }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    if (form.subject.trim().length < 3) return toast.error('Add a short subject');
    if (form.description.trim().length < 5) return toast.error('Tell us a bit more about your issue');
    setSaving(true);
    try {
      const res = await api.post('/user/support/tickets', form);
      setForm({ subject: '', ticketTypeId: '', priority: 'medium', description: '' });
      onCreated(res?.data);
    } catch {
      // handled by interceptor
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Create Support Request"
      footer={<Button size="lg" block loading={saving} onClick={submit}>Submit Request</Button>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Input
          label="Subject"
          value={form.subject}
          maxLength={150}
          onChange={(e) => setForm({ ...form, subject: e.target.value })}
          placeholder="e.g. Return question or Payment status"
        />
        <div className="grid grid-cols-1 xs:grid-cols-2 gap-3">
          <Select label="Topic" value={form.ticketTypeId} onChange={(e) => setForm({ ...form, ticketTypeId: e.target.value })}>
            <option value="">General Support</option>
            {types.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </Select>
          <Select label="Urgency" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            <option value="low">Low</option>
            <option value="medium">Normal</option>
            <option value="high">Urgent</option>
          </Select>
        </div>
        <Textarea
          label="How can we help?"
          value={form.description}
          maxLength={3000}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Provide any helpful details, including your Order ID if this relates to an order."
        />
      </form>
    </Sheet>
  );
};

const TicketThread = ({ id }) => {
  const [ticket, setTicket] = useState(undefined);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/user/support/tickets/${id}`);
      setTicket(res?.data || null);
    } catch {
      setTicket(null);
    }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [ticket?.messages?.length]);

  const send = async (e) => {
    e.preventDefault();
    const message = reply.trim();
    if (!message || sending) return;
    setSending(true);
    try {
      await api.post(`/user/support/tickets/${id}/messages`, { message });
      setReply('');
      await load();
    } finally {
      setSending(false);
    }
  };

  if (ticket === undefined) {
    return (
      <CustomerPortalLayout activeKey="help" pageTitle="Support Ticket">
        <div className="bg-white rounded-2xl sm:rounded-3xl p-8 border border-gray-200/90 flex justify-center py-16">
          <Spinner label="Loading conversation..." />
        </div>
      </CustomerPortalLayout>
    );
  }

  if (!ticket) {
    return (
      <CustomerPortalLayout activeKey="help" pageTitle="Support Ticket">
        <div className="bg-white rounded-2xl sm:rounded-3xl p-6 border border-gray-200/90">
          <EmptyState icon={FiHelpCircle} title="Ticket not found" action={<Button as={Link} to="/help">Back to Support</Button>} />
        </div>
      </CustomerPortalLayout>
    );
  }

  const [label, tone] = STATUS[ticket.status] || STATUS.open;
  const closed = ['resolved', 'closed'].includes(ticket.status);

  return (
    <CustomerPortalLayout activeKey="help" pageTitle={`Ticket #${ticket.ticketNo}`}>
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-gray-100">
          <div className="min-w-0 flex-1">
            <Link to="/help" className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-600 hover:underline mb-2">
              <FiArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Support Desk</span>
            </Link>
            <PortalHeading className="text-base sm:text-lg font-bold text-gray-900 break-words">{ticket.subject}</PortalHeading>
            <p className="text-xs text-gray-500 mt-0.5 break-words">
              Ticket <span className="font-mono font-bold">#{ticket.ticketNo}</span> · Topic: {ticket.type}
            </p>
          </div>
          <Stamp tone={tone}>{label}</Stamp>
        </div>

        <div className="p-3.5 sm:p-5 rounded-2xl border border-gray-100 bg-gray-50/50 space-y-4">
          <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
            {ticket.messages.map((m) => (
              <div key={m.id} className={cx('flex', m.from === 'you' ? 'justify-end' : 'justify-start')}>
                <div
                  className={cx(
                    'max-w-[88%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 shadow-sm min-w-0',
                    m.from === 'you' ? 'bg-primary-600 text-white' : 'bg-white border border-gray-200 text-gray-900',
                  )}
                >
                  <p className={cx('text-[11px] font-bold mb-1', m.from === 'you' ? 'text-primary-100' : 'text-gray-600')}>
                    {m.from === 'you' ? 'You' : 'Care Specialist'}
                  </p>
                  <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">{m.message}</p>
                  <p className={cx('text-[10px] mt-1.5 text-right', m.from === 'you' ? 'text-primary-100' : 'text-gray-500')}>
                    {timeLabel(m.createdAt)}
                  </p>
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <form onSubmit={send} className="pt-3 border-t border-gray-200 flex gap-2">
            <input
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              maxLength={3000}
              placeholder={closed ? 'Send a reply to reopen this ticket...' : 'Write your reply...'}
              className="flex-1 min-w-0 h-11 rounded-xl border border-gray-300 px-3.5 text-sm focus:outline-none focus:border-primary-500 bg-white"
            />
            <Button type="submit" icon={FiSend} loading={sending} disabled={!reply.trim()} className="flex-shrink-0">
              Send
            </Button>
          </form>
        </div>

        <p className="text-xs text-gray-500 flex items-center gap-1.5 break-words">
          <FiMessageCircle className="w-4 h-4 text-primary-600 flex-shrink-0" />
          <span>Support responses update automatically and alert your Notifications tab.</span>
        </p>
      </div>
    </CustomerPortalLayout>
  );
};

export default HelpPage;
