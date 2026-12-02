import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  FiSearch,
  FiEye,
  FiCheck,
  FiX,
  FiRefreshCw,
  FiAlertCircle,
  FiTruck,
  FiPackage,
  FiClock,
  FiCheckCircle,
  FiXCircle,
} from "react-icons/fi";
import { motion, AnimatePresence } from "framer-motion";
import DataTable from "../../Admin/components/DataTable";
import ExportButton from "../../Admin/components/ExportButton";
import Badge from "../../../shared/components/Badge";
import AnimatedSelect from "../../Admin/components/AnimatedSelect";
import { formatPrice } from "../../../shared/utils/helpers";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import {
  getAllVendorReturnRequests,
  updateVendorReturnRequestStatus,
} from "../services/vendorService";
import toast from "react-hot-toast";

const PRESET_REJECTION_REASONS = [
  "Item returned with missing tags or altered packaging",
  "Product shows signs of customer damage or misuse",
  "Return window expired (past return policy window)",
  "Wrong or incomplete item returned",
  "Other (please specify below)",
];

const formatStatusLabel = (status) => {
  const labels = {
    pending: "Pending",
    approved: "Approved",
    pickup_assigned: "Pickup Assigned",
    picked_up: "Picked Up",
    processing: "Processing",
    completed: "Completed",
    rejected: "Rejected",
  };
  return labels[status] || status || "Unknown";
};

const getStatusVariant = (status) => {
  const statusMap = {
    pending: "warning",
    approved: "info",
    pickup_assigned: "info",
    picked_up: "info",
    processing: "info",
    completed: "success",
    rejected: "error",
  };
  return statusMap[status] || "warning";
};

const ReturnRequests = () => {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const [returnRequests, setReturnRequests] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");

  // Modal State for Approve / Reject / Refund
  const [modalConfig, setModalConfig] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [selectedPreset, setSelectedPreset] = useState(PRESET_REJECTION_REASONS[0]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const vendorId = vendor?.id;

  const fetchReturnRequests = async () => {
    if (!vendorId) return;
    setIsLoading(true);
    try {
      const res = await getAllVendorReturnRequests({ limit: 100 });
      const payload = res?.data ?? res;
      setReturnRequests(Array.isArray(payload?.returnRequests) ? payload.returnRequests : []);
    } catch {
      setReturnRequests([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReturnRequests();
  }, [vendorId]);

  // Defensive Filtered Return Requests
  const filteredRequests = useMemo(() => {
    let filtered = returnRequests;

    // Search filter with safe optional chaining
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      filtered = filtered.filter((request) => {
        const idMatch = (request.id || "").toLowerCase().includes(q);
        const orderMatch = (request.orderId || "").toLowerCase().includes(q);
        const nameMatch = (request.customer?.name || "").toLowerCase().includes(q);
        const emailMatch = (request.customer?.email || "").toLowerCase().includes(q);
        const reasonMatch = (request.reason || "").toLowerCase().includes(q);
        return idMatch || orderMatch || nameMatch || emailMatch || reasonMatch;
      });
    }

    // Status filter
    if (selectedStatus !== "all") {
      filtered = filtered.filter((request) => request.status === selectedStatus);
    }

    // Date filter
    if (dateFilter !== "all") {
      const now = new Date();
      const filterDate = new Date();

      switch (dateFilter) {
        case "today":
          filterDate.setHours(0, 0, 0, 0);
          filtered = filtered.filter(
            (request) => new Date(request.requestDate || request.createdAt) >= filterDate
          );
          break;
        case "week":
          filterDate.setDate(now.getDate() - 7);
          filtered = filtered.filter(
            (request) => new Date(request.requestDate || request.createdAt) >= filterDate
          );
          break;
        case "month":
          filterDate.setMonth(now.getMonth() - 1);
          filtered = filtered.filter(
            (request) => new Date(request.requestDate || request.createdAt) >= filterDate
          );
          break;
        default:
          break;
      }
    }

    return filtered;
  }, [returnRequests, searchQuery, selectedStatus, dateFilter]);

  // Handle status update via modern modal
  const handleConfirmAction = async () => {
    if (!modalConfig) return;
    const { requestId, action, targetStatus } = modalConfig;

    const statusData = { status: targetStatus };
    if (targetStatus === "approved" && action === "approve") {
      statusData.refundStatus = "pending";
    } else if (targetStatus === "completed" && action === "process-refund") {
      statusData.refundStatus = "processed";
    }

    if (targetStatus === "rejected") {
      const finalReason = selectedPreset.startsWith("Other")
        ? rejectionReason.trim()
        : rejectionReason.trim()
        ? `${selectedPreset}: ${rejectionReason.trim()}`
        : selectedPreset;

      if (!finalReason) {
        toast.error("Please provide a reason for rejecting this return");
        return;
      }
      statusData.rejectionReason = finalReason;
    }

    setIsSubmitting(true);
    try {
      const res = await updateVendorReturnRequestStatus(requestId, statusData);
      const updatedRequest = res?.data ?? res;
      setReturnRequests((prev) =>
        prev.map((request) => (request.id === requestId ? updatedRequest : request))
      );

      const statusMessages = {
        approve: "Return request approved successfully",
        reject: "Return request rejected",
        "process-refund": "Refund processed successfully",
      };
      toast.success(statusMessages[action] || "Status updated successfully");
      setModalConfig(null);
      setRejectionReason("");
    } catch {
      // Error handled by api interceptor
    } finally {
      setIsSubmitting(false);
    }
  };

  // Status counts for stats
  const statusCounts = useMemo(() => {
    return {
      all: returnRequests.length,
      pending: returnRequests.filter((r) => r.status === "pending").length,
      approved: returnRequests.filter((r) =>
        ["approved", "pickup_assigned", "picked_up", "processing"].includes(r.status)
      ).length,
      completed: returnRequests.filter((r) => r.status === "completed").length,
      rejected: returnRequests.filter((r) => r.status === "rejected").length,
    };
  }, [returnRequests]);

  // Table columns
  const columns = [
    {
      key: "id",
      label: "Return ID",
      sortable: true,
      render: (value) => (
        <span className="font-mono text-xs font-bold text-slate-800">
          {value ? String(value).slice(-8).toUpperCase() : "—"}
        </span>
      ),
    },
    {
      key: "orderId",
      label: "Order ID",
      sortable: true,
      render: (value) => (
        <button
          type="button"
          className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
          onClick={() => navigate(`/vendor/orders/${value}`)}
        >
          {value || "—"}
        </button>
      ),
    },
    {
      key: "customer",
      label: "Customer",
      sortable: false,
      render: (_, row) => (
        <div>
          <p className="font-semibold text-xs text-slate-800">
            {row.customer?.name || "Guest Customer"}
          </p>
          <p className="text-[11px] text-slate-400">{row.customer?.email || "N/A"}</p>
        </div>
      ),
    },
    {
      key: "requestDate",
      label: "Date",
      sortable: true,
      render: (value, row) => {
        const dateVal = value || row.createdAt;
        return (
          <span className="text-xs text-slate-600">
            {dateVal ? new Date(dateVal).toLocaleDateString() : "—"}
          </span>
        );
      },
    },
    {
      key: "items",
      label: "Items",
      sortable: false,
      render: (value) => {
        const count = Array.isArray(value) ? value.length : 0;
        return (
          <span className="text-xs font-medium text-slate-700">
            {count} item{count !== 1 ? "s" : ""}
          </span>
        );
      },
    },
    {
      key: "reason",
      label: "Return Reason",
      sortable: false,
      render: (value) => (
        <span className="text-xs text-slate-700 line-clamp-1 max-w-[180px]">
          {value || "No reason specified"}
        </span>
      ),
    },
    {
      key: "refundAmount",
      label: "Refund Amount",
      sortable: true,
      render: (value) => (
        <span className="font-bold text-xs text-slate-900">
          {formatPrice(value || 0)}
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      sortable: true,
      render: (value) => (
        <Badge variant={getStatusVariant(value)}>
          {formatStatusLabel(value)}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => navigate(`/vendor/return-requests/${row.id}`)}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            title="View Return Details"
          >
            <FiEye className="w-4 h-4" />
          </button>
          {row.status === "pending" && (
            <>
              <button
                onClick={() =>
                  setModalConfig({
                    type: "approve",
                    requestId: row.id,
                    targetStatus: "approved",
                    action: "approve",
                    orderId: row.orderId,
                    amount: row.refundAmount,
                  })
                }
                className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                title="Approve Return"
              >
                <FiCheck className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setSelectedPreset(PRESET_REJECTION_REASONS[0]);
                  setRejectionReason("");
                  setModalConfig({
                    type: "reject",
                    requestId: row.id,
                    targetStatus: "rejected",
                    action: "reject",
                    orderId: row.orderId,
                    amount: row.refundAmount,
                  });
                }}
                className="p-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                title="Reject Return"
              >
                <FiX className="w-4 h-4" />
              </button>
            </>
          )}
          {["approved", "picked_up", "processing"].includes(row.status) && row.refundStatus === "pending" && (
            <button
              onClick={() =>
                setModalConfig({
                  type: "refund",
                  requestId: row.id,
                  targetStatus: "completed",
                  action: "process-refund",
                  orderId: row.orderId,
                  amount: row.refundAmount,
                })
              }
              className="p-1.5 text-teal-600 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition-colors"
              title="Process Refund"
            >
              <FiRefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  if (!vendorId) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-500">Please log in to view return requests</p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Return Requests</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Review customer return claims, approve merchandise returns, and manage refunds.
        </p>
      </div>

      {/* Modern Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center flex-shrink-0">
            <FiPackage className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total</p>
            <p className="text-xl font-bold text-slate-900">{statusCounts.all}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
            <FiClock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider">Pending</p>
            <p className="text-xl font-bold text-amber-700">{statusCounts.pending}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
            <FiTruck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-blue-700 uppercase tracking-wider">In Progress</p>
            <p className="text-xl font-bold text-blue-700">{statusCounts.approved}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
            <FiCheckCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">Completed</p>
            <p className="text-xl font-bold text-emerald-700">{statusCounts.completed}</p>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
          <div className="relative flex-1 w-full sm:min-w-[200px]">
            <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Return ID, Order ID, customer, reason..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10"
            />
          </div>

          <AnimatedSelect
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            options={[
              { value: "all", label: "All Statuses" },
              { value: "pending", label: "Pending" },
              { value: "approved", label: "Approved" },
              { value: "pickup_assigned", label: "Pickup Assigned" },
              { value: "picked_up", label: "Picked Up" },
              { value: "processing", label: "Processing" },
              { value: "completed", label: "Completed" },
              { value: "rejected", label: "Rejected" },
            ]}
            className="w-full sm:w-auto min-w-[150px]"
          />

          <AnimatedSelect
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            options={[
              { value: "all", label: "All Time" },
              { value: "today", label: "Today" },
              { value: "week", label: "Last 7 Days" },
              { value: "month", label: "Last 30 Days" },
            ]}
            className="w-full sm:w-auto min-w-[130px]"
          />

          <div className="sm:ml-auto">
            <ExportButton
              data={filteredRequests}
              headers={[
                { label: "Return ID", accessor: (row) => row.id || "" },
                { label: "Order ID", accessor: (row) => row.orderId || "" },
                { label: "Customer", accessor: (row) => row.customer?.name || "N/A" },
                { label: "Email", accessor: (row) => row.customer?.email || "N/A" },
                {
                  label: "Date",
                  accessor: (row) =>
                    row.requestDate
                      ? new Date(row.requestDate).toLocaleDateString()
                      : "—",
                },
                { label: "Items Count", accessor: (row) => row.items?.length || 0 },
                { label: "Reason", accessor: (row) => row.reason || "" },
                {
                  label: "Refund Amount",
                  accessor: (row) => formatPrice(row.refundAmount || 0),
                },
                { label: "Status", accessor: (row) => formatStatusLabel(row.status) },
              ]}
              filename="vendor-return-requests"
            />
          </div>
        </div>
      </div>

      {/* Return Requests Table */}
      {isLoading ? (
        <div className="bg-white rounded-2xl p-12 border border-slate-200/80 shadow-sm text-center">
          <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs font-semibold text-slate-500">Loading return requests...</p>
        </div>
      ) : filteredRequests.length > 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <DataTable
            data={filteredRequests}
            columns={columns}
            pagination={true}
            itemsPerPage={10}
            onRowClick={(row) => navigate(`/vendor/return-requests/${row.id}`)}
          />
        </div>
      ) : (
        <div className="bg-white rounded-2xl p-12 border border-slate-200/80 shadow-sm text-center">
          <div className="w-12 h-12 bg-slate-50 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3">
            <FiRefreshCw className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">No Return Requests Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
            {searchQuery || selectedStatus !== "all" || dateFilter !== "all"
              ? "No returns matched your active search or filters. Try adjusting your parameters."
              : "When customers request returns for items sold by your store, they will appear here for review."}
          </p>
        </div>
      )}

      {/* Modern Confirmation / Rejection Modal */}
      <AnimatePresence>
        {modalConfig && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6"
            >
              {modalConfig.type === "approve" && (
                <div>
                  <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                    <FiCheck className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">Approve Return Request</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Approving this request authorizes the merchandise return. A return pickup will be scheduled and the customer will be notified.
                  </p>
                  <div className="mt-4 p-3 bg-slate-50 rounded-xl text-xs text-slate-600 space-y-1">
                    <p>Order Reference: <strong className="text-slate-900">{modalConfig.orderId}</strong></p>
                    <p>Refund Amount: <strong className="text-slate-900">{formatPrice(modalConfig.amount || 0)}</strong></p>
                  </div>
                </div>
              )}

              {modalConfig.type === "reject" && (
                <div>
                  <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
                    <FiX className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">Reject Return Request</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Please specify why this return request is being rejected. This reason will be shared with the customer.
                  </p>

                  <div className="mt-4 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Select Reason
                      </label>
                      <select
                        value={selectedPreset}
                        onChange={(e) => setSelectedPreset(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-rose-500"
                      >
                        {PRESET_REJECTION_REASONS.map((r, i) => (
                          <option key={i} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Additional Details / Explanation
                      </label>
                      <textarea
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="Provide specific notes regarding why the item cannot be accepted..."
                        rows={3}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-rose-500 resize-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {modalConfig.type === "refund" && (
                <div>
                  <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center mb-4">
                    <FiRefreshCw className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">Process Customer Refund</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Confirm that the returned item has been received and inspected. Processing this refund will credit the customer's payment source and finalize the return.
                  </p>
                  <div className="mt-4 p-3 bg-slate-50 rounded-xl text-xs text-slate-600 space-y-1">
                    <p>Order Reference: <strong className="text-slate-900">{modalConfig.orderId}</strong></p>
                    <p>Refund Total: <strong className="text-emerald-600 font-bold">{formatPrice(modalConfig.amount || 0)}</strong></p>
                  </div>
                </div>
              )}

              <div className="mt-6 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalConfig(null)}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAction}
                  disabled={isSubmitting}
                  className={`px-4 py-2 text-xs font-bold text-white rounded-xl shadow-sm transition-colors disabled:opacity-60 ${
                    modalConfig.type === "reject"
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  {isSubmitting
                    ? "Updating..."
                    : modalConfig.type === "reject"
                    ? "Confirm Rejection"
                    : modalConfig.type === "refund"
                    ? "Authorize Refund"
                    : "Confirm Approval"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default ReturnRequests;
