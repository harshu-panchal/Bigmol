import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiArrowLeft,
  FiCheckCircle,
  FiEye,
  FiEyeOff,
  FiFileText,
  FiLock,
  FiMail,
  FiMapPin,
  FiPhone,
  FiTruck,
  FiUpload,
  FiUser,
} from 'react-icons/fi';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import { appLogo } from '../../../data/logos';

const VEHICLE_TYPES = ['Bike', 'Scooter', 'Car'];

const DeliveryRegister = () => {
  const navigate = useNavigate();
  const { register, isLoading } = useDeliveryAuthStore();

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    vehicleType: 'Bike',
    vehicleNumber: '',
    password: '',
    confirmPassword: '',
    drivingLicense: null,
    aadharCard: null,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleChange = (e) => {
    const { name, value, files } = e.target;
    if (name === 'drivingLicense' || name === 'aadharCard') {
      setFormData((prev) => ({ ...prev, [name]: files?.[0] || null }));
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name || !formData.email || !formData.phone || !formData.password) {
      toast.error('Please fill in all required fields');
      return;
    }
    if (!formData.drivingLicense || !formData.aadharCard) {
      toast.error('Driving License and Aadhar Card are required');
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    if (formData.password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    try {
      const result = await register({
        name: formData.name.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: formData.phone.trim(),
        address: formData.address.trim(),
        vehicleType: formData.vehicleType,
        vehicleNumber: formData.vehicleNumber.trim(),
        password: formData.password,
        drivingLicense: formData.drivingLicense,
        aadharCard: formData.aadharCard,
      });
      toast.success(result.message || 'Registration submitted');
      navigate('/delivery/login', { replace: true });
    } catch (error) {
      if (!error?.response) {
        toast.error(error.message || 'Registration failed');
      }
    }
  };

  const passwordsMatch =
    formData.confirmPassword && formData.password === formData.confirmPassword;

  return (
    <div className="min-h-screen bg-[#F7F6F3] px-4 py-6 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/delivery/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-gray-900 transition-colors"
          >
            <FiArrowLeft className="w-4 h-4" />
            <span>Back to Sign In</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-gray-200 text-[11px] font-semibold text-gray-700">
            <FiTruck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Partner Onboarding</span>
          </span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-2xl sm:rounded-3xl border border-gray-200/90 shadow-sm p-5 sm:p-8"
        >
          {/* Header */}
          <div className="pb-5 mb-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              {appLogo?.src && (
                <img src={appLogo.src} alt={appLogo.alt || 'BigMol'} className="h-7 w-auto object-contain mb-3" />
              )}
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
                Join as Delivery Partner
              </h1>
              <p className="text-xs sm:text-sm text-gray-500 mt-1">
                Submit your personal, vehicle, and KYC details for fleet verification.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* 1. Personal Details */}
            <section className="space-y-3.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center">1</span>
                <h2 className="text-sm font-bold text-gray-900">Personal Details</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <FiUser className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      placeholder="Your full name"
                      required
                      className="w-full h-11 pl-10 pr-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-gray-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Email Address <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <FiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      placeholder="rider@example.com"
                      required
                      className="w-full h-11 pl-10 pr-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-gray-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Phone Number <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <FiPhone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="tel"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="+91 98765 43210"
                      required
                      className="w-full h-11 pl-10 pr-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-gray-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    City / Area
                  </label>
                  <div className="relative">
                    <FiMapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      name="address"
                      value={formData.address}
                      onChange={handleChange}
                      placeholder="City, State"
                      className="w-full h-11 pl-10 pr-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-gray-900"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Vehicle Information */}
            <section className="pt-5 border-t border-gray-100 space-y-3.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center">2</span>
                <h2 className="text-sm font-bold text-gray-900">Vehicle Information</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Vehicle Type</label>
                  <div className="grid grid-cols-3 gap-2">
                    {VEHICLE_TYPES.map((type) => {
                      const active = formData.vehicleType === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, vehicleType: type }))}
                          className={`h-11 rounded-xl border text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-gray-900 border-gray-900 text-white'
                              : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          {type}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Vehicle Registration Number</label>
                  <input
                    type="text"
                    name="vehicleNumber"
                    value={formData.vehicleNumber}
                    onChange={handleChange}
                    placeholder="e.g. DL-01-AB-1234"
                    className="w-full h-11 px-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 uppercase placeholder:normal-case focus:outline-none focus:border-gray-900"
                  />
                </div>
              </div>
            </section>

            {/* 3. Document Upload */}
            <section className="pt-5 border-t border-gray-100 space-y-3.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center">3</span>
                <h2 className="text-sm font-bold text-gray-900">KYC Documents</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {[
                  ['drivingLicense', 'Driving License', 'delivery-license-upload'],
                  ['aadharCard', 'Aadhar Card', 'delivery-aadhar-upload'],
                ].map(([field, label, inputId]) => {
                  const file = formData[field];
                  return (
                    <div key={field}>
                      <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                        {label} <span className="text-red-500">*</span>
                      </label>
                      <input
                        id={inputId}
                        type="file"
                        name={field}
                        onChange={handleChange}
                        accept=".pdf,image/*"
                        className="sr-only"
                      />
                      <label
                        htmlFor={inputId}
                        className={`flex items-center gap-3 p-3.5 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${
                          file
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : 'border-gray-300 bg-white hover:border-gray-900 hover:bg-gray-50/60'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            file ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {file ? <FiCheckCircle className="w-4 h-4" /> : <FiUpload className="w-4 h-4" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-gray-900 truncate">
                            {file ? file.name : `Upload ${label}`}
                          </p>
                          <p className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-1">
                            <FiFileText className="w-3 h-3" />
                            <span>{file ? 'Tap to replace file' : 'JPG, PNG or PDF'}</span>
                          </p>
                        </div>
                      </label>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 4. Account Password */}
            <section className="pt-5 border-t border-gray-100 space-y-3.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center">4</span>
                <h2 className="text-sm font-bold text-gray-900">Account Password</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <FiLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      value={formData.password}
                      onChange={handleChange}
                      placeholder="Minimum 6 characters"
                      required
                      className="w-full h-11 pl-10 pr-10 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-gray-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-700"
                    >
                      {showPassword ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Confirm Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <FiLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      name="confirmPassword"
                      value={formData.confirmPassword}
                      onChange={handleChange}
                      placeholder="Re-enter password"
                      required
                      className="w-full h-11 pl-10 pr-10 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-gray-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-700"
                    >
                      {showConfirmPassword ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
                    </button>
                  </div>
                  {formData.confirmPassword && (
                    <p className={`text-[11px] mt-1 font-medium ${passwordsMatch ? 'text-emerald-700' : 'text-red-600'}`}>
                      {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Approval Note */}
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              <strong>Verification notice:</strong> Your application is reviewed by our operations team. You&apos;ll receive an email confirmation once approved so you can sign in and start accepting deliveries.
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-12 rounded-xl bg-gray-900 hover:bg-gray-800 text-white font-semibold text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Submitting Application...' : 'Submit Partner Application'}
            </button>

            <p className="text-center text-xs sm:text-sm text-gray-600 pt-1">
              Already registered?{' '}
              <Link to="/delivery/login" className="text-gray-900 font-semibold hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        </motion.div>
      </div>
    </div>
  );
};

export default DeliveryRegister;
