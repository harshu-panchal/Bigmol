import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { FiMail, FiLock, FiEye, FiEyeOff, FiArrowLeft } from 'react-icons/fi';
import { motion } from 'framer-motion';
import { useVendorAuthStore } from '../store/vendorAuthStore';
import { appLogo } from '../../../data/logos';
import AbstractWaveBg from '../../../shared/components/Auth/AbstractWaveBg';
import toast from 'react-hot-toast';

const VendorLogin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, isLoading } = useVendorAuthStore();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  useEffect(() => {
    if (isAuthenticated && localStorage.getItem('vendor-token')) {
      const requestedFrom = location.state?.from?.pathname;
      const from = requestedFrom && requestedFrom !== '/vendor/login' ? requestedFrom : '/vendor/dashboard';
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, location]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleFillDemo = () => {
    setFormData({
      email: 'fashionhub@example.com',
      password: 'vendor123',
    });
    toast.success('Demo merchant credentials filled');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.email || !formData.password) {
      toast.error('Please enter email and password');
      return;
    }

    try {
      await login(formData.email.trim(), formData.password, rememberMe);
      toast.success('Welcome back');
      const from = location.state?.from?.pathname || '/vendor/dashboard';
      navigate(from, { replace: true });
    } catch (error) {
      toast.error(error.message || 'Invalid credentials or unverified account');
    }
  };

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[#FAFAF8] flex flex-col justify-center items-center p-4 sm:p-6 font-sans text-slate-800">
      <AbstractWaveBg />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-md"
      >
        {/* Brand Header */}
        <div className="text-center mb-6">
          <Link to="/home" className="inline-flex items-center gap-2 mb-3">
            {appLogo?.src ? (
              <img src={appLogo.src} alt="BigMol" className="h-9 w-auto object-contain mx-auto" />
            ) : (
              <span className="text-2xl font-black tracking-tight text-slate-900">
                Big<span className="text-emerald-600">Mol</span>
              </span>
            )}
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              Seller
            </span>
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Seller Sign In</h1>
          <p className="text-sm text-slate-500 mt-1">Sign in to manage your store and orders</p>
        </div>

        {/* Form Card */}
        <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-emerald-100/90 shadow-[0_14px_40px_-16px_rgba(16,87,62,0.16)] p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Store Email Address
              </label>
              <div className="relative">
                <FiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="seller@example.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10 transition-all"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <FiLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/10 transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                >
                  {showPassword ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none text-slate-600">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                />
                Remember me
              </label>
              <Link
                to="/vendor/forgot-password"
                className="text-emerald-600 hover:text-emerald-700 font-semibold"
              >
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm shadow-sm transition-colors duration-150 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-2"
            >
              {isLoading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          {/* Quick Demo Credentials (dev only) */}
          {import.meta.env.DEV && (
            <div className="mt-5 pt-4 border-t border-slate-100 hidden sm:flex items-center justify-between text-xs text-slate-500">
              <span>Demo: fashionhub@example.com</span>
              <button
                type="button"
                onClick={handleFillDemo}
                className="text-emerald-600 hover:text-emerald-700 font-semibold"
              >
                Auto Fill
              </button>
            </div>
          )}
        </div>

        {/* Register link & Back to store */}
        <div className="text-center mt-5 space-y-2.5">
          <div className="inline-flex flex-col items-center gap-1.5 bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-2xl px-5 py-2.5 shadow-sm">
            <p className="text-xs text-slate-700">
              Don't have a seller account?{' '}
              <Link to="/vendor/register" className="font-semibold text-emerald-700 hover:text-emerald-800">
                Register here
              </Link>
            </p>
            <Link
              to="/home"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              <FiArrowLeft className="w-3.5 h-3.5" />
              Back to store
            </Link>
          </div>
          <p className="text-xs text-slate-500">
            <Link to="/vendor/terms-conditions" className="hover:text-emerald-700 hover:underline">
              Terms &amp; Conditions
            </Link>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <Link to="/vendor/privacy-policy" className="hover:text-emerald-700 hover:underline">
              Privacy Policy
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  );
};

export default VendorLogin;
