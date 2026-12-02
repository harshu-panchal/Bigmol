import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { FiSearch, FiEdit, FiEyeOff, FiRotateCcw, FiPlus, FiDownload, FiChevronLeft, FiChevronRight } from "react-icons/fi";
import toast from "react-hot-toast";
import { useSearchParams } from "react-router-dom";
import DataTable from "../../components/DataTable";
import Badge from "../../../../shared/components/Badge";
import ConfirmModal from "../../components/ConfirmModal";
import ProductFormModal from "../../components/ProductFormModal";
import AnimatedSelect from "../../components/AnimatedSelect";
import { generateCSV } from "../../utils/adminHelpers";
import { formatPrice, getPlaceholderImage } from "../../../../shared/utils/helpers";
import { useCategoryStore } from "../../../../shared/store/categoryStore";
import { useBrandStore } from "../../../../shared/store/brandStore";
import { getAllProducts, deleteProduct, updateProduct, getAllVendors } from "../../services/adminService";

const PAGE_SIZE = 20;
const PLACEHOLDER = getPlaceholderImage(50, 50, "Product");

const STOCK = {
  in_stock: ["In stock", "success"],
  low_stock: ["Low stock", "warning"],
  out_of_stock: ["Out of stock", "error"],
};

const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name", label: "Name A–Z" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "stock_asc", label: "Stock: lowest first" },
];

const idOf = (v) => String(v?._id ?? v?.id ?? v ?? "");

// Price range across variants, if the product has per-variant prices.
const priceLabel = (p) => {
  const vals = Object.values(p.variants?.prices || {}).map(Number).filter((n) => n > 0);
  if (vals.length < 2) return formatPrice(p.price);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  return min === max ? formatPrice(min) : `${formatPrice(min)} – ${formatPrice(max)}`;
};

const variantCount = (p) => {
  const axes = (p.variants?.attributes || []).map((a) => a.values?.length || 0).filter(Boolean);
  if (axes.length) return axes.reduce((a, b) => a * b, 1);
  const sizes = p.variants?.sizes?.length || 0;
  const colors = p.variants?.colors?.length || 0;
  return sizes && colors ? sizes * colors : sizes || colors;
};

// Categories as a tree, flattened with indentation so parents read as parents.
const categoryOptions = (categories) => {
  const active = categories.filter((c) => c.isActive !== false);
  const kids = new Map();
  for (const c of active) {
    const parent = idOf(c.parentId) || "root";
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(c);
  }
  const out = [];
  const walk = (parent, depth) => {
    for (const c of (kids.get(parent) || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name))) {
      out.push({ value: idOf(c), label: `${"   ".repeat(depth)}${depth ? "└ " : ""}${c.name}` });
      walk(idOf(c), depth + 1);
    }
  };
  walk("root", 0);
  // Anything whose parent is inactive or missing still gets listed.
  for (const c of active) if (!out.some((o) => o.value === idOf(c))) out.push({ value: idOf(c), label: c.name });
  return out;
};

const ManageProducts = () => {
  const { categories, initialize: initCategories } = useCategoryStore();
  const { brands, initialize: initBrands } = useBrandStore();
  const [vendors, setVendors] = useState([]);

  const [searchParams] = useSearchParams();
  // ?brand=<id> or ?brand=none (from Manage Brands) opens the list pre-filtered.
  const [filters, setFilters] = useState({
    search: "", status: "all", category: "all", brand: searchParams.get("brand") || "all", vendor: "all", visibility: "active", sort: "newest",
  });
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ products: [], total: 0, pages: 1, counts: { active: 0, hidden: 0 } });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [hideModal, setHideModal] = useState({ isOpen: false, product: null });
  const [formModal, setFormModal] = useState({ isOpen: false, productId: null });
  const requestId = useRef(0);

  useEffect(() => {
    initCategories();
    initBrands();
    getAllVendors({ page: 1, limit: 500 })
      .then((res) => setVendors(res?.data?.vendors || []))
      .catch(() => {});
  }, [initCategories, initBrands]);

  // Search waits until typing pauses.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.search === searchInput.trim() ? f : { ...f, search: searchInput.trim() }));
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }));

  // Any filter change goes back to page 1.
  useEffect(() => { setPage(1); }, [filters]);

  const queryParams = useCallback((extra = {}) => ({
    search: filters.search || undefined,
    status: filters.status !== "all" ? filters.status : undefined,
    categoryId: filters.category !== "all" ? filters.category : undefined,
    brandId: filters.brand !== "all" ? filters.brand : undefined,
    vendorId: filters.vendor !== "all" ? filters.vendor : undefined,
    visibility: filters.visibility,
    sort: filters.sort,
    ...extra,
  }), [filters]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const res = await getAllProducts(queryParams({ page, limit: PAGE_SIZE }));
      if (id !== requestId.current) return; // a newer request already started
      const d = res?.data || {};
      setResult({
        products: (d.products || []).map((p) => ({ ...p, id: p._id })),
        total: d.total || 0,
        pages: d.pages || 1,
        counts: d.counts || { active: 0, hidden: 0 },
      });
    } catch {
      // api.js shows the error
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [queryParams, page]);

  useEffect(() => { load(); }, [load]);

  const hide = async () => {
    const p = hideModal.product;
    setHideModal({ isOpen: false, product: null });
    try {
      await deleteProduct(p.id);
      toast.success(`"${p.name}" is hidden from the store`);
      load();
    } catch {
      // api.js shows the error
    }
  };

  const restore = async (p) => {
    try {
      await updateProduct(p.id, { isActive: true });
      toast.success(`"${p.name}" is back in the store`);
      load();
    } catch {
      // api.js shows the error
    }
  };

  // Export every matching product, not just the page on screen.
  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = [];
      let p = 1;
      let pages = 1;
      do {
        const res = await getAllProducts(queryParams({ page: p, limit: 500 }));
        all.push(...(res?.data?.products || []));
        pages = res?.data?.pages || 1;
        p += 1;
      } while (p <= pages);
      if (!all.length) return toast("Nothing to export");
      generateCSV(all, [
        { label: "Product ID", accessor: (r) => r._id },
        { label: "Name", accessor: (r) => r.name },
        { label: "Seller", accessor: (r) => r.vendorId?.storeName || "" },
        { label: "Category", accessor: (r) => r.categoryId?.name || "" },
        { label: "Brand", accessor: (r) => r.brandId?.name || "" },
        { label: "Price", accessor: (r) => r.price },
        { label: "Stock qty", accessor: (r) => r.stockQuantity ?? 0 },
        { label: "Stock status", accessor: (r) => STOCK[r.stock]?.[0] || r.stock },
        { label: "Visible in store", accessor: (r) => (r.isActive === false ? "No (hidden by admin)" : r.isVisible === false ? "No (hidden by seller)" : "Yes") },
      ], "products");
    } catch {
      // api.js shows the error
    } finally {
      setExporting(false);
    }
  };

  const hiddenView = filters.visibility === "hidden";

  const columns = [
    {
      key: "name",
      label: "Product",
      sortable: false,
      render: (value, row) => {
        const variants = variantCount(row);
        return (
          <div className="flex items-center gap-3 min-w-[220px]">
            <img
              src={row.image || row.images?.[0] || PLACEHOLDER}
              alt=""
              className={`w-10 h-10 object-cover rounded-lg bg-gray-100 ${row.isActive === false || row.isVisible === false ? "opacity-50" : ""}`}
              onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = PLACEHOLDER; }}
            />
            <div className="min-w-0">
              <p className="font-medium text-gray-900 truncate max-w-[280px]">{value}</p>
              <p className="text-xs text-gray-500 truncate">
                {[row.categoryId?.name, row.brandId?.name, variants > 1 ? `${variants} variants` : null].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: "vendorId",
      label: "Seller",
      sortable: false,
      render: (v) => (v?.storeName ? (
        <button type="button" onClick={(e) => { e.stopPropagation(); setFilter("vendor", idOf(v)); }} className="text-sm text-gray-700 hover:text-primary-700 hover:underline text-left" title="Show only this seller's products">
          {v.storeName}
          {v.status && v.status !== "approved" && <span className="block text-xs text-red-600 capitalize">{v.status}</span>}
        </button>
      ) : <span className="text-sm text-red-600">No seller</span>),
    },
    { key: "price", label: "Price", sortable: false, render: (_, row) => <span className="tabular-nums whitespace-nowrap">{priceLabel(row)}</span> },
    {
      key: "stockQuantity",
      label: "Stock",
      sortable: false,
      render: (value, row) => {
        const [label, variant] = STOCK[row.stock] || [row.stock, "default"];
        return (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className="tabular-nums">{Number(value || 0).toLocaleString("en-IN")}</span>
            <Badge variant={variant}>{label}</Badge>
          </div>
        );
      },
    },
    {
      key: "isActive",
      label: "In store",
      sortable: false,
      render: (v, row) => (v === false
        ? <Badge variant="error">Hidden by admin</Badge>
        : row.isVisible === false
          ? <span title="The seller switched this product off. Only the seller can turn it back on."><Badge variant="warning">Hidden by seller</Badge></span>
          : <Badge variant="success">Visible</Badge>),
    },
    {
      key: "actions",
      label: "",
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-1 justify-end">
          <button type="button" title="Edit" aria-label={`Edit ${row.name}`} onClick={(e) => { e.stopPropagation(); setFormModal({ isOpen: true, productId: row.id }); }} className="p-2 text-gray-600 hover:text-primary-700 hover:bg-primary-50 rounded-lg">
            <FiEdit />
          </button>
          {row.isActive === false ? (
            <button type="button" title="Restore to store" aria-label={`Restore ${row.name}`} onClick={(e) => { e.stopPropagation(); restore(row); }} className="p-2 text-green-700 hover:bg-green-50 rounded-lg">
              <FiRotateCcw />
            </button>
          ) : (
            <button type="button" title="Hide from store" aria-label={`Hide ${row.name}`} onClick={(e) => { e.stopPropagation(); setHideModal({ isOpen: true, product: row }); }} className="p-2 text-red-600 hover:bg-red-50 rounded-lg">
              <FiEyeOff />
            </button>
          )}
        </div>
      ),
    },
  ];

  const catOptions = useMemo(() => categoryOptions(categories), [categories]);
  const from = result.total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(page * PAGE_SIZE, result.total);
  const anyFilter = filters.search || filters.status !== "all" || filters.category !== "all" || filters.brand !== "all" || filters.vendor !== "all";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 lg:hidden">Manage Products</h1>
          <p className="text-sm text-gray-600">All products from every seller.</p>
        </div>
        <button type="button" onClick={() => setFormModal({ isOpen: true, productId: "new" })} className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-semibold self-start">
          <FiPlus /> Add product
        </button>
      </div>

      <div className="bg-white rounded-xl p-4 sm:p-6 border border-gray-200">
        {/* Visible / hidden tabs */}
        <div className="flex gap-1 border-b border-gray-200 mb-4">
          {[["active", "In store", result.counts.active], ["hidden", "Hidden", result.counts.hidden], ["all", "All", result.counts.active + result.counts.hidden]].map(([value, label, n]) => (
            <button key={value} type="button" onClick={() => setFilter("visibility", value)}
              className={`px-4 py-2 text-sm border-b-2 -mb-px ${filters.visibility === value ? "border-primary-600 text-primary-700 font-semibold" : "border-transparent text-gray-600 hover:text-gray-900"}`}>
              {label} <span className="text-gray-400 tabular-nums">{n}</span>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col lg:flex-row flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-[220px]">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search name, seller, brand, tag or product ID" className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm" />
          </div>
          <AnimatedSelect value={filters.vendor} onChange={(e) => setFilter("vendor", e.target.value)} className="min-w-[160px]"
            options={[{ value: "all", label: "All sellers" }, ...vendors.map((v) => ({ value: idOf(v), label: v.storeName || v.name }))]} />
          <AnimatedSelect value={filters.category} onChange={(e) => setFilter("category", e.target.value)} className="min-w-[170px]"
            options={[{ value: "all", label: "All categories" }, ...catOptions]} />
          <AnimatedSelect value={filters.brand} onChange={(e) => setFilter("brand", e.target.value)} className="min-w-[140px]"
            options={[{ value: "all", label: "All brands" }, { value: "none", label: "No brand" }, ...brands.filter((b) => b.isActive !== false).map((b) => ({ value: idOf(b), label: b.name }))]} />
          <AnimatedSelect value={filters.status} onChange={(e) => setFilter("status", e.target.value)} className="min-w-[140px]"
            options={[{ value: "all", label: "Any stock" }, { value: "in_stock", label: "In stock" }, { value: "low_stock", label: "Low stock" }, { value: "out_of_stock", label: "Out of stock" }]} />
          <AnimatedSelect value={filters.sort} onChange={(e) => setFilter("sort", e.target.value)} className="min-w-[160px]" options={SORTS} />
          <button type="button" onClick={exportCsv} disabled={exporting || !result.total} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50">
            <FiDownload /> {exporting ? "Exporting…" : "Export CSV"}
          </button>
        </div>

        {anyFilter && (
          <button type="button" onClick={() => { setSearchInput(""); setFilters((f) => ({ ...f, search: "", status: "all", category: "all", brand: "all", vendor: "all" })); }} className="text-sm text-primary-700 hover:underline mb-3">
            Clear filters
          </button>
        )}

        {hiddenView && result.total > 0 && (
          <p className="text-sm text-gray-600 mb-3">Hidden products aren&apos;t shown to customers but stay linked to past orders. Use <FiRotateCcw className="inline" /> to put one you hid back in the store; products hidden by their seller come back when the seller turns them on.</p>
        )}

        <div className={`relative ${loading ? "opacity-60 pointer-events-none" : ""}`} aria-busy={loading}>
          {loading && !result.products.length ? (
            <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />)}</div>
          ) : result.products.length ? (
            <DataTable data={result.products} columns={columns} pagination={false} sortable={false} onRowClick={(row) => setFormModal({ isOpen: true, productId: row.id })} />
          ) : (
            <p className="text-center text-gray-500 py-12">
              {anyFilter ? "No products match these filters." : hiddenView ? "No hidden products." : "No products yet."}
            </p>
          )}
        </div>

        {result.total > 0 && (
          <div className="flex items-center justify-between gap-3 mt-4 text-sm">
            <p className="text-gray-600 tabular-nums">{from}–{to} of {result.total.toLocaleString("en-IN")}</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading} className="p-2 rounded-lg border border-gray-300 disabled:opacity-40" aria-label="Previous page"><FiChevronLeft /></button>
              <span className="tabular-nums text-gray-700">Page {page} of {result.pages}</span>
              <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page >= result.pages || loading} className="p-2 rounded-lg border border-gray-300 disabled:opacity-40" aria-label="Next page"><FiChevronRight /></button>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={hideModal.isOpen}
        onClose={() => setHideModal({ isOpen: false, product: null })}
        onConfirm={hide}
        title="Hide this product from the store?"
        message={`Customers won't see "${hideModal.product?.name || ""}" any more. Past orders keep it. You can restore it anytime from the Hidden tab.`}
        confirmText="Hide product"
        cancelText="Cancel"
        type="danger"
      />

      <ProductFormModal
        isOpen={formModal.isOpen}
        onClose={() => setFormModal({ isOpen: false, productId: null })}
        productId={formModal.productId}
        onSuccess={load}
      />
    </div>
  );
};

export default ManageProducts;
