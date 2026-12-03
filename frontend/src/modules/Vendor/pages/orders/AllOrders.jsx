import { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FiSearch,
  FiEye,
  FiShoppingBag,
  FiCheck,
  FiTruck,
  FiUserCheck,
  FiX,
  FiCopy,
  FiRefreshCw,
  FiChevronLeft,
  FiChevronRight,
  FiChevronUp,
  FiChevronDown,
  FiPackage,
  FiClock,
  FiKey,
  FiMapPin,
} from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import ExportButton from '../../../Admin/components/ExportButton';
import { formatPrice, getPlaceholderImage } from '../../../../shared/utils/helpers';
import { useVendorAuthStore } from '../../store/vendorAuthStore';
import {
  getAllVendorOrders,
  updateVendorOrderStatus,
  getVendorDeliverySettings,
  getVendorDeliveryBoys,
  sendVendorManualDelivery,
  shipVendorOrder,
} from '../../services/vendorService';
import { useRealtimeStream } from '../../../../shared/utils/realtime';

const DEFAULT_PACKAGE = { weight: '0.5', length: '20', breadth: '15', height: '10' };
const ITEMS_PER_PAGE = 10;

const STAGE_TABS = [
  { key: 'all', label: 'All Orders' },
  { key: 'pending', label: 'New · To Accept' },
  { key: 'processing', label: 'Accepted · Packing' },
  { key: 'shipped', label: 'On the Way' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'returned', label: 'Returned' },
];

const STATUS_STAMP_STYLE = {
  pending: {
    label: 'New',
    cls: 'text-amber-800 bg-amber-50',
  },
  processing: {
    label: 'Accepted',
    cls: 'text-primary-700 bg-primary-50',
  },
  shipped: {
    label: 'On the way',
    cls: 'text-primary-800 bg-primary-100',
  },
  delivered: {
    label: 'Delivered',
    cls: 'text-emerald-700 bg-emerald-50',
  },
  cancelled: {
    label: 'Cancelled',
    cls: 'text-red-700 bg-red-50',
  },
  canceled: {
    label: 'Cancelled',
    cls: 'text-red-700 bg-red-50',
  },
  returned: {
    label: 'Returned',
    cls: 'text-orange-800 bg-orange-50',
  },
};

const copyText = (text, label = 'Copied') => {
  const clean = String(text || '').trim();
  if (!clean) return;
  navigator.clipboard?.writeText?.(clean)
    .then(() => toast.success(`${label} copied`))
    .catch(() => toast.success(`${label}: ${clean}`));
};

const formatOrderDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatOrderTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
};

const AllOrders = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { vendor } = useVendorAuthStore();

  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState(searchParams.get('status') || 'all');
  const [paymentFilter, setPaymentFilter] = useState('all'); // 'all' | 'cod' | 'online'
  const [needsDispatchOnly, setNeedsDispatchOnly] = useState(false);
  const [sortConfig, setSortConfig] = useState({ key: 'createdAt', direction: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState([]);
  const [busyIds, setBusyIds] = useState({});
  const [bulkBusy, setBulkBusy] = useState(false);

  const [dispatchModal, setDispatchModal] = useState(null); // { orderIds: [] }
  const [defaultDeliveryMode, setDefaultDeliveryMode] = useState(
    vendor?.deliveryMode === 'manual' ? 'manual' : 'shiprocket',
  );
  const [dispatchMode, setDispatchMode] = useState(
    vendor?.deliveryMode === 'manual' ? 'manual' : 'shiprocket',
  );
  const [riders, setRiders] = useState([]);
  const [selectedRiderId, setSelectedRiderId] = useState('');
  const [loadingRiders, setLoadingRiders] = useState(false);
  const [pkg, setPkg] = useState(DEFAULT_PACKAGE);
  const [dispatching, setDispatching] = useState(false);

  const vendorId = vendor?.id;

  useEffect(() => {
    const paramStatus = searchParams.get('status') || 'all';
    if (paramStatus !== selectedStatus) {
      setSelectedStatus(paramStatus);
      setCurrentPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const normalizeOrderRows = useCallback(
    (list = []) => list.map((o) => ({ ...o, id: o.orderId ?? o._id })),
    [],
  );

  const fetchOrders = useCallback(
    async ({ silent = false, manual = false } = {}) => {
      if (!vendorId) return;
      if (!silent) setIsLoading(true);
      if (manual) setIsRefreshing(true);
      try {
        const data = await getAllVendorOrders({ limit: 100 });
        setOrders(normalizeOrderRows(data?.orders ?? []));
      } catch {
        // errors handled by api.js toast
      } finally {
        if (!silent) setIsLoading(false);
        if (manual) setIsRefreshing(false);
      }
    },
    [vendorId, normalizeOrderRows],
  );

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const getVendorGroup = useCallback(
    (order) =>
      order?.vendorItems?.find((vi) => vi.vendorId?.toString() === vendorId?.toString()) ||
      order?.vendorItems?.[0] ||
      null,
    [vendorId],
  );

  const getVendorSubtotal = useCallback(
    (order) => {
      const vi = getVendorGroup(order);
      return Number(vi?.subtotal ?? order.total ?? order.totalAmount ?? 0);
    },
    [getVendorGroup],
  );

  const getOrderStatus = useCallback(
    (order) => {
      if (String(order?.status || '').toLowerCase() === 'returned') {
        return 'returned';
      }
      const vi = getVendorGroup(order);
      const st = String(vi?.status ?? order?.status ?? 'pending').toLowerCase();
      return st === 'canceled' ? 'cancelled' : st;
    },
    [getVendorGroup],
  );

  const canAssignDelivery = useCallback(
    (order) => {
      const vi = getVendorGroup(order);
      const status = String(vi?.status ?? order?.status ?? 'pending').toLowerCase();
      if (!['pending', 'processing'].includes(status)) return false;
      const hasRider = Boolean(vi?.deliveryBoyId || order?.deliveryBoyId);
      const hasActiveShipment = vi?.shipment && !['cancelled', 'failed'].includes(vi.shipment.status);
      return !hasRider && !hasActiveShipment;
    },
    [getVendorGroup],
  );

  const hasAutoUpdatingOrders = useMemo(
    () => orders.some((o) => ['processing', 'shipped'].includes(getOrderStatus(o))),
    [orders, getOrderStatus],
  );

  useRealtimeStream(
    'vendor',
    () => {
      if (vendorId) fetchOrders({ silent: true });
    },
    { enabled: Boolean(vendorId), events: ['order:update'] },
  );

  useEffect(() => {
    if (!hasAutoUpdatingOrders) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchOrders({ silent: true });
    }, 60000);
    return () => clearInterval(timer);
  }, [hasAutoUpdatingOrders, fetchOrders]);

  const loadDispatchMetadata = useCallback(async () => {
    setLoadingRiders(true);
    try {
      const [settingsRes, ridersRes] = await Promise.all([
        getVendorDeliverySettings().catch(() => null),
        getVendorDeliveryBoys({ status: 'active', limit: 100 }).catch(() => null),
      ]);
      const mode = (settingsRes?.data ?? settingsRes)?.deliveryMode === 'manual' ? 'manual' : 'shiprocket';
      setDefaultDeliveryMode(mode);
      setDispatchMode(mode);
      const list = (ridersRes?.data?.deliveryBoys ?? ridersRes?.deliveryBoys ?? []).filter(
        (b) => b.applicationStatus === 'approved',
      );
      setRiders(list);
      if (list.length > 0) {
        setSelectedRiderId((prev) => prev || String(list[0].id || list[0]._id));
      }
    } finally {
      setLoadingRiders(false);
    }
  }, []);

  const openDispatchForOrders = async (orderIds) => {
    const clean = (orderIds || []).filter(Boolean);
    if (!clean.length) return;
    setDispatchModal({ orderIds: clean });
    await loadDispatchMetadata();
  };

  // Summary counters for workflow cards & tabs
  const stageMetrics = useMemo(() => {
    const counts = {
      all: orders.length,
      pending: 0,
      processing: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
      returned: 0,
      needsDispatch: 0,
      gmv: 0,
    };
    orders.forEach((o) => {
      const st = getOrderStatus(o);
      if (counts[st] !== undefined) counts[st] += 1;
      if (st === 'processing' && canAssignDelivery(o)) counts.needsDispatch += 1;
      if (st !== 'cancelled' && st !== 'returned') counts.gmv += getVendorSubtotal(o);
    });
    return counts;
  }, [orders, getOrderStatus, canAssignDelivery, getVendorSubtotal]);

  const filteredOrders = useMemo(() => {
    let list = orders;

    if (selectedStatus !== 'all') {
      list = list.filter((order) => getOrderStatus(order) === selectedStatus.toLowerCase());
    }

    if (paymentFilter === 'cod') {
      list = list.filter((o) => String(o.paymentMethod || '').toLowerCase() === 'cod');
    } else if (paymentFilter === 'online') {
      list = list.filter((o) => String(o.paymentMethod || '').toLowerCase() !== 'cod');
    }

    if (needsDispatchOnly) {
      list = list.filter((o) => getOrderStatus(o) === 'processing' && canAssignDelivery(o));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((order) => {
        const vi = getVendorGroup(order);
        const addr = order.shippingAddress || {};
        const rider = vi?.deliveryBoyId && typeof vi.deliveryBoyId === 'object' ? vi.deliveryBoyId : null;
        return (
          String(order.orderId || '').toLowerCase().includes(q) ||
          String(order._id || '').toLowerCase().includes(q) ||
          String(addr.name || order.guestInfo?.name || '').toLowerCase().includes(q) ||
          String(addr.phone || order.guestInfo?.phone || '').toLowerCase().includes(q) ||
          String(addr.city || '').toLowerCase().includes(q) ||
          String(vi?.shipment?.awb || order.trackingNumber || '').toLowerCase().includes(q) ||
          String(rider?.name || '').toLowerCase().includes(q) ||
          (vi?.items || order.items || []).some((it) => String(it?.name || '').toLowerCase().includes(q))
        );
      });
    }

    const sorted = [...list];
    sorted.sort((a, b) => {
      let av;
      let bv;
      if (sortConfig.key === 'totalAmount') {
        av = getVendorSubtotal(a);
        bv = getVendorSubtotal(b);
      } else if (sortConfig.key === 'status') {
        av = getOrderStatus(a);
        bv = getOrderStatus(b);
      } else if (sortConfig.key === 'orderId') {
        av = String(a.orderId ?? a._id ?? '');
        bv = String(b.orderId ?? b._id ?? '');
      } else {
        av = new Date(a.createdAt || 0).getTime();
        bv = new Date(b.createdAt || 0).getTime();
      }
      if (av < bv) return sortConfig.direction === 'asc' ? -1 : 1;
      if (av > bv) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [
    orders,
    selectedStatus,
    paymentFilter,
    needsDispatchOnly,
    searchQuery,
    sortConfig,
    getOrderStatus,
    canAssignDelivery,
    getVendorGroup,
    getVendorSubtotal,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedOrders = useMemo(() => {
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredOrders.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredOrders, safePage]);

  const handleSelectStatusTab = (key) => {
    setSelectedStatus(key);
    setCurrentPage(1);
    const next = new URLSearchParams(searchParams);
    if (key === 'all') next.delete('status');
    else next.set('status', key);
    setSearchParams(next, { replace: true });
  };

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc',
    }));
  };

  const handleToggleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(paginatedOrders.map((o) => o.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleRow = (e, rowId) => {
    e.stopPropagation();
    setSelectedIds((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId],
    );
  };

  const handleAcceptSingle = async (orderId, { openDispatch = true } = {}) => {
    setBusyIds((prev) => ({ ...prev, [orderId]: true }));
    try {
      await updateVendorOrderStatus(orderId, 'processing');
      await fetchOrders({ silent: true });
      toast.success('Order accepted');
      if (openDispatch) {
        openDispatchForOrders([orderId]);
      }
    } catch {
      // errors handled by api.js toast
    } finally {
      setBusyIds((prev) => ({ ...prev, [orderId]: false }));
    }
  };

  const handleBulkAccept = async () => {
    const pendingSelected = selectedIds.filter((id) => {
      const row = orders.find((o) => o.id === id);
      return row && getOrderStatus(row) === 'pending';
    });
    if (!pendingSelected.length) {
      toast.error('Select at least one pending ("New") order to accept.');
      return;
    }
    setBulkBusy(true);
    try {
      const results = await Promise.allSettled(
        pendingSelected.map((id) => updateVendorOrderStatus(id, 'processing')),
      );
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      await fetchOrders({ silent: true });
      setSelectedIds([]);
      if (okCount > 0) {
        toast.success(
          `Accepted ${okCount} order${okCount > 1 ? 's' : ''}. Assign delivery now or from the list.`,
        );
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDispatchSubmit = async (e) => {
    e.preventDefault();
    if (!dispatchModal?.orderIds?.length || dispatching) return;
    if (dispatchMode === 'manual' && !selectedRiderId) {
      toast.error('Please select a delivery boy first.');
      return;
    }

    setDispatching(true);
    try {
      let successCount = 0;
      for (const orderId of dispatchModal.orderIds) {
        const row = orders.find((o) => o.id === orderId);
        const st = row ? getOrderStatus(row) : 'processing';
        if (st === 'pending') {
          await updateVendorOrderStatus(orderId, 'processing');
        }
        if (dispatchMode === 'manual') {
          await sendVendorManualDelivery(orderId, { deliveryBoyId: selectedRiderId });
        } else {
          await shipVendorOrder(orderId, pkg);
        }
        successCount += 1;
      }
      await fetchOrders({ silent: true });
      setDispatchModal(null);
      setSelectedIds([]);
      toast.success(
        dispatchMode === 'manual'
          ? `Assigned delivery partner to ${successCount} order${successCount > 1 ? 's' : ''}.`
          : `Booked Shiprocket courier for ${successCount} order${successCount > 1 ? 's' : ''}.`,
      );
    } catch {
      await fetchOrders({ silent: true });
    } finally {
      setDispatching(false);
    }
  };

  const renderFulfillmentCell = (row, vi, status) => {
    const rider = vi?.deliveryBoyId && typeof vi.deliveryBoyId === 'object' ? vi.deliveryBoyId : null;
    const pickupOtp = vi?.sellerPickupCode;

    if (status === 'processing') {
      if (vi?.deliveryMethod === 'shiprocket' && vi?.shipment?.awb) {
        return (
          <div className="space-y-0.5 text-xs">
            <span className="font-semibold text-gray-800 block">
              {vi.shipment.courierName || 'Shiprocket'}
            </span>
            <span className="font-mono text-[11px] text-gray-500">AWB {vi.shipment.awb}</span>
          </div>
        );
      }
      if (vi?.deliveryMethod === 'manual' && (vi?.deliveryBoyId || rider)) {
        const accepted = vi?.riderAcceptance?.status === 'accepted';
        return (
          <div className="space-y-1 text-xs">
            <span className="font-medium text-gray-800 block truncate max-w-[170px]">
              {rider?.name || 'Local Rider'} · {accepted ? 'Accepted' : 'Awaiting accept'}
            </span>
            {pickupOtp && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  copyText(pickupOtp, 'Seller Pickup OTP');
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[11px] font-bold hover:bg-amber-100"
                title="Copy Seller Pickup OTP"
              >
                <FiKey className="w-3 h-3" />
                <span>OTP {pickupOtp}</span>
                <FiCopy className="w-2.5 h-2.5 opacity-75" />
              </button>
            )}
          </div>
        );
      }
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
          <FiClock className="w-3.5 h-3.5" />
          <span>Assign delivery partner</span>
        </span>
      );
    }

    if (status === 'shipped') {
      if (vi?.shipment?.awb) {
        return (
          <div className="space-y-0.5 text-xs">
            <span className="font-semibold text-gray-800 block">
              {vi.shipment.courierName || 'Shiprocket'}
            </span>
            <span className="font-mono text-[11px] text-gray-500">AWB {vi.shipment.awb}</span>
          </div>
        );
      }
      return (
        <span className="text-xs text-gray-600 block truncate max-w-[170px]">
          {rider ? `With ${rider.name}` : 'Rider out for delivery'}
        </span>
      );
    }

    if (status === 'pending') {
      return <span className="text-xs font-medium text-amber-700">Accept to start packing</span>;
    }

    if (status === 'delivered') {
      return <span className="text-xs text-emerald-700 font-medium">Completed handover</span>;
    }

    return <span className="text-xs text-gray-500">—</span>;
  };

  if (!vendorId) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 text-center py-12 px-4">
        <p className="text-gray-500">Please log in to view your store orders.</p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5"
    >
      {/* Top Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
              Orders &amp; Fulfillment
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live Sync</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Accept incoming store orders, book Shiprocket or assign riders, and monitor handovers
          </p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => fetchOrders({ silent: true, manual: true })}
            disabled={isRefreshing}
            className="h-9 px-3 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 transition-colors"
          >
            <FiRefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <ExportButton
            data={filteredOrders}
            headers={[
              { label: 'Order ID', accessor: (row) => row.orderId ?? row._id },
              { label: 'Date', accessor: (row) => formatOrderDate(row.createdAt) },
              { label: 'Customer', accessor: (row) => row.shippingAddress?.name || row.guestInfo?.name || 'Guest' },
              { label: 'Payment Method', accessor: (row) => String(row.paymentMethod || '').toUpperCase() },
              { label: 'Amount', accessor: (row) => formatPrice(getVendorSubtotal(row)) },
              { label: 'Status', accessor: (row) => getOrderStatus(row) },
            ]}
            filename="vendor-orders"
          />
        </div>
      </div>

      {/* Interactive Fulfillment KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          {
            label: 'Total Orders',
            value: stageMetrics.all,
            sub: formatPrice(stageMetrics.gmv) + ' active GMV',
            active: selectedStatus === 'all' && !needsDispatchOnly,
            onClick: () => {
              setNeedsDispatchOnly(false);
              handleSelectStatusTab('all');
            },
          },
          {
            label: 'New · To Accept',
            value: stageMetrics.pending,
            sub: stageMetrics.pending > 0 ? 'Needs immediate action' : 'All caught up',
            urgent: stageMetrics.pending > 0,
            active: selectedStatus === 'pending',
            onClick: () => {
              setNeedsDispatchOnly(false);
              handleSelectStatusTab('pending');
            },
          },
          {
            label: 'Needs Dispatch',
            value: stageMetrics.needsDispatch,
            sub: 'Accepted, awaiting rider/AWB',
            urgent: stageMetrics.needsDispatch > 0,
            active: needsDispatchOnly,
            onClick: () => {
              handleSelectStatusTab('processing');
              setNeedsDispatchOnly((v) => !v);
            },
          },
          {
            label: 'On the Way',
            value: stageMetrics.shipped,
            sub: 'In transit to customer',
            active: selectedStatus === 'shipped',
            onClick: () => {
              setNeedsDispatchOnly(false);
              handleSelectStatusTab('shipped');
            },
          },
          {
            label: 'Delivered',
            value: stageMetrics.delivered,
            sub: 'Successfully handed over',
            active: selectedStatus === 'delivered',
            onClick: () => {
              setNeedsDispatchOnly(false);
              handleSelectStatusTab('delivered');
            },
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className={`text-left bg-white rounded-2xl p-3.5 sm:p-4 border transition-colors flex flex-col justify-between ${
              kpi.active
                ? 'border-primary-600 ring-1 ring-primary-600/20'
                : kpi.urgent
                  ? 'border-amber-300 hover:border-amber-400'
                  : 'border-gray-200 hover:border-gray-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-xs font-medium text-gray-500 truncate">{kpi.label}</span>
              {kpi.urgent && <span className="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0" />}
            </div>
            <p className="text-xl sm:text-2xl font-bold text-gray-900 tabular-nums mt-1.5">
              {kpi.value}
            </p>
            <p className="text-[11px] text-gray-500 mt-1 truncate w-full">{kpi.sub}</p>
          </button>
        ))}
      </div>

      {/* Main Orders Container */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
        {/* Stage Filter Tabs */}
        <div className="px-4 sm:px-5 pt-3 border-b border-gray-200 overflow-x-auto scrollbar-hide">
          <div className="flex items-center gap-5 w-max">
            {STAGE_TABS.map((tab) => {
              const count = stageMetrics[tab.key] ?? 0;
              const isSelected = selectedStatus === tab.key && !needsDispatchOnly;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setNeedsDispatchOnly(false);
                    handleSelectStatusTab(tab.key);
                  }}
                  className={`inline-flex items-center gap-1.5 pb-3 border-b-2 text-[13px] whitespace-nowrap transition-colors -mb-px ${
                    isSelected
                      ? 'border-primary-600 text-primary-700 font-semibold'
                      : 'border-transparent text-gray-500 hover:text-gray-900 font-medium'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[11px] tabular-nums ${
                      isSelected ? 'bg-primary-50 text-primary-700 font-bold' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search + Secondary Filter Toolbar */}
        <div className="p-4 sm:px-5 sm:py-3.5 border-b border-gray-200 bg-gray-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 sm:max-w-md">
            <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search Order #, customer name, city, AWB, product..."
              className="w-full h-10 pl-10 pr-14 bg-white border border-gray-200 rounded-xl text-xs sm:text-sm text-gray-900 focus:outline-none focus:border-primary-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-500 hover:text-gray-900"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 rounded-xl bg-white border border-gray-200 text-xs">
              {[
                ['all', 'All Pay'],
                ['cod', 'COD'],
                ['online', 'Prepaid'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setPaymentFilter(key);
                    setCurrentPage(1);
                  }}
                  className={`h-8 px-2.5 rounded-lg font-semibold transition-colors ${
                    paymentFilter === key ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setNeedsDispatchOnly((v) => !v);
                setCurrentPage(1);
              }}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                needsDispatchOnly
                  ? 'bg-primary-50 border-primary-600 text-primary-700'
                  : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'
              }`}
            >
              <FiTruck className="w-3.5 h-3.5" />
              <span>Needs Dispatch</span>
            </button>
          </div>
        </div>

        {/* Bulk Selection Bar */}
        {selectedIds.length > 0 && (
          <div className="px-4 sm:px-5 py-3 bg-primary-50 border-b border-primary-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs sm:text-sm font-semibold text-primary-900 tabular-nums">
              {selectedIds.length} order{selectedIds.length > 1 ? 's' : ''} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleBulkAccept}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                <FiCheck />
                <span>{bulkBusy ? 'Accepting...' : 'Accept Selected'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const eligible = selectedIds.filter((id) => {
                    const row = orders.find((o) => o.id === id);
                    return row && canAssignDelivery(row);
                  });
                  if (!eligible.length) {
                    toast.error('Selected orders are already dispatched or completed.');
                    return;
                  }
                  openDispatchForOrders(eligible);
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700"
              >
                <FiTruck />
                <span>Assign Dispatch</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold text-gray-600 hover:bg-white"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Data Body */}
        {isLoading ? (
          <div className="p-4 sm:p-5 space-y-3">
            {[1, 2, 3, 4, 5].map((sk) => (
              <div key={sk} className="h-16 rounded-xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        ) : paginatedOrders.length === 0 ? (
          <div className="text-center py-14 px-4">
            <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-400 flex items-center justify-center mx-auto mb-3">
              <FiShoppingBag className="text-2xl" />
            </div>
            <p className="text-sm font-semibold text-gray-800">No matching orders found</p>
            <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
              {searchQuery || selectedStatus !== 'all' || paymentFilter !== 'all' || needsDispatchOnly
                ? 'Try clearing your search or status filter.'
                : 'Orders containing your products will appear here automatically in real time.'}
            </p>
            {(searchQuery || selectedStatus !== 'all' || paymentFilter !== 'all' || needsDispatchOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPaymentFilter('all');
                  setNeedsDispatchOnly(false);
                  handleSelectStatusTab('all');
                }}
                className="mt-4 h-9 px-4 rounded-xl bg-gray-900 text-white text-xs font-semibold"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile / Small Tablet Fulfillment Card Feed (< md) */}
            <div className="md:hidden divide-y divide-gray-200">
              {paginatedOrders.map((row) => {
                const rowOrderId = row.orderId ?? row._id;
                const status = getOrderStatus(row);
                const vi = getVendorGroup(row);
                const needsDispatch = status === 'processing' && canAssignDelivery(row);
                const isBusy = Boolean(busyIds[rowOrderId]);
                const isCod = String(row.paymentMethod || '').toLowerCase() === 'cod';
                const addr = row.shippingAddress || {};
                const customer = addr.name || row.guestInfo?.name || 'Customer';
                const vendorItems = vi?.items || row.items || [];
                const firstItem = vendorItems[0];
                const units = vendorItems.reduce((sum, it) => sum + (Number(it?.quantity) || 1), 0);
                const stamp = STATUS_STAMP_STYLE[status] || { label: status, cls: 'text-gray-700 bg-gray-100' };
                const isSelected = selectedIds.includes(row.id);

                return (
                  <div
                    key={row.id}
                    onClick={() => navigate(`/vendor/orders/${rowOrderId}`)}
                    className={`p-4 space-y-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-primary-50/50' : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => handleToggleRow(e, row.id)}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-0.5 w-4 h-4 text-primary-600 border-gray-300 rounded cursor-pointer flex-shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-sm font-bold text-gray-900 truncate">
                              #{rowOrderId}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                copyText(rowOrderId, 'Order ID');
                              }}
                              aria-label="Copy Order ID"
                              className="p-1 text-gray-400 hover:text-gray-800"
                            >
                              <FiCopy className="w-3 h-3" />
                            </button>
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">
                            {formatOrderDate(row.createdAt)} · {customer}
                            {addr.city ? ` (${addr.city})` : ''}
                          </p>
                        </div>
                      </div>
                      <span className={`stamp ${stamp.cls} flex-shrink-0`}>{stamp.label}</span>
                    </div>

                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-gray-50 border border-gray-200/70">
                      <img
                        src={firstItem?.image || getPlaceholderImage(48, 48, 'P')}
                        alt=""
                        className="w-10 h-10 rounded-lg object-cover border border-gray-200 bg-white flex-shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-gray-900 truncate">
                          {firstItem?.name || `${vendorItems.length} item(s)`}
                        </p>
                        <p className="text-[11px] text-gray-500 mt-0.5 tabular-nums">
                          {units} unit{units !== 1 ? 's' : ''}
                          {vendorItems.length > 1 ? ` · ${vendorItems.length} products` : ''}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-bold text-gray-900 tabular-nums">
                          {formatPrice(getVendorSubtotal(row))}
                        </p>
                        <span
                          className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            isCod ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {isCod ? 'COD' : 'Prepaid'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div>{renderFulfillmentCell(row, vi, status)}</div>
                      <div className="flex items-center gap-2 ml-auto" onClick={(e) => e.stopPropagation()}>
                        {status === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAcceptSingle(rowOrderId, { openDispatch: true })}
                            className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <FiCheck className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Wait...' : 'Accept'}</span>
                          </button>
                        )}
                        {needsDispatch && (
                          <button
                            type="button"
                            onClick={() => openDispatchForOrders([rowOrderId])}
                            className="h-9 px-3 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <FiTruck className="w-3.5 h-3.5" />
                            <span>Assign</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate(`/vendor/orders/${rowOrderId}`)}
                          className="h-9 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <FiEye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Enterprise Fulfillment Table (>= md) */}
            <div className="hidden md:block overflow-x-auto scrollbar-admin">
              <table className="w-full text-left border-collapse">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="pl-5 pr-3 py-3.5 w-10">
                      <input
                        type="checkbox"
                        checked={
                          paginatedOrders.length > 0 &&
                          paginatedOrders.every((o) => selectedIds.includes(o.id))
                        }
                        onChange={handleToggleSelectAll}
                        aria-label="Select all orders on page"
                        className="w-4 h-4 text-primary-600 border-gray-300 rounded cursor-pointer"
                      />
                    </th>
                    {[
                      ['orderId', 'Order #'],
                      ['createdAt', 'Date', true],
                      ['customer', 'Customer'],
                      ['items', 'Products'],
                      ['totalAmount', 'Amount', true],
                      ['status', 'Fulfillment', true],
                    ].map(([key, label, isSortable]) => (
                      <th
                        key={key}
                        onClick={() => isSortable && handleSort(key)}
                        className={`px-3.5 py-3.5 text-xs font-semibold text-gray-600 uppercase tracking-wider whitespace-nowrap ${
                          isSortable ? 'cursor-pointer hover:text-gray-900 select-none' : ''
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          <span>{label}</span>
                          {isSortable &&
                            sortConfig.key === key &&
                            (sortConfig.direction === 'asc' ? (
                              <FiChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <FiChevronDown className="w-3.5 h-3.5" />
                            ))}
                        </span>
                      </th>
                    ))}
                    <th className="pl-3.5 pr-5 py-3.5 text-xs font-semibold text-gray-600 uppercase tracking-wider text-right">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-200">
                  {paginatedOrders.map((row) => {
                    const rowOrderId = row.orderId ?? row._id;
                    const status = getOrderStatus(row);
                    const vi = getVendorGroup(row);
                    const needsDispatch = status === 'processing' && canAssignDelivery(row);
                    const isBusy = Boolean(busyIds[rowOrderId]);
                    const isCod = String(row.paymentMethod || '').toLowerCase() === 'cod';
                    const addr = row.shippingAddress || {};
                    const customer = addr.name || row.guestInfo?.name || 'Customer';
                    const vendorItems = vi?.items || row.items || [];
                    const firstItem = vendorItems[0];
                    const units = vendorItems.reduce((sum, it) => sum + (Number(it?.quantity) || 1), 0);
                    const stamp = STATUS_STAMP_STYLE[status] || {
                      label: status,
                      cls: 'text-gray-700 bg-gray-100',
                    };
                    const isSelected = selectedIds.includes(row.id);

                    return (
                      <tr
                        key={row.id}
                        onClick={() => navigate(`/vendor/orders/${rowOrderId}`)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-primary-50/50' : 'hover:bg-gray-50'
                        }`}
                      >
                        <td className="pl-5 pr-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => handleToggleRow(e, row.id)}
                            aria-label={`Select order ${rowOrderId}`}
                            className="w-4 h-4 text-primary-600 border-gray-300 rounded cursor-pointer"
                          />
                        </td>

                        <td className="px-3.5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-sm font-bold text-gray-900">
                              #{rowOrderId}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                copyText(rowOrderId, 'Order ID');
                              }}
                              aria-label="Copy Order ID"
                              className="p-1 rounded text-gray-400 hover:text-gray-800 hover:bg-gray-100"
                            >
                              <FiCopy className="w-3 h-3" />
                            </button>
                          </div>
                        </td>

                        <td className="px-3.5 py-3.5 whitespace-nowrap">
                          <p className="text-xs font-medium text-gray-900 tabular-nums">
                            {formatOrderDate(row.createdAt)}
                          </p>
                          <p className="text-[11px] text-gray-500 tabular-nums">
                            {formatOrderTime(row.createdAt)}
                          </p>
                        </td>

                        <td className="px-3.5 py-3.5">
                          <p className="text-xs sm:text-sm font-semibold text-gray-900 truncate max-w-[160px]">
                            {customer}
                          </p>
                          <p className="text-[11px] text-gray-500 truncate max-w-[160px] flex items-center gap-1">
                            {addr.city ? (
                              <>
                                <FiMapPin className="w-3 h-3 flex-shrink-0" />
                                <span>
                                  {addr.city}
                                  {addr.zipCode ? ` · ${addr.zipCode}` : ''}
                                </span>
                              </>
                            ) : (
                              addr.phone || '—'
                            )}
                          </p>
                        </td>

                        <td className="px-3.5 py-3.5">
                          <div className="flex items-center gap-2.5 min-w-0 max-w-[230px]">
                            <img
                              src={firstItem?.image || getPlaceholderImage(40, 40, 'P')}
                              alt=""
                              className="w-9 h-9 rounded-lg object-cover border border-gray-200 bg-gray-100 flex-shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-gray-900 truncate">
                                {firstItem?.name || `${vendorItems.length} item(s)`}
                              </p>
                              <p className="text-[11px] text-gray-500 tabular-nums">
                                {units} unit{units !== 1 ? 's' : ''}
                                {vendorItems.length > 1 ? ` · +${vendorItems.length - 1} more` : ''}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-3.5 py-3.5 whitespace-nowrap">
                          <p className="text-sm font-bold text-gray-900 tabular-nums">
                            {formatPrice(getVendorSubtotal(row))}
                          </p>
                          <span
                            className={`inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                              isCod
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {isCod ? 'COD' : 'Prepaid'}
                          </span>
                        </td>

                        <td className="px-3.5 py-3.5">
                          <div className="flex flex-col items-start gap-1.5">
                            <span className={`stamp ${stamp.cls}`}>{stamp.label}</span>
                            {renderFulfillmentCell(row, vi, status)}
                          </div>
                        </td>

                        <td
                          className="pl-3.5 pr-5 py-3.5 whitespace-nowrap text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {status === 'pending' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAcceptSingle(rowOrderId, { openDispatch: true })}
                                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                                title="Accept order and assign dispatch"
                              >
                                <FiCheck className="w-3.5 h-3.5" />
                                <span>{isBusy ? '...' : 'Accept'}</span>
                              </button>
                            )}
                            {needsDispatch && (
                              <button
                                type="button"
                                onClick={() => openDispatchForOrders([rowOrderId])}
                                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700"
                                title="Assign Rider or Book Shiprocket"
                              >
                                <FiTruck className="w-3.5 h-3.5" />
                                <span>Assign</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => navigate(`/vendor/orders/${rowOrderId}`)}
                              className="w-8 h-8 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 hover:text-primary-700 inline-flex items-center justify-center transition-colors"
                              title="View order details"
                              aria-label="View order details"
                            >
                              <FiEye className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {totalPages > 1 && (
              <div className="px-4 sm:px-5 py-3.5 bg-gray-50 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                <span className="text-xs text-gray-600 tabular-nums">
                  Showing {(safePage - 1) * ITEMS_PER_PAGE + 1} to{' '}
                  {Math.min(safePage * ITEMS_PER_PAGE, filteredOrders.length)} of {filteredOrders.length} orders
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="w-8 h-8 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-40 flex items-center justify-center"
                    aria-label="Previous page"
                  >
                    <FiChevronLeft className="w-4 h-4" />
                  </button>
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                    .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                    .map((pageNum, idx, arr) => (
                      <div key={pageNum} className="inline-flex items-center gap-1.5">
                        {idx > 0 && arr[idx - 1] !== pageNum - 1 && (
                          <span className="text-xs text-gray-400 px-0.5">…</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setCurrentPage(pageNum)}
                          className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                            safePage === pageNum
                              ? 'bg-primary-600 text-white'
                              : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          {pageNum}
                        </button>
                      </div>
                    ))}
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="w-8 h-8 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-40 flex items-center justify-center"
                    aria-label="Next page"
                  >
                    <FiChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Portal Dispatch Sheet / Modal (z-[10000] sits safely above VendorBottomNav) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {dispatchModal && (
              <div
                className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center sm:p-4 bg-black/55 backdrop-blur-[2px]"
                onClick={() => !dispatching && setDispatchModal(null)}
              >
                <motion.form
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 20 }}
                  onSubmit={handleDispatchSubmit}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border-t sm:border border-gray-200 p-5 sm:p-6 space-y-4 max-h-[88dvh] overflow-y-auto"
                  style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
                >
                  <div className="sm:hidden pt-0.5 pb-1 flex justify-center" aria-hidden>
                    <span className="w-10 h-1 rounded-full bg-gray-300" />
                  </div>

                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-gray-900">Assign Delivery Dispatch</h2>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {dispatchModal.orderIds.length === 1
                          ? `Order #${dispatchModal.orderIds[0]}`
                          : `${dispatchModal.orderIds.length} orders selected`}
                        {' · '}Store default:{' '}
                        <strong>{defaultDeliveryMode === 'manual' ? 'Manual Rider' : 'Shiprocket Courier'}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDispatchModal(null)}
                      disabled={dispatching}
                      aria-label="Close dispatch dialog"
                      className="w-9 h-9 rounded-xl text-gray-400 hover:text-gray-800 hover:bg-gray-100 flex items-center justify-center flex-shrink-0"
                    >
                      <FiX />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 bg-gray-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setDispatchMode('shiprocket')}
                      className={`h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        dispatchMode === 'shiprocket'
                          ? 'bg-white text-primary-700 shadow-sm'
                          : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      <FiTruck />
                      <span>Shiprocket Courier</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDispatchMode('manual')}
                      className={`h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        dispatchMode === 'manual'
                          ? 'bg-white text-primary-700 shadow-sm'
                          : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      <FiUserCheck />
                      <span>Manual Delivery Boy</span>
                    </button>
                  </div>

                  {dispatchMode === 'shiprocket' ? (
                    <div className="space-y-3">
                      <p className="text-xs text-gray-500 leading-relaxed">
                        Books Shiprocket pickup from your store pickup location. Tracking updates automatically
                        from courier webhooks.
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {[
                          ['weight', 'Weight (kg)', '0.01'],
                          ['length', 'Length (cm)', '0.5'],
                          ['breadth', 'Breadth (cm)', '0.5'],
                          ['height', 'Height (cm)', '0.5'],
                        ].map(([k, label, step]) => (
                          <label key={k} className="block">
                            <span className="text-[11px] font-semibold text-gray-600">{label}</span>
                            <input
                              type="number"
                              min={step}
                              step={step}
                              value={pkg[k]}
                              onChange={(e) => setPkg((p) => ({ ...p, [k]: e.target.value }))}
                              className="mt-1 w-full h-10 rounded-xl border border-gray-300 px-3 text-sm tabular-nums"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs text-gray-500 leading-relaxed">
                        The selected partner receives the pickup request in their Delivery app along with your
                        Seller Pickup OTP.
                      </p>
                      {loadingRiders ? (
                        <div className="h-12 rounded-xl bg-gray-100 animate-pulse" />
                      ) : riders.length === 0 ? (
                        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-start gap-2">
                          <FiPackage className="w-4 h-4 flex-shrink-0 mt-0.5" />
                          <span>
                            No approved store delivery partners found. Add a rider under{' '}
                            <strong>Delivery Boys</strong> or switch to Shiprocket Courier above.
                          </span>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                            Select Delivery Partner
                          </label>
                          <select
                            value={selectedRiderId}
                            onChange={(e) => setSelectedRiderId(e.target.value)}
                            className="w-full h-11 rounded-xl border border-gray-300 px-3 text-sm bg-white"
                          >
                            <option value="">-- Select delivery boy --</option>
                            {riders.map((b) => (
                              <option key={b.id || b._id} value={b.id || b._id}>
                                {b.name} · {b.phone} ({b.vehicleType || 'Bike'})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex justify-end gap-2.5 pt-3 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => setDispatchModal(null)}
                      disabled={dispatching}
                      className="h-10 px-4 rounded-xl text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200"
                    >
                      Later
                    </button>
                    <button
                      type="submit"
                      disabled={dispatching || (dispatchMode === 'manual' && !selectedRiderId)}
                      className="h-10 px-5 rounded-xl bg-primary-600 text-white text-xs font-bold hover:bg-primary-700 disabled:opacity-50"
                    >
                      {dispatching
                        ? 'Assigning...'
                        : dispatchMode === 'shiprocket'
                          ? 'Book Shiprocket'
                          : 'Assign Delivery Boy'}
                    </button>
                  </div>
                </motion.form>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </motion.div>
  );
};

export default AllOrders;
