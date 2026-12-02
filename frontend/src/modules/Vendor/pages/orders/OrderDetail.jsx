import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
    FiArrowLeft,
    FiPackage,
    FiMapPin,
    FiUser,
    FiUserCheck,
    FiDollarSign,
    FiCheck,
    FiTruck,
    FiX,
    FiClock,
    FiPhone,
    FiPlus,
    FiSend,
    FiKey,
} from 'react-icons/fi';
import { motion } from 'framer-motion';
import { useVendorAuthStore } from '../../store/vendorAuthStore';
import {
    getVendorOrderById,
    updateVendorOrderStatus,
    shipVendorOrder,
    refreshVendorOrderTracking,
    getVendorDeliveryBoys,
    getVendorDeliverySettings,
    sendVendorManualDelivery,
    completeVendorManualDelivery,
    resendVendorManualDeliveryOtp,
    resendVendorSellerPickupOtp,
} from '../../services/vendorService';
import { formatPrice, getPlaceholderImage } from '../../../../shared/utils/helpers';
import Badge from '../../../../shared/components/Badge';
import ShipmentTracking from '../../../../shared/components/ShipmentTracking';
import toast from 'react-hot-toast';

const DEFAULT_PACKAGE = { weight: '0.5', length: '20', breadth: '15', height: '10' };
const EMPTY_NEW_RIDER = {
    name: '',
    phone: '',
    email: '',
    password: '',
    vehicleType: 'Bike',
    vehicleNumber: '',
    address: '',
};
const ACTIVE_SHIPMENT = ['booked', 'in_transit', 'out_for_delivery'];

const ACCEPT_WINDOW_MS = 24 * 60 * 60 * 1000;

const CANCEL_REASONS = [
    'Out of stock',
    'Price or listing error',
    'Cannot ship to this address',
    'Other',
];

const STATUS_LABEL = {
    pending: 'New: accept or decline',
    processing: 'Accepted: packing',
    shipped: 'With the courier',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
};

const SELLER_EVENTS = {
    processing: 'You accepted the order',
    shipped: 'Parcel picked up for delivery',
    delivered: 'Your items were delivered',
    cancelled: 'You cancelled your items',
    return_approved: 'You approved the return',
    return_completed: 'Return received, refund started',
};
const SHIPMENT_EVENTS = {
    booked: 'Courier booked, waiting for pickup',
    in_transit: 'Courier picked up the parcel',
    out_for_delivery: 'Out for delivery',
    delivered: 'Courier delivered the parcel',
    rto: 'Courier is returning the parcel to you',
    cancelled: 'Courier booking cancelled',
    failed: 'Courier reported the parcel lost or damaged',
};
const DELIVERY_EVENTS = {
    rider_assigned: 'Delivery boy assigned',
    rider_reassigned: 'Delivery boy reassigned',
    rider_unassigned: 'Delivery boy unassigned',
    rider_accepted: 'Delivery boy accepted the assignment',
    rider_rejected: 'Delivery boy declined the assignment',
};
const ORDER_EVENTS = {
    pending: 'Order placed',
    shipped: 'Order on the way to the customer',
    delivered: 'Delivered to the customer',
    cancelled: 'Order cancelled',
    returned: 'Order returned',
};

const timeLeft = (deadline) => {
    const ms = deadline - Date.now();
    if (ms <= 0) return null;
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

const OrderDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { vendor } = useVendorAuthStore();

    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [updatingStatus, setUpdatingStatus] = useState(false);

    const vendorId = vendor?.id;
    const shippingAddress = order?.shippingAddress ?? order?.address ?? null;
    const customerName =
        order?.customer?.name ??
        order?.userId?.name ??
        order?.guestInfo?.name ??
        'Guest';
    const customerEmail =
        order?.customer?.email ??
        order?.userId?.email ??
        order?.guestInfo?.email ??
        'N/A';

    useEffect(() => {
        if (!id || !vendorId) return;

        const fetchOrder = async () => {
            setLoading(true);
            try {
                const res = await getVendorOrderById(id);
                const data = res?.data ?? res;
                setOrder(data ?? null);
            } catch {
                // api.js shows toast
                setOrder(null);
            } finally {
                setLoading(false);
            }
        };

        fetchOrder();
    }, [id, vendorId]);

    const [cancelOpen, setCancelOpen] = useState(false);
    const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
    const [cancelNote, setCancelNote] = useState('');

    const [defaultDeliveryMode, setDefaultDeliveryMode] = useState(vendor?.deliveryMode === 'manual' ? 'manual' : 'shiprocket');
    const [shipOpen, setShipOpen] = useState(false);
    const [dispatchMethod, setDispatchMethod] = useState(vendor?.deliveryMode === 'manual' ? 'manual' : 'shiprocket');
    const [pkg, setPkg] = useState(DEFAULT_PACKAGE);
    const [booking, setBooking] = useState(false);
    const [syncing, setSyncing] = useState(false);

    const [deliveryBoys, setDeliveryBoys] = useState([]);
    const [loadingRiders, setLoadingRiders] = useState(false);
    const [selectedRiderId, setSelectedRiderId] = useState('');
    const [createNewRider, setCreateNewRider] = useState(false);
    const [newRider, setNewRider] = useState(EMPTY_NEW_RIDER);
    const [dispatchNow, setDispatchNow] = useState(false);
    const [manualNote, setManualNote] = useState('');
    const [dispatchingManual, setDispatchingManual] = useState(false);

    const [otpPanelOpen, setOtpPanelOpen] = useState(false);
    const [deliveryOtpInput, setDeliveryOtpInput] = useState('');
    const [completingDelivery, setCompletingDelivery] = useState(false);
    const [resendingOtp, setResendingOtp] = useState(false);
    const [resendingPickupOtp, setResendingPickupOtp] = useState(false);

    const loadDeliveryRiders = async () => {
        setLoadingRiders(true);
        try {
            const res = await getVendorDeliveryBoys({ status: 'active', limit: 100 });
            const list = res?.data?.deliveryBoys ?? res?.deliveryBoys ?? [];
            setDeliveryBoys(list);
            if (list.length === 0) {
                setCreateNewRider(true);
            } else if (!selectedRiderId) {
                setSelectedRiderId(String(list[0].id || list[0]._id));
            }
        } catch {
            // api.js handles toast
        } finally {
            setLoadingRiders(false);
        }
    };

    useEffect(() => {
        if (!vendorId) return;
        getVendorDeliverySettings()
            .then((res) => {
                const mode = (res?.data ?? res)?.deliveryMode === 'manual' ? 'manual' : 'shiprocket';
                setDefaultDeliveryMode(mode);
            })
            .catch(() => {});
        loadDeliveryRiders();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vendorId]);

    const openDispatchPanel = (preferredMode = defaultDeliveryMode) => {
        setDispatchMethod(preferredMode === 'manual' ? 'manual' : 'shiprocket');
        setShipOpen(true);
        if (preferredMode === 'manual') {
            loadDeliveryRiders();
        }
    };

    const refresh = async () => {
        const res = await getVendorOrderById(id);
        setOrder((res?.data ?? res) || null);
    };

    const submitShip = async () => {
        setBooking(true);
        try {
            const res = await shipVendorOrder(order.orderId ?? order._id, pkg);
            setOrder((res?.data ?? res) || order);
            setShipOpen(false);
            toast.success('Courier booked. Print the label and keep the parcel ready for pickup.');
        } catch {
            // api.js shows toast
        } finally {
            setBooking(false);
        }
    };

    const submitManualDelivery = async (e) => {
        e.preventDefault();
        if (!order) return;
        if (createNewRider) {
            if (!newRider.name.trim() || !newRider.phone.trim() || !newRider.email.trim() || !newRider.password.trim()) {
                toast.error('Fill in delivery boy name, phone, email, and password.');
                return;
            }
            if (newRider.password.trim().length < 6) {
                toast.error('Delivery boy password must be at least 6 characters.');
                return;
            }
        } else if (!selectedRiderId) {
            toast.error('Please select a delivery boy or create a new one.');
            return;
        }

        setDispatchingManual(true);
        try {
            const payload = createNewRider
                ? {
                    createNew: true,
                    newDeliveryBoy: {
                        name: newRider.name.trim(),
                        phone: newRider.phone.trim(),
                        email: newRider.email.trim(),
                        password: newRider.password,
                        vehicleType: newRider.vehicleType || 'Bike',
                        vehicleNumber: newRider.vehicleNumber.trim(),
                        address: newRider.address.trim(),
                    },
                    dispatchNow,
                    note: manualNote.trim(),
                }
                : {
                    deliveryBoyId: selectedRiderId,
                    dispatchNow,
                    note: manualNote.trim(),
                };

            const res = await sendVendorManualDelivery(order.orderId ?? order._id, payload);
            const data = res?.data ?? res;
            if (data?.order) setOrder(data.order);
            else await refresh();

            if (createNewRider) {
                setNewRider(EMPTY_NEW_RIDER);
                setCreateNewRider(false);
                loadDeliveryRiders();
            }
            setManualNote('');
            setShipOpen(false);
            toast.success(
                dispatchNow
                    ? 'Manual delivery dispatched. Customer has been sent their 6-digit delivery code.'
                    : 'Delivery boy assigned. Once they accept, share the Seller Pickup OTP shown here.'
            );
        } catch {
            // api.js handles toast
        } finally {
            setDispatchingManual(false);
        }
    };

    const handleResendPickupOtp = async () => {
        if (!order || resendingPickupOtp) return;
        setResendingPickupOtp(true);
        try {
            const res = await resendVendorSellerPickupOtp(order.orderId ?? order._id);
            const code = res?.data?.sellerPickupCode ?? res?.sellerPickupCode;
            if (code) {
                setOrder((prev) => prev ? {
                    ...prev,
                    vendorItems: (prev.vendorItems || []).map((vi) =>
                        String(vi.vendorId) === String(vendorId) ? { ...vi, sellerPickupCode: code } : vi
                    ),
                } : prev);
            } else {
                await refresh();
            }
            toast.success('New Seller Pickup OTP generated');
        } catch {
            // api.js handles toast
        } finally {
            setResendingPickupOtp(false);
        }
    };

    const handleResendManualOtp = async () => {
        if (!order || resendingOtp) return;
        setResendingOtp(true);
        try {
            const res = await resendVendorManualDeliveryOtp(order.orderId ?? order._id);
            toast.success(res?.message || 'Delivery code sent to customer');
        } catch {
            // api.js handles toast
        } finally {
            setResendingOtp(false);
        }
    };

    const handleCompleteManualDelivery = async (e) => {
        e.preventDefault();
        if (!/^\d{6}$/.test(deliveryOtpInput.trim())) {
            toast.error('Enter the 6-digit customer delivery code.');
            return;
        }
        setCompletingDelivery(true);
        try {
            const res = await completeVendorManualDelivery(order.orderId ?? order._id, deliveryOtpInput.trim());
            setOrder((res?.data ?? res) || order);
            setOtpPanelOpen(false);
            setDeliveryOtpInput('');
            toast.success('Manual delivery completed.');
        } catch {
            // api.js handles toast
        } finally {
            setCompletingDelivery(false);
        }
    };

    const syncTracking = async () => {
        setSyncing(true);
        try {
            const res = await refreshVendorOrderTracking(order.orderId ?? order._id);
            setOrder((res?.data ?? res) || order);
        } catch {
            // api.js shows toast
        } finally {
            setSyncing(false);
        }
    };

    const handleStatusChange = async (newStatus, reason) => {
        if (!order) return;
        setUpdatingStatus(true);
        try {
            await updateVendorOrderStatus(order.orderId ?? order._id, newStatus, reason);
            await refresh();
            toast.success(
                newStatus === 'processing'
                    ? (order.deliveryBoyId ? 'Order accepted.' : 'Order accepted — choose Manual Delivery or Shiprocket below.')
                    : newStatus === 'shipped'
                        ? 'Marked as handed to the delivery partner'
                        : 'Your items were cancelled and the customer was told'
            );
            setCancelOpen(false);
            if (newStatus === 'processing' && !order.deliveryBoyId) {
                openDispatchPanel(defaultDeliveryMode);
            }
        } catch {
            // api.js shows toast
        } finally {
            setUpdatingStatus(false);
        }
    };

    const submitCancel = () => {
        const reason = cancelReason === 'Other' ? cancelNote.trim() : [cancelReason, cancelNote.trim()].filter(Boolean).join(': ');
        if (!reason) {
            toast.error('Please tell the customer why');
            return;
        }
        handleStatusChange('cancelled', reason);
    };

    const vendorItem = order?.vendorItems?.find(
        (vi) => vi.vendorId?.toString() === vendorId?.toString()
    );
    const currentStatus = String(vendorItem?.status ?? order?.status ?? 'pending').toLowerCase();
    const acceptBy = order?.createdAt ? new Date(order.createdAt).getTime() + ACCEPT_WINDOW_MS : null;
    const acceptLeft = currentStatus === 'pending' && acceptBy ? timeLeft(acceptBy) : null;
    const shipment = vendorItem?.shipment;
    const shipmentActive = ACTIVE_SHIPMENT.includes(shipment?.status);
    const vendorRider = vendorItem?.deliveryBoyId && typeof vendorItem.deliveryBoyId === 'object' ? vendorItem.deliveryBoyId : null;
    const rootRider = order?.deliveryBoyId && typeof order.deliveryBoyId === 'object' ? order.deliveryBoyId : null;
    const isVendorManual = vendorItem?.deliveryMethod === 'manual' || Boolean(vendorItem?.deliveryBoyId);
    const usesAdminRider = Boolean(
        order?.deliveryBoyId
        && !isVendorManual
        && (!rootRider?.vendorId || String(rootRider.vendorId) !== String(vendorId))
    );
    const isRejectedRider = vendorItem?.riderAcceptance?.status === 'rejected' && !vendorItem?.deliveryBoyId;
    const assignedManualRider = isRejectedRider
        ? null
        : (vendorRider || (isVendorManual ? rootRider : null) || (vendorItem?.manualDelivery?.deliveryBoyName
            ? {
                name: vendorItem.manualDelivery.deliveryBoyName,
                phone: vendorItem.manualDelivery.deliveryBoyPhone,
                vehicleType: vendorItem.manualDelivery.vehicleType,
                vehicleNumber: vendorItem.manualDelivery.vehicleNumber,
            }
            : null));
    const canBookCourier = currentStatus === 'processing' && !usesAdminRider && !isVendorManual && !shipmentActive;
    const canChooseDispatch = currentStatus === 'processing' && !usesAdminRider && !shipmentActive;
    const statusText = currentStatus === 'shipped' && (isVendorManual || usesAdminRider)
        ? 'Out for delivery (manual / rider)'
        : (STATUS_LABEL[currentStatus] || currentStatus);
    const events = (order?.statusHistory || [])
        .filter((h) => (['vendor', 'shipment', 'delivery'].includes(h.scope)
            ? (!h.vendorId || String(h.vendorId) === String(vendorId))
            : (h.scope || 'order') === 'order'))
        .map((h) => ({
            ...h,
            text: h.scope === 'vendor'
                ? SELLER_EVENTS[h.to]
                : h.scope === 'shipment'
                    ? SHIPMENT_EVENTS[h.to]
                    : h.scope === 'delivery'
                        ? DELIVERY_EVENTS[h.to]
                        : ORDER_EVENTS[h.to],
        }))
        .filter((h) => h.text)
        .reverse();

    const shouldAutoRefresh =
        shipmentActive ||
        (currentStatus === 'processing' && (isVendorManual || usesAdminRider)) ||
        currentStatus === 'shipped';

    // Live updates while courier or manual rider is handling the parcel.
    useEffect(() => {
        if (!shouldAutoRefresh) return undefined;
        const t = setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            refresh().catch(() => {});
        }, 15000);
        return () => clearInterval(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shouldAutoRefresh, id]);

    // Items this vendor sold in this order
    const vendorItems = vendorItem?.items ?? [];
    const vendorSubtotal = vendorItem?.subtotal ?? 0;

    const handleBack = () => {
        if (window.history.length > 1) {
            navigate(-1);
        } else {
            navigate('/vendor/orders/all-orders');
        }
    };

    if (loading) {
        return (
            <div className="p-6 text-center">
                <p className="text-gray-500">Loading order details...</p>
            </div>
        );
    }

    if (!order) {
        return (
            <div className="p-6 text-center space-y-3">
                <p className="text-gray-700 font-semibold">Order not found</p>
                <p className="text-sm text-gray-500">
                    Order #{id} may not belong to your store.
                </p>
                <button
                    type="button"
                    onClick={handleBack}
                    className="inline-block text-blue-600 hover:underline text-sm cursor-pointer"
                >
                    ← Back to Orders
                </button>
            </div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
        >
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={handleBack}
                        className="p-2 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                        title="Back to Orders"
                    >
                        <FiArrowLeft className="text-gray-600 text-lg" />
                    </button>
                    <div>
                        <h1 className="text-2xl font-bold text-gray-800">
                            Order #{order.orderId ?? order._id}
                        </h1>
                        <p className="text-sm text-gray-500">
                            Placed on{' '}
                            {order.createdAt
                                ? new Date(order.createdAt).toLocaleDateString()
                                : '—'}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {currentStatus === 'pending' && (
                        <>
                            <button
                                type="button"
                                disabled={updatingStatus}
                                onClick={() => handleStatusChange('processing')}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
                            >
                                <FiCheck /> Accept order
                            </button>
                            <button
                                type="button"
                                disabled={updatingStatus}
                                onClick={() => setCancelOpen(true)}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-gray-700 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
                            >
                                <FiX /> Can't fulfil
                            </button>
                        </>
                    )}
                    {currentStatus === 'processing' && (
                        <>
                            {usesAdminRider ? (
                                <button
                                    type="button"
                                    disabled={updatingStatus}
                                    onClick={() => handleStatusChange('shipped')}
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
                                >
                                    <FiTruck /> Handed to rider
                                </button>
                            ) : isVendorManual && vendorItem?.deliveryBoyId ? (
                                <>
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 text-xs font-semibold">
                                        {vendorItem?.riderAcceptance?.status === 'accepted'
                                            ? 'Rider accepted · status updates automatically on Pickup OTP'
                                            : 'Waiting for rider acceptance · auto-updates'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => openDispatchPanel('manual')}
                                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-primary-300 text-primary-700 text-sm font-medium hover:bg-primary-50"
                                    >
                                        <FiUserCheck /> Change rider
                                    </button>
                                </>
                            ) : canChooseDispatch ? (
                                <button
                                    type="button"
                                    disabled={booking || dispatchingManual}
                                    onClick={() => openDispatchPanel(defaultDeliveryMode)}
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
                                >
                                    <FiTruck /> {defaultDeliveryMode === 'manual' ? 'Assign Manual / Shiprocket' : 'Ship / Assign Delivery'}
                                </button>
                            ) : (
                                <span className="text-sm text-gray-500">Shiprocket booked · status updates automatically</span>
                            )}
                            <button
                                type="button"
                                disabled={updatingStatus}
                                onClick={() => setCancelOpen(true)}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-gray-700 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
                            >
                                <FiX /> Cancel my items
                            </button>
                        </>
                    )}
                    {['shipped', 'delivered', 'cancelled'].includes(currentStatus) && (
                        <span className="text-sm text-gray-500">{statusText}</span>
                    )}
                </div>
            </div>

            {acceptLeft && (
                <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <FiClock className="flex-shrink-0" />
                    <span>Accept within <strong>{acceptLeft}</strong>. Orders not accepted in 24 hours are flagged to the BigMol team.</span>
                </div>
            )}
            {currentStatus === 'pending' && acceptBy && !acceptLeft && (
                <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                    <FiClock className="flex-shrink-0" />
                    <span>This order is past the 24-hour acceptance window. Accept or decline it now.</span>
                </div>
            )}

            {vendorItem?.shippingMethod && vendorItem.shippingMethod !== 'standard' && (
                <div className={`rounded-xl border p-4 text-sm ${vendorItem.shippingMethod === 'same_day' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900'}`}>
                    <p className="font-semibold">
                        {vendorItem.shippingMethod === 'same_day' ? 'Same-day delivery' : 'Express delivery'} paid by the customer
                        {vendorItem.estimatedDeliveryTo ? ` · promised by ${new Date(vendorItem.estimatedDeliveryTo).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}
                    </p>
                    <p className="mt-1">
                        {vendorItem.shippingMethod === 'same_day'
                            ? 'Pack it today. The marketplace assigns a local delivery partner who collects it from your pickup address; do not book a courier.'
                            : 'Pack and book the courier as soon as possible to meet the promised date.'}
                    </p>
                </div>
            )}

            {shipOpen && (
                <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <p className="font-semibold text-gray-800">Choose Delivery Method</p>
                            <p className="text-xs text-gray-500">
                                Default is {defaultDeliveryMode === 'manual' ? 'Manual Delivery' : 'Shiprocket'}. You can pick either for this order.
                            </p>
                        </div>
                        <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
                            <button
                                type="button"
                                disabled={!canBookCourier}
                                onClick={() => setDispatchMethod('shiprocket')}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                                    dispatchMethod === 'shiprocket'
                                        ? 'bg-white text-primary-700 shadow-sm'
                                        : 'text-gray-600 hover:text-gray-800'
                                } ${!canBookCourier ? 'opacity-40 cursor-not-allowed' : ''}`}
                            >
                                Shiprocket Courier
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setDispatchMethod('manual');
                                    loadDeliveryRiders();
                                }}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                                    dispatchMethod === 'manual'
                                        ? 'bg-white text-primary-700 shadow-sm'
                                        : 'text-gray-600 hover:text-gray-800'
                                }`}
                            >
                                Manual Delivery
                            </button>
                        </div>
                    </div>

                    {dispatchMethod === 'shiprocket' && canBookCourier ? (
                        <div className="space-y-3 pt-2 border-t border-gray-100">
                            <p className="text-sm text-gray-500">
                                Weigh the packed box. The courier is booked through Shiprocket and picks up from your default pickup address.
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {[
                                    ['weight', 'Weight (kg)', '0.01'],
                                    ['length', 'Length (cm)', '0.5'],
                                    ['breadth', 'Breadth (cm)', '0.5'],
                                    ['height', 'Height (cm)', '0.5'],
                                ].map(([key, label, step]) => (
                                    <label key={key} className="text-sm">
                                        <span className="text-gray-600">{label}</span>
                                        <input
                                            type="number"
                                            min={step}
                                            step={step}
                                            value={pkg[key]}
                                            onChange={(e) => setPkg((p) => ({ ...p, [key]: e.target.value }))}
                                            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                                        />
                                    </label>
                                ))}
                            </div>
                            <div className="flex gap-2 justify-end">
                                <button type="button" onClick={() => setShipOpen(false)} className="px-4 py-2 rounded-lg text-sm text-gray-700 hover:bg-gray-100">Cancel</button>
                                <button type="button" disabled={booking} onClick={submitShip} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50">
                                    <FiTruck /> {booking ? 'Booking courier…' : 'Book Shiprocket courier'}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={submitManualDelivery} className="space-y-4 pt-2 border-t border-gray-100">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-sm text-gray-600">
                                    Assign one of your delivery boys or create a new delivery boy account for this order.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setCreateNewRider((v) => !v)}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
                                >
                                    <FiPlus />
                                    {createNewRider ? 'Choose existing delivery boy' : 'Create new delivery boy'}
                                </button>
                            </div>

                            {!createNewRider ? (
                                <div>
                                    <label className="block text-xs font-semibold text-gray-700 mb-1">Select Delivery Boy</label>
                                    {loadingRiders ? (
                                        <p className="text-sm text-gray-500">Loading your delivery boys...</p>
                                    ) : deliveryBoys.length === 0 ? (
                                        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                            No active delivery boys found. Create one below.
                                        </p>
                                    ) : (
                                        <select
                                            value={selectedRiderId}
                                            onChange={(e) => setSelectedRiderId(e.target.value)}
                                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                                        >
                                            <option value="">-- Select a delivery boy --</option>
                                            {deliveryBoys.map((boy) => (
                                                <option key={boy.id || boy._id} value={boy.id || boy._id}>
                                                    {boy.name} · {boy.phone} ({boy.vehicleType || 'Bike'}{boy.vehicleNumber ? ` - ${boy.vehicleNumber}` : ''}) · {boy.onlineStatus === 'offline' ? 'Offline' : 'Available'}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 p-3 rounded-lg border border-gray-200">
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Rider Name *</label>
                                        <input
                                            type="text"
                                            required
                                            value={newRider.name}
                                            onChange={(e) => setNewRider((r) => ({ ...r, name: e.target.value }))}
                                            placeholder="Full name"
                                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Phone *</label>
                                        <input
                                            type="tel"
                                            required
                                            value={newRider.phone}
                                            onChange={(e) => setNewRider((r) => ({ ...r, phone: e.target.value }))}
                                            placeholder="Mobile number"
                                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Email (for delivery app login) *</label>
                                        <input
                                            type="email"
                                            required
                                            value={newRider.email}
                                            onChange={(e) => setNewRider((r) => ({ ...r, email: e.target.value }))}
                                            placeholder="rider@example.com"
                                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Password *</label>
                                        <input
                                            type="password"
                                            required
                                            minLength={6}
                                            value={newRider.password}
                                            onChange={(e) => setNewRider((r) => ({ ...r, password: e.target.value }))}
                                            placeholder="Min 6 characters"
                                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Vehicle Type</label>
                                        <select
                                            value={newRider.vehicleType}
                                            onChange={(e) => setNewRider((r) => ({ ...r, vehicleType: e.target.value }))}
                                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                                        >
                                            <option value="Bike">Bike</option>
                                            <option value="Scooter">Scooter</option>
                                            <option value="Car">Car</option>
                                            <option value="Van">Van</option>
                                            <option value="Cycle">Cycle</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-700 mb-1">Vehicle Number</label>
                                        <input
                                            type="text"
                                            value={newRider.vehicleNumber}
                                            onChange={(e) => setNewRider((r) => ({ ...r, vehicleNumber: e.target.value }))}
                                            placeholder="e.g. MH01AB1234"
                                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                                        />
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-semibold text-gray-700 mb-1">Delivery Note (optional)</label>
                                <input
                                    type="text"
                                    value={manualNote}
                                    onChange={(e) => setManualNote(e.target.value)}
                                    placeholder="Instructions for rider or customer"
                                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                                />
                            </div>

                            {currentStatus === 'processing' && (
                                <label className="flex items-center gap-2 text-sm text-gray-700">
                                    <input
                                        type="checkbox"
                                        checked={dispatchNow}
                                        onChange={(e) => setDispatchNow(e.target.checked)}
                                    />
                                    <span>Already handed over at store (skip rider acceptance &amp; pickup OTP, dispatch now)</span>
                                </label>
                            )}

                            <div className="flex gap-2 justify-end">
                                <button type="button" onClick={() => setShipOpen(false)} className="px-4 py-2 rounded-lg text-sm text-gray-700 hover:bg-gray-100">Cancel</button>
                                <button
                                    type="submit"
                                    disabled={dispatchingManual}
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 disabled:opacity-50"
                                >
                                    <FiSend />
                                    {dispatchingManual
                                        ? 'Saving…'
                                        : currentStatus === 'shipped'
                                            ? 'Reassign delivery boy'
                                            : dispatchNow
                                                ? (createNewRider ? 'Create rider & dispatch' : 'Send manual delivery')
                                                : (createNewRider ? 'Create & assign rider' : 'Assign delivery boy')}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            )}

            {cancelOpen && (
                <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
                    <p className="font-semibold text-gray-800">Why can't you fulfil these items?</p>
                    <p className="text-sm text-gray-500">The customer sees this reason and is refunded for your items automatically. Stock goes back to your inventory.</p>
                    <select
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    >
                        {CANCEL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                    <textarea
                        value={cancelNote}
                        onChange={(e) => setCancelNote(e.target.value)}
                        rows={2}
                        placeholder={cancelReason === 'Other' ? 'Tell the customer why' : 'Add a note (optional)'}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                    <div className="flex gap-2 justify-end">
                        <button type="button" onClick={() => setCancelOpen(false)} className="px-4 py-2 rounded-lg text-sm text-gray-700 hover:bg-gray-100">Keep order</button>
                        <button type="button" disabled={updatingStatus} onClick={submitCancel} className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50">Cancel my items</button>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Main Content */}
                <div className="lg:col-span-2 space-y-6">
                    {/* Order Items */}
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        <div className="p-4 border-b border-gray-200">
                            <h2 className="font-semibold text-gray-800 flex items-center gap-2">
                                <FiPackage />
                                Your Items in this Order
                            </h2>
                        </div>
                        <div className="divide-y divide-gray-200">
                            {vendorItems.length > 0 ? (
                                vendorItems.map((item, index) => (
                                    <div key={index} className="p-4 flex gap-4">
                                        <div className="w-16 h-16 bg-gray-100 rounded-lg overflow-hidden flex-shrink-0">
                                            <img
                                                src={item.image}
                                                alt={item.name}
                                                className="w-full h-full object-cover"
                                                onError={(e) => {
                                                    e.target.src =
                                                        getPlaceholderImage(64, 64, "P");
                                                }}
                                            />
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex justify-between items-start">
                                                <div>
                                                    <h3 className="font-medium text-gray-800">
                                                        {item.name}
                                                    </h3>
                                                    <p className="text-sm text-gray-500">
                                                        Qty: {item.quantity}
                                                    </p>
                                                </div>
                                                <p className="font-semibold text-gray-800">
                                                    {formatPrice(
                                                        (item.price ?? 0) * (item.quantity ?? 1)
                                                    )}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="p-6 text-center text-gray-500 text-sm">
                                    No item details available for this order.
                                </div>
                            )}
                        </div>
                        {vendorSubtotal > 0 && (
                            <div className="p-4 border-t border-gray-200 flex justify-end">
                                <div className="text-right">
                                    <p className="text-sm text-gray-500">
                                        Your subtotal
                                    </p>
                                    <p className="text-lg font-bold text-gray-800">
                                        {formatPrice(vendorSubtotal)}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    <ShipmentTracking shipment={shipment} onRefresh={syncTracking} refreshing={syncing} />

                    {vendorItem?.riderAcceptance?.status === 'rejected' && currentStatus === 'processing' && !vendorItem?.deliveryBoyId && (
                        <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <p className="font-semibold text-red-900 text-sm">
                                    Delivery boy declined this order
                                    {vendorItem.manualDelivery?.deliveryBoyName ? ` (${vendorItem.manualDelivery.deliveryBoyName})` : ''}
                                </p>
                                {vendorItem.riderAcceptance?.rejectionReason && (
                                    <p className="text-xs text-red-700 mt-0.5">Reason: {vendorItem.riderAcceptance.rejectionReason}</p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => openDispatchPanel('manual')}
                                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                            >
                                Assign another rider
                            </button>
                        </div>
                    )}

                    {usesAdminRider && currentStatus === 'processing' && vendorItem?.sellerPickupCode && (
                        <div className="rounded-xl border border-purple-200 bg-purple-50 p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <p className="font-semibold text-purple-900 text-sm">Seller Pickup OTP</p>
                                <button
                                    type="button"
                                    disabled={resendingPickupOtp}
                                    onClick={handleResendPickupOtp}
                                    className="text-xs font-semibold text-purple-700 hover:underline disabled:opacity-50"
                                >
                                    {resendingPickupOtp ? 'Refreshing…' : 'Regenerate code'}
                                </button>
                            </div>
                            <p className="text-xs text-purple-800">
                                Share this 6-digit code with the delivery partner when handing over the parcel:
                            </p>
                            <p className="text-2xl font-mono font-bold tracking-[0.3em] text-purple-900 bg-white inline-block px-4 py-2 rounded-lg border border-purple-200">
                                {vendorItem.sellerPickupCode}
                            </p>
                        </div>
                    )}

                    {isVendorManual && assignedManualRider && (
                        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                                <h2 className="font-semibold text-gray-800 flex items-center gap-2">
                                    <FiUserCheck className="text-primary-600" /> Manual Delivery Partner
                                </h2>
                                <Badge
                                    variant={
                                        currentStatus === 'delivered'
                                            ? 'success'
                                            : currentStatus === 'shipped'
                                                ? 'info'
                                                : vendorItem?.riderAcceptance?.status === 'accepted'
                                                    ? 'info'
                                                    : 'warning'
                                    }
                                >
                                    {currentStatus === 'delivered'
                                        ? 'Delivered'
                                        : currentStatus === 'shipped'
                                            ? 'Out for delivery'
                                            : vendorItem?.riderAcceptance?.status === 'accepted'
                                                ? 'Accepted · waiting for pickup'
                                                : 'Waiting for rider to accept'}
                                </Badge>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                                <div>
                                    <p className="text-xs text-gray-500">Delivery Boy</p>
                                    <p className="font-semibold text-gray-800">{assignedManualRider.name}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500">Phone</p>
                                    <a href={`tel:${assignedManualRider.phone}`} className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline">
                                        <FiPhone className="text-xs" /> {assignedManualRider.phone}
                                    </a>
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500">Vehicle</p>
                                    <p className="font-medium text-gray-800">
                                        {assignedManualRider.vehicleType || 'Bike'}
                                        {assignedManualRider.vehicleNumber ? ` (${assignedManualRider.vehicleNumber})` : ''}
                                    </p>
                                </div>
                            </div>
                            {currentStatus === 'processing' && vendorItem?.riderAcceptance?.status === 'accepted' && (
                                <div className="rounded-lg border border-purple-200 bg-purple-50 p-3 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs font-semibold text-purple-900">Seller Pickup OTP (for parcel handover)</p>
                                        <button
                                            type="button"
                                            disabled={resendingPickupOtp}
                                            onClick={handleResendPickupOtp}
                                            className="text-xs font-semibold text-purple-700 hover:underline disabled:opacity-50"
                                        >
                                            {resendingPickupOtp ? 'Refreshing…' : 'Regenerate OTP'}
                                        </button>
                                    </div>
                                    {vendorItem.sellerPickupCode ? (
                                        <p className="text-2xl font-mono font-bold tracking-[0.3em] text-purple-900 bg-white inline-block px-4 py-1.5 rounded-lg border border-purple-200">
                                            {vendorItem.sellerPickupCode}
                                        </p>
                                    ) : (
                                        <p className="text-xs text-purple-800">Tap &quot;Regenerate OTP&quot; to get a pickup verification code.</p>
                                    )}
                                </div>
                            )}
                            {vendorItem?.manualDelivery?.note && (
                                <p className="text-xs text-gray-600 bg-gray-50 rounded-lg px-3 py-2">
                                    Note: {vendorItem.manualDelivery.note}
                                </p>
                            )}
                            {['processing', 'shipped'].includes(currentStatus) && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => openDispatchPanel('manual')}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                                    >
                                        <FiUserCheck /> Reassign rider
                                    </button>
                                    {currentStatus === 'shipped' && (
                                        <>
                                            <button
                                                type="button"
                                                disabled={resendingOtp}
                                                onClick={handleResendManualOtp}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                            >
                                                <FiSend /> {resendingOtp ? 'Sending…' : 'Resend customer OTP'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setOtpPanelOpen((v) => !v)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-semibold hover:bg-green-700"
                                            >
                                                <FiKey /> Complete delivery with OTP
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}
                            {otpPanelOpen && currentStatus === 'shipped' && (
                                <form onSubmit={handleCompleteManualDelivery} className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={deliveryOtpInput}
                                        onChange={(e) => setDeliveryOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                        placeholder="Enter 6-digit customer OTP"
                                        className="flex-1 min-w-[180px] rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono tracking-widest"
                                    />
                                    <button
                                        type="submit"
                                        disabled={completingDelivery}
                                        className="px-4 py-2 rounded-lg bg-green-600 text-white text-xs font-semibold hover:bg-green-700 disabled:opacity-50"
                                    >
                                        {completingDelivery ? 'Verifying…' : 'Verify & Mark Delivered'}
                                    </button>
                                </form>
                            )}
                        </div>
                    )}

                    {/* Order Status */}
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
                        <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                            <FiDollarSign />
                            Order Summary
                        </h2>
                        <div className="flex items-center justify-between">
                            <span className="text-gray-600">Your items status</span>
                            <Badge
                                variant={
                                    currentStatus === 'delivered'
                                        ? 'success'
                                        : currentStatus === 'pending'
                                            ? 'warning'
                                            : currentStatus === 'cancelled'
                                                ? 'error'
                                                : 'info'
                                }
                            >
                                {statusText}
                            </Badge>
                        </div>
                        {vendorItem?.cancelReason && (
                            <p className="mt-2 text-sm text-gray-500">Cancel reason: {vendorItem.cancelReason}</p>
                        )}
                    </div>

                    {events.length > 0 && (
                        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
                            <h2 className="font-semibold text-gray-800 mb-3">Activity</h2>
                            <ol className="space-y-3">
                                {events.map((e, i) => (
                                    <li key={i} className="flex gap-3">
                                        <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${i === 0 ? 'bg-primary-600' : 'bg-gray-300'}`} />
                                        <div>
                                            <p className="text-sm text-gray-800">{e.text}</p>
                                            {e.note && e.to === 'cancelled' && <p className="text-xs text-gray-500">{e.note}</p>}
                                            <p className="text-xs text-gray-500">{new Date(e.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    )}
                </div>

                {/* Sidebar */}
                <div className="space-y-6">
                    {/* Customer Info */}
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
                        <h2 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                            <FiUser />
                            Customer Details
                        </h2>
                        <div className="space-y-3">
                            <div>
                                <p className="text-sm text-gray-500">Name</p>
                                <p className="font-medium">{customerName}</p>
                            </div>
                            <div>
                                <p className="text-sm text-gray-500">Email</p>
                                <p className="font-medium">{customerEmail}</p>
                            </div>
                        </div>
                    </div>

                    {/* Shipping Address */}
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
                        <h2 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                            <FiMapPin />
                            Shipping Address
                        </h2>
                        {shippingAddress ? (
                            <p className="text-gray-600 text-sm leading-relaxed">
                                {shippingAddress.address ?? shippingAddress.street ?? 'N/A'}
                                <br />
                                {shippingAddress.city}, {shippingAddress.state}{' '}
                                {shippingAddress.zipCode}
                                <br />
                                {shippingAddress.country}
                            </p>
                        ) : (
                            <p className="text-sm text-gray-400">
                                No address available
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </motion.div>
    );
};

export default OrderDetail;
