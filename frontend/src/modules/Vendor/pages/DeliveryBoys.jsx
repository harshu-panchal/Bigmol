import { useState, useEffect, useCallback } from 'react';
import { FiPlus, FiSearch, FiEdit, FiTrash2, FiPhone, FiTruck, FiUserCheck, FiX } from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import DataTable from '../../Admin/components/DataTable';
import Badge from '../../../shared/components/Badge';
import ConfirmModal from '../../Admin/components/ConfirmModal';
import AnimatedSelect from '../../Admin/components/AnimatedSelect';
import Pagination from '../../Admin/components/Pagination';
import { formatPrice } from '../../../shared/utils/helpers';
import {
  getVendorDeliveryBoys,
  createVendorDeliveryBoy,
  updateVendorDeliveryBoy,
  updateVendorDeliveryBoyStatus,
  deleteVendorDeliveryBoy,
} from '../services/vendorService';

const EMPTY_FORM = {
  id: '',
  name: '',
  phone: '',
  email: '',
  password: '',
  address: '',
  vehicleType: 'Bike',
  vehicleNumber: '',
  isActive: true,
  drivingLicense: null,
  aadharCard: null,
  hasDocs: { drivingLicense: false, aadharCard: false },
};

const DOC_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';

const VendorDeliveryBoys = () => {
  const [deliveryBoys, setDeliveryBoys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 10, pages: 1 });
  const [editingBoy, setEditingBoy] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const itemsPerPage = 10;

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, statusFilter]);

  const loadDeliveryBoys = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getVendorDeliveryBoys({
        search: debouncedSearch || undefined,
        status: statusFilter === 'all' ? undefined : statusFilter,
        page: currentPage,
        limit: itemsPerPage,
      });
      const data = res?.data ?? res;
      setDeliveryBoys(Array.isArray(data?.deliveryBoys) ? data.deliveryBoys : []);
      setPagination(data?.pagination || { total: 0, page: 1, limit: itemsPerPage, pages: 1 });
    } catch {
      setDeliveryBoys([]);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, currentPage]);

  useEffect(() => {
    loadDeliveryBoys();
  }, [loadDeliveryBoys]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!editingBoy) return;
    if (!editingBoy.id && (!editingBoy.drivingLicense || !editingBoy.aadharCard)) {
      toast.error('Upload the driving licence and Aadhaar card.');
      return;
    }
    setSaving(true);
    try {
      const payload = new FormData();
      payload.append('name', editingBoy.name.trim());
      payload.append('phone', editingBoy.phone.trim());
      payload.append('email', editingBoy.email.trim());
      payload.append('address', editingBoy.address.trim());
      payload.append('vehicleType', editingBoy.vehicleType || 'Bike');
      payload.append('vehicleNumber', editingBoy.vehicleNumber.trim());
      payload.append('isActive', String(editingBoy.isActive !== false));
      if (editingBoy.drivingLicense) payload.append('drivingLicense', editingBoy.drivingLicense);
      if (editingBoy.aadharCard) payload.append('aadharCard', editingBoy.aadharCard);
      if (editingBoy.id) {
        if (editingBoy.password.trim()) payload.append('password', editingBoy.password.trim());
        await updateVendorDeliveryBoy(editingBoy.id, payload);
        toast.success('Delivery boy updated');
      } else {
        payload.append('password', editingBoy.password);
        await createVendorDeliveryBoy(payload);
        toast.success('Delivery boy created');
      }
      setEditingBoy(null);
      loadDeliveryBoys();
    } catch {
      // api.js handles error toast
    } finally {
      setSaving(false);
    }
  };

  const confirmToggleStatus = async () => {
    if (!statusTarget) return;
    const target = statusTarget;
    setStatusTarget(null);
    try {
      await updateVendorDeliveryBoyStatus(target.id, !target.isActive);
      toast.success(target.isActive ? 'Delivery boy deactivated' : 'Delivery boy activated');
      loadDeliveryBoys();
    } catch {
      // api.js handles error toast
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await deleteVendorDeliveryBoy(id);
      toast.success('Delivery boy deleted');
      loadDeliveryBoys();
    } catch {
      // api.js handles error toast
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'Delivery Boy',
      sortable: true,
      render: (value, row) => (
        <div>
          <p className="font-semibold text-gray-800">{value}</p>
          <p className="text-xs text-gray-500">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'phone',
      label: 'Phone',
      sortable: true,
      render: (value) => (
        <div className="flex items-center gap-1.5 text-sm text-gray-700">
          <FiPhone className="text-gray-400" />
          <span>{value}</span>
        </div>
      ),
    },
    {
      key: 'vehicleType',
      label: 'Vehicle',
      sortable: false,
      render: (value, row) => (
        <div>
          <p className="text-sm font-medium text-gray-800">{value || 'Bike'}</p>
          <p className="text-xs text-gray-500">{row.vehicleNumber || '—'}</p>
        </div>
      ),
    },
    {
      key: 'documents',
      label: 'Documents',
      sortable: false,
      render: (docs) =>
        docs?.drivingLicense && docs?.aadharCard ? (
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">Uploaded</span>
        ) : (
          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">Missing — edit to add</span>
        ),
    },
    {
      key: 'stats',
      label: 'Deliveries',
      sortable: false,
      render: (stats) => (
        <div className="text-sm">
          <span className="font-semibold text-gray-800">{stats?.totalDeliveries || 0}</span>
          <span className="text-xs text-gray-500 ml-1">done</span>
          {Number(stats?.pendingDeliveries || 0) > 0 && (
            <p className="text-xs text-blue-600">{stats.pendingDeliveries} open</p>
          )}
        </div>
      ),
    },
    {
      key: 'cashInHand',
      label: 'COD Cash',
      sortable: false,
      render: (_, row) => (
        <span className="text-sm font-medium text-gray-700">
          {formatPrice(row.stats?.cashInHand || 0)}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: false,
      render: (value, row) => (
        <div className="space-y-1">
          <Badge variant={row.isActive ? 'success' : 'error'}>
            {row.isActive ? 'Active' : 'Inactive'}
          </Badge>
          {row.isActive && (
            <p className={`text-xs ${row.onlineStatus === 'offline' ? 'text-gray-400' : 'text-green-700'}`}>
              {row.onlineStatus === 'busy' ? 'Online · busy' : row.onlineStatus === 'offline' ? 'Offline' : 'Available'}
            </p>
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
          <button
            type="button"
            onClick={() => setStatusTarget(row)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
              row.isActive ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-green-50 text-green-600 hover:bg-green-100'
            }`}
          >
            {row.isActive ? 'Deactivate' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={() =>
              setEditingBoy({
                id: row.id,
                name: row.name || '',
                phone: row.phone || '',
                email: row.email || '',
                password: '',
                address: row.address || '',
                vehicleType: row.vehicleType || 'Bike',
                vehicleNumber: row.vehicleNumber || '',
                isActive: row.isActive !== false,
                drivingLicense: null,
                aadharCard: null,
                hasDocs: {
                  drivingLicense: Boolean(row.documents?.drivingLicense),
                  aadharCard: Boolean(row.documents?.aadharCard),
                },
              })
            }
            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            title="Edit"
          >
            <FiEdit />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(row)}
            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            title="Delete"
          >
            <FiTrash2 />
          </button>
        </div>
      ),
    },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <FiUserCheck className="text-primary-600" /> Delivery Boys
          </h1>
          <p className="text-sm text-gray-600">
            Create and manage your own delivery partners for manual delivery orders. They can log into the Delivery Portal with their email &amp; password.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditingBoy({ ...EMPTY_FORM })}
          className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 font-semibold text-sm self-start sm:self-auto"
        >
          <FiPlus /> Add Delivery Boy
        </button>
      </div>

      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="relative sm:col-span-2">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, phone, email or vehicle number..."
            className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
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
        />
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
        {loading ? (
          <p className="text-center py-8 text-sm text-gray-500">Loading delivery boys...</p>
        ) : deliveryBoys.length === 0 ? (
          <div className="text-center py-10 space-y-3">
            <FiTruck className="mx-auto text-3xl text-gray-400" />
            <p className="text-gray-700 font-medium">No delivery boys yet</p>
            <p className="text-sm text-gray-500">
              Add a delivery boy here or directly while dispatching a manual delivery order.
            </p>
          </div>
        ) : (
          <>
            <DataTable data={deliveryBoys} columns={columns} pagination={false} />
            <Pagination
              currentPage={pagination.page || currentPage}
              totalPages={pagination.pages || 1}
              totalItems={pagination.total || 0}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              className="mt-6"
            />
          </>
        )}
      </div>

      <AnimatePresence>
        {editingBoy && (
          <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-4" onClick={() => !saving && setEditingBoy(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-800">
                  {editingBoy.id ? 'Edit Delivery Boy' : 'Add Delivery Boy'}
                </h3>
                <button type="button" onClick={() => setEditingBoy(null)} className="p-1.5 hover:bg-gray-100 rounded-lg">
                  <FiX />
                </button>
              </div>
              <form onSubmit={handleSave} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editingBoy.name}
                    onChange={(e) => setEditingBoy({ ...editingBoy, name: e.target.value })}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Phone *</label>
                    <input
                      type="tel"
                      required
                      value={editingBoy.phone}
                      onChange={(e) => setEditingBoy({ ...editingBoy, phone: e.target.value })}
                      placeholder="9876543210"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={editingBoy.email}
                      onChange={(e) => setEditingBoy({ ...editingBoy, email: e.target.value })}
                      placeholder="rider@store.com"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    {editingBoy.id ? 'New Password (leave blank to keep current)' : 'Login Password *'}
                  </label>
                  <input
                    type="password"
                    required={!editingBoy.id}
                    minLength={6}
                    value={editingBoy.password}
                    onChange={(e) => setEditingBoy({ ...editingBoy, password: e.target.value })}
                    placeholder={editingBoy.id ? '••••••' : 'Minimum 6 characters'}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Vehicle Type</label>
                    <select
                      value={editingBoy.vehicleType}
                      onChange={(e) => setEditingBoy({ ...editingBoy, vehicleType: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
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
                      value={editingBoy.vehicleNumber}
                      onChange={(e) => setEditingBoy({ ...editingBoy, vehicleNumber: e.target.value })}
                      placeholder="MH01AB1234"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Address</label>
                  <input
                    type="text"
                    value={editingBoy.address}
                    onChange={(e) => setEditingBoy({ ...editingBoy, address: e.target.value })}
                    placeholder="Area / city"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    ['drivingLicense', 'Driving Licence'],
                    ['aadharCard', 'Aadhaar Card'],
                  ].map(([key, label]) => (
                    <div key={key}>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        {label} {editingBoy.id ? '' : '*'}
                      </label>
                      <input
                        type="file"
                        accept={DOC_ACCEPT}
                        required={!editingBoy.id}
                        onChange={(e) => setEditingBoy({ ...editingBoy, [key]: e.target.files?.[0] || null })}
                        className="w-full text-xs text-gray-700 file:mr-2 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-gray-100 file:text-gray-700 file:text-xs file:font-semibold"
                      />
                      <p className="mt-1 text-[11px] text-gray-500">
                        {editingBoy.id
                          ? editingBoy.hasDocs?.[key]
                            ? 'Uploaded · choose a file to replace'
                            : 'Not uploaded yet'
                          : 'JPG, PNG, WEBP or PDF, up to 10 MB'}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditingBoy(null)}
                    className="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-semibold hover:bg-gray-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Save Delivery Boy'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ConfirmModal
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={confirmToggleStatus}
        title={statusTarget?.isActive ? 'Deactivate delivery boy' : 'Activate delivery boy'}
        message={
          statusTarget?.isActive
            ? `Deactivating ${statusTarget?.name} will unassign them from pending/processing orders.`
            : `Activate ${statusTarget?.name} so they can be assigned manual deliveries?`
        }
        confirmText={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        type={statusTarget?.isActive ? 'danger' : 'info'}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete delivery boy"
        message={`Delete ${deleteTarget?.name}? This only works if they have no open orders.`}
        confirmText="Delete"
        type="danger"
      />
    </motion.div>
  );
};

export default VendorDeliveryBoys;
