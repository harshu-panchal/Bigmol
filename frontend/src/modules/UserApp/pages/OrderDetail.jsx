import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { FiPackage, FiTruck, FiMapPin, FiCreditCard, FiRotateCw, FiArrowLeft, FiShoppingBag, FiX, FiShield } from 'react-icons/fi';
import { motion } from 'framer-motion';
import MobileLayout from "../components/Layout/MobileLayout";
import { useOrderStore } from '../../../shared/store/orderStore';
import { useCartStore } from '../../../shared/store/useStore';
import { formatPrice } from '../../../shared/utils/helpers';
import { formatVariantLabel, getVariantSignature } from '../../../shared/utils/variant';
import toast from 'react-hot-toast';
import PageTransition from '../../../shared/components/PageTransition';
import Badge from '../../../shared/components/Badge';
import LazyImage from '../../../shared/components/LazyImage';
import ReturnPhotoPicker from '../../../shared/components/ReturnPhotoPicker';
import { matchesRealtimeOrder, useRealtimeStream } from '../../../shared/utils/realtime';

const MobileOrderDetail = () => {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { getOrder, cancelOrder, fetchOrderById, requestReturn, uploadReturnImages, fetchUserReturns } = useOrderStore();
  const { addItem } = useCartStore();
  const [isResolving, setIsResolving] = useState(true);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnReason, setReturnReason] = useState('Product issue');
  const [returnVendorId, setReturnVendorId] = useState('');
  const [returnItems, setReturnItems] = useState({});
  const [orderReturns, setOrderReturns] = useState([]);
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);
  const [returnPhotos, setReturnPhotos] = useState([]);
  const order = getOrder(orderId);
  const shippingAddress = order?.shippingAddress || {};
  const orderItems = Array.isArray(order?.items) ? order.items : [];
  const vendorOptions = Array.isArray(order?.vendorItems)
    ? order.vendorItems
      .map((group) => ({
        id: String(group?.vendorId || ''),
        name: group?.vendorName || 'Vendor',
      }))
      .filter((group) => group.id)
    : [];

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!order && orderId) {
        await fetchOrderById(orderId);
      }
      if (mounted) setIsResolving(false);
    })();
    return () => {
      mounted = false;
    };
  }, [order, orderId, fetchOrderById]);

  useEffect(() => {
    if (!isResolving && !order) {
      navigate('/orders');
    }
  }, [isResolving, order, navigate]);

  useEffect(() => {
    let active = true;
    const st = String(order?.status || '').toLowerCase();
    const hasDeliveredGroup = (order?.vendorItems || []).some((g) => String(g?.status || '').toLowerCase() === 'delivered');
    if (!order?.id || (!['delivered', 'returned'].includes(st) && !hasDeliveredGroup)) {
      setOrderReturns([]);
      return undefined;
    }
    fetchUserReturns({ orderId: order.id, limit: 20 })
      .then((list) => {
        if (active) setOrderReturns(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [order?.id, order?.status, order?.vendorItems, fetchUserReturns]);

  useRealtimeStream(
    'user',
    (evt) => {
      const targetId = order?.id || orderId;
      if (!targetId || !matchesRealtimeOrder(evt, order || targetId)) return;
      fetchOrderById(targetId, { silent: true }).catch(() => null);
      fetchUserReturns({ orderId: targetId, limit: 20 })
        .then((list) => {
          if (Array.isArray(list)) setOrderReturns(list);
        })
        .catch(() => {});
    },
    { enabled: Boolean(order?.id || orderId) },
  );

  if (isResolving) {
    return (
      <PageTransition>
        <MobileLayout showBottomNav={false} showCartBar={false}>
          <div className="flex items-center justify-center min-h-[60vh] px-4">
            <p className="text-gray-600">Loading order...</p>
          </div>
        </MobileLayout>
      </PageTransition>
    );
  }

  if (!order) {
    return (
      <PageTransition>
        <MobileLayout showBottomNav={false} showCartBar={false}>
          <div className="flex items-center justify-center min-h-[60vh] px-4">
            <div className="text-center">
              <h2 className="text-xl font-bold text-gray-800 mb-4">Order Not Found</h2>
              <button
                onClick={() => navigate('/orders')}
                className="gradient-green text-white px-6 py-3 rounded-xl font-semibold"
              >
                Back to Orders
              </button>
            </div>
          </div>
        </MobileLayout>
      </PageTransition>
    );
  }

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const handleReorder = () => {
    order.items.forEach((item) => {
      addItem({
        id: item.id,
        name: item.name,
        price: item.price,
        image: item.image,
        quantity: item.quantity,
        variant: item.variant || undefined,
      });
    });
    toast.success('Items added to cart!');
    navigate('/checkout');
  };

  const groups = Array.isArray(order.vendorItems) && order.vendorItems.length > 0 ? order.vendorItems : null;
  const hasShippedOrDeliveredGroup = (groups || []).some((g) =>
    ['shipped', 'out_for_delivery', 'delivered', 'returned'].includes(String(g?.status || '').toLowerCase()),
  );
  const canCancelOrder = ['pending', 'processing'].includes(order.status) && !hasShippedOrDeliveredGroup;

  const getItemKey = (it) => `${String(it?.productId || it?.id || '')}::${String(it?.variantKey || '')}`;
  const getReturnableItemsForVendor = (vendorId) => {
    const vid = String(vendorId || '');
    const matchingGroup = (groups || []).find((g) => String(g?.vendorId || '') === vid);
    if (groups && matchingGroup && String(matchingGroup.status || '').toLowerCase() !== 'delivered') {
      return [];
    }
    const vendorItemsList = matchingGroup && Array.isArray(matchingGroup.items) && matchingGroup.items.length > 0
      ? matchingGroup.items
      : orderItems.filter((it) => !vid || !it.vendorId || String(it.vendorId) === vid);

    const priorReturns = orderReturns.filter(
      (r) => r.status !== 'rejected' && (!vid || String(r.vendorId?._id || r.vendorId || '') === vid),
    );
    if (priorReturns.some((r) => !Array.isArray(r.items) || r.items.length === 0)) {
      return [];
    }
    const returnedByKey = new Map();
    const returnedByProduct = new Map();
    for (const r of priorReturns) {
      for (const ri of r.items || []) {
        const key = getItemKey(ri);
        const qty = Number(ri?.quantity || 0);
        returnedByKey.set(key, (returnedByKey.get(key) || 0) + qty);
        const pid = String(ri?.productId || ri?.id || '');
        returnedByProduct.set(pid, (returnedByProduct.get(pid) || 0) + qty);
      }
    }
    return vendorItemsList
      .map((it) => {
        const key = getItemKey(it);
        const pid = String(it?.productId || it?.id || '');
        const prior = it?.variantKey ? (returnedByKey.get(key) || 0) : (returnedByProduct.get(pid) || 0);
        const maxQty = Math.max(0, Number(it?.quantity || 1) - prior);
        return { ...it, itemKey: key, maxQty };
      })
      .filter((it) => it.maxQty > 0);
  };

  const deliveredVendors = groups
    ? groups
      .filter((g) => String(g?.status || '').toLowerCase() === 'delivered')
      .map((g) => ({ id: String(g?.vendorId || ''), name: g?.vendorName || 'Vendor' }))
      .filter((v) => v.id)
    : (order.status === 'delivered' ? (vendorOptions.length > 0 ? vendorOptions : [{ id: '', name: 'Seller' }]) : []);

  const returnableVendors = deliveredVendors.filter((v) => getReturnableItemsForVendor(v.id).length > 0);
  const canRequestReturn = returnableVendors.length > 0;

  const initReturnItemsSelection = (vid) => {
    const next = {};
    for (const it of getReturnableItemsForVendor(vid)) {
      next[it.itemKey] = it.maxQty;
    }
    setReturnItems(next);
  };

  const shippedGroups = (groups || []).filter((g) => String(g?.status || '').toLowerCase() === 'shipped');
  const groupOtps = shippedGroups.filter((g) => g.deliveryCode);
  const showDeliveryOtpCard = (order.status === 'shipped' || shippedGroups.length > 0)
    && (groupOtps.length > 0 || order.deliveryCode || order.userId?.deliveryOtp);

  const handleCancel = async () => {
    if (window.confirm('Are you sure you want to cancel this order?')) {
      if (canCancelOrder) {
        try {
          await cancelOrder(order.id);
          toast.success('Order cancelled successfully');
          navigate('/orders');
        } catch (error) {
          toast.error(error?.message || 'Failed to cancel order');
        }
      } else {
        toast.error('This order cannot be cancelled');
      }
    }
  };

  const openReturnModal = () => {
    if (!canRequestReturn) {
      toast.error('Return can only be requested for delivered items');
      return;
    }
    const targetVendor = returnableVendors.length === 1
      ? returnableVendors[0].id
      : (returnableVendors.find((v) => v.id === returnVendorId)?.id || returnableVendors[0]?.id || '');
    setReturnVendorId(targetVendor);
    initReturnItemsSelection(targetVendor);
    setShowReturnModal(true);
  };

  const handleRequestReturn = async () => {
    if (isSubmittingReturn) return;

    const reason = String(returnReason || '').trim();
    if (reason.length < 5) {
      toast.error('Please enter a valid return reason');
      return;
    }

    if (returnableVendors.length > 1 && !returnVendorId) {
      toast.error('Please select a vendor for return request');
      return;
    }

    const vendorId = returnVendorId || (returnableVendors.length === 1 ? returnableVendors[0].id : '');
    const candidateItems = getReturnableItemsForVendor(vendorId);
    const payloadItems = candidateItems
      .filter((it) => Number(returnItems[it.itemKey] || 0) > 0)
      .map((it) => ({
        productId: it.productId || it.id,
        quantity: Math.min(it.maxQty, Math.max(1, Number(returnItems[it.itemKey] || 1))),
        ...(it.variantKey ? { variantKey: it.variantKey } : {}),
      }));
    if (candidateItems.length > 0 && payloadItems.length === 0) {
      toast.error('Please select at least one item to return');
      return;
    }
    if (returnPhotos.length === 0) {
      toast.error('Add at least one photo of the item');
      return;
    }

    try {
      setIsSubmittingReturn(true);
      const images = await uploadReturnImages(returnPhotos);
      await requestReturn(order.id, {
        reason,
        images,
        ...(vendorId ? { vendorId } : {}),
        ...(payloadItems.length > 0 ? { items: payloadItems } : {}),
      });
      const updated = await fetchUserReturns({ orderId: order.id, limit: 20 }).catch(() => null);
      if (Array.isArray(updated)) setOrderReturns(updated);
      toast.success('Return request submitted successfully');
      setShowReturnModal(false);
      setReturnReason('Product issue');
      setReturnItems({});
      setReturnPhotos([]);
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || 'Failed to submit return request');
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  return (
    <PageTransition>
      <MobileLayout showBottomNav={false} showCartBar={true}>
        <div className="w-full pb-24">
          {/* Header */}
          <div className="px-4 py-4 bg-white border-b border-gray-200 sticky top-1 z-30">
            <div className="flex items-center gap-3 mb-3">
              <button
                onClick={() => navigate(-1)}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors"
              >
                <FiArrowLeft className="text-xl text-gray-700" />
              </button>
              <div className="flex-1">
                <h1 className="text-xl font-bold text-gray-800">Order Details</h1>
                <p className="text-sm text-gray-600">Order #{order.id}</p>
              </div>
              <Badge variant={order.status}>{order.status.toUpperCase()}</Badge>
            </div>
          </div>

          <div className="px-4 py-4 space-y-4">
            {/* Delivery Verification Code */}
            {showDeliveryOtpCard && (
              groupOtps.length > 0 ? (
                <div className="space-y-3">
                  {groupOtps.map((g) => (
                    <div key={g.vendorId} className="glass-card rounded-2xl p-4 bg-primary-50 border border-primary-100 overflow-hidden relative">
                      <h2 className="text-base font-bold text-gray-800 mb-1 flex items-center gap-2">
                        <FiShield className="text-primary-600" />
                        Delivery Code · {g.vendorName || 'Seller'}
                      </h2>
                      <p className="text-[11px] text-gray-600 mb-3">
                        Share this 6-digit code with the delivery partner for {g.vendorName || 'this seller'} only after receiving your parcel.
                      </p>
                      <div className="flex justify-center">
                        <div className="bg-white border-2 border-dashed border-primary-200 rounded-xl px-8 py-3 shadow-sm">
                          <span className="text-3xl font-black tracking-[0.3em] text-primary-600 font-mono">
                            {g.deliveryCode}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="glass-card rounded-2xl p-4 bg-primary-50 border border-primary-100 overflow-hidden relative">
                  <div className="absolute -right-4 -top-4 w-20 h-20 bg-primary-500/5 rounded-full blur-2xl" />
                  <h2 className="text-base font-bold text-gray-800 mb-2 flex items-center gap-2">
                    <FiShield className="text-primary-600" />
                    Delivery Code
                  </h2>
                  <p className="text-[11px] text-gray-600 mb-3">
                    Share this 6-digit code with the delivery partner to verify and complete your delivery.
                  </p>
                  <div className="flex justify-center">
                    <div className="bg-white border-2 border-dashed border-primary-200 rounded-xl px-8 py-3 shadow-sm">
                      <span className="text-3xl font-black tracking-[0.3em] text-primary-600 font-mono">
                        {order.deliveryCode || order.userId?.deliveryOtp}
                      </span>
                    </div>
                  </div>
                </div>
              )
            )}

            {/* Return Requests & Live Pickup OTP */}
            {orderReturns.length > 0 && (
              <div className="glass-card rounded-2xl p-4 space-y-3">
                <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
                  <FiRotateCw className="text-primary-600" />
                  Return Requests ({orderReturns.length})
                </h2>
                <div className="space-y-2.5">
                  {orderReturns.map((ret) => (
                    <div key={ret.id || ret._id} className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-gray-800">
                          Return #{String(ret.id || ret._id).slice(-6).toUpperCase()}
                        </span>
                        <Badge variant={ret.status === 'completed' ? 'delivered' : ret.status === 'rejected' ? 'cancelled' : 'pending'}>
                          {String(ret.status || '').replace(/_/g, ' ').toUpperCase()}
                        </Badge>
                      </div>
                      <p className="text-xs text-gray-600">{ret.reason}</p>
                      {ret.status === 'pickup_assigned' && ret.pickupCode && (
                        <div className="rounded-lg p-2.5 border border-primary-200 bg-primary-50 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-gray-800">Return Pickup OTP</p>
                            <p className="text-[11px] text-gray-600">Share when rider collects parcel</p>
                          </div>
                          <span className="font-mono text-lg font-black tracking-[0.2em] text-primary-700 bg-white px-3 py-1 rounded-lg border border-primary-200">
                            {ret.pickupCode}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-t border-gray-200/70">
                        <span>Refund: <strong className="text-gray-800">{formatPrice(ret.refundAmount || 0)}</strong></span>
                        <span className="capitalize">{ret.refundStatus || 'pending'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Order Items */}
            <div className="glass-card rounded-2xl p-4">
              <h2 className="text-base font-bold text-gray-800 mb-4">Order Items</h2>
              {order.vendorItems && order.vendorItems.length > 0 ? (
                <div className="space-y-4">
                  {order.vendorItems.map((vendorGroup) => (
                    <div key={vendorGroup.vendorId} className="space-y-2">
                      {/* Vendor Header */}
                      <div className="flex items-center gap-2 px-3 py-2 bg-primary-50 rounded-lg border border-primary-200/50">
                        <div className="w-5 h-5 rounded-full bg-primary-400 flex items-center justify-center flex-shrink-0">
                          <FiShoppingBag className="text-white text-[10px]" />
                        </div>
                        <span className="text-sm font-bold text-primary-700 flex-1">
                          {vendorGroup.vendorName}
                        </span>
                        <span className="text-xs font-semibold text-primary-600 bg-white px-2 py-0.5 rounded-md">
                          {formatPrice(vendorGroup.subtotal)}
                        </span>
                      </div>
                      {/* Vendor Items */}
                      <div className="space-y-2 pl-2">
                        {vendorGroup.items.map((item, itemIndex) => (
                          <div key={`${item.id}-${itemIndex}-${getVariantSignature(item?.variant || {})}`} className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100 flex-shrink-0">
                              <LazyImage
                                src={item.image}
                                alt={item.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <h3 className="font-semibold text-gray-800 text-sm mb-1">{item.name}</h3>
                              <p className="text-xs text-gray-600">
                                {formatPrice(item.price)} x {item.quantity}
                              </p>
                              {formatVariantLabel(item?.variant) && (
                                <p className="text-[11px] text-gray-500">
                                  {formatVariantLabel(item?.variant)}
                                </p>
                              )}
                            </div>
                            <p className="font-bold text-gray-800 text-sm">
                              {formatPrice(item.price * item.quantity)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  {orderItems.map((item, itemIndex) => (
                    <div key={`${item.id}-${itemIndex}-${getVariantSignature(item?.variant || {})}`} className="flex items-center gap-3">
                      <div className="w-16 h-16 rounded-xl overflow-hidden bg-gray-100 flex-shrink-0">
                        <LazyImage
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-gray-800 text-sm mb-1">{item.name}</h3>
                        <p className="text-xs text-gray-600">
                          {formatPrice(item.price)} x {item.quantity}
                        </p>
                        {formatVariantLabel(item?.variant) && (
                          <p className="text-[11px] text-gray-500">
                            {formatVariantLabel(item?.variant)}
                          </p>
                        )}
                      </div>
                      <p className="font-bold text-gray-800 text-sm">
                        {formatPrice(item.price * item.quantity)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Shipping Address */}
            <div className="glass-card rounded-2xl p-4">
              <h2 className="text-base font-bold text-gray-800 mb-3 flex items-center gap-2">
                <FiMapPin className="text-primary-600" />
                Shipping Address
              </h2>
              <div className="text-sm text-gray-600 space-y-1">
                <p className="font-semibold text-gray-800">{shippingAddress.name || 'N/A'}</p>
                <p>{shippingAddress.address || 'N/A'}</p>
                <p>
                  {shippingAddress.city || 'N/A'}, {shippingAddress.state || 'N/A'}{' '}
                  {shippingAddress.zipCode || 'N/A'}
                </p>
                <p>{shippingAddress.country || 'N/A'}</p>
                <p className="mt-2">Phone: {shippingAddress.phone || 'N/A'}</p>
              </div>
            </div>

            {/* Payment Info */}
            <div className="glass-card rounded-2xl p-4">
              <h2 className="text-base font-bold text-gray-800 mb-3 flex items-center gap-2">
                <FiCreditCard className="text-primary-600" />
                Payment Information
              </h2>
              <div className="text-sm text-gray-600 space-y-2">
                <div className="flex justify-between">
                  <span>Payment Method:</span>
                  <span className="font-semibold text-gray-800 capitalize">
                    {order.paymentMethod === 'emi' ? `EMI (${order.emiDetails?.provider || 'Provider'})` : order.paymentMethod}
                  </span>
                </div>
                {order.downPaymentAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Down Payment:</span>
                    <span className="font-semibold text-gray-800">{formatPrice(order.downPaymentAmount)}</span>
                  </div>
                )}
                {order.trackingNumber && (
                  <div className="flex justify-between">
                    <span>Tracking Number:</span>
                    <span className="font-semibold text-gray-800">{order.trackingNumber}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Order Date:</span>
                  <span className="font-semibold text-gray-800">{formatDate(order.date)}</span>
                </div>
              </div>
            </div>

            {/* Order Summary */}
            <div className="glass-card rounded-2xl p-4">
              <h2 className="text-base font-bold text-gray-800 mb-3">Order Summary</h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-gray-600">
                  <span>Subtotal</span>
                  <span>{formatPrice(order.subtotal)}</span>
                </div>
                {order.discount > 0 && (
                  <div className="flex justify-between text-green-600">
                    <span>Discount</span>
                    <span>-{formatPrice(order.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-gray-600">
                  <span>Shipping</span>
                  <span>{formatPrice(order.shipping)}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Tax</span>
                  <span>{formatPrice(order.tax)}</span>
                </div>
                <div className="flex justify-between text-lg font-bold text-gray-800 pt-2 border-t border-gray-200">
                  <span>Total</span>
                  <span className="text-primary-600">{formatPrice(order.total)}</span>
                </div>
                {order.paymentMethod === 'emi' && (
                  <div className="mt-2 p-2 bg-gray-50 rounded text-[10px] text-gray-500 italic">
                    Note: Total reflects the full order value. EMI schedules are managed by {order.emiDetails?.provider || 'the provider'}.
                  </div>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="space-y-2">
              {canCancelOrder && (
                <button
                  onClick={handleCancel}
                  className="w-full py-3 bg-red-50 text-red-600 rounded-xl font-semibold hover:bg-red-100 transition-colors"
                >
                  Cancel Order
                </button>
              )}
              <button
                onClick={handleReorder}
                className="w-full py-3 gradient-green text-white rounded-xl font-semibold flex items-center justify-center gap-2 hover:shadow-glow-green transition-all"
              >
                <FiRotateCw className="text-lg" />
                Reorder
              </button>
              {canRequestReturn && (
                <button
                  onClick={openReturnModal}
                  className="w-full py-3 bg-amber-50 text-amber-700 rounded-xl font-semibold flex items-center justify-center gap-2 hover:bg-amber-100 transition-colors"
                >
                  <FiPackage className="text-lg" />
                  Request Return
                </button>
              )}
              <button
                onClick={() => navigate(`/track-order/${order.id}`)}
                className="w-full py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold flex items-center justify-center gap-2 hover:bg-gray-200 transition-colors"
              >
                <FiTruck className="text-lg" />
                Track Order
              </button>
            </div>
          </div>
        </div>

        {showReturnModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center sm:justify-center"
            onClick={() => setShowReturnModal(false)}
          >
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-4 sm:p-5"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-800">Request Return</h3>
                <button
                  onClick={() => setShowReturnModal(false)}
                  className="p-2 rounded-full hover:bg-gray-100"
                >
                  <FiX className="text-gray-600" />
                </button>
              </div>

              {returnableVendors.length > 1 && (
                <div className="mb-4">
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Select Vendor
                  </label>
                  <select
                    value={returnVendorId}
                    onChange={(e) => {
                      const nextVendor = e.target.value;
                      setReturnVendorId(nextVendor);
                      initReturnItemsSelection(nextVendor);
                    }}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">Choose vendor</option>
                    {returnableVendors.map((vendor) => (
                      <option key={vendor.id} value={vendor.id}>
                        {vendor.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(() => {
                const activeVendor = returnVendorId || (returnableVendors.length === 1 ? returnableVendors[0].id : '');
                const candidateItems = activeVendor || returnableVendors.length === 1 ? getReturnableItemsForVendor(activeVendor) : [];
                if (!candidateItems.length) return null;
                return (
                  <div className="mb-4">
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Items to Return
                    </label>
                    <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-gray-50 max-h-44 overflow-y-auto">
                      {candidateItems.map((it) => {
                        const selectedQty = Number(returnItems[it.itemKey] || 0);
                        const checked = selectedQty > 0;
                        return (
                          <div key={it.itemKey} className="flex items-center justify-between gap-2 px-3 py-2">
                            <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => setReturnItems((prev) => ({
                                  ...prev,
                                  [it.itemKey]: e.target.checked ? it.maxQty : 0,
                                }))}
                                className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-gray-800 truncate">{it.name}</p>
                                <p className="text-[11px] text-gray-500">Max qty: {it.maxQty}</p>
                              </div>
                            </label>
                            {checked && it.maxQty > 1 && (
                              <select
                                value={selectedQty}
                                onChange={(e) => setReturnItems((prev) => ({
                                  ...prev,
                                  [it.itemKey]: Number(e.target.value),
                                }))}
                                className="text-xs rounded-lg border border-gray-200 bg-white px-2 py-1 font-semibold text-gray-800"
                              >
                                {Array.from({ length: it.maxQty }, (_, idx) => idx + 1).map((q) => (
                                  <option key={q} value={q}>Qty {q}</option>
                                ))}
                              </select>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              <div className="mb-4">
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Reason
                </label>
                <textarea
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="Describe the issue briefly"
                />
              </div>

              <div className="mb-4">
                <ReturnPhotoPicker files={returnPhotos} onChange={setReturnPhotos} onError={(msg) => toast.error(msg)} />
              </div>

              <button
                onClick={handleRequestReturn}
                disabled={isSubmittingReturn}
                className="w-full py-3 gradient-green text-white rounded-xl font-semibold disabled:opacity-70"
              >
                {isSubmittingReturn ? 'Submitting...' : 'Submit Return Request'}
              </button>
            </motion.div>
          </motion.div>
        )}
      </MobileLayout>
    </PageTransition>
  );
};

export default MobileOrderDetail;




