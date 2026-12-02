import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiBarChart, FiAlertCircle, FiSearch, FiInfo, FiEdit } from "react-icons/fi";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import DataTable from "../../Admin/components/DataTable";
import ExportButton from "../../Admin/components/ExportButton";
import { formatPrice } from "../../../shared/utils/helpers";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import { getVendorInventoryReport, updateVendorProduct } from "../services/vendorService";

const STATUS = {
  out_of_stock: ["Out of stock", "bg-red-100 text-red-700"],
  low_stock: ["Low stock", "bg-amber-100 text-amber-800"],
  in_stock: ["In stock", "bg-green-100 text-green-700"],
};
const FILTERS = [
  ["attention", "Needs attention"],
  ["out", "Out of stock"],
  ["low", "Low stock"],
  ["all", "All products"],
];
const EMPTY = { totalProducts: 0, totalUnits: 0, totalStockValue: 0, totalUnitsSold: 0, unitsSold30: 0, lowStockItems: 0, outOfStockItems: 0, variantWarnings: 0, defaultThreshold: 10 };

/** Inline "alert at" editor: saves the product's low-stock threshold. */
const ThresholdCell = ({ row, onSaved }) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(row.lowStockThreshold));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) return toast.error("Enter a whole number, 0 or more");
    if (n === row.lowStockThreshold) return setEditing(false);
    setSaving(true);
    try {
      await updateVendorProduct(row.id, { lowStockThreshold: n });
      toast.success(`${row.name}: alert at ${n}`);
      setEditing(false);
      onSaved();
    } catch {
      // api.js shows the reason
    } finally {
      setSaving(false);
    }
  };
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 text-sm text-gray-700 hover:text-primary-700" title="Change alert level">
        {row.lowStockThreshold}
        {row.usesDefaultThreshold && <span className="text-[10px] text-gray-400">(default)</span>}
        <FiEdit className="text-xs" />
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <input
        autoFocus
        type="number"
        min="0"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") setEditing(false);
        }}
        className="w-16 px-2 py-1 border border-gray-300 rounded text-sm"
      />
      <button type="button" disabled={saving} onClick={save} className="text-xs font-semibold text-primary-700">Save</button>
    </span>
  );
};

const InventoryReports = () => {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(EMPTY);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState("attention");
  const [search, setSearch] = useState("");
  const [showHelp, setShowHelp] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getVendorInventoryReport({ status: "all" });
      const data = res?.data ?? res;
      setRows(Array.isArray(data?.rows) ? data.rows : []);
      setSummary({ ...EMPTY, ...(data?.summary || {}) });
    } catch {
      setRows([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (vendorId) load();
  }, [vendorId, load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "out" && r.status !== "out_of_stock") return false;
      if (filter === "low" && r.status !== "low_stock") return false;
      if (filter === "attention" && r.status === "in_stock" && !r.variantAlerts?.length) return false;
      return !q || r.name.toLowerCase().includes(q);
    });
  }, [rows, filter, search]);

  const columns = [
    {
      key: "name",
      label: "Product",
      sortable: true,
      render: (value, row) => (
        <div className="flex items-center gap-3 min-w-[180px]">
          {row.image ? <img src={row.image} alt="" className="w-10 h-10 rounded object-cover border border-gray-200" /> : <div className="w-10 h-10 rounded bg-gray-100" />}
          <div>
            <p className="font-medium text-gray-800">{value}</p>
            {!row.live && <p className="text-[11px] text-gray-500">Hidden from customers</p>}
            {row.variantAlerts?.length > 0 && (
              <p className="text-[11px] text-amber-700">
                {row.variantAlerts.slice(0, 3).map((v) => `${v.label}: ${v.stock === 0 ? "sold out" : `${v.stock} left`}`).join(" · ")}
                {row.variantAlerts.length > 3 ? ` +${row.variantAlerts.length - 3} more` : ""}
              </p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      sortable: true,
      render: (v) => {
        const [text, cls] = STATUS[v] || STATUS.in_stock;
        return <span className={`px-2 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${cls}`}>{text}</span>;
      },
    },
    {
      key: "currentStock",
      label: "In stock",
      sortable: true,
      render: (v, row) => <span className={row.status === "in_stock" ? "text-gray-800" : "font-semibold text-red-600"}>{v}</span>,
    },
    { key: "lowStockThreshold", label: "Alert at", sortable: true, render: (_, row) => <ThresholdCell row={row} onSaved={load} /> },
    {
      key: "daysLeft",
      label: "Lasts about",
      sortable: true,
      render: (v, row) =>
        row.currentStock <= 0 ? <span className="text-red-600 text-sm">Sold out</span>
          : v === null || v === undefined ? <span className="text-gray-400 text-sm">No recent sales</span>
            : <span className={`text-sm ${v <= 7 ? "text-red-600 font-semibold" : v <= 30 ? "text-amber-700" : "text-gray-700"}`}>{v} day{v === 1 ? "" : "s"}</span>,
    },
    { key: "sold30", label: "Sold (30 days)", sortable: true },
    { key: "sold", label: "Sold (all time)", sortable: true },
    { key: "stockValue", label: "Stock value", sortable: true, render: (v) => formatPrice(v) },
    {
      key: "actions",
      label: "",
      render: (_, row) => (
        <button type="button" onClick={() => navigate(`/vendor/products/${row.id}`)} className="text-sm font-semibold text-primary-700 whitespace-nowrap">
          Restock
        </button>
      ),
    },
  ];

  if (!vendorId) return <div className="text-center py-12 text-gray-500">Please log in to view reports</div>;

  const cards = [
    ["Products", summary.totalProducts, `${summary.totalUnits} units in stock`, "text-gray-800"],
    ["Out of stock", summary.outOfStockItems, "Customers can't buy these", "text-red-600"],
    ["Low stock", summary.lowStockItems, summary.variantWarnings ? `+${summary.variantWarnings} with a low size/colour` : "At or below alert level", "text-amber-600"],
    ["Stock value", formatPrice(summary.totalStockValue), `${summary.unitsSold30} sold in 30 days`, "text-gray-800"],
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-1 flex items-center gap-2">
            <FiBarChart className="text-primary-600" /> Inventory Reports
          </h1>
          <p className="text-sm text-gray-600">What to restock first. Most urgent products are at the top.</p>
        </div>
        <button type="button" onClick={() => setShowHelp((s) => !s)} className="flex items-center gap-1 text-sm font-semibold text-primary-700">
          <FiInfo /> How low stock works
        </button>
      </div>

      {showHelp && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-gray-700 space-y-1">
          <p><strong>Automatic status.</strong> Every product has an "alert at" number (yours, or the store default of {summary.defaultThreshold}).</p>
          <p>• Stock at <strong>0</strong> → <span className="text-red-600 font-semibold">Out of stock</span>: customers can't add it to the cart.</p>
          <p>• Stock at or below the alert number → <span className="text-amber-700 font-semibold">Low stock</span>: still sold, and customers see "Only N left".</p>
          <p>• Above it → <span className="text-green-700 font-semibold">In stock</span>.</p>
          <p><strong>When it updates.</strong> Each order takes stock away the moment it's placed; cancellations, expired unpaid orders and accepted returns put it back. The status is recalculated every time, and when an order pushes a product to Low or Out of stock you get a notification.</p>
          <p><strong>Sizes and colours</strong> have their own stock; any option at or below the alert number is listed under the product. "Lasts about" uses the last 30 days' sales.</p>
          <p>Change a product's alert number by clicking it in the table, or in the product form.</p>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(([label, value, note, cls]) => (
          <div key={label} className="bg-white rounded-xl p-4 sm:p-5 shadow-sm border border-gray-200">
            <p className="text-sm text-gray-600 mb-1 flex items-center gap-1">
              {label !== "Products" && label !== "Stock value" && <FiAlertCircle className={cls} />}
              {label}
            </p>
            <p className={`text-2xl font-bold ${cls}`}>{value}</p>
            <p className="text-xs text-gray-500 mt-0.5">{note}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200 flex flex-col lg:flex-row gap-3 lg:items-center">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(([key, text]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-2 rounded-lg text-sm font-semibold ${filter === key ? "bg-primary-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
            >
              {text}
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products" className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
        </div>
        <ExportButton
          data={visible}
          headers={[
            { label: "Product", accessor: (r) => r.name },
            { label: "Status", accessor: (r) => (STATUS[r.status] || STATUS.in_stock)[0] },
            { label: "In stock", accessor: (r) => r.currentStock },
            { label: "Alert at", accessor: (r) => r.lowStockThreshold },
            { label: "Lasts (days)", accessor: (r) => (r.daysLeft ?? "") },
            { label: "Sold 30 days", accessor: (r) => r.sold30 },
            { label: "Sold all time", accessor: (r) => r.sold },
            { label: "Stock value", accessor: (r) => r.stockValue },
            { label: "Low sizes/colours", accessor: (r) => (r.variantAlerts || []).map((v) => `${v.label} (${v.stock})`).join("; ") },
          ]}
          filename="inventory-report"
        />
      </div>

      {isLoading ? (
        <div className="bg-white rounded-xl p-10 shadow-sm border border-gray-200 text-center text-gray-500">Loading inventory report...</div>
      ) : visible.length ? (
        <DataTable data={visible} columns={columns} pagination itemsPerPage={15} />
      ) : (
        <div className="bg-white rounded-xl p-10 shadow-sm border border-gray-200 text-center text-gray-500">
          {filter === "attention" && rows.length ? "Nothing needs restocking right now." : "No products match."}
        </div>
      )}
    </motion.div>
  );
};

export default InventoryReports;
