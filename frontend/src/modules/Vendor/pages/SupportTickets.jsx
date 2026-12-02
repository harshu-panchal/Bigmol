import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FiMessageSquare, FiSearch, FiPlus, FiEye, FiArrowLeft, FiSend, FiPaperclip, FiX, FiCheckCircle } from "react-icons/fi";
import { motion } from "framer-motion";
import DataTable from "../../Admin/components/DataTable";
import Badge from "../../../shared/components/Badge";
import AnimatedSelect from "../../Admin/components/AnimatedSelect";
import toast from "react-hot-toast";
import {
  getVendorTickets,
  getVendorTicketTypes,
  createVendorTicket,
  getVendorTicket,
  replyVendorTicket,
  resolveVendorTicket,
  uploadVendorImage,
} from "../services/vendorService";

const STATUS_VARIANT = { open: "error", in_progress: "warning", resolved: "success", closed: "default" };
const STATUS_LABEL = { open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed" };
const PRIORITY_COLOR = {
  high: "bg-red-100 text-red-800",
  medium: "bg-yellow-100 text-yellow-800",
  low: "bg-blue-100 text-blue-800",
};
const unwrap = (res) => res?.data ?? res;

/** Pick and upload up to `max` screenshots; returns their URLs via onChange. */
const AttachPicker = ({ files, onChange, max = 3 }) => {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const chosen = Array.from(e.target.files || []).slice(0, max - files.length);
    e.target.value = "";
    if (!chosen.length) return;
    if (chosen.some((f) => !f.type.startsWith("image/") || f.size > 5 * 1024 * 1024)) {
      toast.error("Attach images up to 5 MB each");
      return;
    }
    setBusy(true);
    try {
      const urls = [];
      for (const f of chosen) {
        const res = unwrap(await uploadVendorImage(f, "vendors/support"));
        if (res?.url) urls.push(res.url);
      }
      onChange([...files, ...urls]);
    } catch {
      // api.js shows the reason
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {files.map((u) => (
        <span key={u} className="relative">
          <img src={u} alt="Attachment" className="w-12 h-12 rounded object-cover border border-gray-200" />
          <button type="button" onClick={() => onChange(files.filter((x) => x !== u))} className="absolute -top-1.5 -right-1.5 bg-white border border-gray-300 rounded-full p-0.5" aria-label="Remove attachment">
            <FiX className="w-3 h-3" />
          </button>
        </span>
      ))}
      {files.length < max && (
        <label className={`inline-flex items-center gap-1 px-3 py-2 border border-gray-200 rounded-lg text-sm cursor-pointer hover:bg-gray-50 ${busy ? "opacity-60 pointer-events-none" : ""}`}>
          <FiPaperclip /> {busy ? "Uploading…" : "Screenshot"}
          <input type="file" accept="image/*" multiple className="hidden" onChange={pick} />
        </label>
      )}
    </div>
  );
};

const Attachments = ({ urls, light }) =>
  urls?.length ? (
    <div className="mt-2 flex flex-wrap gap-2">
      {urls.map((u) => (
        <a key={u} href={u} target="_blank" rel="noreferrer noopener">
          <img src={u} alt="Attachment" className={`w-20 h-20 rounded object-cover border ${light ? "border-white/40" : "border-gray-200"}`} />
        </a>
      ))}
    </div>
  ) : null;

const SupportTickets = () => {
  const { id } = useParams();
  return id ? <TicketDetail id={id} /> : <TicketList />;
};

const TicketList = () => {
  const navigate = useNavigate();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = unwrap(await getVendorTickets());
      setTickets(Array.isArray(data) ? data : []);
    } catch {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const q = searchQuery.toLowerCase();
  const filtered = tickets.filter(
    (t) =>
      (!q || [t.ticketNo, t.subject, t.orderId].some((v) => String(v || "").toLowerCase().includes(q))) &&
      (statusFilter === "all" || t.status === statusFilter)
  );

  const columns = [
    { key: "ticketNo", label: "Ticket", sortable: true, render: (v) => <span className="font-semibold text-gray-800">{v}</span> },
    {
      key: "subject",
      label: "Subject",
      sortable: true,
      render: (v, row) => (
        <span>
          {v}
          {row.orderId && <span className="ml-2 text-xs text-gray-500">· {row.orderId}</span>}
          {row.lastReplyFromSupport && row.status !== "closed" && (
            <span className="ml-2 text-xs font-medium text-primary-700">Support replied</span>
          )}
        </span>
      ),
    },
    { key: "type", label: "Type", sortable: true },
    {
      key: "priority",
      label: "Priority",
      sortable: true,
      render: (v) => <span className={`px-2 py-1 rounded text-xs font-medium capitalize ${PRIORITY_COLOR[v] || ""}`}>{v}</span>,
    },
    { key: "status", label: "Status", sortable: true, render: (v) => <Badge variant={STATUS_VARIANT[v] || "default"}>{STATUS_LABEL[v] || v}</Badge> },
    { key: "updatedAt", label: "Last update", sortable: true, render: (v) => new Date(v).toLocaleString() },
    {
      key: "actions",
      label: "Actions",
      render: (_, row) => (
        <button
          onClick={() => navigate(`/vendor/support-tickets/${row.id}`)}
          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
          aria-label="Open ticket">
          <FiEye />
        </button>
      ),
    },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2 flex items-center gap-2 lg:hidden">
            <FiMessageSquare className="text-primary-600" />
            Support Tickets
          </h1>
          <p className="text-sm sm:text-base text-gray-600">Ask the marketplace team for help. Replies show up here and in your notifications.</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-semibold">
          <FiPlus />
          <span>Create Ticket</span>
        </button>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 sm:gap-4">
          <div className="relative flex-1 w-full sm:min-w-[200px]">
            <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tickets..."
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm sm:text-base"
            />
          </div>
          <AnimatedSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[{ value: "all", label: "All Status" }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))]}
            className="w-full sm:w-auto min-w-[140px]"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl p-12 shadow-sm border border-gray-200 text-center text-gray-500">Loading tickets…</div>
      ) : filtered.length > 0 ? (
        <DataTable data={filtered} columns={columns} pagination={true} itemsPerPage={10} />
      ) : (
        <div className="bg-white rounded-xl p-12 shadow-sm border border-gray-200 text-center">
          <p className="text-gray-500">{tickets.length ? "No tickets match your filters" : "No tickets yet"}</p>
        </div>
      )}

      {showForm && (
        <TicketForm
          onClose={() => setShowForm(false)}
          onCreated={(ticket) => {
            setShowForm(false);
            toast.success("Ticket created — support will reply here");
            navigate(`/vendor/support-tickets/${ticket.id}`);
          }}
        />
      )}
    </motion.div>
  );
};

const TicketDetail = ({ id }) => {
  const navigate = useNavigate();
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);
  const [resolving, setResolving] = useState(false);
  const endRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setTicket(unwrap(await getVendorTicket(id)));
    } catch {
      setTicket(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000); // pick up support replies
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [ticket?.messages?.length]);

  const send = async (e) => {
    e.preventDefault();
    const message = reply.trim();
    if ((!message && !files.length) || sending) return;
    setSending(true);
    try {
      await replyVendorTicket(id, message, files);
      setReply("");
      setFiles([]);
      await load();
    } catch {
      // api.js shows the reason
    } finally {
      setSending(false);
    }
  };

  const markResolved = async () => {
    setResolving(true);
    try {
      await resolveVendorTicket(id);
      toast.success("Marked as resolved. Reply any time to reopen it.");
      await load();
    } catch {
      // api.js shows the reason
    } finally {
      setResolving(false);
    }
  };

  if (loading) return <div className="text-center py-12 text-gray-500">Loading ticket…</div>;
  if (!ticket) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500 mb-4">Ticket not found</p>
        <button onClick={() => navigate("/vendor/support-tickets")} className="px-4 py-2 bg-gray-100 rounded-lg">Back to tickets</button>
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate("/vendor/support-tickets")} className="p-2 hover:bg-gray-100 rounded-lg transition-colors" aria-label="Back">
          <FiArrowLeft className="text-xl" />
        </button>
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800 truncate">{ticket.subject}</h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600 mt-1">
            <span className="font-semibold text-gray-800">{ticket.ticketNo}</span>
            <span>{ticket.type}</span>
            <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${PRIORITY_COLOR[ticket.priority] || ""}`}>{ticket.priority}</span>
            <Badge variant={STATUS_VARIANT[ticket.status] || "default"}>{STATUS_LABEL[ticket.status] || ticket.status}</Badge>
            {ticket.orderId && (
              <button type="button" onClick={() => navigate(`/vendor/orders/${ticket.orderId}`)} className="text-primary-700 font-medium hover:underline">
                Order {ticket.orderId}
              </button>
            )}
          </div>
        </div>
        {!["resolved", "closed"].includes(ticket.status) && (
          <button
            type="button"
            onClick={markResolved}
            disabled={resolving}
            className="ml-auto flex items-center gap-2 px-3 py-2 border border-gray-300 rounded-lg text-sm font-semibold hover:bg-gray-50 disabled:opacity-60 whitespace-nowrap"
          >
            <FiCheckCircle /> {resolving ? "Saving…" : "Problem solved"}
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="p-4 sm:p-6 space-y-3 max-h-[480px] overflow-y-auto">
          {ticket.messages.map((m) => (
            <div key={m.id} className={`flex ${m.from === "you" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 ${m.from === "you" ? "bg-primary-600 text-white" : "bg-gray-100 text-gray-800"}`}>
                <p className="text-xs font-semibold mb-1 opacity-80">{m.from === "you" ? "You" : "Support team"}</p>
                {m.message !== "(attachment)" && <p className="text-sm whitespace-pre-wrap break-words">{m.message}</p>}
                <Attachments urls={m.attachments} light={m.from === "you"} />
                <p className="text-[11px] mt-1 opacity-70">{new Date(m.createdAt).toLocaleString()}</p>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <form onSubmit={send} className="border-t border-gray-200 p-4 space-y-2">
          <textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(e);
            }}
            rows={3}
            maxLength={3000}
            placeholder={ticket.status === "closed" || ticket.status === "resolved" ? "Reply to reopen this ticket" : "Write a reply (Ctrl + Enter to send)"}
            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <div className="flex items-center justify-between gap-2">
            <AttachPicker files={files} onChange={setFiles} />
            <button
              type="submit"
              disabled={(!reply.trim() && !files.length) || sending}
              className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50">
              <FiSend />
              <span>{sending ? "Sending…" : "Send"}</span>
            </button>
          </div>
        </form>
      </div>
    </motion.div>
  );
};

const TicketForm = ({ onClose, onCreated }) => {
  const [types, setTypes] = useState([]);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({ subject: "", ticketTypeId: "", priority: "medium", description: "", orderId: "" });
  const [files, setFiles] = useState([]);

  useEffect(() => {
    getVendorTicketTypes()
      .then((res) => setTypes(Array.isArray(unwrap(res)) ? unwrap(res) : []))
      .catch(() => setTypes([]));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const ticket = unwrap(await createVendorTicket({ ...formData, orderId: formData.orderId.trim(), attachments: files }));
      onCreated(ticket);
    } catch {
      // api.js shows the error toast
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-bold mb-4">Create Support Ticket</h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold mb-2">Subject *</label>
            <input
              type="text"
              value={formData.subject}
              onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
              required
              minLength={3}
              maxLength={150}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold mb-2">Type</label>
              <select
                value={formData.ticketTypeId}
                onChange={(e) => setFormData({ ...formData, ticketTypeId: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg">
                <option value="">General</option>
                {types.map((t) => (
                  <option key={t._id} value={t._id}>{t.name}</option>
                ))}
              </select>
              {types.find((t) => t._id === formData.ticketTypeId)?.description && (
                <p className="mt-1 text-xs text-gray-500">{types.find((t) => t._id === formData.ticketTypeId).description}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-semibold mb-2">Priority</label>
              <select
                value={formData.priority}
                onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High (orders or payments blocked)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Order number (optional)</label>
            <input
              type="text"
              value={formData.orderId}
              onChange={(e) => setFormData({ ...formData, orderId: e.target.value })}
              placeholder="e.g. ORD-1795773643642-4TT6, if this is about an order"
              className="w-full px-3 py-2 border border-gray-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Describe the problem *</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              required
              minLength={5}
              maxLength={3000}
              rows="6"
              className="w-full px-3 py-2 border border-gray-200 rounded-lg"
            />
          </div>
          <AttachPicker files={files} onChange={setFiles} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-gray-100 rounded-lg">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-primary-600 text-white rounded-lg disabled:opacity-60">
              {saving ? "Creating…" : "Create"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default SupportTickets;
