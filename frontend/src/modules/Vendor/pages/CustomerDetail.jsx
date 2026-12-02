import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { FiArrowLeft, FiMail, FiPhone, FiMapPin, FiShoppingBag, FiDollarSign, FiClock, FiTrendingUp } from "react-icons/fi";
import { motion } from "framer-motion";
import Badge from "../../../shared/components/Badge";
import DataTable from "../../Admin/components/DataTable";
import { formatPrice } from "../../../shared/utils/helpers";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import { getVendorCustomerById } from "../services/vendorService";

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const STATUS = {
  delivered: ["delivered", "Delivered"],
  shipped: ["shipped", "Shipped"],
  processing: ["pending", "Packing"],
  pending: ["pending", "New"],
  cancelled: ["cancelled", "Cancelled"],
  returned: ["cancelled", "Returned"],
  awaiting_payment: ["pending", "Awaiting payment"],
};
const PAY = { cod: "Cash on delivery", online: "Online", emi: "EMI" };

const CustomerDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [customer, setCustomer] = useState(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!vendorId) return;
    let alive = true;
    setIsLoading(true);
    getVendorCustomerById(id, { page, limit: 10 })
      .then((res) => alive && setCustomer(res?.data ?? res))
      .catch(() => alive && setNotFound(true))
      .finally(() => alive && setIsLoading(false));
    return () => {
      alive = false;
    };
  }, [id, vendorId, page]);

  if (notFound) {
    return (
      <div className="text-center py-16">
        <p className="text-gray-700 font-medium">Customer not found</p>
        <button onClick={() => navigate("/vendor/customers")} className="mt-3 text-primary-600 font-semibold text-sm">Back to customers</button>
      </div>
    );
  }
  if (isLoading && !customer) return <div className="text-center py-16 text-gray-600">Loading customer details...</div>;
  if (!customer) return null;

  const pagination = customer.pagination || { total: 0, page: 1, limit: 10, pages: 1 };
  const stats = [
    { icon: FiShoppingBag, label: "Orders", value: customer.orders, note: customer.cancelledOrders ? `+${customer.cancelledOrders} cancelled / unpaid` : "" },
    { icon: FiDollarSign, label: "Spent with you", value: formatPrice(customer.totalSpent) },
    { icon: FiTrendingUp, label: "Average order", value: formatPrice(customer.averageOrderValue) },
    { icon: FiClock, label: "Last order", value: fmtDate(customer.lastOrderDate), note: customer.firstOrderDate ? `Customer since ${fmtDate(customer.firstOrderDate)}` : "" },
  ];

  const columns = [
    { key: "orderId", label: "Order", render: (v) => <span className="font-semibold text-gray-800">{v}</span> },
    { key: "date", label: "Date", render: (v) => <span className="text-sm text-gray-600">{fmtDate(v)}</span> },
    {
      key: "items",
      label: "Items",
      render: (items, row) => (
        <span className="text-sm text-gray-600" title={(items || []).map((i) => `${i.quantity} × ${i.name}`).join("\n")}>
          {(items || [])[0]?.name || "—"}
          {row.itemCount > 1 ? ` + ${row.itemCount - 1} more` : ""}
        </span>
      ),
    },
    { key: "amount", label: "Amount", render: (v, row) => <span className={`font-semibold ${row.counted ? "text-gray-800" : "text-gray-400 line-through"}`}>{formatPrice(v)}</span> },
    { key: "paymentMethod", label: "Payment", render: (v) => <span className="text-sm text-gray-600">{PAY[v] || v || "—"}</span> },
    {
      key: "status",
      label: "Status",
      render: (v) => {
        const [variant, text] = STATUS[v] || ["pending", v || "Pending"];
        return <Badge variant={variant}>{text}</Badge>;
      },
    },
    {
      key: "actions",
      label: "",
      render: (_, row) => (
        <button onClick={() => navigate(`/vendor/orders/${row.orderId}`)} className="text-primary-600 hover:text-primary-700 font-medium text-sm">
          Open order
        </button>
      ),
    },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate("/vendor/customers")} className="p-2 hover:bg-gray-100 rounded-lg" aria-label="Back to customers">
          <FiArrowLeft className="text-xl text-gray-600" />
        </button>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">
            {customer.name}
            {customer.isGuest && <span className="ml-2 align-middle text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-600 font-medium">Guest</span>}
          </h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
            {customer.city && <span className="flex items-center gap-1"><FiMapPin className="text-gray-400" />{customer.city}</span>}
            {customer.phone && <span className="flex items-center gap-1"><FiPhone className="text-gray-400" />{customer.phone}</span>}
            {customer.email && <span className="flex items-center gap-1"><FiMail className="text-gray-400" />{customer.email}</span>}
          </div>
          <p className="mt-1 text-xs text-gray-500">Full phone and address are on each order, for delivery. Use order chat to contact the customer.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
            <div className="flex items-center gap-2 text-sm text-gray-600"><s.icon className="text-primary-600" />{s.label}</div>
            <p className="mt-1 text-xl font-bold text-gray-800">{s.value}</p>
            {s.note && <p className="text-xs text-gray-500 mt-0.5">{s.note}</p>}
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-200">
        <h2 className="text-lg font-bold text-gray-800 mb-4">Orders with you</h2>
        {customer.orderHistory?.length ? (
          <div className="space-y-4">
            <DataTable data={customer.orderHistory} columns={columns} pagination={false} />
            {pagination.pages > 1 && (
              <div className="flex items-center justify-between text-sm text-gray-600">
                <p>{pagination.total} orders</p>
                <div className="flex items-center gap-2">
                  <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-50">Previous</button>
                  <span>Page {page} / {pagination.pages}</span>
                  <button type="button" disabled={page >= pagination.pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-50">Next</button>
                </div>
              </div>
            )}
            <p className="text-xs text-gray-500">Amounts are your part of each order: your items, delivery, COD fee and GST. Crossed-out orders are cancelled or unpaid and not counted.</p>
          </div>
        ) : (
          <p className="text-center py-8 text-gray-500">No orders found</p>
        )}
      </div>
    </motion.div>
  );
};

export default CustomerDetail;
