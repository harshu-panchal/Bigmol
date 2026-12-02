import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { FiPlus, FiSearch, FiEdit, FiTrash2, FiEye, FiEyeOff, FiDownload } from "react-icons/fi";
import toast from "react-hot-toast";
import { useBrandStore } from "../../../../shared/store/brandStore";
import BrandForm from "../../components/Brands/BrandForm";
import DataTable from "../../components/DataTable";
import ConfirmModal from "../../components/ConfirmModal";
import AnimatedSelect from "../../components/AnimatedSelect";
import Badge from "../../../../shared/components/Badge";
import { generateCSV } from "../../utils/adminHelpers";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// A logo, or the brand's first letter when there's no logo (or it fails to load).
const BrandLogo = ({ brand }) => {
  const [broken, setBroken] = useState(false);
  if (brand.logo && !broken) {
    return <img src={brand.logo} alt="" onError={() => setBroken(true)} className="w-10 h-10 object-contain rounded-lg bg-gray-50 border border-gray-100 p-1 flex-shrink-0" />;
  }
  return (
    <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-gray-500 font-semibold flex-shrink-0" aria-hidden>
      {brand.name.charAt(0).toUpperCase()}
    </div>
  );
};

const ManageBrands = () => {
  const { brands, unbrandedProducts, initialize, deleteBrand, updateBrand } = useBrandStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editingBrand, setEditingBrand] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    initialize();
  }, [initialize]);

  // Rows carry plain values so every column sorts sensibly.
  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return brands
      .filter((b) => {
        const matchesSearch = !q || b.name.toLowerCase().includes(q) || (b.description || "").toLowerCase().includes(q);
        const matchesStatus =
          selectedStatus === "all" ||
          (selectedStatus === "active" && b.isActive !== false) ||
          (selectedStatus === "inactive" && b.isActive === false);
        return matchesSearch && matchesStatus;
      })
      .map((b) => ({ ...b, productCount: Number(b.productCount) || 0, statusLabel: b.isActive === false ? "Inactive" : "Active" }));
  }, [brands, searchQuery, selectedStatus]);

  const inUse = brands.filter((b) => Number(b.productCount) > 0).length;

  const openCreate = () => { setEditingBrand(null); setShowForm(true); };
  const openEdit = (brand) => { setEditingBrand(brand); setShowForm(true); };
  const closeForm = () => { setShowForm(false); setEditingBrand(null); };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusy(true);
    // The store says "deleted" only when the server really deleted it.
    const ok = await deleteBrand(target.id);
    setBusy(false);
    if (ok) initialize();
  };

  const confirmToggle = async () => {
    const target = toggleTarget;
    setToggleTarget(null);
    setBusy(true);
    try {
      await updateBrand(target.id, { isActive: target.isActive === false });
      initialize();
    } catch {
      // api.js shows the error
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    if (!rows.length) return toast("Nothing to export");
    generateCSV(rows, [
      { label: "ID", accessor: (r) => r.id },
      { label: "Brand", accessor: (r) => r.name },
      { label: "Products", accessor: (r) => r.productCount },
      { label: "Status", accessor: (r) => r.statusLabel },
      { label: "Description", accessor: (r) => r.description || "" },
      { label: "Logo", accessor: (r) => r.logo || "" },
    ], "brands");
  };

  const columns = [
    {
      key: "name",
      label: "Brand",
      sortable: true,
      render: (value, row) => (
        <div className="flex items-center gap-3 min-w-[180px]">
          <BrandLogo brand={row} />
          <div className="min-w-0">
            <p className="font-medium text-gray-900 truncate">{value}</p>
            {row.description && <p className="text-xs text-gray-500 truncate max-w-[280px]">{row.description}</p>}
          </div>
        </div>
      ),
    },
    {
      key: "productCount",
      label: "Products",
      sortable: true,
      render: (value, row) => (value > 0
        ? <Link to={`/admin/products/manage-products?brand=${row.id}`} onClick={(e) => e.stopPropagation()} className="text-sm text-primary-700 hover:underline tabular-nums">{plural(value, "product", "products")}</Link>
        : <span className="text-sm text-gray-400">None</span>),
    },
    {
      key: "statusLabel",
      label: "Status",
      sortable: true,
      render: (value) => <Badge variant={value === "Active" ? "success" : "error"}>{value}</Badge>,
    },
    {
      key: "actions",
      label: "",
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-1 justify-end">
          <button type="button" onClick={() => setToggleTarget(row)} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg" title={row.isActive === false ? "Make active" : "Make inactive"} aria-label={row.isActive === false ? `Make ${row.name} active` : `Make ${row.name} inactive`}>
            {row.isActive === false ? <FiEye /> : <FiEyeOff />}
          </button>
          <button type="button" onClick={() => openEdit(row)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" title="Edit" aria-label={`Edit ${row.name}`}>
            <FiEdit />
          </button>
          <button type="button" onClick={() => setDeleteTarget(row)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg" title="Delete" aria-label={`Delete ${row.name}`}>
            <FiTrash2 />
          </button>
        </div>
      ),
    },
  ];

  const deleteBlocked = deleteTarget && Number(deleteTarget.productCount) > 0;
  const deactivating = toggleTarget && toggleTarget.isActive !== false;
  const toggleCount = Number(toggleTarget?.productCount) || 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 lg:hidden">Manage Brands</h1>
          <p className="text-sm text-gray-600">
            {plural(brands.length, "brand", "brands")} · {inUse} in use. Inactive brands hide their products from the store.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 font-semibold text-sm">
          <FiPlus /> Add brand
        </button>
      </div>

      <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search brands"
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
            />
          </div>
          <AnimatedSelect
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            options={[
              { value: "all", label: "All statuses" },
              { value: "active", label: "Active" },
              { value: "inactive", label: "Inactive" },
            ]}
            className="w-full sm:w-auto min-w-[150px]"
          />
          <button type="button" onClick={exportCsv} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold hover:bg-gray-50">
            <FiDownload /> Export CSV
          </button>
        </div>
        {unbrandedProducts > 0 && (
          <p className="text-sm text-gray-600">
            {plural(unbrandedProducts, "product has", "products have")} no brand.{" "}
            <Link to="/admin/products/manage-products?brand=none" className="text-primary-700 font-semibold hover:underline">View them</Link>
          </p>
        )}
      </div>

      <div className={`bg-white rounded-xl p-3 sm:p-6 border border-gray-200 ${busy ? "opacity-60 pointer-events-none" : ""}`}>
        {!brands.length ? (
          <p className="text-center text-gray-500 py-12">No brands yet. Add your first one.</p>
        ) : !rows.length ? (
          <p className="text-center text-gray-500 py-12">No brands match. Try a different search or status.</p>
        ) : (
          <DataTable data={rows} columns={columns} pagination itemsPerPage={15} />
        )}
      </div>

      {showForm && (
        <BrandForm
          brand={editingBrand}
          onClose={closeForm}
          onSave={() => {
            initialize();
            closeForm();
          }}
        />
      )}

      {/* Delete: a real confirmation, or why it can't be deleted yet */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        // Blocked: offer to make it inactive instead (nothing to do if it already is).
        onConfirm={deleteBlocked ? () => { if (deleteTarget.isActive !== false) setToggleTarget(deleteTarget); } : confirmDelete}
        type={deleteBlocked ? "warning" : "danger"}
        title={deleteTarget ? (deleteBlocked ? `"${deleteTarget.name}" can't be deleted yet` : `Delete "${deleteTarget.name}"?`) : ""}
        message={deleteTarget ? (deleteBlocked
          ? `${plural(deleteTarget.productCount, "product uses", "products use")} this brand. Change their brand first, or make the brand inactive so customers don't see it.`
          : "This permanently removes the brand. No products use it.") : ""}
        confirmText={deleteBlocked ? (deleteTarget?.isActive === false ? "OK" : "Make inactive instead") : "Delete"}
        cancelText={deleteBlocked ? "Close" : "Cancel"}
      />

      {/* Active / inactive: say exactly what customers lose or get back */}
      <ConfirmModal
        isOpen={!!toggleTarget && !deleteTarget}
        onClose={() => setToggleTarget(null)}
        onConfirm={confirmToggle}
        type={deactivating ? "warning" : "info"}
        title={toggleTarget ? (deactivating ? `Make "${toggleTarget.name}" inactive?` : `Make "${toggleTarget.name}" active?`) : ""}
        message={toggleTarget ? (deactivating
          ? `Customers won't see this brand${toggleCount ? ` or its ${plural(toggleCount, "product", "products")}` : ""} in the store. Nothing is deleted; you can make it active again anytime.`
          : `Customers will see this brand${toggleCount ? ` and its ${plural(toggleCount, "product", "products")}` : ""} again.`) : ""}
        confirmText={deactivating ? "Make inactive" : "Make active"}
        cancelText="Cancel"
      />
    </div>
  );
};

export default ManageBrands;
