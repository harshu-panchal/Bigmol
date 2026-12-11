import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  FiUser,
  FiMail,
  FiPhone,
  FiTruck,
  FiEdit2,
  FiSave,
  FiX,
  FiLogOut,
  FiFileText,
  FiChevronRight,
  FiRefreshCw,
  FiCamera,
  FiMapPin,
  FiStar,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import PageTransition from '../../../shared/components/PageTransition';
import { formatPrice } from '../../../shared/utils/helpers';
import { API_BASE_URL } from '../../../shared/utils/constants';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import { getDutyStateMeta } from '../utils/deliveryUi';

const VEHICLE_OPTIONS = ['Bike', 'Scooter', 'Car', 'Van'];

const normalizeVehicleOption = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const matched = VEHICLE_OPTIONS.find((opt) => opt.toLowerCase() === raw.toLowerCase());
  return matched || raw;
};

const resolveAvatarUrl = (avatar) => {
  const raw = String(avatar || '').trim();
  if (!raw) return '';
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  const origin = String(API_BASE_URL || '/api').replace(/\/api\/?$/i, '');
  const normalizedPath = raw.startsWith('/') ? raw : `/${raw}`;
  return origin && /^https?:/i.test(origin) ? `${origin}${normalizedPath}` : normalizedPath;
};

const buildFormState = (deliveryBoy) => ({
  name: deliveryBoy?.name || '',
  email: deliveryBoy?.email || '',
  phone: deliveryBoy?.phone || '',
  address: deliveryBoy?.address || '',
  vehicleType: normalizeVehicleOption(deliveryBoy?.vehicleType),
  vehicleNumber: deliveryBoy?.vehicleNumber || '',
});

const DeliveryProfile = () => {
  const navigate = useNavigate();
  const { deliveryBoy, updateProfile, fetchProfile, fetchProfileSummary, updateAvatar, isLoading, logout } =
    useDeliveryAuthStore();
  const [isEditing, setIsEditing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [profileMetrics, setProfileMetrics] = useState({
    totalDeliveries: 0,
    completedToday: 0,
    earnings: 0,
  });
  const [formData, setFormData] = useState(() => buildFormState(deliveryBoy));

  const loadProfile = useCallback(async () => {
    try {
      setLoadFailed(false);
      const profile = await fetchProfile();
      try {
        const summary = await fetchProfileSummary();
        setProfileMetrics({
          totalDeliveries: Number(summary?.totalDeliveries || 0),
          completedToday: Number(summary?.completedToday || 0),
          earnings: Number(summary?.earnings || 0),
        });
      } catch {
        setProfileMetrics({
          totalDeliveries: Number(profile?.totalDeliveries || 0),
          completedToday: 0,
          earnings: 0,
        });
      }
    } catch {
      setLoadFailed(true);
    }
  }, [fetchProfile, fetchProfileSummary]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (!isEditing) {
      setFormData(buildFormState(deliveryBoy));
    }
  }, [deliveryBoy, isEditing]);

  useEffect(() => {
    setAvatarError(false);
  }, [deliveryBoy?.avatar]);

  const handleChange = (e) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleSave = async () => {
    if (!formData.name?.trim()) {
      toast.error('Name is required');
      return;
    }
    if (!formData.email?.trim()) {
      toast.error('Email is required');
      return;
    }
    if (!formData.phone?.trim()) {
      toast.error('Phone is required');
      return;
    }
    try {
      await updateProfile({
        name: formData.name.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: formData.phone.trim(),
        address: formData.address?.trim() || '',
        vehicleType: formData.vehicleType?.trim() || '',
        vehicleNumber: formData.vehicleNumber?.trim() || '',
      });
      setIsEditing(false);
      toast.success('Profile updated successfully');
    } catch (error) {
      if (!error?.response) {
        toast.error(error?.message || 'Failed to update profile');
      }
    }
  };

  const handleCancel = () => {
    setFormData(buildFormState(deliveryBoy));
    setIsEditing(false);
  };

  const handleLogout = () => {
    logout();
    toast.success('Logged out successfully');
    navigate('/delivery/login');
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Avatar image must be 2 MB or smaller.');
      return;
    }
    try {
      await updateAvatar(file);
      setAvatarError(false);
      toast.success('Avatar updated successfully');
    } catch (err) {
      if (!err?.response) {
        toast.error(err?.message || 'Failed to upload avatar');
      }
    }
  };

  const handleForceSync = async () => {
    toast.promise(loadProfile(), {
      loading: 'Syncing profile data...',
      success: 'Profile synced!',
      error: 'Sync failed',
    });
  };

  const avatarUrl = resolveAvatarUrl(deliveryBoy?.avatar);
  const dutyMeta = getDutyStateMeta(deliveryBoy?.status || 'offline');

  const stats = [
    { label: 'Total Deliveries', value: Number(profileMetrics.totalDeliveries || 0) },
    { label: 'Completed Today', value: Number(profileMetrics.completedToday || 0) },
    { label: 'Partner Rating', value: `${Number(deliveryBoy?.rating || 0).toFixed(1)} ★` },
    { label: 'Earnings', value: formatPrice(Number(profileMetrics.earnings || 0)) },
  ];

  return (
    <PageTransition>
      <div className="px-3.5 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-5 max-w-4xl mx-auto">
        {/* Rider Profile Hero */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden bg-gradient-to-br from-white via-[#F6F8FE] to-[#E8EEFC] border border-primary-200/80 rounded-3xl p-5 sm:p-6 text-gray-900 space-y-5 shadow-[0_10px_28px_-14px_rgba(48,73,194,0.2)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-primary-600/10 blur-2xl"
          />

          <div className="relative flex items-center justify-between gap-2">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Partner Profile</h1>
              <p className="text-xs text-gray-600 mt-0.5">Manage contact, vehicle &amp; shift identity</p>
            </div>
            <div className="flex items-center gap-2">
              {loadFailed && (
                <button
                  type="button"
                  onClick={loadProfile}
                  className="h-9 px-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold"
                >
                  Retry
                </button>
              )}
              {!isEditing ? (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="h-9 px-3.5 rounded-xl bg-white/95 hover:bg-primary-50 border border-primary-200/80 text-primary-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <FiEdit2 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isLoading}
                    className="h-9 px-3 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 shadow-sm"
                  >
                    <FiSave className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="h-9 px-3 rounded-xl bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <FiX className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="relative flex items-center gap-4">
            <div className="relative flex-shrink-0">
              <div className="w-20 h-20 bg-primary-100 text-primary-800 rounded-full flex items-center justify-center text-2xl font-bold overflow-hidden border-2 border-white ring-2 ring-primary-200 shadow-sm">
                {avatarUrl && !avatarError ? (
                  <img
                    src={avatarUrl}
                    alt="Profile"
                    className="w-full h-full object-cover"
                    onError={() => setAvatarError(true)}
                  />
                ) : (
                  deliveryBoy?.name?.charAt(0)?.toUpperCase() || 'D'
                )}
              </div>
              <label
                aria-label="Upload profile photo"
                className="absolute -bottom-0.5 -right-0.5 w-8 h-8 bg-primary-600 hover:bg-primary-700 rounded-full cursor-pointer flex items-center justify-center border-2 border-white shadow-sm transition-colors"
              >
                <FiCamera className="text-white text-xs" />
                <input type="file" className="hidden" accept="image/*" onChange={handleAvatarUpload} />
              </label>
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-lg sm:text-xl font-bold text-gray-900 truncate">
                {deliveryBoy?.name || 'Delivery Partner'}
              </p>
              <p className="text-gray-600 text-xs sm:text-sm truncate">
                {deliveryBoy?.email || 'email@example.com'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${dutyMeta.badgeClass}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${dutyMeta.dotClass}`} />
                  <span>{dutyMeta.label}</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/95 border border-primary-100 text-gray-800 text-[11px] font-semibold tabular-nums">
                  <FiStar className="w-3 h-3 text-amber-500" />
                  <span>{Number(deliveryBoy?.rating || 0).toFixed(1)}</span>
                </span>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Performance Summary */}
        <div>
          <div className="flex items-center justify-between mb-3 px-0.5">
            <h2 className="text-sm sm:text-base font-bold text-gray-900">Performance Summary</h2>
            <button
              type="button"
              onClick={handleForceSync}
              className="h-9 px-3 bg-white border border-gray-200 text-primary-700 hover:bg-primary-50 rounded-xl transition-colors inline-flex items-center gap-1.5 text-xs font-semibold"
            >
              <FiRefreshCw className={isLoading ? 'animate-spin' : ''} />
              <span>Sync Data</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {stats.map((stat, index) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
                className="bg-white rounded-2xl p-3.5 sm:p-4 border border-gray-200/90"
              >
                <p className="text-gray-500 text-xs font-medium mb-1">{stat.label}</p>
                <p className="text-lg sm:text-xl font-bold text-gray-900 tabular-nums truncate">
                  {stat.value}
                </p>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Personal Details */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 space-y-4">
          <h2 className="text-sm sm:text-base font-bold text-gray-900">Personal Details</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {[
              { name: 'name', label: 'Full Name', icon: FiUser, type: 'text', placeholder: 'Your name' },
              { name: 'email', label: 'Email Address', icon: FiMail, type: 'email', placeholder: 'partner@email.com' },
              { name: 'phone', label: 'Phone Number', icon: FiPhone, type: 'tel', placeholder: 'Not set' },
              { name: 'address', label: 'Operating City / Area', icon: FiMapPin, type: 'text', placeholder: 'City, State' },
            ].map((field) => (
              <div key={field.name}>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5 flex items-center gap-1.5">
                  <field.icon className="w-3.5 h-3.5 text-gray-500" />
                  <span>{field.label}</span>
                </label>
                {isEditing ? (
                  <input
                    type={field.type}
                    name={field.name}
                    value={formData[field.name]}
                    onChange={handleChange}
                    placeholder={field.placeholder}
                    className="w-full h-11 px-3.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:border-primary-600 focus:outline-none"
                  />
                ) : (
                  <p className="min-h-[44px] flex items-center px-3.5 py-2.5 bg-[#F4F3F0] rounded-xl text-sm text-gray-800 break-all">
                    {formData[field.name] || 'Not set'}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Vehicle Info */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 space-y-4">
          <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
            <FiTruck className="text-primary-600" />
            <span>Vehicle Details</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Vehicle Type</label>
              {isEditing ? (
                <select
                  name="vehicleType"
                  value={formData.vehicleType}
                  onChange={handleChange}
                  className="w-full h-11 px-3.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:border-primary-600 focus:outline-none"
                >
                  <option value="">Select vehicle type</option>
                  {VEHICLE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  {formData.vehicleType && !VEHICLE_OPTIONS.includes(formData.vehicleType) && (
                    <option value={formData.vehicleType}>{formData.vehicleType}</option>
                  )}
                </select>
              ) : (
                <p className="min-h-[44px] flex items-center px-3.5 py-2.5 bg-[#F4F3F0] rounded-xl text-sm text-gray-800">
                  {formData.vehicleType || 'Not set'}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Vehicle Number</label>
              {isEditing ? (
                <input
                  type="text"
                  name="vehicleNumber"
                  value={formData.vehicleNumber}
                  onChange={handleChange}
                  placeholder="e.g. DL-01-AB-1234"
                  className="w-full h-11 px-3.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 uppercase focus:border-primary-600 focus:outline-none"
                />
              ) : (
                <p className="min-h-[44px] flex items-center px-3.5 py-2.5 bg-[#F4F3F0] rounded-xl text-sm font-mono text-gray-800">
                  {formData.vehicleNumber || 'Not set'}
                </p>
              )}
            </div>
          </div>

          {isEditing && (
            <div className="pt-2 flex gap-2.5">
              <button
                type="button"
                onClick={handleSave}
                disabled={isLoading}
                className="flex-1 h-11 gradient-primary text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <FiSave />
                <span>{isLoading ? 'Saving...' : 'Save Changes'}</span>
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={isLoading}
                className="flex-1 h-11 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
              >
                <FiX />
                <span>Cancel</span>
              </button>
            </div>
          )}
        </div>

        {/* Policies */}
        <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
          <p className="px-4 pt-3.5 pb-1 text-xs font-semibold text-gray-500">Policies</p>
          {[
            ['terms-conditions', 'Terms & conditions'],
            ['privacy-policy', 'Privacy policy'],
            ['refund-policy', 'Returns & refunds'],
          ].map(([type, label]) => (
            <button
              key={type}
              type="button"
              onClick={() => navigate(`/delivery/policies?type=${type}`)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left text-sm font-medium text-gray-800 hover:bg-gray-50 border-t border-gray-100 first-of-type:border-t-0"
            >
              <FiFileText className="text-gray-500 flex-shrink-0" />
              <span className="flex-1">{label}</span>
              <FiChevronRight className="text-gray-400" />
            </button>
          ))}
        </div>

        {/* Sign Out */}
        <div className="bg-white rounded-2xl p-3.5 border border-gray-200/90">
          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoading}
            className="w-full h-12 flex items-center justify-center gap-2.5 px-4 bg-red-50 text-red-700 rounded-xl font-semibold text-sm hover:bg-red-100 transition-colors"
          >
            <FiLogOut className="text-lg" />
            <span>Sign Out of Partner App</span>
          </button>
        </div>
      </div>
    </PageTransition>
  );
};

export default DeliveryProfile;
