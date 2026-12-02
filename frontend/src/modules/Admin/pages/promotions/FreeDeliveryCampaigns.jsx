import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  FiPlus,
  FiSearch,
  FiEdit,
  FiTrash2,
  FiTruck,
  FiCalendar,
  FiCheckCircle,
  FiClock,
  FiTag,
  FiUsers,
  FiInfo,
  FiCheck,
  FiX,
  FiRefreshCw,
} from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import { useSettingsStore } from '../../../../shared/store/settingsStore';
import { useCategoryStore } from '../../../../shared/store/categoryStore';
import * as adminService from '../../services/adminService';
import Badge from '../../../../shared/components/Badge';
import ConfirmModal from '../../components/ConfirmModal';
import toast from 'react-hot-toast';

const toInputDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const formatDateTime = (iso) => {
  if (!iso) return 'No limit';
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const getCampaignStatus = (c) => {
  const now = Date.now();
  if (c.isActive === false) return { label: 'Off', color: 'gray', state: 'inactive' };
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return { label: 'Scheduled', color: 'blue', state: 'scheduled' };
  if (c.endsAt && new Date(c.endsAt).getTime() < now) return { label: 'Ended', color: 'gray', state: 'ended' };
  return { label: 'Running', color: 'green', state: 'running' };
};

const FreeDeliveryCampaigns = () => {
  const { settings, updateSettings, initialize: initSettings } = useSettingsStore();
  const { categories, initialize: initCategories } = useCategoryStore();

  const [vendors, setVendors] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState(null);
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, index: null, name: '' });
  const [isSaving, setIsSaving] = useState(false);

  // Form state inside modal
  const [formData, setFormData] = useState({
    name: '',
    startsAt: new Date().toISOString(),
    endsAt: '',
    categoryIds: [],
    vendorIds: [],
    isActive: true,
  });

  // Category and vendor search filter inside modal
  const [categorySearch, setCategorySearch] = useState('');
  const [vendorSearch, setVendorSearch] = useState('');

  useEffect(() => {
    initSettings();
    initCategories();
    adminService
      .getAllVendors({ status: 'approved', limit: 200 })
      .then((res) => {
        const raw = (res?.data ?? res)?.vendors || [];
        setVendors(raw.map((v) => ({ id: String(v.id || v._id), name: v.storeName || v.name })));
      })
      .catch(() => setVendors([]));
  }, [initSettings, initCategories]);

  const campaigns = useMemo(() => {
    return Array.isArray(settings?.shipping?.campaigns) ? settings.shipping.campaigns : [];
  }, [settings?.shipping?.campaigns]);

  // Category map for fast name lookup
  const categoryMap = useMemo(() => {
    const map = new Map();
    (categories || []).forEach((c) => {
      map.set(String(c.id || c._id), c.name);
    });
    return map;
  }, [categories]);

  // Vendor map for fast name lookup
  const vendorMap = useMemo(() => {
    const map = new Map();
    vendors.forEach((v) => {
      map.set(String(v.id), v.name);
    });
    return map;
  }, [vendors]);

  // Statistics
  const stats = useMemo(() => {
    let running = 0;
    let scheduled = 0;
    let ended = 0;
    let inactive = 0;

    campaigns.forEach((c) => {
      const st = getCampaignStatus(c).state;
      if (st === 'running') running++;
      else if (st === 'scheduled') scheduled++;
      else if (st === 'ended') ended++;
      else inactive++;
    });

    return { total: campaigns.length, running, scheduled, ended, inactive };
  }, [campaigns]);

  // Filtered campaigns
  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      const matchesSearch =
        !searchQuery ||
        (c.name && c.name.toLowerCase().includes(searchQuery.toLowerCase()));

      const st = getCampaignStatus(c).state;
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'running' && st === 'running') ||
        (statusFilter === 'scheduled' && st === 'scheduled') ||
        (statusFilter === 'ended' && st === 'ended') ||
        (statusFilter === 'inactive' && st === 'inactive');

      return matchesSearch && matchesStatus;
    });
  }, [campaigns, searchQuery, statusFilter]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingCampaign(null);
    setFormData({
      name: '',
      startsAt: new Date().toISOString(),
      endsAt: '',
      categoryIds: [],
      vendorIds: [],
      isActive: true,
    });
    setCategorySearch('');
    setVendorSearch('');
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (campaign, index) => {
    setEditingCampaign({ ...campaign, _index: index });
    setFormData({
      name: campaign.name || '',
      startsAt: campaign.startsAt || '',
      endsAt: campaign.endsAt || '',
      categoryIds: Array.isArray(campaign.categoryIds) ? campaign.categoryIds.map(String) : [],
      vendorIds: Array.isArray(campaign.vendorIds) ? campaign.vendorIds.map(String) : [],
      isActive: campaign.isActive !== false,
    });
    setCategorySearch('');
    setVendorSearch('');
    setIsModalOpen(true);
  };

  // Toggle active switch directly from card
  const handleToggleActive = async (index) => {
    const nextCampaigns = campaigns.map((c, i) =>
      i === index ? { ...c, isActive: c.isActive === false ? true : false } : c
    );
    try {
      await updateSettings('shipping', { campaigns: nextCampaigns });
      toast.success('Campaign status updated');
    } catch {
      toast.error('Failed to update campaign status');
    }
  };

  // Delete Campaign
  const confirmDelete = async () => {
    if (deleteModal.index === null) return;
    const nextCampaigns = campaigns.filter((_, i) => i !== deleteModal.index);
    try {
      await updateSettings('shipping', { campaigns: nextCampaigns });
      toast.success('Campaign deleted successfully');
      setDeleteModal({ isOpen: false, index: null, name: '' });
    } catch {
      toast.error('Failed to delete campaign');
    }
  };

  // Save Modal Form
  const handleSaveCampaign = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Please enter a campaign name');
      return;
    }

    if (formData.startsAt && formData.endsAt && new Date(formData.endsAt) < new Date(formData.startsAt)) {
      toast.error('End date cannot be earlier than start date');
      return;
    }

    setIsSaving(true);
    try {
      const cleanCampaign = {
        id: editingCampaign?.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name: formData.name.trim(),
        startsAt: formData.startsAt ? new Date(formData.startsAt).toISOString() : null,
        endsAt: formData.endsAt ? new Date(formData.endsAt).toISOString() : null,
        categoryIds: formData.categoryIds,
        vendorIds: formData.vendorIds,
        isActive: formData.isActive,
      };

      let nextCampaigns;
      if (editingCampaign && editingCampaign._index !== undefined) {
        nextCampaigns = campaigns.map((c, i) => (i === editingCampaign._index ? cleanCampaign : c));
      } else {
        nextCampaigns = [...campaigns, cleanCampaign];
      }

      await updateSettings('shipping', { campaigns: nextCampaigns });
      toast.success(editingCampaign ? 'Campaign updated successfully' : 'Campaign created successfully');
      setIsModalOpen(false);
    } catch (err) {
      toast.error(err?.response?.data?.message || err.message || 'Failed to save campaign');
    } finally {
      setIsSaving(false);
    }
  };

  // Filtered categories in modal picker
  const filteredCategoryOptions = useMemo(() => {
    return (categories || []).filter((c) =>
      !categorySearch || c.name.toLowerCase().includes(categorySearch.toLowerCase())
    );
  }, [categories, categorySearch]);

  // Filtered vendors in modal picker
  const filteredVendorOptions = useMemo(() => {
    return vendors.filter((v) =>
      !vendorSearch || v.name.toLowerCase().includes(vendorSearch.toLowerCase())
    );
  }, [vendors, vendorSearch]);

  return (
    <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* Promotion Sub-tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
        <Link
          to="/admin/promotions/campaigns"
          className="px-4 py-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg text-sm font-medium transition-colors"
        >
          🏷️ Product Discounts & Sales
        </Link>
        <span className="px-4 py-2 bg-primary-50 text-primary-800 rounded-lg text-sm font-semibold border border-primary-200 flex items-center gap-1.5">
          <FiTruck /> Free Delivery Campaigns
        </span>
      </div>

      {/* Top Banner / Breadcrumb info */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 flex items-center gap-2">
            <FiTruck className="text-primary-600" /> Free Delivery Campaigns
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Manage time-limited free shipping rules across categories and sellers. Participating sellers can opt-in from their Seller Portal.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl shadow-sm transition-all font-semibold whitespace-nowrap"
        >
          <FiPlus className="text-lg" />
          Create Delivery Campaign
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-xl font-bold">
            <FiTruck />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-medium">Total Campaigns</p>
            <p className="text-xl font-bold text-gray-900">{stats.total}</p>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-green-50 text-green-600 flex items-center justify-center text-xl font-bold">
            <span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-ping mr-1" />
            <FiCheckCircle />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-medium">Currently Running</p>
            <p className="text-xl font-bold text-green-700">{stats.running}</p>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center text-xl font-bold">
            <FiClock />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-medium">Scheduled Ahead</p>
            <p className="text-xl font-bold text-gray-900">{stats.scheduled}</p>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gray-100 text-gray-600 flex items-center justify-center text-xl font-bold">
            <FiRefreshCw />
          </div>
          <div>
            <p className="text-xs text-gray-500 font-medium">Ended / Disabled</p>
            <p className="text-xl font-bold text-gray-900">{stats.ended + stats.inactive}</p>
          </div>
        </div>
      </div>

      {/* Info Callout */}
      <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <FiInfo className="text-amber-600 text-lg flex-shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 space-y-1">
          <p className="font-semibold text-sm">How Free Delivery Campaigns Work</p>
          <p>
            A free delivery campaign activates when an order meets the category and seller criteria you specify.
            Sellers can self-enroll and select which of their products participate in each campaign via their <strong>Seller Portal (Campaigns)</strong>.
          </p>
        </div>
      </div>

      {/* Search and Filter Bar */}
      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="relative flex-1 w-full">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search delivery campaigns by name..."
            className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-xs text-gray-500 font-medium whitespace-nowrap">Filter Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="all">All Campaigns</option>
            <option value="running">Running Now</option>
            <option value="scheduled">Scheduled</option>
            <option value="ended">Ended</option>
            <option value="inactive">Disabled</option>
          </select>
        </div>
      </div>

      {/* Campaign Cards List */}
      {filteredCampaigns.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-12 text-center">
          <FiTruck className="text-4xl text-gray-300 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-gray-800">No Free Delivery Campaigns Found</h3>
          <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
            {searchQuery || statusFilter !== 'all'
              ? 'No campaigns match your current filters. Try adjusting your search query.'
              : 'Create your first free shipping campaign to boost seasonal sales and order conversions.'}
          </p>
          {!searchQuery && statusFilter === 'all' && (
            <button
              onClick={handleOpenCreate}
              className="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium shadow-sm transition-colors"
            >
              + Create Campaign
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredCampaigns.map((c, i) => {
            const actualIndex = campaigns.indexOf(c);
            const { label, color } = getCampaignStatus(c);

            const categoryCount = (c.categoryIds || []).length;
            const vendorCount = (c.vendorIds || []).length;

            return (
              <div
                key={c.id || i}
                className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow space-y-4"
              >
                {/* Header row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-gray-900 truncate">{c.name}</h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                          color === 'green'
                            ? 'bg-green-100 text-green-800'
                            : color === 'blue'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {label}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {c.isActive === false ? 'Disabled in store settings' : 'Active and available to qualifying orders'}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(c, actualIndex)}
                      className="p-2 text-gray-600 hover:text-primary-600 hover:bg-gray-100 rounded-lg transition-colors"
                      title="Edit Campaign"
                    >
                      <FiEdit className="text-base" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteModal({ isOpen: true, index: actualIndex, name: c.name })}
                      className="p-2 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Delete Campaign"
                    >
                      <FiTrash2 className="text-base" />
                    </button>
                  </div>
                </div>

                {/* Timeline */}
                <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-700 space-y-1.5 border border-gray-100">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-gray-500">
                      <FiCalendar className="text-gray-400" /> Starts:
                    </span>
                    <span className="font-medium text-gray-900">{formatDateTime(c.startsAt)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-gray-500">
                      <FiCalendar className="text-gray-400" /> Ends:
                    </span>
                    <span className="font-medium text-gray-900">{formatDateTime(c.endsAt)}</span>
                  </div>
                </div>

                {/* Criteria tags */}
                <div className="space-y-2 pt-1 border-t border-gray-100 text-xs">
                  <div>
                    <span className="font-semibold text-gray-600 flex items-center gap-1 mb-1">
                      <FiTag className="text-gray-400" /> Eligible Categories:
                    </span>
                    {categoryCount === 0 ? (
                      <span className="inline-block bg-blue-50 text-blue-700 px-2 py-0.5 rounded text-[11px] font-medium">
                        All Store Categories
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {(c.categoryIds || []).slice(0, 4).map((cid) => (
                          <span key={cid} className="bg-gray-100 text-gray-800 px-2 py-0.5 rounded text-[11px]">
                            {categoryMap.get(String(cid)) || 'Category'}
                          </span>
                        ))}
                        {categoryCount > 4 && (
                          <span className="bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded text-[11px]">
                            +{categoryCount - 4} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <span className="font-semibold text-gray-600 flex items-center gap-1 mb-1">
                      <FiUsers className="text-gray-400" /> Participating Sellers:
                    </span>
                    {vendorCount === 0 ? (
                      <span className="inline-block bg-purple-50 text-purple-700 px-2 py-0.5 rounded text-[11px] font-medium">
                        All Sellers Allowed to Enroll
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {(c.vendorIds || []).slice(0, 3).map((vid) => (
                          <span key={vid} className="bg-gray-100 text-gray-800 px-2 py-0.5 rounded text-[11px]">
                            {vendorMap.get(String(vid)) || 'Seller'}
                          </span>
                        ))}
                        {vendorCount > 3 && (
                          <span className="bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded text-[11px]">
                            +{vendorCount - 3} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Toggle Footer */}
                <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                  <span className="text-xs text-gray-600 font-medium">Active Status</span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={c.isActive !== false}
                      onChange={() => handleToggleActive(actualIndex)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary-600"></div>
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                <h2 className="text-lg font-bold text-gray-900">
                  {editingCampaign ? 'Edit Free Delivery Campaign' : 'Create Free Delivery Campaign'}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  <FiX className="text-lg" />
                </button>
              </div>

              {/* Modal Body */}
              <form onSubmit={handleSaveCampaign} className="flex-1 overflow-y-auto p-6 space-y-4">
                {/* Campaign Name */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Campaign Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Winter Free Delivery Sale, Diwali Shopping Festival"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                    required
                  />
                </div>

                {/* Dates & Status */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Starts At</label>
                    <input
                      type="datetime-local"
                      value={toInputDate(formData.startsAt)}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          startsAt: e.target.value ? new Date(e.target.value).toISOString() : '',
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Ends At (Optional)</label>
                    <input
                      type="datetime-local"
                      value={toInputDate(formData.endsAt)}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          endsAt: e.target.value ? new Date(e.target.value).toISOString() : '',
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>

                  <div className="flex items-center pt-5">
                    <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700">
                      <input
                        type="checkbox"
                        checked={formData.isActive}
                        onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                        className="rounded border-gray-300 text-primary-600 focus:ring-primary-500 h-4 w-4"
                      />
                      Campaign Switched On
                    </label>
                  </div>
                </div>

                {/* Category Picker */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-gray-700">
                      Eligible Categories <span className="font-normal text-gray-500">(none ticked = all categories qualify)</span>
                    </label>
                    <span className="text-xs text-primary-600 font-medium">
                      {formData.categoryIds.length} selected
                    </span>
                  </div>
                  <input
                    type="text"
                    value={categorySearch}
                    onChange={(e) => setCategorySearch(e.target.value)}
                    placeholder="Search categories..."
                    className="w-full mb-1 px-2.5 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                  <div className="max-h-36 overflow-y-auto border border-gray-200 rounded-lg p-2.5 grid sm:grid-cols-2 gap-1.5 bg-gray-50">
                    {filteredCategoryOptions.length === 0 && (
                      <p className="text-xs text-gray-500 col-span-2">No categories found</p>
                    )}
                    {filteredCategoryOptions.map((cat) => {
                      const id = String(cat.id || cat._id);
                      const isChecked = formData.categoryIds.includes(id);
                      return (
                        <label
                          key={id}
                          className="flex items-center gap-2 text-xs text-gray-800 hover:bg-white p-1 rounded cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...formData.categoryIds, id]
                                : formData.categoryIds.filter((x) => x !== id);
                              setFormData({ ...formData, categoryIds: next });
                            }}
                            className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                          />
                          <span className={cat.parentId ? 'pl-2 text-gray-600' : 'font-medium'}>
                            {cat.parentId ? `↳ ${cat.name}` : cat.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Vendor Picker */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-gray-700">
                      Eligible Sellers <span className="font-normal text-gray-500">(none ticked = all approved sellers qualify)</span>
                    </label>
                    <span className="text-xs text-primary-600 font-medium">
                      {formData.vendorIds.length} selected
                    </span>
                  </div>
                  <input
                    type="text"
                    value={vendorSearch}
                    onChange={(e) => setVendorSearch(e.target.value)}
                    placeholder="Search sellers..."
                    className="w-full mb-1 px-2.5 py-1.5 border border-gray-200 rounded-md text-xs focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                  <div className="max-h-36 overflow-y-auto border border-gray-200 rounded-lg p-2.5 grid sm:grid-cols-2 gap-1.5 bg-gray-50">
                    {filteredVendorOptions.length === 0 && (
                      <p className="text-xs text-gray-500 col-span-2">No sellers found</p>
                    )}
                    {filteredVendorOptions.map((v) => {
                      const id = String(v.id);
                      const isChecked = formData.vendorIds.includes(id);
                      return (
                        <label
                          key={id}
                          className="flex items-center gap-2 text-xs text-gray-800 hover:bg-white p-1 rounded cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...formData.vendorIds, id]
                                : formData.vendorIds.filter((x) => x !== id);
                              setFormData({ ...formData, vendorIds: next });
                            }}
                            className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                          />
                          <span className="truncate">{v.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Helper notice */}
                <div className="text-[11px] text-gray-500 bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  💡 <strong>Rule:</strong> Free delivery applies when all items from a seller in an order belong to the selected categories. Sellers can opt-in and choose which specific products participate from their Seller Portal.
                </div>

                {/* Footer buttons */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-200">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-semibold shadow-sm disabled:opacity-50"
                  >
                    {isSaving ? 'Saving...' : editingCampaign ? 'Save Changes' : 'Create Campaign'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, index: null, name: '' })}
        onConfirm={confirmDelete}
        title="Delete Delivery Campaign"
        message={`Are you sure you want to delete "${deleteModal.name}"? This action cannot be undone.`}
        confirmText="Delete Campaign"
        type="danger"
      />
    </motion.div>
  );
};

export default FreeDeliveryCampaigns;
