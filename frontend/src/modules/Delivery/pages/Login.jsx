import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { FiArrowLeft, FiEye, FiEyeOff, FiLock, FiMail, FiTruck } from 'react-icons/fi';
import { motion } from 'framer-motion';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import { appLogo } from '../../../data/logos';
import toast from 'react-hot-toast';
import PageTransition from '../../../shared/components/PageTransition';

const DeliveryLogin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, isLoading } = useDeliveryAuthStore();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  useEffect(() => {
    const hasDeliveryToken = Boolean(localStorage.getItem('delivery-token'));
    if (isAuthenticated && hasDeliveryToken) {
      const requestedFrom = location.state?.from?.pathname;
      const from = requestedFrom && requestedFrom !== '/delivery/login' ? requestedFrom : '/delivery/dashboard';
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, location]);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleFillDemo = () => {
    setFormData({
      email: 'delivery@delivery.com',
      password: 'delivery123',
    });
    toast.success('Demo partner credentials filled');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.email || !formData.password) {
      toast.error('Please fill in all fields');
      return;
    }

    try {
      await login(formData.email.trim(), formData.password, rememberMe);
      toast.success('Login successful!');
    } catch (error) {
      if (!error?.response) {
        toast.error(error.message || 'Invalid credentials');
      }
    }
  };

  return (
    <PageTransition>
      <div className="min-h-screen bg-[#F7F6F3] flex flex-col justify-between px-4 py-6 sm:py-10">
        <div className="max-w-md w-full mx-auto flex items-center justify-between">
          <Link
            to="/home"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-gray-900 transition-colors"
          >
            <FiArrowLeft className="w-4 h-4" />
            <span>Back to Store</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-gray-200 text-[11px] font-semibold text-gray-700">
            <FiTruck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Delivery Fleet</span>
          </span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md mx-auto my-6"
        >
          {/* Brand Title */}
          <div className="text-center mb-6">
            <Link to="/home" className="inline-flex items-center justify-center gap-2 mb-3">
              {appLogo?.src ? (
                <img src={appLogo.src} alt={appLogo.alt || 'BigMol'} className="h-8 w-auto object-contain" />
              ) : (
                <span className="text-2xl font-bold tracking-tight text-gray-900">BigMol</span>
              )}
            </Link>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Delivery Partner Sign In</h1>
            <p className="text-sm text-gray-500 mt-1">Sign in to check assignments, pickups &amp; earnings</p>
          </div>

          {/* Card */}
          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-sm p-5 sm:p-7">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <FiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    autoComplete="email"
                    placeholder="delivery@delivery.com"
                    className="w-full h-11 pl-10 pr-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-gray-900 transition-colors"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-gray-700">
                    Password
                  </label>
                  <Link
                    to="/delivery/forgot-password"
                    className="text-xs font-semibold text-gray-700 hover:text-gray-900 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <FiLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className="w-full h-11 pl-10 pr-10 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-gray-900 transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-700"
                  >
                    {showPassword ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 text-gray-900 border-gray-300 rounded focus:ring-gray-900"
                />
                <span className="text-xs sm:text-sm text-gray-700">Keep me signed in</span>
              </label>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-11 rounded-xl bg-gray-900 hover:bg-gray-800 text-white font-semibold text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isLoading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            {/* Demo Credentials */}
            <div className="mt-5 p-3.5 rounded-xl bg-[#F7F6F3] border border-gray-200/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-800">Demo Partner Account</p>
                <p className="text-[11px] text-gray-500 truncate mt-0.5">delivery@delivery.com · delivery123</p>
              </div>
              <button
                type="button"
                onClick={handleFillDemo}
                className="h-8 px-3 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-800 hover:bg-gray-50 flex-shrink-0"
              >
                Fill
              </button>
            </div>

            <div className="text-center pt-5 mt-5 border-t border-gray-100">
              <p className="text-xs sm:text-sm text-gray-600">
                New delivery partner?{' '}
                <Link to="/delivery/register" className="text-gray-900 font-semibold hover:underline">
                  Apply to join
                </Link>
              </p>
            </div>
          </div>
        </motion.div>

        <p className="text-center text-[11px] text-gray-400">
          BigMol Delivery Partner Portal
        </p>
      </div>
    </PageTransition>
  );
};

export default DeliveryLogin;
