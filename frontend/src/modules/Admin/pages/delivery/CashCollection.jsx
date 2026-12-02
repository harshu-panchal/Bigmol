import { useState, useEffect, useCallback } from "react";
import { FiSearch, FiCheckCircle, FiClock, FiX } from "react-icons/fi";
import toast from "react-hot-toast";
import DataTable from "../../components/DataTable";
import Pagination from "../../components/Pagination";
import AnimatedSelect from "../../components/AnimatedSelect";
import { formatCurrency } from "../../utils/adminHelpers";
import { settleCash as settleCashApi, getAllDeliveryBoys, getRiderCash } from "../../services/adminService";

const ITEMS_PER_PAGE = 20;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const fmtDate = (d) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");

// Dialog: what the rider owes, what you received, and past hand-overs.
const SettleDialog = ({ rider, onClose, onSettled }) => {
  const [data, setData] = useState(null);
  const [received, setReceived] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [acceptShortfall, setAcceptShortfall] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    getRiderCash(rider.id)
      .then((res) => {
        if (!alive) return;
        const d = res?.data || null;
        setData(d);
        if (d) setReceived(String(d.expectedAmount));
      })
      .catch(() => alive && onClose());
    return () => { alive = false; };
  }, [rider.id, onClose]);

  const expected = r2(data?.expectedAmount);
  const amount = received === "" ? null : r2(received);
  const shortfall = amount === null ? 0 : r2(expected - amount);
  const over = amount !== null && amount > expected + 0.009;
  const short = amount !== null && shortfall > 0.009;
  const canSave = data && data.orders.length > 0 && amount !== null && amount >= 0 && !over && (!short || (acceptShortfall && notes.trim())) && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const res = await settleCashApi(rider.id, {
        amountReceived: amount,
        reference: reference.trim(),
        notes: notes.trim(),
        acceptShortfall: short,
      });
      toast.success(res?.message || "Cash recorded");
      onSettled();
    } catch {
      // api.js shows the server's reason
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 flex items-end sm:items-center justify-center p-4" onClick={() => !saving && onClose()}>
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-gray-200">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Cash from {rider.name}</h2>
            <p className="text-sm text-gray-500">{rider.phone}</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="p-2 rounded-lg hover:bg-gray-100"><FiX /></button>
        </div>

        {!data ? (
          <p className="p-6 text-gray-500">Loading…</p>
        ) : (
          <div className="p-5 space-y-5">
            {data.orders.length ? (
              <>
                <div>
                  <p className="text-sm font-semibold text-gray-700 mb-2">
                    Owed for {data.orders.length} cash-on-delivery order{data.orders.length === 1 ? "" : "s"}
                  </p>
                  <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100 text-sm">
                    {data.orders.map((o) => (
                      <div key={o.id} className="flex justify-between gap-3 px-3 py-2">
                        <span className="min-w-0 truncate">{o.orderId} <span className="text-gray-500">· {o.customer} · {fmtDate(o.deliveredAt)}</span></span>
                        <span className="tabular-nums font-medium">{formatCurrency(o.total)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="flex justify-between text-base font-bold mt-2"><span>Total owed</span><span className="tabular-nums">{formatCurrency(expected)}</span></p>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <label className="text-sm font-semibold text-gray-700">
                    Amount you received (₹)
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={received}
                      onChange={(e) => { setReceived(e.target.value); setAcceptShortfall(false); }}
                      className={`block w-full mt-1 px-3 py-2 border rounded-lg font-normal tabular-nums ${over || short ? "border-amber-400" : "border-gray-300"}`}
                    />
                  </label>
                  <label className="text-sm font-semibold text-gray-700">
                    Reference (optional)
                    <input
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      maxLength={100}
                      placeholder="UPI ref, receipt no."
                      className="block w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg font-normal"
                    />
                  </label>
                </div>

                {over && <p className="text-sm text-red-700">That&apos;s more than {rider.name} owes ({formatCurrency(expected)}).</p>}
                {short && (
                  <label className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
                    <input type="checkbox" checked={acceptShortfall} onChange={(e) => setAcceptShortfall(e.target.checked)} className="mt-0.5" />
                    <span>
                      Record {formatCurrency(shortfall)} short. All {data.orders.length} orders are marked handed over and the shortfall is
                      kept on record. Explain it in the note below.
                    </span>
                  </label>
                )}

                <label className="block text-sm font-semibold text-gray-700">
                  Note {short ? <span className="text-red-600">(required for a shortfall)</span> : <span className="font-normal text-gray-500">(optional)</span>}
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    maxLength={500}
                    className="block w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg font-normal"
                  />
                </label>

                <div className="flex justify-end gap-2">
                  <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm">Cancel</button>
                  <button type="button" onClick={save} disabled={!canSave} className="px-4 py-2 rounded-lg bg-green-600 text-white font-semibold text-sm disabled:opacity-50 inline-flex items-center gap-2">
                    <FiCheckCircle /> {saving ? "Saving…" : `Record ${amount !== null ? formatCurrency(amount) : ""} received`}
                  </button>
                </div>
              </>
            ) : (
              <p className="text-sm text-gray-600">{rider.name} has no cash waiting to be handed over.</p>
            )}

            <div>
              <p className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2"><FiClock /> Past hand-overs</p>
              {data.history.length ? (
                <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 text-sm">
                  {data.history.map((h) => (
                    <div key={h.id} className="px-3 py-2">
                      <div className="flex justify-between gap-3">
                        <span>{fmtDate(h.date)} · {h.orderCount} order{h.orderCount === 1 ? "" : "s"}{h.settledBy ? ` · by ${h.settledBy}` : ""}</span>
                        <span className="tabular-nums font-medium">{formatCurrency(h.receivedAmount)}</span>
                      </div>
                      {(h.shortfall > 0 || h.reference || h.notes) && (
                        <p className="text-xs text-gray-500 mt-0.5">
                          {[h.shortfall > 0 ? `${formatCurrency(h.shortfall)} short` : null, h.reference ? `Ref ${h.reference}` : null, h.notes || null].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500">None recorded yet.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const CashCollection = () => {
  const [riders, setRiders] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [cashFilter, setCashFilter] = useState("pending");
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: ITEMS_PER_PAGE, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [settling, setSettling] = useState(null);

  // The cash filter runs on the server, across every rider, not just this page.
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getAllDeliveryBoys({
        search: searchQuery.trim() || undefined,
        cash: cashFilter,
        page: currentPage,
        limit: ITEMS_PER_PAGE,
      });
      setRiders((response?.data?.deliveryBoys || []).map((boy) => ({
        ...boy,
        id: boy.id || boy._id,
        cashInHand: Number(boy.stats?.cashInHand ?? 0),
        unsettledOrders: Number(boy.stats?.unsettledOrders ?? 0),
        totalDeliveries: Number(boy.stats?.totalDeliveries ?? 0),
        cashCollected: Number(boy.cashCollected || 0),
      })));
      setPagination(response?.data?.pagination || { total: 0, page: 1, limit: ITEMS_PER_PAGE, pages: 1 });
    } catch {
      setRiders([]);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, cashFilter, currentPage]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, cashFilter]);

  const closeDialog = useCallback(() => setSettling(null), []);

  const columns = [
    {
      key: "name",
      label: "Rider",
      sortable: true,
      render: (value, row) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold">{String(value || "?").charAt(0)}</div>
          <div>
            <p className="font-semibold text-gray-800">{value}</p>
            <p className="text-xs text-gray-500">{row.phone}</p>
          </div>
        </div>
      ),
    },
    {
      key: "cashInHand",
      label: "Cash to hand over",
      sortable: true,
      render: (value, row) => (value > 0
        ? <div><p className="font-bold text-gray-900 tabular-nums">{formatCurrency(value)}</p><p className="text-xs text-gray-500">{row.unsettledOrders} order{row.unsettledOrders === 1 ? "" : "s"}</p></div>
        : <span className="text-gray-400">Nothing owed</span>),
    },
    {
      key: "cashCollected",
      label: "Handed over so far",
      sortable: true,
      render: (value) => <span className="tabular-nums text-gray-700">{formatCurrency(value)}</span>,
    },
    { key: "totalDeliveries", label: "Deliveries", sortable: true },
    {
      key: "actions",
      label: "",
      sortable: false,
      render: (_, row) => (
        <button
          type="button"
          onClick={() => setSettling(row)}
          className={`px-3 py-1.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 ${row.cashInHand > 0 ? "bg-green-600 text-white hover:bg-green-700" : "border border-gray-300 text-gray-700 hover:bg-gray-50"}`}
        >
          {row.cashInHand > 0 ? <><FiCheckCircle /> Record hand-over</> : <><FiClock /> History</>}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 lg:hidden">Cash Collection</h1>
        <p className="text-sm text-gray-600">Cash riders collected on delivery, and what they&apos;ve handed over.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl p-5 border border-gray-200">
          <p className="text-sm text-gray-600 mb-1">Still with riders</p>
          <p className="text-2xl font-bold text-orange-600 tabular-nums">{formatCurrency(pagination.globalCashInHand || 0)}</p>
        </div>
        <div className="bg-white rounded-xl p-5 border border-gray-200">
          <p className="text-sm text-gray-600 mb-1">Handed over (all time)</p>
          <p className="text-2xl font-bold text-green-600 tabular-nums">{formatCurrency(pagination.globalCashCollected || 0)}</p>
        </div>
      </div>

      <div className="bg-white rounded-xl p-4 border border-gray-200">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="relative">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, phone or email"
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <AnimatedSelect
            value={cashFilter}
            onChange={(e) => setCashFilter(e.target.value)}
            options={[
              { value: "pending", label: "Riders holding cash" },
              { value: "none", label: "Riders with nothing owed" },
              { value: "all", label: "All riders" },
            ]}
            className="min-w-[180px]"
          />
        </div>
      </div>

      <div className={`bg-white rounded-xl p-4 sm:p-6 border border-gray-200 ${loading ? "opacity-60" : ""}`}>
        {!loading && !riders.length ? (
          <p className="text-center text-gray-500 py-12">
            {cashFilter === "pending" ? "No rider is holding cash right now." : "No riders match."}
          </p>
        ) : (
          <>
            <DataTable data={riders} columns={columns} pagination={false} />
            <Pagination
              currentPage={pagination.page || currentPage}
              totalPages={pagination.pages || 1}
              totalItems={pagination.total || 0}
              itemsPerPage={ITEMS_PER_PAGE}
              onPageChange={setCurrentPage}
              className="mt-6"
            />
          </>
        )}
      </div>

      {settling && (
        <SettleDialog
          rider={settling}
          onClose={closeDialog}
          onSettled={() => { setSettling(null); load(); }}
        />
      )}
    </div>
  );
};

export default CashCollection;
