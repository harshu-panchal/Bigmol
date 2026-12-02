import { useState, useEffect, useMemo, useCallback } from "react";
import { Link } from "react-router-dom";
import { FiInfo, FiRefreshCw } from "react-icons/fi";
import toast from "react-hot-toast";
import ConfirmModal from "../../components/ConfirmModal";
import { getTaxSummary, setCategoryTaxRate } from "../../services/adminService";

// Rates in use in a category, e.g. "18% ×12 · 5% ×3".
const describeRates = (rates, defaultRate) => {
  const parts = Object.entries(rates || {})
    .sort((a, b) => b[1] - a[1])
    .map(([rate, n]) => `${rate === "default" ? `${defaultRate}% (default)` : `${rate}%`} ×${n}`);
  return parts.join(" · ");
};

// A typed GST % is valid between 0 and 28, up to 2 decimals (e.g. 0.25, 18).
const parseRate = (raw) => {
  const text = String(raw ?? "").trim().replace(/%$/, "").trim();
  if (text === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0 || n > 28) return NaN;
  return Math.round(n * 100) / 100;
};

const countOf = (rates) => Object.values(rates || {}).reduce((a, b) => a + b, 0);

// Flatten the category tree with depth, parents first.
const flattenTree = (categories) => {
  const kids = new Map();
  for (const c of categories) {
    const key = c.parentId || "root";
    if (!kids.has(key)) kids.set(key, []);
    kids.get(key).push(c);
  }
  const out = [];
  const walk = (parent, depth) => {
    for (const c of (kids.get(parent) || []).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))) {
      out.push({ ...c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk("root", 0);
  for (const c of categories) if (!out.some((o) => o.id === c.id)) out.push({ ...c, depth: 0 });
  return out;
};

const TaxPricing = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [choice, setChoice] = useState({}); // categoryId -> chosen rate
  const [confirm, setConfirm] = useState(null); // { category, rate, total }
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getTaxSummary();
      setData(res?.data || null);
    } catch {
      // api.js shows the error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    if (!data) return [];
    const flat = flattenTree(data.categories);
    // A parent's total includes its sub-categories, since changing it applies to them too.
    const totalWithSubs = (id) => {
      const self = flat.find((c) => c.id === id);
      const own = countOf(self?.rates);
      return own + flat.filter((c) => c.parentId === id).reduce((s, c) => s + totalWithSubs(c.id), 0);
    };
    return flat.map((c) => ({ ...c, own: countOf(c.rates), total: totalWithSubs(c.id) }));
  }, [data]);

  const apply = async () => {
    const { category, rate } = confirm;
    setConfirm(null);
    setSaving(true);
    try {
      const res = await setCategoryTaxRate(category.id, rate, true);
      toast.success(res?.message || `GST set to ${rate}%`);
      setChoice((c) => ({ ...c, [category.id]: undefined }));
      await load();
    } catch {
      // api.js shows the error
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-12 bg-gray-100 rounded-lg animate-pulse" />)}</div>;
  }
  if (!data) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-600 mb-3">Could not load tax settings.</p>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white font-semibold"><FiRefreshCw /> Try again</button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 lg:hidden">Tax &amp; Pricing</h1>
        <p className="text-sm text-gray-600">GST is charged per product, at each product&apos;s own rate. Use this page to set the rate for a whole category at once.</p>
      </div>

      <div className="flex gap-3 p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900">
        <FiInfo className="mt-0.5 shrink-0" />
        <div className="space-y-1">
          <p>
            Products with no rate of their own use the store default: <strong>{data.defaultTaxRate}%</strong>. Prices are{" "}
            <strong>{data.taxCalculationMethod === "inclusive" ? "inclusive of GST" : "before GST (GST is added at checkout)"}</strong>.{" "}
            <Link to="/admin/settings/products-inventory" className="underline font-semibold">Change in Settings → Products &amp; Inventory</Link>
          </p>
          <p>To change one product, open it in Manage Products and pick its GST rate.</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600 text-left">
            <tr>
              <th className="px-4 py-3 font-semibold">Category</th>
              <th className="px-4 py-3 font-semibold">GST in use</th>
              <th className="px-4 py-3 font-semibold w-72">Set GST % for all its products</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((c) => (
              <tr key={c.id} className={c.isActive ? "" : "opacity-60"}>
                <td className="px-4 py-3">
                  <span style={{ paddingLeft: `${c.depth * 20}px` }} className="inline-flex items-center gap-1 text-gray-900">
                    {c.depth > 0 && <span className="text-gray-400">└</span>}
                    {c.name}
                    {!c.isActive && <span className="text-xs text-gray-500">(off)</span>}
                  </span>
                  <span className="block text-xs text-gray-500" style={{ paddingLeft: `${c.depth * 20}px` }}>
                    {c.total} {c.total === 1 ? "product" : "products"}{c.total !== c.own ? ` incl. sub-categories` : ""}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-700">{describeRates(c.rates, data.defaultTaxRate) || <span className="text-gray-400">—</span>}</td>
                <td className="px-4 py-3">
                  {c.total > 0 ? (
                    <div className="flex gap-2">
                      {(() => {
                        const rate = parseRate(choice[c.id]);
                        const invalid = Number.isNaN(rate);
                        const submit = () => { if (rate !== null && !invalid) setConfirm({ category: c, rate, total: c.total }); };
                        return (
                          <div className="flex-1">
                            <div className="flex gap-2">
                              <div className="relative flex-1">
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  max="28"
                                  step="0.01"
                                  list="gst-slabs"
                                  value={choice[c.id] ?? ""}
                                  onChange={(e) => setChoice((s) => ({ ...s, [c.id]: e.target.value }))}
                                  onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
                                  placeholder="e.g. 18"
                                  className={`w-full pl-2 pr-7 py-1.5 border rounded-lg text-sm tabular-nums ${invalid ? "border-red-400" : "border-gray-300"}`}
                                  aria-label={`GST rate in percent for ${c.name}`}
                                  aria-invalid={invalid}
                                />
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-sm text-gray-500 pointer-events-none">%</span>
                              </div>
                              <button
                                type="button"
                                disabled={saving || rate === null || invalid}
                                onClick={submit}
                                className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-sm font-semibold disabled:opacity-40"
                              >
                                Apply
                              </button>
                            </div>
                            {invalid && <p className="mt-1 text-xs text-red-600">Enter a rate from 0 to 28%.</p>}
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-400">No products</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <datalist id="gst-slabs">
        {data.slabs.map((r) => <option key={r} value={r}>{r}%</option>)}
      </datalist>

      <ConfirmModal
        isOpen={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={apply}
        title={confirm ? `Set GST to ${confirm.rate}% for ${confirm.category.name}?` : ""}
        message={confirm ? `This changes the GST rate on ${confirm.total} ${confirm.total === 1 ? "product" : "products"}${confirm.total !== confirm.category.own ? ", including its sub-categories" : ""}. New orders use the new rate; past orders keep the rate they were charged.` : ""}
        confirmText="Set GST"
        cancelText="Cancel"
      />
    </div>
  );
};

export default TaxPricing;
