import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiPackage,
  FiShoppingBag,
  FiTruck,
  FiAlertTriangle,
  FiCreditCard,
  FiClock,
  FiPlus,
  FiChevronRight,
  FiRefreshCw,
} from "react-icons/fi";
import { getVendorDashboard } from "../services/vendorService";
import { formatPrice, getPlaceholderImage } from "../../../shared/utils/helpers";

const STATUS = {
  pending: ["New", "bg-amber-100 text-amber-800"],
  processing: ["Accepted", "bg-blue-100 text-blue-800"],
  shipped: ["With courier", "bg-indigo-100 text-indigo-800"],
  delivered: ["Delivered", "bg-green-100 text-green-800"],
  cancelled: ["Cancelled", "bg-red-100 text-red-700"],
};

const fmtDate = (d, opts = { day: "numeric", month: "short" }) =>
  d ? new Date(d).toLocaleDateString("en-IN", opts) : "";

const money = (n) => formatPrice(Math.round((Number(n) || 0) * 100) / 100);

const productImg = (p) => p.image || p.images?.[0] || getPlaceholderImage(48, 48, "P");
const onImgError = (e) => {
  e.currentTarget.onerror = null;
  e.currentTarget.src = getPlaceholderImage(48, 48, "P");
};

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

// One "needs your attention" row.
const Alert = ({ to, icon: Icon, tone, title, detail }) => {
  const tones = {
    amber: "bg-amber-50 border-amber-200 text-amber-900",
    red: "bg-red-50 border-red-200 text-red-900",
    blue: "bg-blue-50 border-blue-200 text-blue-900",
  };
  return (
    <Link to={to} className={`flex items-center gap-3 p-4 rounded-xl border h-full ${tones[tone]} hover:shadow-sm transition-shadow`}>
      <Icon className="text-xl shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-semibold">{title}</p>
        {detail && <p className="text-sm opacity-80">{detail}</p>}
      </div>
      <FiChevronRight className="shrink-0" />
    </Link>
  );
};

const Stat = ({ to, label, value, sub }) => (
  <Link to={to} className="bg-white rounded-xl p-4 border border-gray-200 hover:shadow-md transition-shadow flex flex-col justify-between h-full">
    <div>
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">{value}</p>
    </div>
    {sub && <p className="text-xs text-gray-500 mt-2">{sub}</p>}
  </Link>
);

const Panel = ({ title, to, linkLabel = "View all", children }) => (
  <div className="bg-white rounded-xl p-4 sm:p-6 border border-gray-200 h-full flex flex-col">
    <div className="flex items-center justify-between mb-4">
      <h2 className="text-lg font-bold text-gray-800">{title}</h2>
      {to && <Link to={to} className="text-sm text-primary-600 hover:text-primary-700 font-medium">{linkLabel}</Link>}
    </div>
    {children}
  </div>
);

const ProductRow = ({ product, right }) => (
  <Link to={`/vendor/products/${product._id}`} className="flex items-center gap-3 p-2 -mx-2 rounded-lg hover:bg-gray-50">
    <img src={productImg(product)} onError={onImgError} alt="" className="w-11 h-11 object-cover rounded-lg bg-gray-100" />
    <div className="flex-1 min-w-0">
      <p className="font-medium text-gray-800 truncate">{product.name}</p>
      <p className="text-sm text-gray-500">{money(product.price)}</p>
    </div>
    {right}
  </Link>
);

const VendorDashboard = () => {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  // One request; loads once (it used to load twice).
  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await getVendorDashboard();
      setData(res?.data ?? res);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error && !data) {
    return (
      <div className="text-center py-16">
        <p className="text-gray-600 mb-3">Could not load your dashboard.</p>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white font-semibold">
          <FiRefreshCw /> Try again
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-64 bg-gray-200 rounded" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 bg-gray-100 rounded-xl" />)}
        </div>
        <div className="h-64 bg-gray-100 rounded-xl" />
      </div>
    );
  }

  const { store, orders, recentOrders, products, earnings, bank } = data;

  // What the seller should do now, most urgent first.
  const alerts = [];
  if (orders.toAccept > 0) {
    alerts.push({ to: "/vendor/orders/all-orders?status=pending", icon: FiShoppingBag, tone: "amber",
      title: `${orders.toAccept} new ${orders.toAccept === 1 ? "order" : "orders"} to accept`, detail: "Customers are waiting for you to confirm." });
  }
  if (orders.toShip > 0) {
    alerts.push({ to: "/vendor/orders/all-orders?status=processing", icon: FiTruck, tone: "amber",
      title: `${orders.toShip} ${orders.toShip === 1 ? "order" : "orders"} to pack and ship`, detail: "Accepted, not yet handed to the courier." });
  }
  if (products.outOfStock > 0) {
    alerts.push({ to: "/vendor/products/manage-products?stock=out_of_stock", icon: FiAlertTriangle, tone: "red",
      title: `${products.outOfStock} ${products.outOfStock === 1 ? "product is" : "products are"} out of stock`, detail: "Customers can't buy these." });
  }
  if (products.lowStock > 0) {
    alerts.push({ to: "/vendor/products/manage-products?stock=low_stock", icon: FiPackage, tone: "amber",
      title: `${products.lowStock} ${products.lowStock === 1 ? "product is" : "products are"} low on stock`,
      detail: products.restock.slice(0, 3).map((p) => `${p.name} (${p.stockQuantity} left)`).join(", ") });
  }
  if (!bank.ready) {
    alerts.push({ to: "/vendor/settings/payment", icon: FiCreditCard, tone: "red",
      title: "Add your bank account to get paid", detail: `${money(earnings.onHold + earnings.ready)} is waiting. Payouts are held until you add it.` });
  } else if (bank.payoutsHeldUntil) {
    alerts.push({ to: "/vendor/settings/payment", icon: FiClock, tone: "blue",
      title: "Payouts paused after a bank details change", detail: `Resumes ${fmtDate(bank.payoutsHeldUntil, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.` });
  }

  return (
    <div className="space-y-6">
      {/* Header: shown on every screen size */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{greeting()}, {store.name}</h1>
          <p className="text-sm text-gray-500">{fmtDate(new Date(), { weekday: "long", day: "numeric", month: "long" })}</p>
        </div>
        <button type="button" onClick={() => navigate("/vendor/products/add-product")} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700">
          <FiPlus /> Add product
        </button>
      </div>

      {store.status && store.status !== "approved" && (
        <p className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm">
          Your store is <strong>{store.status}</strong>, so customers can&apos;t see your products. <Link to="/vendor/profile" className="underline font-semibold">See account status</Link>
        </p>
      )}

      {/* Needs attention */}
      <section>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">Needs your attention</h2>
        {alerts.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {alerts.map((a) => <Alert key={a.title} {...a} />)}
          </div>
        ) : (
          <p className="p-4 rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm">All caught up: no orders waiting and nothing low on stock.</p>
        )}
      </section>

      {/* Numbers */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat to="/vendor/orders/all-orders" label="Orders this month" value={orders.thisMonth}
          sub={`${money(orders.salesThisMonth)} in sales · cancelled not counted`} />
        <Stat to="/vendor/earnings" label="Ready for payout" value={money(earnings.payable)}
          sub={earnings.minimumPayout > 0 && earnings.payable > 0 && earnings.payable < earnings.minimumPayout ? `Below the ${money(earnings.minimumPayout)} minimum` : "After commission and taxes"} />
        <Stat to="/vendor/earnings" label="On hold" value={money(earnings.onHold)}
          sub={earnings.nextReleaseAt ? `Next release ${fmtDate(earnings.nextReleaseAt)}` : "Until delivery and the return window"} />
        <Stat to="/vendor/earnings" label="Lifetime earnings" value={money(earnings.lifetime)}
          sub={`${money(earnings.paid)} paid out so far`} />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Recent orders" to="/vendor/orders/all-orders">
          {recentOrders.length ? (
            <div className="divide-y divide-gray-100">
              {recentOrders.map((o) => {
                const [label, cls] = STATUS[o.status] || [o.status, "bg-gray-100 text-gray-700"];
                return (
                  <Link key={o.id} to={`/vendor/orders/${o.orderId || o.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-gray-50 -mx-2 px-2 rounded-lg">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-800 truncate">{o.orderId}</p>
                      <p className="text-sm text-gray-500">{fmtDate(o.createdAt, { day: "numeric", month: "short", year: "numeric" })} · {o.units} {o.units === 1 ? "item" : "items"}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`font-semibold tabular-nums ${o.status === "cancelled" ? "text-gray-400 line-through" : "text-gray-800"}`}>{money(o.amount)}</p>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cls}`}>{label}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="text-gray-500 text-center py-8">No orders yet. They&apos;ll show up here as soon as customers buy.</p>
          )}
        </Panel>

        <Panel title="Best sellers" to="/vendor/products/manage-products" linkLabel={`All ${products.total} products`}>
          <p className="text-xs text-gray-500 -mt-2 mb-3">Units sold in the last 30 days</p>
          {products.bestSellers.length ? (
            <div className="space-y-1">
              {products.bestSellers.map((p) => (
                <ProductRow key={p._id} product={p} right={<span className="text-sm font-semibold text-gray-700 tabular-nums">{p.unitsSold} sold</span>} />
              ))}
            </div>
          ) : products.total ? (
            <p className="text-gray-500 text-center py-8">No sales in the last 30 days.</p>
          ) : (
            <div className="text-center py-8">
              <p className="text-gray-500 mb-3">You haven&apos;t added any products yet.</p>
              <Link to="/vendor/products/add-product" className="text-primary-600 font-semibold">Add your first product</Link>
            </div>
          )}
        </Panel>
      </div>

      {loading && <p className="text-xs text-gray-400 text-right">Refreshing…</p>}
    </div>
  );
};

export default VendorDashboard;
