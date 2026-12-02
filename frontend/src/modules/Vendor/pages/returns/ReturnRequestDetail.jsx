import { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import {
  FiArrowLeft,
  FiCheck,
  FiX,
  FiPhone,
  FiMail,
  FiPackage,
  FiCalendar,
  FiRefreshCw,
  FiShoppingBag,
  FiDollarSign,
  FiAlertCircle,
  FiImage,
  FiTruck,
  FiUser,
  FiCheckCircle,
} from "react-icons/fi";
import { motion, AnimatePresence } from "framer-motion";
import Badge from "../../../../shared/components/Badge";
import ShipmentTracking from "../../../../shared/components/ShipmentTracking";
import AnimatedSelect from "../../../Admin/components/AnimatedSelect";
import { formatPrice, getPlaceholderImage } from "../../../../shared/utils/helpers";
import { useVendorAuthStore } from "../../store/vendorAuthStore";
import {
  getVendorReturnRequestById,
  updateVendorReturnRequestStatus,
  getVendorDeliveryBoys,
  getVendorDeliverySettings,
  assignVendorReturnDelivery,
  shipVendorReturnRequest,
  refreshVendorReturnTracking,
} from "../../services/vendorService";
import toast from "react-hot-toast";

const DEFAULT_RETURN_PKG = { weight: "0.5", length: "20", breadth: "15", height: "10" };
const ACTIVE_SHIPMENT_STATUSES = ["booked", "in_transit", "out_for_delivery"];

const PRESET_REJECTION_REASONS = [
  "Item returned with missing tags or altered packaging",
  "Product shows signs of customer damage or misuse",
  "Return window expired (past return policy window)",
  "Wrong or incomplete item returned",
  "Other (please specify below)",
];

const formatStatusLabel = (status) => {
  const labels = {
    pending: "Pending Approval",
    approved: "Approved",
    pickup_assigned: "Pickup Assigned",
    picked_up: "Picked Up by Courier",
    processing: "Processing / Inspected",
    completed: "Completed & Refunded",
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

const ReturnRequestDetail = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const { vendor } = useVendorAuthStore();
  const [returnRequest, setReturnRequest] = useState(null);

  // Rejection & action modal state
  const [modalConfig, setModalConfig] = useState(null);
  const [selectedPreset, setSelectedPreset] = useState(PRESET_REJECTION_REASONS[0]);
  const [rejectionReason, setRejectionReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Active full-screen photo preview
  const [previewImage, setPreviewImage] = useState(null);
  const [deliveryBoys, setDeliveryBoys] = useState([]);
  const [assigningRider, setAssigningRider] = useState(false);
  const [sellerDeliveryMode, setSellerDeliveryMode] = useState(vendor?.deliveryMode === "manual" ? "manual" : "shiprocket");
  const [pickupMethod, setPickupMethod] = useState(vendor?.deliveryMode === "manual" ? "manual" : "shiprocket");
  const [returnPkg, setReturnPkg] = useState(DEFAULT_RETURN_PKG);
  const [bookingReturn, setBookingReturn] = useState(false);
  const [syncingTracking, setSyncingTracking] = useState(false);
  const [approveArrangeNow, setApproveArrangeNow] = useState(true);
  const [selectedApproveRiderId, setSelectedApproveRiderId] = useState("");
  const [selectedCardRiderId, setSelectedCardRiderId] = useState("");

  const vendorId = vendor?.id;

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/vendor/return-requests");
    }
  };

  useEffect(() => {
    if (!vendorId) return;

    const fetchReturnRequest = async () => {
      try {
        const res = await getVendorReturnRequestById(id);
        const data = res?.data ?? res;
        if (!data) {
          toast.error("Return request not found");
          navigate("/vendor/return-requests");
          return;
        }
        setReturnRequest(data);
        if (data.pickupMethod) {
          setPickupMethod(data.pickupMethod);
        } else if (data.sellerDeliveryMode) {
          setPickupMethod(data.sellerDeliveryMode === "manual" ? "manual" : "shiprocket");
        }
      } catch {
        toast.error("Return request not found");
        navigate("/vendor/return-requests");
      }
    };

    fetchReturnRequest();
    getVendorDeliverySettings()
      .then((res) => {
        const mode = (res?.data ?? res)?.deliveryMode === "manual" ? "manual" : "shiprocket";
        setSellerDeliveryMode(mode);
        setPickupMethod((prev) => prev || mode);
      })
      .catch(() => {});
    getVendorDeliveryBoys({ status: "active", limit: 100 })
      .then((res) => {
        const list = res?.data?.deliveryBoys ?? res?.deliveryBoys ?? [];
        const approved = list.filter((b) => b.applicationStatus === "approved");
        setDeliveryBoys(approved);
        if (approved.length > 0) {
          const firstId = String(approved[0].id || approved[0]._id);
          setSelectedApproveRiderId((prev) => prev || firstId);
          setSelectedCardRiderId((prev) => prev || firstId);
        }
      })
      .catch(() => {});
  }, [id, navigate, vendorId]);

  const handleBookReverseShiprocket = async () => {
    if (bookingReturn) return;
    setBookingReturn(true);
    try {
      const res = await shipVendorReturnRequest(id, returnPkg);
      const updated = res?.data ?? res;
      if (updated) {
        setReturnRequest(updated);
      }
      toast.success("Shiprocket reverse pickup booked");
    } catch {
      // Handled by api.js
    } finally {
      setBookingReturn(false);
    }
  };

  const syncReturnTracking = async () => {
    if (syncingTracking) return;
    setSyncingTracking(true);
    try {
      const res = await refreshVendorReturnTracking(id);
      const updated = res?.data ?? res;
      if (updated) {
        setReturnRequest(updated);
      }
    } catch {
      // Handled by api.js
    } finally {
      setSyncingTracking(false);
    }
  };

  const isShipmentActive = ACTIVE_SHIPMENT_STATUSES.includes(returnRequest?.shipment?.status);
  const shouldAutoPollReturn =
    isShipmentActive || ["pickup_assigned", "picked_up"].includes(returnRequest?.status);
  useEffect(() => {
    if (!shouldAutoPollReturn) return undefined;
    const t = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      getVendorReturnRequestById(id)
        .then((res) => {
          const data = res?.data ?? res;
          if (data) {
            setReturnRequest(data);
          }
        })
        .catch(() => {});
    }, 15000);
    return () => clearInterval(t);
  }, [shouldAutoPollReturn, id]);

  const handleAssignReturnRider = async (deliveryBoyId) => {
    if (!deliveryBoyId || assigningRider) return;
    setAssigningRider(true);
    try {
      const res = await assignVendorReturnDelivery(id, deliveryBoyId);
      const updated = res?.data ?? res;
      if (updated) {
        setReturnRequest(updated);
      }
      toast.success("Delivery partner assigned for return pickup");
    } catch {
      // Handled by api.js
    } finally {
      setAssigningRider(false);
    }
  };

  const executeStatusUpdate = async (targetStatus, action = "", extra = {}) => {
    const statusData = { status: targetStatus };
    if (targetStatus === "approved" && action === "approve") {
      statusData.refundStatus = "pending";
      if (extra.pickupMethod === "manual" && extra.deliveryBoyId) {
        statusData.pickupMethod = "manual";
        statusData.deliveryBoyId = extra.deliveryBoyId;
      } else if (extra.pickupMethod === "shiprocket" && extra.pkg) {
        statusData.pickupMethod = "shiprocket";
        statusData.package = extra.pkg;
      }
    } else if (targetStatus === "completed") {
      statusData.refundStatus = "processed";
    } else if (targetStatus === "approved" && returnRequest?.refundStatus !== "processed") {
      statusData.refundStatus = "pending";
    }

    if (targetStatus === "rejected") {
      statusData.rejectionReason = extra.customReason || "";
    }

    setIsSubmitting(true);
    try {
      const res = await updateVendorReturnRequestStatus(id, statusData);
      const updatedRequest = res?.data ?? res;
      if (!updatedRequest) return;
      setReturnRequest(updatedRequest);
      setModalConfig(null);

      const statusMessages = {
        approve: statusData.pickupMethod
          ? "Return approved & pickup arranged"
          : "Return request approved successfully",
        reject: "Return request rejected",
        "process-refund": "Refund processed successfully",
      };
      toast.success(statusMessages[action] || "Status updated successfully");
    } catch {
      // Error handled by interceptor
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmModal = () => {
    if (!modalConfig) return;
    if (modalConfig.type === "reject") {
      const finalReason = selectedPreset.startsWith("Other")
        ? rejectionReason.trim()
        : rejectionReason.trim()
        ? `${selectedPreset}: ${rejectionReason.trim()}`
        : selectedPreset;

      if (!finalReason) {
        toast.error("Please provide a reason for rejection");
        return;
      }
      executeStatusUpdate("rejected", "reject", { customReason: finalReason });
    } else if (modalConfig.type === "approve") {
      if (approveArrangeNow) {
        if (pickupMethod === "manual") {
          if (!selectedApproveRiderId) {
            toast.error("Select a store delivery boy or turn off immediate pickup arrangement.");
            return;
          }
          executeStatusUpdate("approved", "approve", { pickupMethod: "manual", deliveryBoyId: selectedApproveRiderId });
          return;
        }
        executeStatusUpdate("approved", "approve", { pickupMethod: "shiprocket", pkg: returnPkg });
        return;
      }
      executeStatusUpdate("approved", "approve");
    } else if (modalConfig.type === "refund") {
      executeStatusUpdate("completed", "process-refund");
    }
  };

  if (!returnRequest || !vendorId) {
    return (
      <div className="text-center py-12">
        <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs text-slate-500 font-medium">Loading return request details...</p>
      </div>
    );
  }

  const customerImages = Array.isArray(returnRequest.images) ? returnRequest.images : [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5"
    >
      {/* Top Header Card */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={handleBack}
            className="p-2 hover:bg-slate-100 rounded-xl transition-colors text-slate-600 hover:text-slate-900"
            title="Back to Return Requests"
          >
            <FiArrowLeft className="text-lg" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Return #{returnRequest.id ? String(returnRequest.id).slice(-8).toUpperCase() : id}
              </h1>
              <Badge variant={getStatusVariant(returnRequest.status)}>
                {formatStatusLabel(returnRequest.status)}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Requested on{" "}
              {returnRequest.requestDate
                ? new Date(returnRequest.requestDate).toLocaleDateString()
                : "—"}
            </p>
          </div>
        </div>

        {/* Action Controls (auto-updates via Rider OTP / Shiprocket) */}
        <div className="flex items-center gap-2 flex-wrap">
          {returnRequest.status === "pending" && (
            <>
              <button
                onClick={() => setModalConfig({ type: "approve" })}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors text-xs font-bold shadow-sm"
              >
                <FiCheck className="text-sm" />
                Approve &amp; Arrange Pickup
              </button>
              <button
                onClick={() => {
                  setSelectedPreset(PRESET_REJECTION_REASONS[0]);
                  setRejectionReason("");
                  setModalConfig({ type: "reject" });
                }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl transition-colors text-xs font-bold shadow-sm"
              >
                <FiX className="text-sm" />
                Reject
              </button>
            </>
          )}

          {returnRequest.status === "pickup_assigned" && (
            <span className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 text-xs font-semibold">
              {returnRequest.pickupMethod === "shiprocket"
                ? "Shiprocket pickup booked · updates automatically"
                : "Rider assigned · updates automatically on pickup OTP"}
            </span>
          )}

          {["approved", "picked_up", "processing"].includes(returnRequest.status) && returnRequest.refundStatus === "pending" && (
            <button
              onClick={() => setModalConfig({ type: "refund" })}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl transition-colors text-xs font-bold shadow-sm"
            >
              <FiRefreshCw className="text-sm" />
              Process Refund
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main Content Column */}
        <div className="lg:col-span-2 space-y-5">
          {/* Items Being Returned */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
              <FiPackage className="text-emerald-600" />
              Returned Merchandise ({returnRequest.items?.length || 0})
            </h2>
            <div className="space-y-3">
              {returnRequest.items?.map((item, index) => (
                <div
                  key={item.id || index}
                  className="flex items-center gap-3 p-3 bg-slate-50/70 rounded-xl border border-slate-100"
                >
                  <img
                    src={item.image || getPlaceholderImage(100, 100, "Product")}
                    alt={item.name || "Product"}
                    className="w-14 h-14 rounded-lg object-cover flex-shrink-0 border border-slate-200 bg-white"
                    onError={(e) => {
                      e.target.src = getPlaceholderImage(100, 100, "Product");
                    }}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm text-slate-800 truncate">
                      {item.name || "Unknown Product"}
                    </p>
                    <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                      <span>Quantity: <strong className="text-slate-700">{item.quantity || 1}</strong></span>
                      <span>Unit Price: <strong className="text-slate-700">{formatPrice(item.price || 0)}</strong></span>
                      {item.reason && (
                        <span className="text-[11px] bg-rose-50 text-rose-700 font-medium px-2 py-0.5 rounded border border-rose-100">
                          {item.reason}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Total</p>
                    <p className="font-bold text-sm text-slate-900">
                      {formatPrice((item.price || 0) * (item.quantity || 1))}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Customer Proof / Photo Evidence Gallery */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FiImage className="text-emerald-600" />
                Customer Photo Evidence ({customerImages.length})
              </h2>
              {customerImages.length > 0 && (
                <span className="text-xs text-slate-400">Click photo to zoom</span>
              )}
            </div>

            {customerImages.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {customerImages.map((imgUrl, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setPreviewImage(imgUrl)}
                    className="group relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-50 hover:border-emerald-500 transition-all text-left"
                  >
                    <img
                      src={imgUrl}
                      alt={`Evidence ${i + 1}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                    <div className="absolute inset-0 bg-slate-950/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold">
                      View Photo
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-6 bg-slate-50 rounded-xl text-center">
                <p className="text-xs text-slate-500">
                  No photographic evidence was uploaded by the customer for this return claim.
                </p>
              </div>
            )}
          </div>

          {/* Return Reason & Notes */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FiAlertCircle className="text-emerald-600" />
              Return Reason & Claim Notes
            </h2>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Customer Claim Reason
              </p>
              <div className="p-3 bg-slate-50 rounded-xl text-xs sm:text-sm font-medium text-slate-800">
                {returnRequest.reason || "No reason specified"}
              </div>
            </div>

            {returnRequest.description && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Customer Description
                </p>
                <div className="p-3 bg-slate-50 rounded-xl text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {returnRequest.description}
                </div>
              </div>
            )}

            {returnRequest.rejectionReason && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-500 mb-1">
                  Rejection Reason (Shared with Customer)
                </p>
                <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-xs sm:text-sm text-rose-800 leading-relaxed">
                  {returnRequest.rejectionReason}
                </div>
              </div>
            )}
          </div>

          {returnRequest.shipment && (
            <ShipmentTracking
              shipment={returnRequest.shipment}
              title="Reverse Courier Tracking"
              onRefresh={syncReturnTracking}
              refreshing={syncingTracking}
            />
          )}

          {(returnRequest.status === "approved" ||
            (returnRequest.status === "pickup_assigned" &&
              (!returnRequest.shipment || ["cancelled", "failed"].includes(returnRequest.shipment.status)) &&
              !returnRequest.deliveryBoyId)) && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <FiTruck className="text-emerald-600" />
                    Arrange Return Pickup
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Default mode for your store is{" "}
                    <strong>{sellerDeliveryMode === "manual" ? "Manual Delivery" : "Shiprocket Reverse Pickup"}</strong>.
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    onClick={() => setPickupMethod("shiprocket")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      pickupMethod === "shiprocket"
                        ? "bg-white text-emerald-700 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Shiprocket
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickupMethod("manual")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      pickupMethod === "manual"
                        ? "bg-white text-emerald-700 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Manual Rider
                  </button>
                </div>
              </div>

              {pickupMethod === "shiprocket" ? (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <p className="text-xs text-slate-500">
                    Book a reverse courier to pick up from the customer and deliver back to your default Pickup Location.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      ["weight", "Weight (kg)", "0.01"],
                      ["length", "Length (cm)", "0.5"],
                      ["breadth", "Breadth (cm)", "0.5"],
                      ["height", "Height (cm)", "0.5"],
                    ].map(([k, label, step]) => (
                      <label key={k} className="block">
                        <span className="text-[11px] font-semibold text-slate-600">{label}</span>
                        <input
                          type="number"
                          min={step}
                          step={step}
                          value={returnPkg[k]}
                          onChange={(e) => setReturnPkg({ ...returnPkg, [k]: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={bookingReturn}
                      onClick={handleBookReverseShiprocket}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <FiTruck />
                      {bookingReturn ? "Booking..." : "Book Reverse Pickup"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  {deliveryBoys.length === 0 ? (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                      No active store delivery boys found. Add one in Delivery Boys or switch to Shiprocket above.
                    </p>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                      <div className="flex-1">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Store Delivery Boy
                        </label>
                        <AnimatedSelect
                          value={selectedCardRiderId}
                          onChange={(e) => setSelectedCardRiderId(e.target.value)}
                          options={deliveryBoys.map((boy) => ({
                            value: String(boy.id || boy._id),
                            label: `${boy.name}${boy.phone ? ` (${boy.phone})` : ""}`,
                          }))}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={assigningRider || !selectedCardRiderId}
                        onClick={() => handleAssignReturnRider(selectedCardRiderId)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <FiUser />
                        {assigningRider ? "Assigning..." : "Assign Store Rider"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sidebar Information Column */}
        <div className="space-y-5">
          {/* Order & Refund Summary */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FiDollarSign className="text-emerald-600" />
              Financial Breakdown
            </h2>

            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Original Order</span>
                <Link
                  to={`/vendor/orders/${returnRequest.orderId}`}
                  className="font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                >
                  #{returnRequest.orderId}
                </Link>
              </div>

              <div className="flex justify-between">
                <span>Refund Status</span>
                <Badge
                  variant={
                    returnRequest.refundStatus === "processed"
                      ? "success"
                      : returnRequest.refundStatus === "failed"
                      ? "error"
                      : "warning"
                  }
                >
                  {returnRequest.refundStatus === "processed"
                    ? "Refunded"
                    : returnRequest.refundStatus === "failed"
                    ? "Failed"
                    : "Pending"}
                </Badge>
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-between items-baseline">
                <span className="font-bold text-slate-900 text-sm">Total Refund Amount</span>
                <span className="font-extrabold text-base text-slate-900">
                  {formatPrice(returnRequest.refundAmount || 0)}
                </span>
              </div>
            </div>
          </div>

          {/* Customer Details */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FiUser className="text-emerald-600" />
              Customer Information
            </h2>

            <div className="space-y-2 text-xs">
              <div>
                <p className="text-slate-400">Name</p>
                <p className="font-semibold text-slate-800">{returnRequest.customer?.name || "Guest"}</p>
              </div>

              <div>
                <p className="text-slate-400">Email</p>
                <a
                  href={`mailto:${returnRequest.customer?.email}`}
                  className="font-semibold text-emerald-600 hover:underline break-all"
                >
                  {returnRequest.customer?.email || "N/A"}
                </a>
              </div>

              {returnRequest.customer?.phone && (
                <div>
                  <p className="text-slate-400">Phone</p>
                  <a
                    href={`tel:${returnRequest.customer.phone}`}
                    className="font-semibold text-slate-800 hover:text-emerald-600"
                  >
                    {returnRequest.customer.phone}
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Courier & Pickup Status */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FiTruck className="text-emerald-600" />
              Courier & Pickup State
            </h2>

            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Pickup Status</span>
                <span className="font-semibold text-slate-800">
                  {returnRequest.status === "pickup_assigned"
                    ? "Rider Assigned"
                    : returnRequest.status === "picked_up"
                    ? "In Transit to Warehouse"
                    : returnRequest.status === "completed"
                    ? "Returned & Verified"
                    : "Not Yet Picked Up"}
                </span>
              </div>

              {returnRequest.pickupOtpVerifiedAt && (
                <div className="flex items-center gap-1.5 text-emerald-700 bg-emerald-50 p-2 rounded-lg text-xs font-semibold">
                  <FiCheckCircle className="w-4 h-4 text-emerald-600" />
                  Pickup OTP Verified on{" "}
                  {new Date(returnRequest.pickupOtpVerifiedAt).toLocaleDateString()}
                </div>
              )}

              {returnRequest.deliveryBoyId && typeof returnRequest.deliveryBoyId === "object" && (
                <div className="pt-2 border-t border-slate-100 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Assigned Pickup Partner</p>
                  <p className="text-xs font-semibold text-slate-800">{returnRequest.deliveryBoyId.name}</p>
                  {returnRequest.deliveryBoyId.phone && (
                    <a href={`tel:${returnRequest.deliveryBoyId.phone}`} className="text-xs text-emerald-600 hover:underline block">
                      {returnRequest.deliveryBoyId.phone}
                    </a>
                  )}
                </div>
              )}

              {["approved", "pickup_assigned"].includes(returnRequest.status) &&
                returnRequest.pickupMethod !== "shiprocket" &&
                !returnRequest.shipment?.awb &&
                deliveryBoys.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                    {returnRequest.deliveryBoyId ? "Reassign Your Store Rider" : "Assign Your Store Rider"}
                  </label>
                  <AnimatedSelect
                    value=""
                    disabled={assigningRider}
                    onChange={(e) => handleAssignReturnRider(e.target.value)}
                    options={[
                      { value: "", label: assigningRider ? "Assigning..." : "Select Delivery Boy" },
                      ...deliveryBoys.map((boy) => ({
                        value: boy.id || boy._id,
                        label: `${boy.name}${boy.phone ? ` (${boy.phone})` : ""}`,
                      })),
                    ]}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Rejection / Confirmation Modal */}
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
                <div className="space-y-4">
                  <div>
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                      <FiCheck className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">Approve Return Request</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Approving authorizes the customer to return the item. Your store delivery mode defaults to{" "}
                      <strong>{sellerDeliveryMode === "manual" ? "Manual Rider" : "Shiprocket Reverse Pickup"}</strong>.
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={approveArrangeNow}
                      onChange={(e) => setApproveArrangeNow(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    Initialize return pickup immediately on approval
                  </label>

                  {approveArrangeNow && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
                      <div className="flex gap-1 bg-white p-1 rounded-lg border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setPickupMethod("shiprocket")}
                          className={`flex-1 py-1.5 rounded-md text-xs font-semibold ${
                            pickupMethod === "shiprocket" ? "bg-emerald-600 text-white" : "text-slate-600"
                          }`}
                        >
                          Shiprocket
                        </button>
                        <button
                          type="button"
                          onClick={() => setPickupMethod("manual")}
                          className={`flex-1 py-1.5 rounded-md text-xs font-semibold ${
                            pickupMethod === "manual" ? "bg-emerald-600 text-white" : "text-slate-600"
                          }`}
                        >
                          Manual Rider
                        </button>
                      </div>

                      {pickupMethod === "shiprocket" ? (
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            ["weight", "Weight (kg)", "0.01"],
                            ["length", "Length (cm)", "0.5"],
                            ["breadth", "Breadth (cm)", "0.5"],
                            ["height", "Height (cm)", "0.5"],
                          ].map(([k, label, step]) => (
                            <label key={k} className="block">
                              <span className="text-[11px] font-medium text-slate-600">{label}</span>
                              <input
                                type="number"
                                min={step}
                                step={step}
                                value={returnPkg[k]}
                                onChange={(e) => setReturnPkg({ ...returnPkg, [k]: e.target.value })}
                                className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                              />
                            </label>
                          ))}
                        </div>
                      ) : deliveryBoys.length === 0 ? (
                        <p className="text-xs text-amber-700">
                          No active store riders yet. Uncheck immediate pickup or switch to Shiprocket.
                        </p>
                      ) : (
                        <select
                          value={selectedApproveRiderId}
                          onChange={(e) => setSelectedApproveRiderId(e.target.value)}
                          className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800"
                        >
                          <option value="">Select Store Delivery Boy</option>
                          {deliveryBoys.map((boy) => (
                            <option key={boy.id || boy._id} value={boy.id || boy._id}>
                              {boy.name}{boy.phone ? ` (${boy.phone})` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              )}

              {modalConfig.type === "reject" && (
                <div>
                  <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
                    <FiX className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">Reject Return Request</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Please provide the reason why this claim is being declined. This message will be sent to the customer.
                  </p>

                  <div className="mt-4 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Reason Category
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
                        Explanation for Customer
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
                  <h3 className="text-lg font-bold text-slate-900">Authorize Refund</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Confirm that the returned parcel has arrived at your warehouse and passed quality check. This will credit {formatPrice(returnRequest.refundAmount || 0)} back to the customer.
                  </p>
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
                  onClick={handleConfirmModal}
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
                    ? "Process Refund"
                    : "Confirm Approval"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Lightbox Photo Preview Modal */}
      <AnimatePresence>
        {previewImage && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm cursor-zoom-out"
            onClick={() => setPreviewImage(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl bg-white p-2"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={previewImage}
                alt="Enlarged Evidence"
                className="max-h-[85vh] w-auto object-contain rounded-xl"
              />
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="absolute top-4 right-4 p-2 bg-slate-900/70 hover:bg-slate-900 text-white rounded-full transition-colors"
              >
                <FiX className="w-5 h-5" />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default ReturnRequestDetail;
