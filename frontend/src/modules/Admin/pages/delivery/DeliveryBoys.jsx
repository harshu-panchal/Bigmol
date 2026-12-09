import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { FiPlus, FiSearch, FiEdit, FiTrash2, FiMapPin, FiPhone, FiFileText, FiX } from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import DataTable from '../../components/DataTable';
import Badge from '../../../../shared/components/Badge';
import ConfirmModal from '../../components/ConfirmModal';
import AnimatedSelect from '../../components/AnimatedSelect';
import Pagination from '../../components/Pagination';
import { useDeliveryStore } from '../../../../shared/store/deliveryStore';
import { formatPrice } from '../../../../shared/utils/helpers';
import { getAllVendors } from '../../services/adminService';

const DeliveryBoys = () => {
  const location = useLocation();
  const isAppRoute = location.pathname.startsWith('/app');
  const {
    deliveryBoys,
    fetchDeliveryBoys,
    addDeliveryBoy,
    updateStatus,
    updateApplicationStatus,
    updateDeliveryBoyDetail,
    removeDeliveryBoy,
    pagination
  } = useDeliveryStore();

  const [searchQuery, setSearchQuery] = useState('');
  // Search after typing pauses, not on every key.
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [statusTarget, setStatusTarget] = useState(null); // rider being activated / deactivated
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [applicationFilter, setApplicationFilter] = useState('all');
  const [riderScope, setRiderScope] = useState('all'); // all | platform | vendor
  const [sellerFilter, setSellerFilter] = useState('all');
  const [sellers, setSellers] = useState([]);
  const [editingBoy, setEditingBoy] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, id: null });
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const scopeParams = () =>
    riderScope === 'vendor'
      ? { scope: 'vendor', vendorId: sellerFilter === 'all' ? undefined : sellerFilter }
      : { scope: riderScope };

  useEffect(() => {
    const params = {
      search: debouncedSearch || undefined,
      status: statusFilter === 'all' ? undefined : statusFilter,
      applicationStatus: applicationFilter === 'all' ? undefined : applicationFilter,
      ...scopeParams(),
      page: currentPage,
      limit: itemsPerPage
    };
    fetchDeliveryBoys(params);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, statusFilter, applicationFilter, riderScope, sellerFilter, currentPage, fetchDeliveryBoys]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, statusFilter, applicationFilter, riderScope, sellerFilter]);

  useEffect(() => {
    getAllVendors({ page: 1, limit: 500 })
      .then((res) => setSellers(res?.data?.vendors || []))
      .catch(() => {});
  }, []);

  const reload = () => fetchDeliveryBoys({
    search: debouncedSearch || undefined,
    status: statusFilter === 'all' ? undefined : statusFilter,
    applicationStatus: applicationFilter === 'all' ? undefined : applicationFilter,
    ...scopeParams(),
    page: currentPage,
    limit: itemsPerPage,
  });

  const handleSave = async (boyData) => {
    const currentApplicationStatus =
      (editingBoy && editingBoy.applicationStatus) || boyData.applicationStatus || 'approved';
    const { status, totalDeliveries, rating, ...details } = boyData;
    const payload = {
      ...details,
      ...(editingBoy && editingBoy.id ? {} : { isActive: currentApplicationStatus === 'approved' && status !== 'inactive' }),
    };
    if (editingBoy && editingBoy.id) {
      const success = await updateDeliveryBoyDetail(editingBoy.id, payload);
      if (success) {
        setEditingBoy(null);
      }
    } else {
      const success = await addDeliveryBoy(payload);
      if (success) {
        setEditingBoy(null);
      }
    }
  };

  const handleDelete = async () => {
    const success = await removeDeliveryBoy(deleteModal.id);
    setDeleteModal({ isOpen: false, id: null });
    if (success) reload();
  };

  const handleApplicationAction = async (row, nextStatus, reason = '') => {
    if (nextStatus === 'rejected' && !reason.trim()) {
      setRejectReason('');
      setRejectTarget(row);
      return;
    }
    const success = await updateApplicationStatus(row.id, nextStatus, reason.trim());
    if (success) reload();
    if (success && editingBoy && String(editingBoy.id) === String(row.id)) {
      setEditingBoy({
        ...editingBoy,
        applicationStatus: nextStatus,
      });
    }
  };

  const renderApplicationBadge = (value) => {
    if (value === 'approved') return <Badge variant="success">Approved</Badge>;
    if (value === 'rejected') return <Badge variant="error">Rejected</Badge>;
    return <Badge variant="warning">Pending</Badge>;
  };

  const confirmStatus = async () => {
    const target = statusTarget;
    setStatusTarget(null);
    const ok = await updateStatus(target.id, !target.isActive);
    if (ok) reload();
  };

  const columns = [
    {
      key: 'name',
      label: 'Name',
      sortable: true,
      render: (value, row) => (
        <div>
          <p className="font-semibold text-gray-800">{value}</p>
          <p className="text-xs text-gray-500">{row.email}</p>
          {row.isVendorRider ? (
            <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[11px] font-semibold">
              Seller: {row.vendorName || 'Store'}
            </span>
          ) : (
            <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[11px] font-medium">
              Platform
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'phone',
      label: 'Mobile No',
      sortable: true,
      render: (value) => (
        <div className="flex items-center gap-2">
          <FiPhone className="text-gray-500 text-sm" />
          <span className="text-gray-800">{value}</span>
        </div>
      ),
    },
    {
      key: 'address',
      label: 'Address',
      sortable: true,
      render: (value) => (
        <div className="flex items-start gap-2 max-w-xs">
          <FiMapPin className="text-gray-500 text-sm mt-0.5 flex-shrink-0" />
          <span className="text-gray-800 text-sm break-words">{value || 'N/A'}</span>
        </div>
      ),
    },
    {
      key: 'vehicleType',
      label: 'Vehicle',
      sortable: true,
      render: (value, row) => (
        <div>
          <p className="font-medium text-gray-800">{value}</p>
          <p className="text-xs text-gray-500">{row.vehicleNumber}</p>
        </div>
      ),
    },
    {
      key: 'totalDeliveries',
      label: 'Deliveries',
      sortable: true,
      render: (value) => <span className="text-gray-800">{value}</span>,
    },
    {
      key: 'rating',
      label: 'Rating',
      sortable: true,
      render: (value) => (Number(value) > 0
        ? <span className="font-semibold text-gray-800">{Number(value).toFixed(1)} ★</span>
        : <span className="text-gray-400 text-sm">No ratings</span>),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (value, row) => (
        <div className="space-y-1">
          <Badge variant={value === 'active' ? 'success' : 'error'}>{value === 'active' ? 'Active' : 'Inactive'}</Badge>
          {value === 'active' && (
            <p className={`text-xs ${row.onlineStatus === 'offline' ? 'text-gray-400' : 'text-green-700'}`}>
              {row.onlineStatus === 'busy' ? 'Online · busy' : row.onlineStatus === 'offline' ? 'Offline' : 'Online'}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'applicationStatus',
      label: 'Application',
      sortable: true,
      render: (value) => renderApplicationBadge(value),
    },
    {
      key: 'documents',
      label: 'Documents',
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-2">
          {row.documentUrls?.drivingLicense && (
            <button
              type="button"
              onClick={() => setSelectedImage({ url: row.documentUrls.drivingLicense, title: 'Driving License' })}
              className="text-xs text-primary-600 hover:text-primary-700 font-semibold focus:outline-none"
            >
              License
            </button>
          )}
          {row.documentUrls?.aadharCard && (
            <button
              type="button"
              onClick={() => setSelectedImage({ url: row.documentUrls.aadharCard, title: 'Aadhar Card' })}
              className="text-xs text-primary-600 hover:text-primary-700 font-semibold focus:outline-none"
            >
              Aadhar
            </button>
          )}
          {!row.documentUrls?.drivingLicense && !row.documentUrls?.aadharCard && (
            <span className="text-xs text-gray-500">N/A</span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-2">
          {row.applicationStatus === 'pending' && (
            <>
              <button
                onClick={() => handleApplicationAction(row, 'approved')}
                className="px-3 py-1 rounded-lg text-xs font-bold transition-all bg-green-50 text-green-600 hover:bg-green-100"
              >
                Approve
              </button>
              <button
                onClick={() => handleApplicationAction(row, 'rejected')}
                className="px-3 py-1 rounded-lg text-xs font-bold transition-all bg-red-50 text-red-600 hover:bg-red-100"
              >
                Reject
              </button>
            </>
          )}
          <button
            onClick={() => setStatusTarget(row)}
            disabled={row.applicationStatus !== 'approved'}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${row.isActive
                ? 'bg-red-50 text-red-600 hover:bg-red-100'
                : 'bg-green-50 text-green-600 hover:bg-green-100'
              } ${row.applicationStatus !== 'approved' ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            {row.isActive ? 'Deactivate' : 'Activate'}
          </button>
          <button
            onClick={() => setEditingBoy(row)}
            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
          >
            <FiEdit />
          </button>
          <button
            onClick={() => setDeleteModal({ isOpen: true, id: row.id })}
            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
          >
            <FiTrash2 />
          </button>
        </div>
      ),
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between lg:justify-end gap-4">
        <div className="lg:hidden">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">Delivery Boys</h1>
          <p className="text-sm sm:text-base text-gray-600">Manage delivery personnel</p>
        </div>
        <button
          onClick={() =>
            setEditingBoy({
              name: '',
              phone: '',
              email: '',
              password: '',
              address: '',
              vehicleType: 'Bike',
              vehicleNumber: '',
              status: 'active',
              totalDeliveries: 0,
              rating: 0,
            })
          }
          className="flex items-center gap-2 px-4 py-2 gradient-green text-white rounded-lg hover:shadow-glow-green transition-all font-semibold text-sm"
        >
          <FiPlus />
          <span>Add Delivery Boy</span>
        </button>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <AnimatedSelect
            value={riderScope}
            onChange={(e) => {
              setRiderScope(e.target.value);
              setSellerFilter('all');
            }}
            options={[
              { value: 'all', label: 'All Riders' },
              { value: 'platform', label: 'Platform Riders' },
              { value: 'vendor', label: 'Seller Riders' },
            ]}
            className="min-w-[160px]"
          />

          {riderScope === 'vendor' && (
            <AnimatedSelect
              value={sellerFilter}
              onChange={(e) => setSellerFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Sellers' },
                ...sellers.map((v) => ({ value: String(v.id || v._id), label: v.storeName || v.name || 'Seller' })),
              ]}
              className="min-w-[180px]"
            />
          )}

          <div className="relative">
            <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, phone, email, address or vehicle number"
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <AnimatedSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Status' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]}
            className="min-w-[140px]"
          />

          <AnimatedSelect
            value={applicationFilter}
            onChange={(e) => setApplicationFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Applications' },
              { value: 'pending', label: 'Pending' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
            ]}
            className="min-w-[160px]"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
        <DataTable
          data={deliveryBoys}
          columns={columns}
          pagination={false}
        />
        <Pagination
          currentPage={currentPage}
          totalPages={pagination.pages}
          totalItems={pagination.total}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          className="mt-6"
        />
      </div>

      <AnimatePresence>
        {editingBoy !== null && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              onClick={() => setEditingBoy(null)}
              className="fixed inset-0 bg-black/50 z-[10000]"
            />

            {/* Modal Content - Mobile: Slide up from bottom, Desktop: Center with scale */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={`fixed inset-0 z-[10000] flex ${isAppRoute ? 'items-start pt-[10px]' : 'items-end'} sm:items-center justify-center p-4 pointer-events-none`}
            >
              <motion.div
                variants={{
                  hidden: {
                    y: isAppRoute ? '-100%' : '100%',
                    scale: 0.95,
                    opacity: 0
                  },
                  visible: {
                    y: 0,
                    scale: 1,
                    opacity: 1,
                    transition: {
                      type: 'spring',
                      damping: 22,
                      stiffness: 350,
                      mass: 0.7
                    }
                  },
                  exit: {
                    y: isAppRoute ? '-100%' : '100%',
                    scale: 0.95,
                    opacity: 0,
                    transition: {
                      type: 'spring',
                      damping: 30,
                      stiffness: 400
                    }
                  }
                }}
                initial="hidden"
                animate="visible"
                exit="exit"
                onClick={(e) => e.stopPropagation()}
                className={`bg-white ${isAppRoute ? 'rounded-b-3xl' : 'rounded-t-3xl'} sm:rounded-xl shadow-xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto pointer-events-auto`}
                style={{ willChange: 'transform' }}
              >
                <h3 className="text-lg font-bold text-gray-800 mb-4">
                  {editingBoy.id ? 'Edit Delivery Boy' : 'Add Delivery Boy'}
                </h3>
                {editingBoy.id && (
                  <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <p className="text-sm font-semibold text-gray-800 mb-2">Application Status</p>
                    <div className="flex items-center justify-between gap-2">
                      {renderApplicationBadge(editingBoy.applicationStatus)}
                      {editingBoy.applicationStatus === 'pending' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleApplicationAction(editingBoy, 'approved')}
                            className="px-3 py-1 text-xs font-semibold rounded-md bg-green-50 text-green-700 hover:bg-green-100"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplicationAction(editingBoy, 'rejected')}
                            className="px-3 py-1 text-xs font-semibold rounded-md bg-red-50 text-red-700 hover:bg-red-100"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                      {editingBoy.documentUrls?.drivingLicense && (
                        <button
                          type="button"
                          onClick={() => setSelectedImage({ url: editingBoy.documentUrls.drivingLicense, title: 'Driving License' })}
                          className="inline-flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700 font-semibold"
                        >
                          <FiFileText />
                          Driving License
                        </button>
                      )}
                      {editingBoy.documentUrls?.aadharCard && (
                        <button
                          type="button"
                          onClick={() => setSelectedImage({ url: editingBoy.documentUrls.aadharCard, title: 'Aadhar Card' })}
                          className="inline-flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700 font-semibold"
                        >
                          <FiFileText />
                          Aadhar Card
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const formData = new FormData(e.target);
                    handleSave({
                      name: formData.get('name'),
                      phone: formData.get('phone'),
                      email: formData.get('email'),
                      password: formData.get('password'),
                      address: formData.get('address'),
                      vehicleType: formData.get('vehicleType'),
                      vehicleNumber: formData.get('vehicleNumber'),
                      status: formData.get('status'),
                      totalDeliveries: parseInt(formData.get('totalDeliveries') || '0'),
                      rating: parseFloat(formData.get('rating') || '0'),
                    });
                  }}
                  className="space-y-4"
                >
                  <input
                    type="text"
                    name="name"
                    defaultValue={editingBoy.name || ''}
                    placeholder="Name"
                    required
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                  <input
                    type="tel"
                    name="phone"
                    defaultValue={editingBoy.phone || ''}
                    placeholder="Phone"
                    required
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                  <input
                    type="email"
                    name="email"
                    defaultValue={editingBoy.email || ''}
                    placeholder="Email"
                    required
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                  {!editingBoy.id && (
                    <input
                      type="password"
                      name="password"
                      defaultValue={editingBoy.password || ''}
                      placeholder="Temporary Password"
                      required
                      minLength={6}
                      className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  )}
                  <input
                    type="text"
                    name="address"
                    defaultValue={editingBoy.address || ''}
                    placeholder="Address (e.g., 123 Main St, City, State 12345)"
                    required
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                  <AnimatedSelect
                    name="vehicleType"
                    value={editingBoy.vehicleType || 'Bike'}
                    onChange={(e) => setEditingBoy({ ...editingBoy, vehicleType: e.target.value })}
                    options={[
                      { value: 'Bike', label: 'Bike' },
                      { value: 'Car', label: 'Car' },
                      { value: 'Scooter', label: 'Scooter' },
                    ]}
                    required
                  />
                  <input
                    type="text"
                    name="vehicleNumber"
                    defaultValue={editingBoy.vehicleNumber || ''}
                    placeholder="Vehicle Number"
                    required
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                  {!editingBoy.id ? (
                    <AnimatedSelect
                      name="status"
                      value={editingBoy.status || 'active'}
                      onChange={(e) => setEditingBoy({ ...editingBoy, status: e.target.value })}
                      options={[
                        { value: 'active', label: 'Active' },
                        { value: 'inactive', label: 'Inactive' },
                      ]}
                      required
                    />
                  ) : (
                    <p className="text-xs text-gray-500">To activate or deactivate this rider, use the button in the list.</p>
                  )}
                  {!editingBoy.id && (
                    <p className="text-xs text-gray-500">We&apos;ll email the rider how to log in. They can set their own password with &quot;Forgot password&quot;.</p>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="flex-1 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-semibold"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBoy(null)}
                      className="flex-1 px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Document Image Preview Modal */}
      <AnimatePresence>
        {selectedImage && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedImage(null)}
              className="fixed inset-0 bg-black/80 z-[20000] backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="fixed inset-0 z-[20001] flex items-center justify-center p-4 pointer-events-none"
            >
              <div className="bg-white rounded-2xl shadow-2xl overflow-hidden max-w-4xl w-full max-h-[90vh] flex flex-col pointer-events-auto">
                <div className="flex items-center justify-between p-4 border-b border-gray-100 bg-gray-50/50">
                  <h3 className="font-bold text-gray-800 flex items-center gap-2">
                    <FiFileText className="text-primary-600" />
                    {selectedImage.title}
                  </h3>
                  <button
                    onClick={() => setSelectedImage(null)}
                    className="p-2 hover:bg-gray-200 rounded-full text-gray-500 transition-colors"
                  >
                    <FiX />
                  </button>
                </div>
                <div className="flex-1 overflow-auto bg-gray-100 flex items-center justify-center min-h-[300px]">
                  {selectedImage.url.toLowerCase().includes('.pdf') || selectedImage.url.toLowerCase().split('?')[0].endsWith('.pdf') ? (
                    <iframe
                      src={selectedImage.url}
                      className="w-full h-full min-h-[600px] border-none"
                      title={selectedImage.title}
                    />
                  ) : (
                    <img
                      src={selectedImage.url}
                      alt={selectedImage.title}
                      className="max-w-full max-h-full object-contain"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.alt = 'This document could not be loaded';
                        e.target.style.display = 'none';
                      }}
                    />
                  )}
                </div>
                <div className="p-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50/50">
                  <a
                    href={selectedImage.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-all font-semibold text-sm flex items-center gap-2"
                  >
                    Open in New Tab
                  </a>
                  <button
                    onClick={() => setSelectedImage(null)}
                    className="px-6 py-2 gradient-green text-white rounded-lg hover:shadow-glow-green transition-all font-semibold text-sm"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {(() => {
        const target = deliveryBoys.find((b) => String(b.id) === String(deleteModal.id));
        const cash = Number(target?.cashInHand || 0);
        const open = Number(target?.pendingDeliveries || 0);
        const blocked = cash > 0 || open > 0;
        return (
          <ConfirmModal
            isOpen={deleteModal.isOpen}
            onClose={() => setDeleteModal({ isOpen: false, id: null })}
            onConfirm={blocked ? () => {} : handleDelete}
            type={blocked ? 'warning' : 'danger'}
            title={blocked ? `${target?.name || 'This rider'} can't be deleted yet` : `Delete ${target?.name || 'this rider'}?`}
            message={blocked
              ? [
                cash > 0 ? `They still hold ${formatPrice(cash)} cash from delivered orders. Settle it on Cash Collection first.` : null,
                open > 0 ? `They have ${open} open order${open === 1 ? '' : 's'}. Deactivate the rider first; that frees the orders for someone else.` : null,
              ].filter(Boolean).join(' ')
              : 'This permanently removes the rider. Their past deliveries stay on the orders.'}
            confirmText={blocked ? 'OK' : 'Delete'}
            cancelText={blocked ? 'Close' : 'Cancel'}
          />
        );
      })()}

      <ConfirmModal
        isOpen={!!statusTarget}
        onClose={() => setStatusTarget(null)}
        onConfirm={confirmStatus}
        type={statusTarget?.isActive ? 'warning' : 'info'}
        title={statusTarget ? (statusTarget.isActive ? `Deactivate ${statusTarget.name}?` : `Activate ${statusTarget.name}?`) : ''}
        message={statusTarget ? (statusTarget.isActive
          ? `They won't be able to take deliveries.${Number(statusTarget.pendingDeliveries) > 0 ? ` Their ${statusTarget.pendingDeliveries} open order${Number(statusTarget.pendingDeliveries) === 1 ? '' : 's'} will be taken off them and need a new rider (Delivery → Assign Delivery).` : ''}${Number(statusTarget.cashInHand) > 0 ? ` They still owe ${formatPrice(statusTarget.cashInHand)} cash; that stays on Cash Collection.` : ''}`
          : 'They will be able to log in and take deliveries again.') : ''}
        confirmText={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        cancelText="Cancel"
      />

      <ConfirmModal
        isOpen={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        onConfirm={() => {
          const target = rejectTarget;
          if (!rejectReason.trim()) return;
          handleApplicationAction(target, 'rejected', rejectReason);
        }}
        type="danger"
        title={rejectTarget ? `Reject ${rejectTarget.name}'s application?` : ''}
        message="The rider is emailed this reason."
        customContent={(
          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Reason, e.g. driving licence photo is not readable"
            className="w-full mt-3 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            autoFocus
          />
        )}
        confirmText="Reject"
        cancelText="Cancel"
      />
    </motion.div>
  );
};

export default DeliveryBoys;
