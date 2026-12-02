import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiTrendingUp, FiArrowUp, FiArrowDown, FiInfo, FiStar } from "react-icons/fi";
import { motion } from "framer-motion";
import { formatPrice } from "../../../shared/utils/helpers";
import ExportButton from "../../Admin/components/ExportButton";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import { getVendorPerformanceMetrics } from "../services/vendorService";

const RANGES = [["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["month", "This month"], ["all", "All time"]];
const fmtDay = (key, unit) =>
  unit === "month"
    ? new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" })
    : new Date(`${key}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const STATUS_LABEL = {
  pending: "New",
  processing: "Packing",
  shipped: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

/** Orders by where they stand now: one bar per status, length = count. */
const StatusBreakdown = ({ rows }) => {
  const total = rows.reduce((n, r) => n + r.count, 0);
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!total) return <p className="text-sm text-gray-500">No orders in this period.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.status} className="grid grid-cols-[88px_1fr_72px] items-center gap-3 text-sm" title={`${STATUS_LABEL[r.status] || r.status}: ${r.count} of ${total}`}>
          <span className="text-gray-700">{STATUS_LABEL[r.status] || r.status}</span>
          <span className="h-3.5 bg-gray-100 rounded-r">
            {r.count > 0 && (
              <span className="block h-full rounded-r bg-primary-600" style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} />
            )}
          </span>
          <span className="text-right tabular-nums text-gray-900">
            {r.count} <span className="text-gray-500">· {Math.round((r.count / total) * 100)}%</span>
          </span>
        </li>
      ))}
    </ul>
  );
};

const hoursText = (h) => (h === null || h === undefined ? "—" : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${(h / 24).toFixed(1)} days`);

/** Change vs previous period. `goodWhenUp=false` for rates where lower is better. */
const Delta = ({ now, before, goodWhenUp = true, isRate = false }) => {
  if (before === null || before === undefined) return null;
  if (!before && !now) return <span className="text-xs text-gray-400">no change</span>;
  if (!before) return <span className="text-xs text-gray-500">new this period</span>;
  const diff = isRate ? now - before : ((now - before) / before) * 100;
  if (Math.abs(diff) < 0.05) return <span className="text-xs text-gray-400">no change</span>;
  const up = diff > 0;
  const good = up === goodWhenUp;
  const Icon = up ? FiArrowUp : FiArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${good ? "text-green-700" : "text-red-600"}`}>
      <Icon aria-hidden />
      {Math.abs(diff).toFixed(isRate ? 1 : 0)}{isRate ? " pts" : "%"}
      <span className="sr-only">{up ? "up" : "down"} vs previous period</span>
    </span>
  );
};

const Tile = ({ label, value, note, delta, help }) => (
  <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
    <p className="text-sm text-gray-600 flex items-center gap-1" title={help}>
      {label}
      {help && <FiInfo className="text-gray-400 text-xs" aria-hidden />}
    </p>
    <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
    <div className="mt-0.5 flex flex-wrap items-center gap-2">
      {delta}
      {note && <span className="text-xs text-gray-500">{note}</span>}
    </div>
  </div>
);

/** Single-series area chart (sales over time) with crosshair tooltip. */
const SalesChart = ({ series, unit }) => {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 220;
  const pad = { top: 12, right: 12, bottom: 26, left: 52 };
  const innerW = width - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const max = Math.max(...series.map((s) => s.sales), 0);
  const niceMax = max <= 0 ? 100 : (() => {
    const p = 10 ** Math.floor(Math.log10(max));
    return Math.ceil(max / p) * p;
  })();
  const n = series.length;
  const x = (i) => pad.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v) => pad.top + innerH - (v / niceMax) * innerH;
  const line = series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s.sales).toFixed(1)}`).join(" ");
  const area = n ? `${line} L${x(n - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : "";
  const ticks = [0, 0.5, 1].map((f) => niceMax * f);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 70))));

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = n <= 1 ? 0 : Math.round(((px - pad.left) / innerW) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };
  const h = hover !== null ? series[hover] : null;

  return (
    <div ref={wrapRef} className="relative">
      <svg width={width} height={H} role="img" aria-label={`Sales per ${unit}`} onMouseMove={onMove} onMouseLeave={() => setHover(null)} className="text-primary-600 block">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth="1" />
            <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6b7280">
              {t >= 1000 ? `₹${(t / 1000).toFixed(t >= 10000 ? 0 : 1)}k` : `₹${Math.round(t)}`}
            </text>
          </g>
        ))}
        {series.map((s, i) => (i % labelEvery === 0 || i === n - 1) && (
          <text key={s.date} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize="11" fill="#6b7280">
            {fmtDay(s.date, unit)}
          </text>
        ))}
        <path d={area} fill="currentColor" fillOpacity="0.12" />
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {h && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} stroke="#9ca3af" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(h.sales)} r="4.5" fill="currentColor" stroke="#fff" strokeWidth="2" />
          </g>
        )}
        <rect x={pad.left} y={pad.top} width={innerW} height={innerH} fill="transparent" />
      </svg>
      {h && (
        <div
          className="pointer-events-none absolute top-1 bg-gray-900 text-white text-xs rounded-lg px-3 py-2 shadow-lg whitespace-nowrap"
          style={{ left: Math.min(Math.max(x(hover) - 60, 0), width - 130) }}
        >
          <p className="font-semibold">{fmtDay(h.date, unit)}</p>
          <p>{formatPrice(h.sales)} sales</p>
          <p className="text-gray-300">{h.orders} order{h.orders === 1 ? "" : "s"}</p>
        </div>
      )}
    </div>
  );
};

const PerformanceMetrics = () => {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [range, setRange] = useState("30d");
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    if (!vendorId) return;
    let alive = true;
    setIsLoading(true);
    getVendorPerformanceMetrics({ range })
      .then((res) => alive && setData(res?.data ?? res))
      .catch(() => alive && setData(null))
      .finally(() => alive && setIsLoading(false));
    return () => {
      alive = false;
    };
  }, [vendorId, range]);

  const c = data?.current;
  const p = data?.previous;
  const hasSales = useMemo(() => (data?.series || []).some((s) => s.orders > 0), [data]);

  if (!vendorId) return <div className="text-center py-12 text-gray-500">Please log in to view metrics</div>;

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 flex items-center gap-2">
            <FiTrendingUp className="text-primary-600" /> Performance &amp; Analytics
          </h1>
          <p className="text-sm text-gray-600">
            How your store is doing{p ? ", compared with the period before" : ""}. Cancelled and unpaid online orders are not counted as sales.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {data?.series?.length > 0 && (
          <ExportButton
            data={data.series}
            headers={[
              { label: data.seriesUnit === "month" ? "Month" : "Date", accessor: (r) => r.date },
              { label: "Orders", accessor: (r) => r.orders },
              { label: "Sales (INR)", accessor: (r) => r.sales },
            ]}
            filename={`performance-${range}`}
          />
        )}
        <div className="flex flex-wrap gap-1 bg-gray-100 rounded-lg p-1" role="group" aria-label="Period">
          {RANGES.map(([key, text]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              aria-pressed={range === key}
              className={`px-3 py-1.5 rounded-md text-sm font-semibold ${range === key ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
            >
              {text}
            </button>
          ))}
        </div>
        </div>
      </div>

      {isLoading && !data ? (
        <div className="bg-white rounded-xl p-10 border border-gray-200 text-center text-gray-500">Loading performance…</div>
      ) : !c ? (
        <div className="bg-white rounded-xl p-10 border border-gray-200 text-center text-gray-500">Could not load performance right now.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Tile label="Sales" help="Value of your items in orders that went ahead" value={formatPrice(c.sales)} delta={<Delta now={c.sales} before={p?.sales} />} note={`${c.units} units`} />
            <Tile label="Your earnings" help="What you keep after marketplace commission" value={formatPrice(c.earnings)} delta={<Delta now={c.earnings} before={p?.earnings} />} note={`${formatPrice(c.commission)} commission`} />
            <Tile label="Orders" value={c.orders} delta={<Delta now={c.orders} before={p?.orders} />} note={`avg ${formatPrice(c.avgOrderValue)}`} />
            <Tile label="Customers" value={c.customers} delta={<Delta now={c.customers} before={p?.customers} />} note={`${c.newCustomers} new · ${c.returningCustomers} returning`} />
          </div>

          <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold text-gray-800">Sales per {data.seriesUnit}</h2>
              <button type="button" onClick={() => setShowTable((s) => !s)} className="text-sm font-semibold text-primary-700">
                {showTable ? "Show chart" : "Show as table"}
              </button>
            </div>
            {!hasSales ? (
              <p className="py-10 text-center text-gray-500">No sales in this period.</p>
            ) : showTable ? (
              <div className="max-h-72 overflow-y-auto overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-gray-500 sticky top-0 bg-white">
                    <tr><th className="py-2">{data.seriesUnit === "month" ? "Month" : "Day"}</th><th className="py-2 text-right">Orders</th><th className="py-2 text-right">Sales</th></tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 tabular-nums">
                    {data.series.filter((s) => s.orders > 0).map((s) => (
                      <tr key={s.date}><td className="py-1.5">{fmtDay(s.date, data.seriesUnit)}</td><td className="py-1.5 text-right">{s.orders}</td><td className="py-1.5 text-right">{formatPrice(s.sales)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <SalesChart series={data.series} unit={data.seriesUnit} />
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Tile label="Delivered" help="Share of orders already delivered" value={`${c.deliveryRate}%`} delta={<Delta now={c.deliveryRate} before={p?.deliveryRate} isRate />} note={`${c.delivered} of ${c.orders}`} />
            <Tile label="Cancelled" help="Share of placed orders that were cancelled" value={`${c.cancellationRate}%`} delta={<Delta now={c.cancellationRate} before={p?.cancellationRate} goodWhenUp={false} isRate />} note={`${c.cancelled} of ${c.placed}`} />
            <Tile label="Returns" help="Return requests (not rejected) vs delivered orders" value={`${c.returnRate}%`} delta={<Delta now={c.returnRate} before={p?.returnRate} goodWhenUp={false} isRate />} note={`${c.returns} request${c.returns === 1 ? "" : "s"}`} />
            <Tile label="Time to ship" help="Average time from order to shipped" value={hoursText(c.avgHoursToShip)} delta={<Delta now={c.avgHoursToShip || 0} before={p?.avgHoursToShip ?? null} goodWhenUp={false} />} />
          </div>

          <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-200">
            <h2 className="text-lg font-bold text-gray-800 mb-1">Orders by status</h2>
            <p className="text-xs text-gray-500 mb-4">Where this period's {c.placed} order{c.placed === 1 ? "" : "s"} stand right now.</p>
            <StatusBreakdown rows={c.statusBreakdown || []} />
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-200">
              <h2 className="text-lg font-bold text-gray-800 mb-3">Top products</h2>
              {c.topProducts.length === 0 ? (
                <p className="text-sm text-gray-500">No sales in this period.</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {c.topProducts.map((tp, i) => (
                    <li key={tp.productId} className="flex items-center gap-3 py-2.5">
                      <span className="w-5 text-sm text-gray-400 tabular-nums">{i + 1}</span>
                      {tp.image ? <img src={tp.image} alt="" className="w-9 h-9 rounded object-cover border border-gray-200" /> : <span className="w-9 h-9 rounded bg-gray-100" />}
                      <button type="button" onClick={() => navigate(`/vendor/products/${tp.productId}`)} className="flex-1 min-w-0 text-left text-sm font-medium text-gray-800 truncate hover:text-primary-700">{tp.name}</button>
                      <span className="text-xs sm:text-sm text-gray-500 tabular-nums flex-shrink-0">{tp.units} sold</span>
                      <span className="w-auto sm:w-24 text-right text-xs sm:text-sm font-semibold text-gray-900 tabular-nums flex-shrink-0">{formatPrice(tp.sales)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-4">
              <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-200">
                <h2 className="text-lg font-bold text-gray-800 mb-2">Rating</h2>
                {data.rating.reviewCount ? (
                  <p className="text-2xl font-bold text-gray-900 flex items-center gap-1"><FiStar className="text-amber-500 fill-amber-500" />{data.rating.overall.toFixed(1)}<span className="text-sm font-normal text-gray-500">· {data.rating.reviewCount} reviews</span></p>
                ) : (
                  <p className="text-sm text-gray-500">No approved reviews yet.</p>
                )}
                {c.reviews > 0 && <p className="text-xs text-gray-500 mt-1">{c.reviews} new in this period, average {c.rating}</p>}
              </div>
              <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-200">
                <h2 className="text-lg font-bold text-gray-800 mb-2">Payouts (all time)</h2>
                <dl className="space-y-1.5 text-sm tabular-nums">
                  <div className="flex justify-between"><dt className="text-gray-600">Waiting to be paid</dt><dd className="font-semibold text-amber-700">{formatPrice(data.payouts.pending)}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-600">Paid to you</dt><dd className="font-semibold text-green-700">{formatPrice(data.payouts.paid)}</dd></div>
                  <div className="flex justify-between border-t border-gray-100 pt-1.5"><dt className="text-gray-800 font-medium">Total earned</dt><dd className="font-bold text-gray-900">{formatPrice(data.payouts.total)}</dd></div>
                </dl>
                <p className="mt-2 text-xs text-gray-500">{data.catalogue.liveProducts} of {data.catalogue.totalProducts} products are live and in stock.</p>
              </div>
            </div>
          </div>
        </>
      )}
    </motion.div>
  );
};

export default PerformanceMetrics;
