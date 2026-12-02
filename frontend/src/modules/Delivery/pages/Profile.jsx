import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import { FiUser, FiMail, FiPhone, FiTruck, FiEdit2, FiSave, FiX, FiLogOut, FiRefreshCw, FiCamera, FiMapPin } from 'react-icons/fi';
import PageTransition from '../../../shared/components/PageTransition';
import toast from 'react-hot-toast';
import { formatPrice } from '../../../shared/utils/helpers';
import { API_BASE_URL } from '../../../shared/utils/constants';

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
  const { deliveryBoy, updateProfile, fetchProfile, fetchProfileSummary, updateAvatar, isLoading, logout } = useDeliveryAuthStore();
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
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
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

  const avatarUrl = resolveAvatarUrl(deliveryBoy?.avatar);

  const handleForceSync = async () => {
    toast.promise(loadProfile(), {
      loading: 'Syncing profile data...',
      success: 'Profile synced!',
      error: 'Sync failed'
    });
  };

  const stats = [
    { label: 'Total Deliveries', value: Number(profileMetrics.totalDeliveries || 0) },
    { label: 'Completed Today', value: Number(profileMetrics.completedToday || 0) },
    { label: 'Rating', value: Number(deliveryBoy?.rating || 0).toFixed(1) },
    { label: 'Earnings', value: formatPrice(Number(profileMetrics.earnings || 0)) },
  ];

  return (
    <PageTransition>
      <div className="px-4 py-6 space-y-5 max-w-4xl mx-auto">
        {/* Profile Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-gray-900 rounded-2xl sm:rounded-3xl p-5 sm:p-6 text-white"
        >
          <div className="flex items-center justify-between mb-5 gap-2">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold">My Profile</h1>
              <p className="text-xs text-gray-300 mt-0.5">Manage your contact &amp; vehicle details</p>
            </div>
            <div className="flex items-center gap-2">
              {loadFailed && (
                <button
                  onClick={loadProfile}
                  className="text-xs bg-red-50 text-red-600 px-2.5 py-1.5 rounded-lg font-semibold"
                >
                  Retry
                </button>
              )}
              {!isEditing ? (
                <button
                  onClick={() => setIsEditing(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/15 hover:bg-white/25 rounded-xl text-xs font-semibold transition-colors"
                >
                  <FiEdit2 />
                  <span>Edit</span>
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={handleSave}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-primary-700 rounded-xl text-xs font-semibold hover:bg-primary-50 disabled:opacity-60"
                  >
                    <FiSave />
                    <span>Save</span>
                  </button>
                  <button
                    onClick={handleCancel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/15 hover:bg-white/25 rounded-xl text-xs font-semibold"
                  >
                    <FiX />
                    <span>Cancel</span>
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative group">
              <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center text-3xl font-bold overflow-hidden border-2 border-white/40">
                {avatarUrl && !avatarError ? (
                  <img 
                    src={avatarUrl} 
                    alt="Profile" 
                    className="w-full h-full object-cover"
                    onError={() => setAvatarError(true)}
                  />
                ) : (
                  deliveryBoy?.name?.charAt(0) || 'D'
                )}
              </div>
              <label className="absolute bottom-0 right-0 p-1.5 bg-primary-700 rounded-full cursor-pointer hover:bg-primary-800 transition-colors border-2 border-white">
                <FiCamera className="text-white text-xs" />
                <input type="file" className="hidden" accept="image/*" onChange={handleAvatarUpload} />
              </label>
            </div>
            <div className="min-w-0">
              <p className="text-xl font-semibold truncate">{deliveryBoy?.name || 'Delivery Partner'}</p>
              <p className="text-gray-300 text-sm truncate">{deliveryBoy?.email || 'email@example.com'}</p>
            </div>
          </div>
        </motion.div>

        {/* Stats Section with Refresh */}
        <div>
          <div className="flex items-center justify-between mb-3 px-1">
            <h2 className="text-base font-bold text-gray-900">Performance Summary</h2>
            <button 
              onClick={handleForceSync}
              className="px-3 py-1.5 bg-white border border-gray-200 text-primary-600 hover:bg-primary-50 rounded-xl transition-colors flex items-center gap-1.5 text-xs font-semibold"
            >
              <FiRefreshCw className={isLoading ? 'animate-spin' : ''} />
              Sync Data
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {stats.map((stat, index) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
                className="bg-white rounded-2xl p-4 border border-gray-200"
              >
                <p className="text-gray-500 text-xs font-medium mb-1.5">{stat.label}</p>
                <p className="text-xl font-bold text-gray-900 tabular-nums">{stat.value}</p>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Profile Information */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="bg-white rounded-2xl p-5 border border-gray-200 space-y-4"
        >
          <h2 className="text-base font-bold text-gray-900 mb-2">Personal Information</h2>

          {/* Name */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
              <FiUser />
              Full Name
            </label>
            {isEditing ? (
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-primary-500 focus:outline-none"
              />
            ) : (
              <p className="px-4 py-3 bg-gray-50 rounded-xl text-gray-800">{formData.name}</p>
            )}
          </div>

          {/* Email */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
              <FiMail />
              Email Address
            </label>
            {isEditing ? (
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-primary-500 focus:outline-none"
              />
            ) : (
              <p className="px-4 py-3 bg-gray-50 rounded-xl text-gray-800">{formData.email}</p>
            )}
          </div>

          {/* Phone */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
              <FiPhone />
              Phone Number
            </label>
            {isEditing ? (
              <input
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-primary-500 focus:outline-none"
              />
            ) : (
              <p className="px-4 py-3 bg-gray-50 rounded-xl text-gray-800">{formData.phone || 'Not set'}</p>
            )}
          </div>

          {/* Address */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
              <FiMapPin />
              Address
            </label>
            {isEditing ? (
              <input
                type="text"
                name="address"
                value={formData.address}
                onChange={handleChange}
                placeholder="City, State"
                className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-primary-500 focus:outline-none"
              />
            ) : (
              <p className="px-4 py-3 bg-gray-50 rounded-xl text-gray-800">{formData.address || 'Not set'}</p>
            )}
          </div>
        </motion.div>

        {/* Vehicle Information */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-white rounded-2xl p-5 border border-gray-200 space-y-4"
        >
          <h2 className="text-base font-bold text-gray-900 mb-2 flex items-center gap-2">
            <FiTruck />
            Vehicle Information
          </h2>

          {/* Vehicle Type */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Vehicle Type</label>
            {isEditing ? (
              <select
                name="vehicleType"
                value={formData.vehicleType}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-primary-500 focus:outline-none bg-white"
              >
                <option value="">Select vehicle type</option>
                {VEHICLE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
                {formData.vehicleType && !VEHICLE_OPTIONS.includes(formData.vehicleType) && (
                  <option value={formData.vehicleType}>{formData.vehicleType}</option>
                )}
              </select>
            ) : (
              <p className="px-4 py-3 bg-gray-50 rounded-xl text-gray-800">{formData.vehicleType || 'Not set'}</p>
            )}
          </div>

          {/* Vehicle Number */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Vehicle Number</label>
            {isEditing ? (
              <input
                type="text"
                name="vehicleNumber"
                value={formData.vehicleNumber}
                onChange={handleChange}
                placeholder="e.g. DL-01-AB-1234"
                className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 focus:border-primary-500 focus:outline-none"
              />
            ) : (
              <p className="px-4 py-3 bg-gray-50 rounded-xl text-gray-800">{formData.vehicleNumber || 'Not set'}</p>
            )}
          </div>

          {isEditing && (
            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={handleSave}
                disabled={isLoading}
                className="flex-1 gradient-green text-white py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <FiSave />
                {isLoading ? 'Saving...' : 'Save Changes'}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={isLoading}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2"
              >
                <FiX />
                Cancel
              </button>
            </div>
          )}
        </motion.div>

        {/* Logout Button */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="bg-white rounded-2xl p-4 border border-gray-200"
        >
          <button
            onClick={handleLogout}
            disabled={isLoading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-red-50 text-red-600 rounded-xl font-semibold hover:bg-red-100 transition-colors"
          >
            <FiLogOut className="text-xl" />
            <span>Logout</span>
          </button>
        </motion.div>
      </div>
    </PageTransition>
  );
};

export default DeliveryProfile;

