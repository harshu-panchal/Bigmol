import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FiRefreshCw, FiInfo } from "react-icons/fi";
import { motion, AnimatePresence } from "framer-motion";
import DataTable from "../../components/DataTable";
import Pagination from "../../components/Pagination";
import AnimatedSelect from "../../components/AnimatedSelect";
import { assignDeliveryBoy, getAllDeliveryBoys, getAllOrders } from "../../services/adminService";
import { formatCurrency } from "../../utils/adminHelpers";

const STATUS_PILL = {
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  processing: "bg-blue-50 text-blue-700 border-blue-200",
  shipped: "bg-purple-50 text-purple-700 border-purple-200",
};
const ACCEPTANCE = {
  pending: ["Waiting for rider", "text-amber-700"],
  accepted: ["Accepted", "text-green-700"],
  rejected: ["Declined, reassign", "text-red-600"],
};

const Pill = ({ className, children }) => (
  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold capitalize whitespace-nowrap ${className}`}>
    {children}
  </span>
);

const AssignDelivery = () => {
  const [orders, setOrders] = useState([]);
  const [deliveryBoys, setDeliveryBoys] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAssigning, setIsAssigning] = useState(false);
  const [view, setView] = useState("unassigned");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [selectedDeliveryBoyId, setSelectedDeliveryBoyId] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1 });
  const itemsPerPage = 20;

  const fetchAllActiveDeliveryBoys = async () => {
    const params = { limit: 100, status: "active", applicationStatus: "approved", scope: "platform" };
    const first = await getAllDeliveryBoys({ ...params, page: 1 });
    const firstRows = first?.data?.deliveryBoys || [];
    const totalPages = Number(first?.data?.pagination?.pages || 1);
    if (totalPages <= 1) return firstRows;
    const rest = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, i) => getAllDeliveryBoys({ ...params, page: i + 2 }))
    );
    return firstRows.concat(rest.flatMap((res) => res?.data?.deliveryBoys || []));
  };

  const fetchData = async () => {
    setIsLoading(true);
    try {
      // The server returns only orders a platform rider can take: paid or COD,
      // not booked with a courier, and not handled by the seller's own rider.
      const orderParams = { page: currentPage, limit: itemsPerPage, assignableOnly: true };
      if (statusFilter !== "all") orderParams.status = statusFilter;
      if (view === "unassigned") orderParams.onlyUnassigned = true;
      else orderParams.onlyAssigned = true;

      const [ordersRes, boyRows] = await Promise.all([
        getAllOrders(orderParams),
        fetchAllActiveDeliveryBoys(),
      ]);

      setOrders(ordersRes?.data?.orders || []);
      setPagination({
        total: Number(ordersRes?.data?.total || 0),
        page: Number(ordersRes?.data?.page || 1),
        pages: Number(ordersRes?.data?.pages || 1),
      });
      setDeliveryBoys(boyRows);
    } catch {
      setOrders([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, statusFilter, view]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, view]);

  const onlineRiders = useMemo(
    () => deliveryBoys
      .filter((b) => (b.onlineStatus || "offline") !== "offline")
      .sort((a, b) => (a.onlineStatus === "busy") - (b.onlineStatus === "busy") || (a.stats?.pendingDeliveries || 0) - (b.stats?.pendingDeliveries || 0)),
    [deliveryBoys],
  );
  const offlineCount = deliveryBoys.length - onlineRiders.length;

  const closeAssign = () => {
    if (isAssigning) return;
    setSelectedOrder(null);
    setSelectedDeliveryBoyId("");
  };

  const handleOpenAssign = (order) => {
    setSelectedOrder(order);
    const current = String(order?.deliveryBoyId?._id || order?.deliveryBoyId || "");
    // Pre-select the current rider only if they can still take it.
    setSelectedDeliveryBoyId(deliveryBoys.some((b) => String(b.id || b._id) === current && (b.onlineStatus || "offline") !== "offline") ? current : "");
  };

  const handleAssign = async () => {
    if (!selectedOrder || !selectedDeliveryBoyId) return;
    setIsAssigning(true);
    try {
      await assignDeliveryBoy(selectedOrder.orderId || selectedOrder._id, selectedDeliveryBoyId);
      setSelectedOrder(null);
      setSelectedDeliveryBoyId("");
      await fetchData();
    } catch {
      // the API layer shows the error
    } finally {
      setIsAssigning(false);
    }
  };

  const columns = [
    {
      key: "orderId",
      label: "Order",
      sortable: true,
      render: (value, row) => (
        <div className="min-w-0">
          <p className="font-semibold text-gray-800 flex items-center gap-2">
            {value || row._id}
            {(row?.shippingMethod === "same_day" || (row?.vendorItems || []).some((g) => g?.shippingMethod === "same_day")) && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">Same-day</span>
            )}
          </p>
          <p className="text-xs text-gray-500 truncate">
            {[row?.shippingAddress?.name, row?.shippingAddress?.city].filter(Boolean).join(" · ") || "N/A"}
          </p>
        </div>
      ),
    },
    {
      key: "vendorItems",
      label: "Seller",
      sortable: false,
      render: (value) => {
        const names = [...new Set((value || []).map((g) => g?.vendorName).filter(Boolean))];
        return <span className="text-sm text-gray-700">{names.join(", ") || "—"}</span>;
      },
    },
    {
      key: "status",
      label: "Status",
      sortable: true,
      render: (value) => {
        const s = String(value || "pending").toLowerCase();
        return <Pill className={STATUS_PILL[s] || "bg-gray-50 text-gray-700 border-gray-200"}>{s}</Pill>;
      },
    },
    {
      key: "total",
      label: "Amount",
      sortable: true,
      render: (value, row) => (
        <div>
          <p className="font-semibold text-gray-800 tabular-nums">{formatCurrency(value || 0)}</p>
          <p className="text-xs text-gray-500">{String(row?.paymentMethod || "").toLowerCase() === "cod" ? "Collect cash" : "Paid online"}</p>
        </div>
      ),
    },
    {
      key: "deliveryBoyId",
      label: "Rider",
      sortable: false,
      render: (value, row) => {
        if (!value) return <span className="text-sm text-gray-400">Not assigned</span>;
        const [label, tone] = ACCEPTANCE[row?.riderAcceptance?.status] || ACCEPTANCE.pending;
        return (
          <div>
            <p className="font-medium text-gray-800">{value?.name || "Rider"}</p>
            <p className={`text-xs ${tone}`}>{label}</p>
          </div>
        );
      },
    },
    {
      key: "actions",
      label: "",
      sortable: false,
      render: (_, row) => (
        <button
          type="button"
          onClick={() => handleOpenAssign(row)}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${row.deliveryBoyId
            ? "bg-gray-100 text-gray-700 hover:bg-gray-200"
            : "bg-primary-600 text-white hover:bg-primary-700"
            }`}>
          {row.deliveryBoyId ? "Reassign" : "Assign rider"}
        </button>
      ),
    },
  ];

  const noRiders = !isLoading && deliveryBoys.length === 0;

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="lg:hidden">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">Assign Delivery</h1>
        <p className="text-sm sm:text-base text-gray-600">Send orders out with the platform&apos;s own riders</p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <FiInfo className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <p>
          Use this for orders the platform delivers itself, like same-day or local orders. Orders booked with a
          courier, orders handled by the seller&apos;s own rider, and online orders that aren&apos;t paid yet are left out.
          The rider gets the order in their app and can accept or decline it. Assigning a rider to a pending order
          confirms it.
        </p>
      </div>

      {noRiders && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          There are no approved platform riders yet, so orders can&apos;t be assigned.{" "}
          <Link to="/admin/delivery/delivery-boys" className="font-semibold underline">Add riders in Delivery Boys</Link>.
        </div>
      )}

      <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-200">
        <div className="mb-5 pb-5 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="inline-flex p-1 rounded-lg bg-gray-100 self-start" role="tablist">
            {[
              ["unassigned", "Needs a rider"],
              ["assigned", "Already assigned"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={view === key}
                onClick={() => setView(key)}
                className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors ${view === key ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}>
                {label}
              </button>
            ))}
          </div>
          <AnimatedSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: "all", label: "All statuses" },
              { value: "pending", label: "Pending" },
              { value: "processing", label: "Processing" },
              { value: "shipped", label: "Shipped" },
            ]}
            className="w-full sm:w-44"
          />
          <p className="text-xs text-gray-500 sm:ml-auto">
            {onlineRiders.length} of {deliveryBoys.length} rider{deliveryBoys.length === 1 ? "" : "s"} online
          </p>
          <button
            type="button"
            onClick={fetchData}
            disabled={isLoading}
            className="px-3 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60">
            <FiRefreshCw className={isLoading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />)}
          </div>
        ) : orders.length === 0 ? (
          <p className="text-center text-gray-500 py-12">
            {view === "unassigned" ? "No orders are waiting for a rider." : "No orders have a platform rider right now."}
          </p>
        ) : (
          <>
            <DataTable data={orders} columns={columns} pagination={false} />
            {pagination.pages > 1 && (
              <Pagination
                currentPage={pagination.page || currentPage}
                totalPages={pagination.pages}
                totalItems={pagination.total}
                itemsPerPage={itemsPerPage}
                onPageChange={setCurrentPage}
                className="mt-6"
              />
            )}
          </>
        )}
      </div>

      <AnimatePresence>
        {selectedOrder && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-[10000]"
              onClick={closeAssign}
            />
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[10000] flex items-center justify-center p-4 pointer-events-none">
              <motion.div
                initial={{ y: 20, opacity: 0, scale: 0.98 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 20, opacity: 0, scale: 0.98 }}
                role="dialog"
                aria-modal="true"
                className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 pointer-events-auto">
                <h3 className="text-lg font-bold text-gray-800 mb-1">
                  {selectedOrder?.deliveryBoyId ? "Reassign rider" : "Assign rider"}
                </h3>
                <p className="text-sm text-gray-600 mb-4">
                  Order <span className="font-semibold text-gray-800">{selectedOrder?.orderId || selectedOrder?._id}</span>
                  {selectedOrder?.shippingAddress?.city ? ` to ${selectedOrder.shippingAddress.city}` : ""}.
                  {String(selectedOrder?.status) === "pending" && " This also confirms the order for the seller."}
                </p>
                <AnimatedSelect
                  name="deliveryBoyId"
                  value={selectedDeliveryBoyId}
                  onChange={(e) => setSelectedDeliveryBoyId(e.target.value)}
                  options={[
                    { value: "", label: onlineRiders.length ? "Select a rider" : "No rider is online" },
                    // Only riders who are online can take an order; free riders first.
                    ...onlineRiders.map((boy) => ({
                      value: String(boy.id || boy._id),
                      label: `${boy.name}${boy.onlineStatus === "busy" ? " · busy" : ""} · ${boy.stats?.pendingDeliveries || 0} open · ${boy.phone || "no phone"}`,
                    })),
                  ]}
                />
                {offlineCount > 0 && (
                  <p className="mt-2 text-xs text-gray-500">
                    {offlineCount} rider{offlineCount === 1 ? " is" : "s are"} offline and not listed.
                  </p>
                )}
                <div className="mt-5 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeAssign}
                    disabled={isAssigning}
                    className="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 font-semibold text-sm disabled:opacity-60">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleAssign}
                    disabled={isAssigning || !selectedDeliveryBoyId}
                    className="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white font-semibold text-sm disabled:opacity-60 disabled:cursor-not-allowed">
                    {isAssigning ? "Assigning…" : "Assign"}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default AssignDelivery;
