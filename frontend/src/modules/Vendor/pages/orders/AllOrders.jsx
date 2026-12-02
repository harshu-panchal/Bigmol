import { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FiSearch,
  FiEye,
  FiShoppingBag,
  FiCheck,
  FiTruck,
  FiUserCheck,
  FiX,
} from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import DataTable from "../../../Admin/components/DataTable";
import ExportButton from "../../../Admin/components/ExportButton";
import Badge from "../../../../shared/components/Badge";
import AnimatedSelect from "../../../Admin/components/AnimatedSelect";
import { formatPrice } from '../../../../shared/utils/helpers';
import { useVendorAuthStore } from '../../store/vendorAuthStore';
import {
  getAllVendorOrders,
  updateVendorOrderStatus,
  getVendorDeliverySettings,
  getVendorDeliveryBoys,
  sendVendorManualDelivery,
  shipVendorOrder,
} from '../../services/vendorService';
import toast from 'react-hot-toast';

const DEFAULT_PACKAGE = { weight: '0.5', length: '20', breadth: '15', height: '10' };

const AllOrders = () => {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchParams] = useSearchParams();
  // ?status=pending etc. lets the dashboard open a pre-filtered list.
  const [selectedStatus, setSelectedStatus] = useState(searchParams.get('status') || 'all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [busyIds, setBusyIds] = useState({});
  const [bulkBusy, setBulkBusy] = useState(false);

  const [dispatchModal, setDispatchModal] = useState(null); // { orderIds: [] }
  const [defaultDeliveryMode, setDefaultDeliveryMode] = useState(vendor?.deliveryMode === 'manual' ? 'manual' : 'shiprocket');
  const [dispatchMode, setDispatchMode] = useState(vendor?.deliveryMode === 'manual' ? 'manual' : 'shiprocket');
  const [riders, setRiders] = useState([]);
  const [selectedRiderId, setSelectedRiderId] = useState('');
  const [loadingRiders, setLoadingRiders] = useState(false);
  const [pkg, setPkg] = useState(DEFAULT_PACKAGE);
  const [dispatching, setDispatching] = useState(false);

  const vendorId = vendor?.id;

  const normalizeOrderRows = useCallback(
    (list = []) => list.map((o) => ({ ...o, id: o.orderId ?? o._id })),
    []
  );

  const fetchOrders = useCallback(async ({ silent = false } = {}) => {
    if (!vendorId) return;
    if (!silent) setIsLoading(true);
    try {
      const data = await getAllVendorOrders({ limit: 100 });
      setOrders(normalizeOrderRows(data?.orders ?? []));
    } catch {
      // errors handled by api.js toast
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [vendorId, normalizeOrderRows]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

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
      const list = (ridersRes?.data?.deliveryBoys ?? ridersRes?.deliveryBoys ?? [])
        .filter((b) => b.applicationStatus === 'approved');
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

  const filteredOrders = useMemo(() => {
    let filtered = orders;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter((order) =>
        order.orderId?.toLowerCase().includes(q) ||
        order._id?.toLowerCase().includes(q)
      );
    }

    if (selectedStatus !== 'all') {
      filtered = filtered.filter((order) => {
        const vendorItem = order.vendorItems?.find(
          (vi) => vi.vendorId?.toString() === vendorId?.toString()
        );
        const status = (vendorItem?.status ?? order.status ?? '').toLowerCase();
        return status === selectedStatus.toLowerCase();
      });
    }

    return filtered;
  }, [orders, searchQuery, selectedStatus, vendorId]);

  // Get per-vendor subtotal from vendorItems
  const getVendorSubtotal = (order) => {
    const vendorItem = order.vendorItems?.find(
      (vi) => vi.vendorId?.toString() === vendorId?.toString()
    );
    return vendorItem?.subtotal ?? order.total ?? order.totalAmount ?? 0;
  };

  const getVendorGroup = (order) =>
    order?.vendorItems?.find((vi) => vi.vendorId?.toString() === vendorId?.toString());

  const getOrderStatus = (order) => {
    if (String(order?.status || '').toLowerCase() === 'returned') {
      return 'returned';
    }
    const vendorItem = getVendorGroup(order);
    return vendorItem?.status ?? order.status ?? 'pending';
  };

  const canAssignDelivery = (order) => {
    const vendorItem = getVendorGroup(order);
    const status = String(vendorItem?.status ?? order?.status ?? 'pending').toLowerCase();
    if (!['pending', 'processing'].includes(status)) return false;
    const hasRider = Boolean(vendorItem?.deliveryBoyId || order?.deliveryBoyId);
    const hasActiveShipment = vendorItem?.shipment && !['cancelled', 'failed'].includes(vendorItem.shipment.status);
    return !hasRider && !hasActiveShipment;
  };

  const hasAutoUpdatingOrders = useMemo(
    () => orders.some((o) => ['processing', 'shipped'].includes(getOrderStatus(o))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, vendorId]
  );

  useEffect(() => {
    if (!hasAutoUpdatingOrders) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchOrders({ silent: true });
    }, 20000);
    return () => clearInterval(timer);
  }, [hasAutoUpdatingOrders, fetchOrders]);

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
        pendingSelected.map((id) => updateVendorOrderStatus(id, 'processing'))
      );
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      await fetchOrders({ silent: true });
      setSelectedIds([]);
      if (okCount > 0) {
        toast.success(`Accepted ${okCount} order${okCount > 1 ? 's' : ''}. Assign delivery method now or from the list.`);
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
          ? `Assigned delivery boy to ${successCount} order${successCount > 1 ? 's' : ''}. Status updates automatically via OTP.`
          : `Booked Shiprocket for ${successCount} order${successCount > 1 ? 's' : ''}. Status updates automatically via courier tracking.`
      );
    } catch {
      // errors handled by api.js toast
      await fetchOrders({ silent: true });
    } finally {
      setDispatching(false);
    }
  };

  const columns = [
    {
      key: 'orderId',
      label: 'Order ID',
      sortable: true,
      render: (value, row) => (
        <span className="font-semibold text-gray-800">
          {value ?? row._id}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Date',
      sortable: true,
      render: (value) => (
        <span className="text-sm text-gray-600">
          {value ? new Date(value).toLocaleDateString() : '—'}
        </span>
      ),
    },
    {
      key: 'items',
      label: 'Items',
      sortable: false,
      render: (_, row) => {
        const vendorItem = row.vendorItems?.find(
          (vi) => vi.vendorId?.toString() === vendorId?.toString()
        );
        const count = vendorItem?.items?.length ?? row.vendorItems?.length ?? 0;
        return (
          <span className="text-sm text-gray-700">{count} item(s)</span>
        );
      },
    },
    {
      key: 'totalAmount',
      label: 'Amount',
      sortable: true,
      render: (_, row) => (
        <span className="font-semibold text-gray-800">
          {formatPrice(getVendorSubtotal(row))}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (_, row) => {
        const status = getOrderStatus(row);
        const vi = getVendorGroup(row);
        const subLabel =
          status === 'processing'
            ? vi?.deliveryMethod === 'shiprocket' && vi?.shipment?.awb
              ? 'Courier booked (auto-updates)'
              : vi?.deliveryMethod === 'manual' && vi?.deliveryBoyId
                ? vi?.riderAcceptance?.status === 'accepted'
                  ? 'Rider accepted · Pickup OTP'
                  : 'Waiting rider accept'
                : 'Needs delivery assign'
            : status === 'shipped'
              ? vi?.deliveryMethod === 'shiprocket'
                ? 'Shiprocket · Auto tracking'
                : 'With Rider · Delivery OTP'
              : null;
        return (
          <div className="flex flex-col items-start gap-1">
            <Badge
              variant={
                status === 'delivered'
                  ? 'success'
                  : status === 'pending'
                    ? 'warning'
                    : status === 'cancelled' || status === 'canceled'
                      ? 'error'
                      : 'info'
              }>
              {{ pending: 'New', processing: 'Accepted', shipped: 'On the way', delivered: 'Delivered', returned: 'Returned', cancelled: 'Cancelled' }[status] || status || 'N/A'}
            </Badge>
            {subLabel && <span className="text-[11px] text-gray-500">{subLabel}</span>}
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (_, row) => {
        const rowOrderId = row.orderId ?? row._id;
        const status = getOrderStatus(row);
        const needsDispatch = status === 'processing' && canAssignDelivery(row);
        const isBusy = Boolean(busyIds[rowOrderId]);
        return (
          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            {status === 'pending' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleAcceptSingle(rowOrderId, { openDispatch: true })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                title="Accept and assign delivery"
              >
                <FiCheck className="text-xs" />
                {isBusy ? '...' : 'Accept'}
              </button>
            )}
            {needsDispatch && (
              <button
                type="button"
                onClick={() => openDispatchForOrders([rowOrderId])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700"
                title="Assign Manual Delivery Boy or Book Shiprocket"
              >
                <FiTruck className="text-xs" />
                Assign
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(`/vendor/orders/${rowOrderId}`)}
              className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
              title="View order details"
            >
              <FiEye />
            </button>
          </div>
        );
      },
    },
  ];

  if (!vendorId) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Please log in to view orders</p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between lg:justify-end gap-4">
        <div className="lg:hidden">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">
            All Orders
          </h1>
          <p className="text-sm sm:text-base text-gray-600">
            View and manage all your orders
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
        {/* Filters */}
        <div className="mb-6 pb-6 border-b border-gray-200">
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 sm:gap-4">
            <div className="relative flex-1 w-full sm:min-w-[200px]">
              <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Order ID..."
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm sm:text-base"
              />
            </div>

            <AnimatedSelect
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              options={[
                { value: 'all', label: 'All Status' },
                { value: 'pending', label: 'New (accept)' },
                { value: 'processing', label: 'Accepted' },
                { value: 'shipped', label: 'With courier' },
                { value: 'delivered', label: 'Delivered' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
              className="w-full sm:w-auto min-w-[140px]"
            />

            <div className="w-full sm:w-auto sm:ml-auto">
              <ExportButton
                data={filteredOrders}
                headers={[
                  { label: 'Order ID', accessor: (row) => row.orderId ?? row._id },
                  { label: 'Date', accessor: (row) => row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—' },
                  { label: 'Amount', accessor: (row) => formatPrice(getVendorSubtotal(row)) },
                  { label: 'Status', accessor: (row) => getOrderStatus(row) },
                ]}
                filename="vendor-orders"
              />
            </div>
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="mb-4 p-3 rounded-xl bg-primary-50 border border-primary-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-primary-900">
              {selectedIds.length} order{selectedIds.length > 1 ? 's' : ''} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleBulkAccept}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                <FiCheck /> {bulkBusy ? 'Accepting...' : 'Accept Selected'}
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700"
              >
                <FiTruck /> Assign Manual / Shiprocket
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:bg-white"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {isLoading ? (
          <p className="text-center py-12 text-gray-400">Loading orders...</p>
        ) : filteredOrders.length > 0 ? (
          <DataTable
            data={filteredOrders}
            columns={columns}
            pagination={true}
            itemsPerPage={10}
            selectable={true}
            uniqueKey="id"
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onRowClick={(row) => navigate(`/vendor/orders/${row.orderId ?? row._id}`)}
          />
        ) : (
          <div className="text-center py-12">
            <FiShoppingBag className="text-4xl text-gray-400 mx-auto mb-4" />
            <p className="text-gray-500 mb-2">No orders found</p>
            <p className="text-sm text-gray-400">
              {searchQuery || selectedStatus !== 'all'
                ? 'Try adjusting your filters'
                : 'Orders containing your products will appear here'}
            </p>
          </div>
        )}
      </div>

      <AnimatePresence>
        {dispatchModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.form
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onSubmit={handleDispatchSubmit}
              className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-gray-200 p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">Assign Delivery Method</h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {dispatchModal.orderIds.length === 1
                      ? `Order #${dispatchModal.orderIds[0]}`
                      : `${dispatchModal.orderIds.length} orders selected`}
                    {' · '}Default: <strong>{defaultDeliveryMode === 'manual' ? 'Manual Rider' : 'Shiprocket'}</strong>. Status updates automatically once dispatched.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDispatchModal(null)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                >
                  <FiX />
                </button>
              </div>

              <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setDispatchMode('shiprocket')}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    dispatchMode === 'shiprocket' ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-600'
                  }`}
                >
                  <FiTruck /> Shiprocket Courier
                </button>
                <button
                  type="button"
                  onClick={() => setDispatchMode('manual')}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    dispatchMode === 'manual' ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-600'
                  }`}
                >
                  <FiUserCheck /> Manual Delivery Boy
                </button>
              </div>

              {dispatchMode === 'shiprocket' ? (
                <div className="space-y-3">
                  <p className="text-xs text-gray-500">
                    Books Shiprocket from your pickup address. Tracking automatically updates the order to Shipped and Delivered.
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
                          className="mt-1 w-full rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-gray-500">
                    Rider receives the order on the Delivery app. Status updates automatically when rider accepts, verifies your Pickup OTP, and completes Delivery OTP.
                  </p>
                  {loadingRiders ? (
                    <p className="text-xs text-gray-500">Loading your delivery boys...</p>
                  ) : riders.length === 0 ? (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                      No active store delivery boys found. Add one under Delivery Boys or switch to Shiprocket above.
                    </p>
                  ) : (
                    <select
                      value={selectedRiderId}
                      onChange={(e) => setSelectedRiderId(e.target.value)}
                      className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                    >
                      <option value="">-- Select delivery boy --</option>
                      {riders.map((b) => (
                        <option key={b.id || b._id} value={b.id || b._id}>
                          {b.name} · {b.phone} ({b.vehicleType || 'Bike'})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setDispatchModal(null)}
                  disabled={dispatching}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100"
                >
                  Later
                </button>
                <button
                  type="submit"
                  disabled={dispatching || (dispatchMode === 'manual' && !selectedRiderId)}
                  className="px-4 py-2 rounded-xl bg-primary-600 text-white text-xs font-bold hover:bg-primary-700 disabled:opacity-50"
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
      </AnimatePresence>
    </motion.div>
  );
};

export default AllOrders;
