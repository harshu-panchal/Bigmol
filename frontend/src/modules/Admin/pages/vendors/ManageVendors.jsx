import { useState, useMemo, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { FiSearch, FiEye, FiCheckCircle, FiXCircle, FiSlash, FiRotateCcw, FiDownload } from "react-icons/fi";
import toast from "react-hot-toast";
import DataTable from "../../components/DataTable";
import Badge from "../../../../shared/components/Badge";
import AnimatedSelect from "../../components/AnimatedSelect";
import VendorStatusDialog from "../../components/Vendors/VendorStatusDialog";
import { formatPrice } from "../../../../shared/utils/helpers";
import { generateCSV } from "../../utils/adminHelpers";
import { useVendorStore } from "../../store/vendorStore";

const STATUS = {
  approved: ["Approved", "success"],
  pending: ["Pending", "warning"],
  suspended: ["Suspended", "error"],
  rejected: ["Rejected", "error"],
};
const TAX = {
  verified: ["Tax details checked", "text-green-700"],
  unverified: ["Tax details not checked", "text-amber-700"],
  missing: ["No PAN on file", "text-red-700"],
};
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

const ManageVendors = () => {
  const navigate = useNavigate();
  const { vendors, initialize } = useVendorStore();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [dialog, setDialog] = useState(null); // { vendor, action }

  useEffect(() => {
    initialize();
  }, [initialize]);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vendors
      .filter((v) => selectedStatus === "all" || v.status === selectedStatus)
      .filter((v) => !q || [v.name, v.email, v.storeName, v.phone].some((x) => String(x || "").toLowerCase().includes(q)))
      .map((v) => ({
        ...v,
        // Plain values so the columns sort properly.
        statusLabel: STATUS[v.status]?.[0] || v.status,
        orderCount: Number(v.stats?.orders || 0),
        openOrders: Number(v.stats?.openOrders || 0),
        sales: Number(v.stats?.sales || 0),
        productCount: Number(v.stats?.products || 0),
        commissionPercent: Number(v.commissionPercent ?? (v.commissionRate || 0) * 100),
      }));
  }, [vendors, searchQuery, selectedStatus]);

  const counts = useMemo(() => vendors.reduce((acc, v) => ({ ...acc, [v.status]: (acc[v.status] || 0) + 1 }), {}), [vendors]);

  const exportCsv = () => {
    if (!rows.length) return toast("Nothing to export");
    generateCSV(rows, [
      { label: "Store", accessor: (r) => r.storeName || "" },
      { label: "Owner", accessor: (r) => r.name || "" },
      { label: "Email", accessor: (r) => r.email || "" },
      { label: "Phone", accessor: (r) => r.phone || "" },
      { label: "Status", accessor: (r) => r.statusLabel },
      { label: "Tax details", accessor: (r) => TAX[r.taxDetails?.status]?.[0] || "" },
      { label: "GSTIN", accessor: (r) => r.taxDetails?.gstin || "" },
      { label: "Commission %", accessor: (r) => r.commissionPercent },
      { label: "Products", accessor: (r) => r.productCount },
      { label: "Orders", accessor: (r) => r.orderCount },
      { label: "Open orders", accessor: (r) => r.openOrders },
      { label: "Sales (₹)", accessor: (r) => r.sales },
      { label: "Joined", accessor: (r) => fmtDate(r.joinDate || r.createdAt) },
    ], "sellers");
  };

  const actionsFor = (row) => {
    const btn = (action, Icon, title, cls) => (
      <button
        key={action}
        type="button"
        onClick={(e) => { e.stopPropagation(); setDialog({ vendor: row, action }); }}
        className={`p-2 rounded-lg ${cls}`}
        title={title}
        aria-label={`${title}: ${row.storeName || row.name}`}
      >
        <Icon />
      </button>
    );
    switch (row.status) {
      case "pending":
        return [btn("approve", FiCheckCircle, "Approve", "text-green-600 hover:bg-green-50"), btn("reject", FiXCircle, "Reject", "text-red-600 hover:bg-red-50")];
      case "approved":
        return [btn("suspend", FiSlash, "Suspend", "text-red-600 hover:bg-red-50")];
      case "suspended":
        return [btn("approve", FiRotateCcw, "Reinstate", "text-blue-600 hover:bg-blue-50")];
      case "rejected":
        return [btn("approve", FiCheckCircle, "Approve after all", "text-green-600 hover:bg-green-50")];
      default:
        return [];
    }
  };

  const columns = [
    {
      key: "storeName",
      label: "Seller",
      sortable: true,
      render: (value, row) => (
        <div className="flex items-center gap-3 min-w-[200px]">
          {row.storeLogo ? (
            <img src={row.storeLogo} alt="" className="w-10 h-10 object-cover rounded-lg bg-gray-100" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
          ) : (
            <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-gray-500 font-semibold">{String(value || row.name || "?").charAt(0).toUpperCase()}</div>
          )}
          <div className="min-w-0">
            <p className="font-medium text-gray-900 truncate">{value || row.name}</p>
            <p className="text-xs text-gray-500 truncate">{row.name} · {row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "statusLabel",
      label: "Status",
      sortable: true,
      render: (value, row) => (
        <div className="space-y-1">
          <Badge variant={STATUS[row.status]?.[1] || "default"}>{value}</Badge>
          <p className={`text-xs ${TAX[row.taxDetails?.status]?.[1] || "text-gray-500"}`}>{TAX[row.taxDetails?.status]?.[0]}</p>
          {row.suspensionReason && row.status !== "approved" && <p className="text-xs text-gray-500 max-w-[200px] truncate" title={row.suspensionReason}>{row.suspensionReason}</p>}
        </div>
      ),
    },
    {
      key: "commissionPercent",
      label: "Commission",
      sortable: true,
      render: (value) => <Link to="/admin/vendors/commission-rates" onClick={(e) => e.stopPropagation()} className="text-sm font-semibold text-gray-800 hover:text-primary-700">{value}%</Link>,
    },
    { key: "productCount", label: "Products", sortable: true, render: (v) => <span className="tabular-nums">{v}</span> },
    {
      key: "orderCount",
      label: "Orders",
      sortable: true,
      render: (v, row) => (
        <div className="text-sm tabular-nums">
          <p>{v}</p>
          {row.openOrders > 0 && <p className="text-xs text-amber-700">{row.openOrders} waiting</p>}
        </div>
      ),
    },
    {
      key: "sales",
      label: "Sales",
      sortable: true,
      render: (v) => <span className="text-sm tabular-nums">{formatPrice(v)}</span>,
    },
    {
      key: "actions",
      label: "",
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-1 justify-end">
          <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/admin/vendors/${row.id}`); }} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg" title="View details" aria-label={`View ${row.storeName || row.name}`}>
            <FiEye />
          </button>
          {actionsFor(row)}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 lg:hidden">Manage Sellers</h1>
        <p className="text-sm text-gray-600">
          {vendors.length} sellers{counts.pending ? ` · ${counts.pending} waiting for approval` : ""}. Sales and orders leave out cancelled orders.
        </p>
      </div>

      <div className="bg-white rounded-xl p-4 sm:p-6 border border-gray-200">
        <div className="flex flex-col sm:flex-row flex-wrap gap-3 mb-5">
          <div className="relative flex-1 min-w-[220px]">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search store, owner, email or phone"
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
            />
          </div>
          <AnimatedSelect
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            options={[
              { value: "all", label: `All statuses (${vendors.length})` },
              ...Object.entries(STATUS).map(([value, [label]]) => ({ value, label: `${label} (${counts[value] || 0})` })),
            ]}
            className="min-w-[170px]"
          />
          <button type="button" onClick={exportCsv} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold hover:bg-gray-50">
            <FiDownload /> Export CSV
          </button>
        </div>

        {rows.length ? (
          <DataTable data={rows} columns={columns} pagination itemsPerPage={15} onRowClick={(row) => navigate(`/admin/vendors/${row.id}`)} />
        ) : (
          <p className="text-center text-gray-500 py-12">{vendors.length ? "No sellers match." : "No sellers yet."}</p>
        )}
      </div>

      {dialog && (
        <VendorStatusDialog
          vendor={dialog.vendor}
          action={dialog.action}
          onClose={() => setDialog(null)}
          onDone={initialize}
        />
      )}
    </div>
  );
};

export default ManageVendors;
