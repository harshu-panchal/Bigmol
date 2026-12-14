import { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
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
  FiEdit
} from 'react-icons/fi';
import { motion } from 'framer-motion';
import Badge from '../../../shared/components/Badge';
import ShipmentTracking from '../../../shared/components/ShipmentTracking';
import AnimatedSelect from '../components/AnimatedSelect';
import { formatCurrency, formatDateTime } from '../utils/adminHelpers';
import { getPlaceholderImage } from '../../../shared/utils/helpers';
import { useReturnStore } from '../../../shared/store/returnStore';
import { useDeliveryStore } from '../../../shared/store/deliveryStore';
import { FiTruck, FiUser } from 'react-icons/fi';
import { matchesRealtimeOrder, matchesRealtimeReturn, useRealtimeStream } from '../../../shared/utils/realtime';

const ACTIVE_RETURN_SHIPMENT = ['booked', 'in_transit', 'out_for_delivery'];

const RETURN_PRODUCT_PLACEHOLDER = getPlaceholderImage(100, 100, 'Product');

const ReturnRequestDetail = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const { deliveryBoys, fetchDeliveryBoys } = useDeliveryStore();
  const { fetchReturnRequestById, updateReturnStatus, assignDeliveryForReturn, refreshReturnTracking } = useReturnStore();
  const [returnRequest, setReturnRequest] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [status, setStatus] = useState('');
  const [syncing, setSyncing] = useState(false);
  const statusTransitions = {
    pending: ['approved', 'rejected'],
    approved: ['pickup_assigned', 'processing', 'completed'],
    pickup_assigned: ['picked_up', 'approved'],
    picked_up: ['processing', 'completed'],
    processing: ['completed'],
    rejected: [],
    completed: [],
  };

  useEffect(() => {
    const loadDetail = async () => {
      const data = await fetchReturnRequestById(id);
      if (data) {
        setReturnRequest(data);
        setStatus(data.status);
      } else {
        navigate('/admin/return-requests');
      }
    };
    loadDetail();
    fetchDeliveryBoys({ isActive: true, applicationStatus: 'approved', limit: 100 });
  }, [id, navigate, fetchReturnRequestById, fetchDeliveryBoys]);

  const handleAssignDelivery = async (deliveryBoyId) => {
    if (!deliveryBoyId) return;
    const success = await assignDeliveryForReturn(id, deliveryBoyId);
    if (success) {
      const data = await fetchReturnRequestById(id);
      if (data) {
        setReturnRequest(data);
        setStatus(data.status);
      }
    }
  };

  const syncTracking = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const updated = await refreshReturnTracking(id);
      if (updated) {
        setReturnRequest(updated);
        setStatus(updated.status);
      }
    } finally {
      setSyncing(false);
    }
  };

  useRealtimeStream(
    'admin',
    (evt) => {
      if (!matchesRealtimeReturn(evt, returnRequest || id) && !matchesRealtimeOrder(evt, returnRequest?.orderId)) {
        return;
      }
      fetchReturnRequestById(id)
        .then((data) => {
          if (data) {
            setReturnRequest(data);
            setStatus(data.status);
          }
        })
        .catch(() => {});
    },
    { enabled: Boolean(id), events: ['return:update', 'order:update'] },
  );

  const hasActiveReturnShipment = ACTIVE_RETURN_SHIPMENT.includes(returnRequest?.shipment?.status);
  useEffect(() => {
    if (!hasActiveReturnShipment) return undefined;
    const t = setInterval(() => {
      fetchReturnRequestById(id)
        .then((data) => {
          if (data) {
            setReturnRequest(data);
            setStatus(data.status);
          }
        })
        .catch(() => {});
    }, 60000);
    return () => clearInterval(t);
  }, [hasActiveReturnShipment, id, fetchReturnRequestById]);

  const handleStatusUpdate = async (newStatus, action = '') => {
    const statusData = { status: newStatus };

    if (newStatus === 'approved' && action === 'approve') {
      statusData.refundStatus = 'pending';
    } else if (newStatus === 'completed' && action === 'process-refund') {
      statusData.refundStatus = 'processed';
    } else if (newStatus === 'completed' && !action) {
      statusData.refundStatus = 'processed';
    } else if (newStatus === 'approved' && !action) {
      if (returnRequest.refundStatus !== 'processed') {
        statusData.refundStatus = 'pending';
      }
    }

    const success = await updateReturnStatus(id, statusData);
    if (success) {
      // Refresh local data
      const data = await fetchReturnRequestById(id);
      if (data) {
        setReturnRequest(data);
        setStatus(data.status);
      }
      setIsEditing(false);
    }
  };

  const handleStatusSave = () => {
    if (status !== returnRequest.status) {
      handleStatusUpdate(status);
    } else {
      setIsEditing(false);
    }
  };

  const getStatusVariant = (status) => {
    const statusMap = {
      pending: 'pending',
      approved: 'approved',
      pickup_assigned: 'processing',
      picked_up: 'processing',
      processing: 'processing',
      completed: 'completed',
      rejected: 'rejected'
    };
    return statusMap[status] || 'pending';
  };

  if (!returnRequest) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Loading...</p>
      </div>
    );
  }

  const allowedNextStatuses = statusTransitions[returnRequest.status] || [];
  const editableStatusOptions = [returnRequest.status, ...allowedNextStatuses].map((value) => ({
    value,
    label: value.charAt(0).toUpperCase() + value.slice(1),
  }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white rounded-lg p-4 shadow-sm border border-gray-200">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <FiArrowLeft className="text-lg text-gray-600" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-800">{returnRequest.id}</h1>
            <p className="text-xs text-gray-500">Requested on {formatDateTime(returnRequest.requestDate)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <AnimatedSelect
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                options={editableStatusOptions}
                className="min-w-[140px]"
              />
              <button
                onClick={handleStatusSave}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-semibold"
              >
                <FiCheck className="text-sm" />
                Save
              </button>
              <button
                onClick={() => {
                  setIsEditing(false);
                  setStatus(returnRequest.status);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors text-sm font-semibold"
              >
                <FiX className="text-sm" />
                Cancel
              </button>
            </>
          ) : (
            <>
              <Badge variant={getStatusVariant(returnRequest.status)}>{returnRequest.status}</Badge>
              <button
                onClick={() => setIsEditing(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors text-sm font-semibold"
              >
                <FiEdit className="text-sm" />
                Edit Status
              </button>
              {returnRequest.status === 'pending' && (
                <>
                  <button
                    onClick={() => {
                      if (window.confirm('Are you sure you want to approve this return request?')) {
                        handleStatusUpdate('approved', 'approve');
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-semibold"
                  >
                    <FiCheck className="text-sm" />
                    Approve
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm('Are you sure you want to reject this return request?')) {
                        handleStatusUpdate('rejected', 'reject');
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-semibold"
                  >
                    <FiX className="text-sm" />
                    Reject
                  </button>
                </>
              )}
              {['approved', 'picked_up', 'processing'].includes(returnRequest.status) && returnRequest.refundStatus === 'pending' && (
                <button
                  onClick={() => {
                    if (window.confirm('Process refund for this return request?')) {
                      handleStatusUpdate('completed', 'process-refund');
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors text-sm font-semibold"
                >
                  <FiRefreshCw className="text-sm" />
                  Process Refund
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-4">
          {/* Return Overview */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <FiPackage className="text-primary-600 text-base" />
              Return Overview
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <p className="text-xs text-gray-500 mb-0.5">Refund Amount</p>
                <p className="font-bold text-gray-800 text-lg">{formatCurrency(returnRequest.refundAmount)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-0.5">Items</p>
                <p className="font-semibold text-gray-800">{returnRequest.items.length}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-0.5">Refund Status</p>
                <Badge variant={returnRequest.refundStatus === 'processed' ? 'success' : returnRequest.refundStatus === 'failed' ? 'error' : 'pending'} className="text-xs">
                  {returnRequest.refundStatus}
                </Badge>
              </div>
            </div>
          </div>

          {returnRequest.status === 'completed' && returnRequest.refundStatus !== 'processed' && (
            <div className="bg-amber-50 rounded-lg p-4 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-amber-900">
                  {returnRequest.refundStatus === 'failed' ? 'Refund failed' : 'Refund waiting for your action'}
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Cash on delivery refunds need approval: credit {formatCurrency(returnRequest.refundAmount)} to the customer’s wallet, or pay it by hand and mark it paid.
                </p>
              </div>
              <Link
                to={`/admin/orders/${returnRequest.orderId}#refunds`}
                className="flex-shrink-0 inline-flex items-center justify-center px-3 py-2 rounded-lg bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700"
              >
                Approve refund
              </Link>
            </div>
          )}

          {/* Original Order Link */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <FiShoppingBag className="text-primary-600 text-base" />
              Original Order
            </h2>
            <Link
              to={`/admin/orders/${returnRequest.orderId}`}
              className="flex items-center gap-2 text-blue-600 hover:text-blue-800 font-semibold text-sm"
            >
              <span>View Order: {returnRequest.orderId}</span>
              <FiArrowLeft className="rotate-180 text-xs" />
            </Link>
          </div>

          {/* Return Items */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <FiPackage className="text-primary-600 text-base" />
              Items Being Returned ({returnRequest.items.length})
            </h2>
            <div className="space-y-2">
              {returnRequest.items.map((item, index) => (
                <div key={item.id || index} className="flex items-center gap-3 p-2.5 bg-gray-50 rounded-lg">
                  {item.image && (
                    <img
                      src={item.image}
                      alt={item.name || 'Product'}
                      className="w-12 h-12 rounded-lg object-cover flex-shrink-0"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = RETURN_PRODUCT_PLACEHOLDER;
                      }}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-gray-800 truncate">{item.name || 'Unknown Product'}</p>
                    <div className="flex items-center gap-3 mt-1">
                      <p className="text-xs text-gray-600">
                        {formatCurrency(item.price || 0)} × {item.quantity || 1}
                      </p>
                      {item.reason && (
                        <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded">
                          {item.reason}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="font-bold text-sm text-gray-800">
                    {formatCurrency((item.price || 0) * (item.quantity || 1))}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Return Reason */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <FiAlertCircle className="text-primary-600 text-base" />
              Return Reason
            </h2>
            <div className="space-y-2">
              <div>
                <p className="text-xs text-gray-500 mb-1">Reason</p>
                <p className="font-semibold text-sm text-gray-800">{returnRequest.reason}</p>
              </div>
              {returnRequest.description && (
                <div>
                  <p className="text-xs text-gray-500 mb-1">Description</p>
                  <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded-lg">{returnRequest.description}</p>
                </div>
              )}
              {returnRequest.rejectionReason && (
                <div>
                  <p className="text-xs text-red-500 mb-1">Rejection Reason</p>
                  <p className="text-sm text-red-700 bg-red-50 p-3 rounded-lg">{returnRequest.rejectionReason}</p>
                </div>
              )}
              <div>
                <p className="text-xs text-gray-500 mb-1">Customer photos ({(returnRequest.images || []).length})</p>
                {(returnRequest.images || []).length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {returnRequest.images.map((url, i) => (
                      <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="block aspect-square rounded-lg overflow-hidden border border-gray-200 bg-gray-50 hover:border-primary-500">
                        <img src={url} alt={`Return photo ${i + 1}`} className="w-full h-full object-cover" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">No photos uploaded.</p>
                )}
              </div>
            </div>
          </div>

          {/* Reverse Courier Tracking */}
          {returnRequest.shipment && (
            <ShipmentTracking
              shipment={returnRequest.shipment}
              title="Reverse Courier Tracking"
              onRefresh={syncTracking}
              refreshing={syncing}
            />
          )}

          {/* Customer Information */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <FiMail className="text-primary-600 text-base" />
              Customer Information
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-gray-500 mb-1">Name</p>
                <p className="font-semibold text-sm text-gray-800">{returnRequest.customer.name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 mb-1">Email</p>
                <a
                  href={`mailto:${returnRequest.customer.email}`}
                  className="font-semibold text-xs text-blue-600 hover:text-blue-800 break-all"
                >
                  {returnRequest.customer.email}
                </a>
              </div>
              {returnRequest.customer.phone && (
                <div>
                  <p className="text-xs text-gray-500 mb-1 flex items-center gap-1">
                    <FiPhone className="text-xs" />
                    Phone
                  </p>
                  <a
                    href={`tel:${returnRequest.customer.phone}`}
                    className="font-semibold text-sm text-gray-800 hover:text-blue-600"
                  >
                    {returnRequest.customer.phone}
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Refund Summary */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <FiDollarSign className="text-primary-600 text-base" />
              Refund Summary
            </h2>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Items Total</span>
                <span className="font-semibold">
                  {formatCurrency(
                    returnRequest.items.reduce((sum, item) => sum + (item.price || 0) * (item.quantity || 1), 0)
                  )}
                </span>
              </div>
              <div className="border-t border-gray-200 pt-2 mt-2 flex justify-between">
                <span className="font-bold text-gray-800">Refund Amount</span>
                <span className="font-bold text-lg text-gray-800">{formatCurrency(returnRequest.refundAmount)}</span>
              </div>
              <div className="mt-3 pt-3 border-t border-gray-200">
                <p className="text-xs text-gray-500 mb-1">Refund Status</p>
                <Badge variant={returnRequest.refundStatus === 'processed' ? 'success' : returnRequest.refundStatus === 'failed' ? 'error' : 'pending'}>
                  {returnRequest.refundStatus}
                </Badge>
              </div>
            </div>
          </div>

          {/* Status Timeline */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
              <FiCalendar className="text-primary-600 text-base" />
              Status Timeline
            </h2>
            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500 mt-1.5 flex-shrink-0"></div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-gray-800">Request Submitted</p>
                  <p className="text-xs text-gray-500">{formatDateTime(returnRequest.requestDate)}</p>
                </div>
              </div>
              {returnRequest.status === 'approved' && (
                <div className="flex items-start gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 flex-shrink-0"></div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-800">Approved</p>
                    <p className="text-xs text-gray-500">{formatDateTime(returnRequest.updatedAt)}</p>
                  </div>
                </div>
              )}
              {(returnRequest.status === 'processing' || returnRequest.status === 'pickup_assigned' || returnRequest.status === 'picked_up') && (
                <div className="flex items-start gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-yellow-500 mt-1.5 flex-shrink-0"></div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-800">Processing</p>
                    <p className="text-xs text-gray-500">{formatDateTime(returnRequest.updatedAt)}</p>
                  </div>
                </div>
              )}
              {returnRequest.status === 'completed' && (
                <div className="flex items-start gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-green-500 mt-1.5 flex-shrink-0"></div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-800">Completed</p>
                    <p className="text-xs text-gray-500">{formatDateTime(returnRequest.updatedAt)}</p>
                  </div>
                </div>
              )}
              {returnRequest.status === 'rejected' && (
                <div className="flex items-start gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 flex-shrink-0"></div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-800">Rejected</p>
                    <p className="text-xs text-gray-500">{formatDateTime(returnRequest.updatedAt)}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Delivery Boy Assignment */}
          {(returnRequest.status === 'approved' || returnRequest.status === 'pickup_assigned') && (
            <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                  <FiTruck className="text-primary-600 text-base" />
                  Delivery Partner
                </h2>
                {returnRequest.vendorId?.deliveryMode && (
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    returnRequest.vendorId.deliveryMode === 'manual'
                      ? 'bg-purple-50 text-purple-700'
                      : 'bg-blue-50 text-blue-700'
                  }`}>
                    Seller: {returnRequest.vendorId.deliveryMode === 'manual' ? 'Manual' : 'Shiprocket'}
                  </span>
                )}
              </div>
              <div className="space-y-3">
                {returnRequest.pickupMethod === 'shiprocket' ||
                (returnRequest.shipment?.awb && !['cancelled', 'failed'].includes(returnRequest.shipment.status)) ? (
                  <div className="p-3 bg-blue-50 rounded-lg text-xs text-blue-900 space-y-1">
                    <p className="font-semibold">Handled by Shiprocket Courier</p>
                    {returnRequest.shipment?.awb && (
                      <p className="font-mono">AWB: {returnRequest.shipment.awb}</p>
                    )}
                  </div>
                ) : returnRequest.deliveryBoyId ? (
                  <div className="p-3 bg-blue-50 rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
                        <FiUser className="text-lg" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-gray-800">
                          {returnRequest.deliveryBoyId?.name || deliveryBoys.find(b => b.id === (returnRequest.deliveryBoyId?.id || returnRequest.deliveryBoyId?._id || returnRequest.deliveryBoyId))?.name || 'Assigned Partner'}
                        </p>
                        {returnRequest.deliveryBoyId?.phone && (
                          <p className="text-xs text-gray-600">{returnRequest.deliveryBoyId.phone}</p>
                        )}
                        <p className="text-xs text-gray-500">Pickup status: {returnRequest.status}</p>
                      </div>
                    </div>
                    <div className="mt-3">
                      <label className="text-[10px] uppercase font-bold text-gray-400 block mb-1">Reassign Partner</label>
                      <AnimatedSelect
                        value=""
                        onChange={(e) => handleAssignDelivery(e.target.value)}
                        options={[
                          { value: '', label: 'Select Partner to Reassign' },
                          ...deliveryBoys.map(boy => ({ value: boy.id, label: boy.name }))
                        ]}
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <p className="text-xs text-gray-500 mb-2">Assign a delivery partner to pick up the return item from the customer.</p>
                    <AnimatedSelect
                      value=""
                      onChange={(e) => handleAssignDelivery(e.target.value)}
                      options={[
                        { value: '', label: 'Select Delivery Partner' },
                        ...deliveryBoys.map(boy => ({ value: boy.id, label: boy.name }))
                      ]}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Quick Actions */}
          <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
            <h2 className="text-sm font-bold text-gray-800 mb-3">Quick Actions</h2>
            <div className="space-y-1.5">
              <Link
                to={`/admin/orders/${returnRequest.orderId}`}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors text-xs font-semibold"
              >
                <FiShoppingBag className="text-sm" />
                View Original Order
              </Link>
              <button
                onClick={() => window.location.href = `mailto:${returnRequest.customer.email}`}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-gray-50 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors text-xs font-semibold"
              >
                <FiMail className="text-sm" />
                Email Customer
              </button>
              {returnRequest.customer.phone && (
                <button
                  onClick={() => window.location.href = `tel:${returnRequest.customer.phone}`}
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

export default ReturnRequestDetail;

