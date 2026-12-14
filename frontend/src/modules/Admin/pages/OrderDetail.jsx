import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  FiArrowLeft,
  FiEdit,
  FiCheck,
  FiX,
  FiPhone,
  FiMapPin,
  FiCreditCard,
  FiTruck,
  FiCalendar,
  FiTag,
  FiPackage,
  FiClock,
  FiMail
} from 'react-icons/fi';
import { motion } from 'framer-motion';
import Badge from '../../../shared/components/Badge';
import AnimatedSelect from '../components/AnimatedSelect';
import { formatCurrency, formatDateTime } from '../utils/adminHelpers';
import { getPlaceholderImage } from '../../../shared/utils/helpers';
import { actOnOrderRefund, getOrderById, refreshOrderTracking, settleOrderEmi, updateOrderStatus } from '../services/adminService';
import ShipmentTracking, { SHIPMENT_STATUS } from '../../../shared/components/ShipmentTracking';
import toast from 'react-hot-toast';
import { matchesRealtimeOrder, useRealtimeStream } from '../../../shared/utils/realtime';

const ORDER_PRODUCT_PLACEHOLDER = getPlaceholderImage(100, 100, 'Product');

// Mirrors the server's admin transitions (backend/src/services/orderLifecycle.service.js).
const ADMIN_NEXT = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered', 'cancelled', 'returned'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};
const NEEDS_REASON = ['cancelled', 'delivered', 'returned'];
const STATUS_HINT = {
  processing: 'Confirms the order on the sellers’ behalf.',
  shipped: 'Normally set automatically when the courier picks up. Local-rider orders also email the customer a delivery code.',
  delivered: 'Override: normally the courier (or rider with the customer’s code) confirms delivery. Say why.',
  cancelled: 'Restocks items, cancels seller commission and refunds online payments.',
  returned: 'Use for returns settled outside the return-request flow.',
};
const ROLE_LABEL = { user: 'Customer', guest: 'Guest', vendor: 'Seller', admin: 'Admin', delivery: 'Rider', system: 'System' };
const ON_PAYMENT_METHODS = ['card', 'emi', 'upi', 'wallet', 'bank', 'online'];

const DELIVERY_HISTORY_LABELS = {
  rider_assigned: 'Rider assigned',
  rider_reassigned: 'Rider reassigned',
  rider_unassigned: 'Rider unassigned',
  rider_accepted: 'Rider accepted order',
  rider_rejected: 'Rider declined order',
};

const describeHistory = (h, vendorNames) => {
  const seller = vendorNames[String(h.vendorId || '')] || 'Seller';
  if (h.scope === 'payment') return `Payment ${String(h.to || '').replace(/_/g, ' ')}`;
  if (h.scope === 'delivery') return DELIVERY_HISTORY_LABELS[h.to] || 'Rider assigned';
  if (h.scope === 'vendor') return `${seller}: ${h.from || '—'} → ${h.to}`;
  if (h.scope === 'shipment') return `${seller} shipment: ${SHIPMENT_STATUS[h.to]?.label || h.to}${h.note ? ` (${h.note})` : ''}`;
  return h.from ? `Order ${h.from} → ${h.to}` : `Order ${h.to}`;
};

const OrderDetail = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [status, setStatus] = useState('');

  const [isLoading, setIsLoading] = useState(true);

  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [refundBusy, setRefundBusy] = useState('');
  // Opened from a return request (…#refunds): jump to the Refunds card once the order is shown.
  useEffect(() => {
    if (order && window.location.hash === '#refunds') {
      document.getElementById('refunds')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [order]);
  const [emiBusy, setEmiBusy] = useState(false);

  const loadOrder = async () => {
    const response = await getOrderById(id);
    const o = response.data;
    setOrder({
      ...o,
      id: o.orderId || o._id,
      customer: {
        name: o.userId?.name || 'Unknown',
        email: o.userId?.email || '',
        phone: o.userId?.phone || ''
      },
      date: o.createdAt
    });
    setStatus(o.status);
  };

  useEffect(() => {
    (async () => {
      setIsLoading(true);
      try {
        await loadOrder();
      } catch (error) {
        console.error("Fetch order detail error:", error);
        toast.error('Order not found');
        navigate('/admin/orders/all-orders');
      } finally {
        setIsLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, navigate]);

  const handleStatusUpdate = async () => {
    if (status === order.status) {
      setIsEditing(false);
      return;
    }
    if (NEEDS_REASON.includes(status) && !reason.trim()) {
      toast.error('Add a reason. It is saved in the order history.');
      return;
    }
    setSaving(true);
    try {
      await updateOrderStatus(id, status, reason.trim() || undefined);
      await loadOrder();
      setIsEditing(false);
      setReason('');
      toast.success('Order status updated');
    } catch (error) {
      console.error("Status update error:", error);
    } finally {
      setSaving(false);
    }
  };

  const [syncing, setSyncing] = useState(false);
  const syncTracking = async () => {
    setSyncing(true);
    try {
      await refreshOrderTracking(id);
      await loadOrder();
    } catch {
      // api.js shows the error
    } finally {
      setSyncing(false);
    }
  };

  // Live updates via SSE realtime stream + 60s fallback while any parcel is moving.
  useRealtimeStream(
    'admin',
    (evt) => {
      if (matchesRealtimeOrder(evt, order || id)) {
        loadOrder().catch(() => {});
      }
    },
    { enabled: Boolean(id), events: ['order:update', 'return:update'] },
  );

  const hasActiveShipment = (order?.vendorItems || []).some((g) => ['booked', 'in_transit', 'out_for_delivery'].includes(g.shipment?.status));
  useEffect(() => {
    if (!hasActiveShipment) return undefined;
    const t = setInterval(() => { loadOrder().catch(() => {}); }, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasActiveShipment, id]);

  const handleRefund = async (refundId, action) => {
    setRefundBusy(refundId + action);
    try {
      await actOnOrderRefund(id, refundId, action);
      await loadOrder();
      toast.success({ retry: 'Refund retried', approve_wallet: 'Credited to customer wallet' }[action] || 'Refund marked paid');
    } catch {
      // api.js shows the error
    } finally {
      setRefundBusy('');
    }
  };

  const handleSettleEmi = async () => {
    if (emiBusy) return;
    setEmiBusy(true);
    try {
      await settleOrderEmi(id);
      await loadOrder();
      toast.success('EMI marked settled and seller commissions unlocked');
    } catch {
      // api.js shows the error
    } finally {
      setEmiBusy(false);
    }
  };

  if (isLoading || !order) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Loading...</p>
      </div>
    );
  }

  const statusOptions = [order.status, ...(ADMIN_NEXT[order.status] || [])];
  const awaitingPayment =
    ON_PAYMENT_METHODS.includes(order.paymentMethod) && ['pending', 'failed'].includes(order.paymentStatus) && order.status === 'pending';
  const vendorNames = Object.fromEntries((order.vendorItems || []).map((g) => [String(g.vendorId), g.vendorName || 'Seller']));
  const history = [...(order.statusHistory || [])].reverse();
  const refunds = order.refunds || [];

  // Handle items - could be a number or an array
  const itemsCount = Array.isArray(order.items) ? order.items.length : (typeof order.items === 'number' ? order.items : 0);
  const itemsArray = Array.isArray(order.items) ? order.items : [];

  // Calculate order breakdown
  const subtotal = order.subtotal ?? (order.total * 0.95);
  const shipping = order.shipping ?? (order.total * 0.05);
  const tax = order.tax ?? 0;
  const discount = order.discount ?? 0;

  // Get payment method display name
  const getPaymentMethodName = (method) => {
    if (!method) return 'N/A';
    const methods = {
      cod: 'Cash on Delivery',
      cash: 'Cash on Delivery',
      online: 'Online Payment',
      emi: 'EMI / Pay Later',
      card: 'Credit/Debit Card',
      upi: 'UPI',
      wallet: 'Digital Wallet',
      bank: 'Bank Transfer'
    };
    return methods[method.toLowerCase()] || method;
  };

  // Resolve product image safely from the order payload
  const getProductImage = (item) => {
    if (item.image) {
      return item.image;
    }
    if (item.productId?.images?.[0]) {
      return item.productId.images[0];
    }

    // Return placeholder
    return ORDER_PRODUCT_PLACEHOLDER;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between bg-white rounded-lg p-4 shadow-sm border border-gray-200">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <FiArrowLeft className="text-lg text-gray-600" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{order.id}</h1>
            <p className="text-xs text-gray-500">{formatDateTime(order.date)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <button
                onClick={handleStatusUpdate}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm disabled:opacity-50"
              >
                <FiCheck className="text-sm" />
                Save
              </button>
              <button
                onClick={() => {
                  setIsEditing(false);
                  setStatus(order.status);
                  setReason('');
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors text-sm"
              >
                <FiX className="text-sm" />
                Cancel
              </button>
            </>
          ) : (
            <>
              <Badge variant={awaitingPayment ? 'pending' : order.status}>{awaitingPayment ? 'awaiting payment' : order.status}</Badge>
              {(ADMIN_NEXT[order.status] || []).length > 0 && !awaitingPayment && (
              <button
                onClick={() => setIsEditing(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors text-sm"
              >
                <FiEdit className="text-sm" />
                Change status
              </button>
              )}
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-4">
          {/* Order Overview Card */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            {isEditing ? (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-2">
                  Order Status
                </label>
                <AnimatedSelect
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  options={statusOptions.map((option) => ({
                    value: option,
                    label: option === order.status ? `${option.charAt(0).toUpperCase() + option.slice(1)} (current)` : option.charAt(0).toUpperCase() + option.slice(1),
                  }))}
                />
                {status !== order.status && STATUS_HINT[status] && (
                  <p className="mt-2 text-xs text-gray-500">{STATUS_HINT[status]}</p>
                )}
                {NEEDS_REASON.includes(status) && status !== order.status && (
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={2}
                    placeholder="Reason (required, saved in the order history)"
                    className="mt-3 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Total</p>
                  <p className="font-bold text-gray-800 text-lg">{formatCurrency(order.total)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Items</p>
                  <p className="font-semibold text-gray-800">{itemsCount}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Payment</p>
                  <p className="text-xs font-semibold text-gray-800 capitalize">
                    {getPaymentMethodName(order.paymentMethod)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-0.5">Payment Status</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={order.paymentStatus === 'paid' ? 'delivered' : order.paymentStatus === 'pending' ? 'pending' : 'cancelled'} className="text-xs">
                      {order.paymentStatus || (order.paymentMethod === 'cash' ? 'Pending' : 'Paid')}
                    </Badge>
                    {order.paymentMethod === 'emi' && order.paymentStatus === 'partially_paid' && (
                      <button
                        type="button"
                        onClick={handleSettleEmi}
                        disabled={emiBusy}
                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                      >
                        {emiBusy ? 'Settling...' : 'Mark EMI Paid'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Order Items */}
          {itemsArray.length > 0 && (
            <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
              <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
                <FiPackage className="text-primary-600 text-base" />
                Order Items ({itemsCount})
              </h2>
              <div className="space-y-2">
                {itemsArray.map((item) => (
                  <div key={item.id || item.name} className="flex items-center gap-3 p-2.5 bg-gray-50 rounded-lg">
                    <img
                      src={getProductImage(item)}
                      alt={item.name || 'Product'}
                      className="w-12 h-12 rounded-lg object-cover flex-shrink-0"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = ORDER_PRODUCT_PLACEHOLDER;
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm text-gray-800 truncate">{item.name || 'Unknown Product'}</p>
                      <p className="text-xs text-gray-600">
                        {formatCurrency(item.price || 0)} x {item.quantity || 1}
                      </p>
                    </div>
                    <p className="font-bold text-sm text-gray-800">
                      {formatCurrency((item.price || 0) * (item.quantity || 1))}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {awaitingPayment && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Waiting for online payment. Sellers and riders cannot act on it yet; it is cancelled automatically
              {order.paymentExpiresAt ? ` at ${formatDateTime(order.paymentExpiresAt)}` : ' 30 minutes after checkout'} if unpaid.
            </div>
          )}

          {(order.vendorItems || []).length > 0 && (
            <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
              <h2 className="text-sm font-bold text-gray-800 mb-3">Sellers</h2>
              <div className="divide-y divide-gray-100">
                {order.vendorItems.map((g) => {
                  const manualRider = g.deliveryBoyId && typeof g.deliveryBoyId === 'object' ? g.deliveryBoyId : null;
                  const riderState = g.riderAcceptance?.status;
                  const isRejectedRider = riderState === 'rejected' && !manualRider && !g.deliveryBoyId;
                  const riderName = isRejectedRider ? null : (manualRider?.name || g.manualDelivery?.deliveryBoyName);
                  const riderPhone = isRejectedRider ? null : (manualRider?.phone || g.manualDelivery?.deliveryBoyPhone);
                  return (
                    <div key={String(g.vendorId)} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-semibold text-gray-800 truncate">{g.vendorName || 'Seller'}</p>
                          {g.deliveryMethod && (
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              g.deliveryMethod === 'manual' ? 'bg-purple-50 text-purple-700' : 'bg-blue-50 text-blue-700'
                            }`}>
                              {g.deliveryMethod === 'manual' ? 'Manual Delivery' : 'Shiprocket'}
                            </span>
                          )}
                          {g.deliveryMethod === 'manual' && riderState && (
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              riderState === 'accepted'
                                ? 'bg-emerald-50 text-emerald-700'
                                : riderState === 'rejected'
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-amber-50 text-amber-700'
                            }`}>
                              {riderState === 'accepted' ? 'Rider Accepted' : riderState === 'rejected' ? 'Rider Declined' : 'Waiting Rider'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500">
                          {(g.items || []).length} item(s) · {formatCurrency(g.subtotal || 0)}
                          {g.acceptedAt ? ` · accepted ${formatDateTime(g.acceptedAt)}` : ''}
                        </p>
                        {riderName && (
                          <p className="text-xs text-purple-700 mt-0.5">
                            Seller Rider: {riderName}{riderPhone ? ` (${riderPhone})` : ''}
                          </p>
                        )}
                        {isRejectedRider && g.riderAcceptance?.rejectionReason && (
                          <p className="text-xs text-red-600 mt-0.5">
                            Declined reason: {g.riderAcceptance.rejectionReason}
                          </p>
                        )}
                        {g.cancelReason && <p className="text-xs text-red-600">Cancelled: {g.cancelReason}</p>}
                      </div>
                      <Badge variant={g.status}>{g.status}</Badge>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(order.vendorItems || []).filter((g) => g.shipment).map((g) => (
            <ShipmentTracking
              key={`ship-${String(g.vendorId)}`}
              shipment={g.shipment}
              title={(order.vendorItems || []).length > 1 ? `Shipment · ${g.vendorName || 'Seller'}` : 'Shipment tracking'}
              onRefresh={syncTracking}
              refreshing={syncing}
            />
          ))}

          {refunds.length > 0 && (
            <div id="refunds" className="bg-white rounded-lg p-4 shadow-sm border border-gray-200 scroll-mt-24">
              <h2 className="text-sm font-bold text-gray-800 mb-3">Refunds</h2>
              <div className="divide-y divide-gray-100">
                {refunds.map((r) => {
                  const method = r.method || 'gateway';
                  const awaitingApproval = method === 'wallet' && r.needsApproval && r.status !== 'processed';
                  const canRetry = (method === 'gateway' && order.razorpayPaymentId) || (method === 'wallet' && !r.needsApproval);
                  return (
                    <div key={r._id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800">
                          {formatCurrency(r.amount)}{' '}
                          <Badge variant={r.status === 'processed' ? 'delivered' : r.status === 'failed' ? 'cancelled' : 'pending'}>
                            {awaitingApproval && r.status === 'pending' ? 'awaiting approval' : r.status}
                          </Badge>{' '}
                          <span className="text-xs font-normal text-gray-500">
                            {{ gateway: 'to original payment', wallet: 'to customer wallet', manual: 'paid by hand' }[method]}
                          </span>
                        </p>
                        <p className="text-xs text-gray-500">{r.reason}{r.razorpayRefundId ? ` · ${r.razorpayRefundId}` : ''}</p>
                        {r.error && <p className="text-xs text-red-600">{r.error}</p>}
                        {awaitingApproval && (
                          <p className="text-xs text-gray-500">Cash on delivery refund. Credit it to the customer’s wallet, or pay it back by hand and mark it paid.</p>
                        )}
                        {r.status === 'pending' && ((method === 'gateway' && !order.razorpayPaymentId) || method === 'manual') && (
                          <p className="text-xs text-gray-500">No gateway payment on file. Pay it back by hand, then mark it paid.</p>
                        )}
                      </div>
                      {r.status !== 'processed' && (
                        <div className="flex gap-2 flex-shrink-0">
                          {awaitingApproval && (
                            <button
                              onClick={() => handleRefund(r._id, 'approve_wallet')}
                              disabled={!!refundBusy}
                              className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                              Credit to wallet
                            </button>
                          )}
                          {canRetry && (
                            <button
                              onClick={() => handleRefund(r._id, 'retry')}
                              disabled={!!refundBusy}
                              className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-semibold disabled:opacity-50"
                            >
                              Retry refund
                            </button>
                          )}
                          {(method !== 'wallet' || awaitingApproval) && (
                            <button
                              onClick={() => handleRefund(r._id, 'mark_processed')}
                              disabled={!!refundBusy}
                              className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 text-xs font-semibold disabled:opacity-50"
                            >
                              {awaitingApproval ? 'Paid by hand' : 'Mark as paid'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Customer & Shipping Combined Card */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Customer Info */}
              <div>
                <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-1.5">
                  <FiMail className="text-primary-600 text-base" />
                  Customer
                </h2>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-gray-500">Name</p>
                    <p className="font-semibold text-sm text-gray-800">{order.customer?.name || order.shippingAddress?.name || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500">Email</p>
                    <p className="font-semibold text-xs text-gray-800 break-all">{order.customer?.email || order.shippingAddress?.email || 'N/A'}</p>
                  </div>
                  {(order.customer?.phone || order.shippingAddress?.phone) && (
                    <div>
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        <FiPhone className="text-xs" />
                        Phone
                      </p>
                      <p className="font-semibold text-sm text-gray-800">{order.customer?.phone || order.shippingAddress?.phone}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Shipping Address */}
              {order.shippingAddress && (
                <div>
                  <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-1.5">
                    <FiMapPin className="text-primary-600 text-base" />
                    Shipping Address
                  </h2>
                  <div className="space-y-1.5 text-xs">
                    <p className="font-semibold text-gray-800">{order.shippingAddress.name || 'N/A'}</p>
                    {order.shippingAddress.address && (
                      <p className="text-gray-700">{order.shippingAddress.address}</p>
                    )}
                    {(order.shippingAddress.city || order.shippingAddress.state || order.shippingAddress.zipCode) && (
                      <p className="text-gray-700">
                        {[
                          order.shippingAddress.city,
                          order.shippingAddress.state,
                          order.shippingAddress.zipCode
                        ].filter(Boolean).join(', ')}
                      </p>
                    )}
                    {order.shippingAddress.country && (
                      <p className="text-gray-700">{order.shippingAddress.country}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Tracking & Delivery Compact */}
          {(order.trackingNumber || order.estimatedDelivery || order.deliveredDate || order.deliveredAt) && (
            <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
              <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-1.5">
                <FiTruck className="text-primary-600 text-base" />
                Tracking & Delivery
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {order.trackingNumber && (
                  <div>
                    <p className="text-xs text-gray-500 mb-0.5">Tracking Number</p>
                    <p className="font-semibold text-xs text-gray-800 font-mono">{order.trackingNumber}</p>
                  </div>
                )}
                {order.estimatedDelivery && (
                  <div>
                    <p className="text-xs text-gray-500 mb-0.5 flex items-center gap-1">
                      <FiClock className="text-xs" />
                      Est. Delivery
                    </p>
                    <p className="font-semibold text-xs text-gray-800">{formatDateTime(order.estimatedDelivery)}</p>
                  </div>
                )}
                {(order.deliveredDate || order.deliveredAt) && (
                  <div>
                    <p className="text-xs text-gray-500 mb-0.5 flex items-center gap-1">
                      <FiPackage className="text-xs" />
                      Delivered
                    </p>
                    <p className="font-semibold text-xs text-gray-800">
                      {formatDateTime(order.deliveredDate || order.deliveredAt)}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Order Summary */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3">Order Summary</h2>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Subtotal</span>
                <span className="font-semibold">{formatCurrency(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-sm text-green-600">
                  <span className="flex items-center gap-1">
                    <FiTag className="text-xs" />
                    Discount
                    {order.couponCode && (
                      <span className="text-xs bg-green-100 px-1.5 py-0.5 rounded">({order.couponCode})</span>
                    )}
                  </span>
                  <span className="font-semibold">-{formatCurrency(discount)}</span>
                </div>
              )}
              {tax > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Tax</span>
                  <span className="font-semibold">{formatCurrency(tax)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Shipping</span>
                <span className="font-semibold">{formatCurrency(shipping)}</span>
              </div>
              <div className="border-t border-gray-200 pt-2 mt-2 flex justify-between">
                <span className="font-bold text-gray-800">Total</span>
                <span className="font-bold text-lg text-gray-800">{formatCurrency(order.total)}</span>
              </div>
              {order.walletUsed > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Paid from wallet</span>
                  <span className="font-semibold">{formatCurrency(order.walletUsed)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Order History (audit trail) */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-1.5">
              <FiCalendar className="text-primary-600 text-base" />
              History
            </h2>
            {history.length === 0 ? (
              <p className="text-xs text-gray-500">Placed {formatDateTime(order.date)}. No history recorded (older order).</p>
            ) : (
              <ol className="space-y-2.5">
                {history.map((h, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <div className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${h.to === 'cancelled' || h.to === 'failed' ? 'bg-red-500' : i === 0 ? 'bg-primary-600' : 'bg-gray-300'}`}></div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-gray-800">{describeHistory(h, vendorNames)}</p>
                      {h.note && <p className="text-xs text-gray-600">{h.note}</p>}
                      <p className="text-xs text-gray-500">{ROLE_LABEL[h.actorRole] || 'System'} · {formatDateTime(h.at)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Quick Actions */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3">Quick Actions</h2>
            <div className="space-y-1.5">
              {order.trackingNumber && (
                <button
                  onClick={() => window.open(`/track-order/${order.id}`, '_blank')}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors text-xs font-semibold"
                >
                  <FiTruck className="text-sm" />
                  Track Order
                </button>
              )}
              {order.customer?.email && (
                <button
                  onClick={() => window.location.href = `mailto:${order.customer.email}`}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-gray-50 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors text-xs font-semibold"
                >
                  <FiMail className="text-sm" />
                  Email Customer
                </button>
              )}
              {(order.customer?.phone || order.shippingAddress?.phone) && (
                <button
                  onClick={() => window.location.href = `tel:${order.customer?.phone || order.shippingAddress?.phone}`}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-gray-50 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors text-xs font-semibold"
                >
                  <FiPhone className="text-sm" />
                  Call Customer
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default OrderDetail;

