import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FiDollarSign, FiClock, FiCheckCircle, FiAlertTriangle, FiInfo, FiChevronDown, FiChevronUp } from "react-icons/fi";
import { motion } from "framer-motion";
import DataTable from "../../Admin/components/DataTable";
import ExportButton from "../../Admin/components/ExportButton";
import { formatPrice } from "../../../shared/utils/helpers";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import { getVendorEarnings } from "../services/vendorService";

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const STAGE = {
  ready: ["Ready for payout", "bg-green-100 text-green-700"],
  on_hold: ["On hold", "bg-amber-100 text-amber-800"],
  paid: ["Paid", "bg-blue-100 text-blue-700"],
  cancelled: ["Cancelled", "bg-gray-100 text-gray-600"],
};
const METHOD = { bank_transfer: "Bank transfer", upi: "UPI", cheque: "Cheque", wallet: "Wallet", other: "Other" };
const TABS = [
  ["overview", "Overview", "/vendor/earnings/overview"],
  ["history", "Earnings history", "/vendor/earnings/commission-history"],
  ["payouts", "Payouts", "/vendor/earnings/settlement-history"],
];
const tabFromPath = (p) => (p.includes("commission-history") ? "history" : p.includes("settlement-history") ? "payouts" : "overview");
const monthStart = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
};

const Card = ({ icon: Icon, label, value, note, tone }) => (
  <div className="bg-white rounded-xl p-4 sm:p-5 shadow-sm border border-gray-200">
    <p className={`text-sm font-medium flex items-center gap-1.5 ${tone}`}><Icon aria-hidden />{label}</p>
    <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
    {note && <p className="text-xs text-gray-500 mt-0.5">{note}</p>}
  </div>
);

const Earnings = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const tab = tabFromPath(location.pathname);
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [range, setRange] = useState({ from: "", to: "" });
  const [stageFilter, setStageFilter] = useState("all");
  const [openPayout, setOpenPayout] = useState(null);
  const [showHow, setShowHow] = useState(false);

  useEffect(() => {
    if (!vendorId) return;
    let alive = true;
    setIsLoading(true);
    getVendorEarnings({ from: range.from || undefined, to: range.to || undefined })
      .then((res) => alive && setData(res?.data ?? res))
      .catch(() => alive && setData(null))
      .finally(() => alive && setIsLoading(false));
    return () => {
      alive = false;
    };
  }, [vendorId, range.from, range.to]);

  const lines = useMemo(() => (data?.lines || []).filter((l) => stageFilter === "all" || l.stage === stageFilter), [data, stageFilter]);
  const payouts = useMemo(() => {
    const all = data?.settlements || [];
    return all.filter((s) => (!range.from || new Date(s.date) >= new Date(range.from)) && (!range.to || new Date(s.date) <= new Date(`${range.to}T23:59:59`)));
  }, [data, range]);

  if (!vendorId) return <div className="text-center py-12 text-gray-500">Please log in to view earnings</div>;
  if (isLoading && !data) return <div className="text-center py-12 text-gray-500">Loading earnings…</div>;
  if (!data) return <div className="text-center py-12 text-gray-500">Could not load earnings right now.</div>;

  const s = data.summary;
  const np = data.nextPayout;
  const hb = s.onHoldBreakdown || {};

  const lineColumns = [
    { key: "date", label: "Date", sortable: true, render: (v) => <span className="text-sm text-gray-600 whitespace-nowrap">{fmtDate(v)}</span> },
    {
      key: "orderId",
      label: "Order",
      render: (v, row) => (
        <div>
          {v ? <button type="button" onClick={() => navigate(`/vendor/orders/${v}`)} className="font-semibold text-primary-700 hover:underline">{v}</button> : <span className="text-gray-500">—</span>}
          {row.type === "adjustment" && <p className="text-[11px] text-red-600">Adjustment</p>}
          {row.note && <p className="text-[11px] text-gray-500">{row.note}</p>}
        </div>
      ),
    },
    { key: "grossSales", label: "Sales", sortable: true, render: (v) => <span className="tabular-nums">{formatPrice(v)}</span> },
    { key: "commission", label: "Commission", sortable: true, render: (v, row) => <span className="tabular-nums text-gray-600">−{formatPrice(Math.abs(v))} <span className="text-xs">({row.commissionRate}%)</span></span> },
    { key: "earnings", label: "You earn", sortable: true, render: (v, row) => <span className={`font-semibold tabular-nums ${row.stage === "cancelled" ? "line-through text-gray-400" : v < 0 ? "text-red-600" : "text-gray-900"}`}>{formatPrice(v)}</span> },
    {
      key: "stage",
      label: "Status",
      sortable: true,
      render: (v, row) => {
        const [text, cls] = STAGE[v] || STAGE.on_hold;
        return (
          <div>
            <span className={`px-2 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${cls}`}>{text}</span>
            {v === "on_hold" && <p className="text-[11px] text-gray-500 mt-1">{row.reason}{row.releaseAt ? ` · payable ${fmtDate(row.releaseAt)}` : ""}</p>}
            {v === "paid" && row.paidAt && <p className="text-[11px] text-gray-500 mt-1">on {fmtDate(row.paidAt)}</p>}
          </div>
        );
      },
    },
  ];

  const filters = (
    <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200 flex flex-wrap items-end gap-3">
      <label className="text-xs font-semibold text-gray-700">From
        <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className="block mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm" />
      </label>
      <label className="text-xs font-semibold text-gray-700">To
        <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className="block mt-1 px-3 py-2 border border-gray-300 rounded-lg text-sm" />
      </label>
      <div className="flex gap-1">
        <button type="button" onClick={() => setRange({ from: monthStart(), to: "" })} className="px-3 py-2 text-sm rounded-lg bg-gray-100 hover:bg-gray-200">This month</button>
        <button type="button" onClick={() => setRange({ from: "", to: "" })} className="px-3 py-2 text-sm rounded-lg bg-gray-100 hover:bg-gray-200">All time</button>
      </div>
      {tab === "history" && (
        <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm">
          <option value="all">All statuses</option>
          {Object.entries(STAGE).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
        </select>
      )}
      <div className="ml-auto">
        {tab === "payouts" ? (
          <ExportButton
            data={payouts}
            headers={[
              { label: "Date", accessor: (r) => fmtDate(r.date) },
              { label: "Orders", accessor: (r) => r.orderCount },
              { label: "Sales", accessor: (r) => r.grossSales },
              { label: "Commission", accessor: (r) => r.commission },
              { label: "Earnings", accessor: (r) => r.earnings },
              { label: "GST on commission", accessor: (r) => r.gstOnCommission },
              { label: "TCS", accessor: (r) => r.tcs },
              { label: "TDS", accessor: (r) => r.tds },
              { label: "Paid", accessor: (r) => r.amount },
              { label: "Method", accessor: (r) => METHOD[r.paymentMethod] || r.paymentMethod },
              { label: "Reference", accessor: (r) => r.transactionId },
            ]}
            filename="payouts"
          />
        ) : (
          <ExportButton
            data={data.lines}
            headers={[
              { label: "Date", accessor: (r) => fmtDate(r.date) },
              { label: "Order", accessor: (r) => r.orderId || "" },
              { label: "Type", accessor: (r) => r.type },
              { label: "Sales", accessor: (r) => r.grossSales },
              { label: "Commission %", accessor: (r) => r.commissionRate },
              { label: "Commission", accessor: (r) => r.commission },
              { label: "You earn", accessor: (r) => r.earnings },
              { label: "Status", accessor: (r) => (STAGE[r.stage] || [r.stage])[0] },
              { label: "Payable from", accessor: (r) => (r.releaseAt ? fmtDate(r.releaseAt) : "") },
              { label: "Paid on", accessor: (r) => (r.paidAt ? fmtDate(r.paidAt) : "") },
            ]}
            filename="earnings-statement"
          />
        )}
      </div>
    </div>
  );

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">Earnings</h1>
          <p className="text-sm text-gray-600">What you've earned, what's on hold, and what's been paid to your bank.</p>
        </div>
        <button type="button" onClick={() => setShowHow((v) => !v)} className="flex items-center gap-1 text-sm font-semibold text-primary-700"><FiInfo /> How payouts work</button>
      </div>

      {showHow && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-gray-700 space-y-1">
          <p><strong>1.</strong> Each order earns you its item value minus the marketplace commission.</p>
          <p><strong>2.</strong> It's <em>on hold</em> until delivered and then for {data.returnWindowDays} days, the time customers have to request a return.</p>
          <p><strong>3.</strong> After that it's <em>ready for payout</em>. The marketplace pays ready earnings to your bank account and records the transfer reference here.</p>
          <p><strong>4.</strong> A return takes only the returned items off your earnings. If you were already paid for them, the amount is deducted from your next payout.</p>
          {(np.rates.gstOnCommissionRate || np.rates.tcsRate || np.rates.tdsRate) ? (
            <p><strong>5.</strong> Payouts deduct {[np.rates.gstOnCommissionRate && `${np.rates.gstOnCommissionRate}% GST on commission`, np.rates.tcsRate && `${np.rates.tcsRate}% TCS`, np.rates.tdsRate && `${np.rates.tdsRate}% TDS`].filter(Boolean).join(", ")}.</p>
          ) : null}
        </div>
      )}

      {!data.bank.ready && (
        <div className="flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 text-sm">
          <FiAlertTriangle className="flex-shrink-0" />
          <p className="flex-1">Add your bank account so the marketplace can pay you. Payouts are held until then.</p>
          <button type="button" onClick={() => navigate("/vendor/settings/payment")} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold">Add bank details</button>
        </div>
      )}
      {data.bank.payoutsHeldUntil && (
        <div className="flex items-center gap-3 bg-blue-50 border border-blue-200 text-blue-900 rounded-xl p-4 text-sm">
          <FiAlertTriangle className="flex-shrink-0" />
          <p>Your payout details changed recently, so payouts are paused until {new Date(data.bank.payoutsHeldUntil).toLocaleString("en-IN")}.</p>
        </div>
      )}

      <div className="flex gap-1 border-b border-gray-200">
        {TABS.map(([key, text, path]) => (
          <button
            key={key}
            type="button"
            onClick={() => navigate(path)}
            className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === key ? "border-primary-600 text-primary-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}
          >
            {text}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card icon={FiDollarSign} tone="text-green-700" label="Ready for payout" value={formatPrice(np.amount)} note={np.lines ? `${np.orderCount} order${np.orderCount === 1 ? "" : "s"}${np.amount !== s.ready ? ` · ${formatPrice(s.ready)} before deductions` : ""}` : "Nothing ready yet"} />
            <Card icon={FiClock} tone="text-amber-700" label="On hold" value={formatPrice(s.onHold)} note={s.nextReleaseAt ? `Next ${fmtDate(s.nextReleaseAt)}` : "Released after delivery + return window"} />
            <Card icon={FiCheckCircle} tone="text-blue-700" label="Paid to you" value={formatPrice(s.paid)} note={`${data.settlements.length} payout${data.settlements.length === 1 ? "" : "s"}`} />
            <Card icon={FiDollarSign} tone="text-gray-700" label="Lifetime earnings" value={formatPrice(s.lifetimeEarnings)} note={`${formatPrice(s.lifetimeSales)} sales − ${formatPrice(s.lifetimeCommission)} commission`} />
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-200">
              <h2 className="text-lg font-bold text-gray-800 mb-3">Why money is on hold</h2>
              <dl className="space-y-2 text-sm tabular-nums">
                <div className="flex justify-between"><dt className="text-gray-600">Not delivered yet</dt><dd className="font-semibold">{formatPrice(hb.notDelivered || 0)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-600">Inside {data.returnWindowDays}-day return window</dt><dd className="font-semibold">{formatPrice(hb.returnWindow || 0)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-600">Return in progress</dt><dd className="font-semibold">{formatPrice(hb.returnInProgress || 0)}</dd></div>
              </dl>
            </div>
            <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-200">
              <h2 className="text-lg font-bold text-gray-800 mb-3">Next payout</h2>
              {np.lines ? (
                <dl className="space-y-1.5 text-sm tabular-nums">
                  <div className="flex justify-between"><dt className="text-gray-600">Sales ({np.orderCount} orders)</dt><dd>{formatPrice(np.grossSales)}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-600">Commission</dt><dd>−{formatPrice(np.commission)}</dd></div>
                  {np.gstOnCommission > 0 && <div className="flex justify-between"><dt className="text-gray-600">GST on commission ({np.rates.gstOnCommissionRate}%)</dt><dd>−{formatPrice(np.gstOnCommission)}</dd></div>}
                  {np.tcs > 0 && <div className="flex justify-between"><dt className="text-gray-600">TCS ({np.rates.tcsRate}%)</dt><dd>−{formatPrice(np.tcs)}</dd></div>}
                  {np.tds > 0 && <div className="flex justify-between"><dt className="text-gray-600">TDS ({np.rates.tdsRate}%)</dt><dd>−{formatPrice(np.tds)}</dd></div>}
                  <div className="flex justify-between border-t border-gray-100 pt-1.5 font-bold"><dt>You receive</dt><dd>{formatPrice(np.amount)}</dd></div>
                  <p className="text-xs text-gray-500 pt-1">
                    To {data.bank.ready ? `${data.bank.bankName || "your bank"} ••••${data.bank.accountLast4}` : "your bank account (add it first)"}.
                    {np.minimumPayout > 0 && np.amount < np.minimumPayout ? ` Payouts start from ${formatPrice(np.minimumPayout)}.` : ""}
                  </p>
                </dl>
              ) : (
                <p className="text-sm text-gray-500">Nothing is ready yet.{s.nextReleaseAt ? ` ${formatPrice(s.onHold)} is on hold; the next amount becomes ready on ${fmtDate(s.nextReleaseAt)}.` : ""}</p>
              )}
            </div>
          </div>
        </>
      )}

      {tab === "history" && (
        <>
          {filters}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <Card icon={FiDollarSign} tone="text-gray-700" label="Sales" value={formatPrice(data.periodTotals.sales)} />
            <Card icon={FiDollarSign} tone="text-gray-700" label="Commission" value={formatPrice(data.periodTotals.commission)} />
            <Card icon={FiDollarSign} tone="text-green-700" label="You earned" value={formatPrice(data.periodTotals.earnings)} />
          </div>
          {lines.length ? (
            <DataTable data={lines} columns={lineColumns} pagination itemsPerPage={15} />
          ) : (
            <div className="bg-white rounded-xl p-10 text-center text-gray-500 border border-gray-200">No earnings in this period.</div>
          )}
        </>
      )}

      {tab === "payouts" && (
        <>
          {filters}
          {payouts.length ? (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 divide-y divide-gray-100">
              {payouts.map((p) => (
                <div key={p.id} className="p-4">
                  <button type="button" onClick={() => setOpenPayout(openPayout === p.id ? null : p.id)} className="w-full flex flex-wrap items-center gap-3 text-left">
                    <span className="font-bold text-gray-900 tabular-nums">{formatPrice(p.amount)}</span>
                    <span className="text-sm text-gray-600">{fmtDate(p.date)}</span>
                    <span className="text-sm text-gray-600">{p.orderCount} order{p.orderCount === 1 ? "" : "s"}</span>
                    <span className="text-sm text-gray-600">{METHOD[p.paymentMethod] || p.paymentMethod}{p.bankLast4 ? ` ••••${p.bankLast4}` : ""}</span>
                    <span className="text-xs text-gray-500">Ref {p.transactionId || "—"}</span>
                    <span className="ml-auto text-gray-400">{openPayout === p.id ? <FiChevronUp /> : <FiChevronDown />}</span>
                  </button>
                  {openPayout === p.id && (
                    <dl className="mt-3 max-w-sm space-y-1 text-sm tabular-nums">
                      <div className="flex justify-between"><dt className="text-gray-600">Sales</dt><dd>{formatPrice(p.grossSales)}</dd></div>
                      <div className="flex justify-between"><dt className="text-gray-600">Commission</dt><dd>−{formatPrice(p.commission)}</dd></div>
                      {p.gstOnCommission > 0 && <div className="flex justify-between"><dt className="text-gray-600">GST on commission</dt><dd>−{formatPrice(p.gstOnCommission)}</dd></div>}
                      {p.tcs > 0 && <div className="flex justify-between"><dt className="text-gray-600">TCS</dt><dd>−{formatPrice(p.tcs)}</dd></div>}
                      {p.tds > 0 && <div className="flex justify-between"><dt className="text-gray-600">TDS</dt><dd>−{formatPrice(p.tds)}</dd></div>}
                      <div className="flex justify-between font-bold border-t border-gray-100 pt-1"><dt>Paid</dt><dd>{formatPrice(p.amount)}</dd></div>
                      {p.notes && <p className="text-xs text-gray-500 pt-1">{p.notes}</p>}
                    </dl>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-xl p-10 text-center text-gray-500 border border-gray-200">No payouts yet. Ready earnings are paid by the marketplace and appear here with the transfer reference.</div>
          )}
        </>
      )}
    </motion.div>
  );
};

export default Earnings;
