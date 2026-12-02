import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { FiUsers, FiSearch, FiEye, FiMail, FiPhone, FiMapPin } from "react-icons/fi";
import { motion } from "framer-motion";
import DataTable from "../../Admin/components/DataTable";
import ExportButton from "../../Admin/components/ExportButton";
import { formatPrice } from "../../../shared/utils/helpers";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import { getVendorCustomers } from "../services/vendorService";

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const EMPTY_SUMMARY = { totalCustomers: 0, totalOrders: 0, totalRevenue: 0, averageOrderValue: 0, averagePerCustomer: 0, repeatCustomers: 0 };

const Customers = () => {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [customers, setCustomers] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState("all"); // all | repeat | new

  // One request for the whole list; search, sorting, paging and export then work on all of it.
  useEffect(() => {
    if (!vendorId) return;
    let alive = true;
    setIsLoading(true);
    getVendorCustomers({ limit: 2000, sort: "recent" })
      .then((res) => {
        if (!alive) return;
        const data = res?.data ?? res;
        setCustomers(Array.isArray(data?.customers) ? data.customers : []);
        setSummary({ ...EMPTY_SUMMARY, ...(data?.summary || {}) });
      })
      .catch(() => alive && setCustomers([]))
      .finally(() => alive && setIsLoading(false));
    return () => {
      alive = false;
    };
  }, [vendorId]);

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return customers.filter((c) => {
      if (filter === "repeat" && c.orders < 2) return false;
      if (filter === "new" && !(c.firstOrderDate && new Date(c.firstOrderDate).getTime() >= thirtyDaysAgo)) return false;
      return !q || [c.name, c.city].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [customers, searchQuery, filter]);

  const columns = [
    {
      key: "name",
      label: "Customer",
      sortable: true,
      render: (value, row) => (
        <div>
          <p className="font-semibold text-gray-800">
            {value}
            {row.isGuest && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 font-medium">Guest</span>}
          </p>
          {row.city && <p className="text-xs text-gray-500 flex items-center gap-1"><FiMapPin className="text-xs" />{row.city}</p>}
          {row.phone && <p className="text-xs text-gray-400 flex items-center gap-1"><FiPhone className="text-xs" />{row.phone}</p>}
          {row.email && <p className="text-xs text-gray-400 flex items-center gap-1"><FiMail className="text-xs" />{row.email}</p>}
        </div>
      ),
    },
    {
      key: "orders",
      label: "Orders",
      sortable: true,
      render: (value) => (
        <span className="font-semibold">
          {value}
          {value > 1 && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-green-50 text-green-700 font-medium">Repeat</span>}
        </span>
      ),
    },
    { key: "totalSpent", label: "Spent with you", sortable: true, render: (v) => <span className="font-bold text-gray-800">{formatPrice(v)}</span> },
    { key: "lastOrderDate", label: "Last order", sortable: true, render: (v) => <span className="text-sm text-gray-600">{fmtDate(v)}</span> },
    { key: "firstOrderDate", label: "Customer since", sortable: true, render: (v) => <span className="text-sm text-gray-600">{fmtDate(v)}</span> },
    {
      key: "actions",
      label: "",
      render: (_, row) => (
        <button onClick={() => navigate(`/vendor/customers/${row.id}`)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" title="View orders">
          <FiEye />
        </button>
      ),
    },
  ];

  if (!vendorId) return <div className="text-center py-12 text-gray-500">Please log in to view customers</div>;

  const cards = [
    ["Customers", summary.totalCustomers],
    ["Repeat customers", `${summary.repeatCustomers}${summary.totalCustomers ? ` (${Math.round((summary.repeatCustomers / summary.totalCustomers) * 100)}%)` : ""}`],
    ["Revenue from them", formatPrice(summary.totalRevenue)],
    ["Average order value", formatPrice(summary.averageOrderValue)],
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-1 flex items-center gap-2">
          <FiUsers className="text-primary-600" /> Customers
        </h1>
        <p className="text-sm text-gray-600">
          People who bought from you. Cancelled and unpaid online orders are not counted. Contact details are partly hidden to protect shoppers; each order still shows the full delivery address and phone.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map(([label, value]) => (
          <div key={label} className="bg-white rounded-xl p-4 sm:p-5 shadow-sm border border-gray-200">
            <p className="text-sm text-gray-600 mb-1">{label}</p>
            <p className="text-xl sm:text-2xl font-bold text-gray-800">{value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name or city"
            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
          />
        </div>
        <div className="flex gap-2">
          {[["all", "All"], ["repeat", "Repeat"], ["new", "New (30 days)"]].map(([key, text]) => (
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
        <ExportButton
          data={visible}
          headers={[
            { label: "Name", accessor: (r) => r.name },
            { label: "City", accessor: (r) => r.city },
            { label: "Orders", accessor: (r) => r.orders },
            { label: "Spent with you", accessor: (r) => r.totalSpent },
            { label: "Last order", accessor: (r) => fmtDate(r.lastOrderDate) },
            { label: "Customer since", accessor: (r) => fmtDate(r.firstOrderDate) },
          ]}
          filename="customers"
        />
      </div>

      {isLoading ? (
        <div className="bg-white rounded-xl p-12 shadow-sm border border-gray-200 text-center text-gray-500">Loading customers...</div>
      ) : visible.length > 0 ? (
        <DataTable data={visible} columns={columns} pagination itemsPerPage={10} />
      ) : (
        <div className="bg-white rounded-xl p-12 shadow-sm border border-gray-200 text-center text-gray-500">
          {customers.length ? "No customers match this search or filter." : "No customers yet. They appear here after their first order with you."}
        </div>
      )}
    </motion.div>
  );
};

export default Customers;
