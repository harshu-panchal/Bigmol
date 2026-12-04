import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { FiEye, FiEyeOff, FiLock, FiMail } from 'react-icons/fi';
import toast from 'react-hot-toast';
import PageTransition from '../../../shared/components/PageTransition';
import DeliveryAuthShell from '../components/DeliveryAuthShell';
import { useDeliveryAuthStore } from '../store/deliveryStore';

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
      const from =
        requestedFrom && requestedFrom !== '/delivery/login' ? requestedFrom : '/delivery/dashboard';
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
      <DeliveryAuthShell
        backTo="/home"
        backLabel="Back to Store"
        badgeLabel="Delivery Fleet"
        title="Delivery Partner Sign In"
        subtitle="Check live assignments, seller pickups, and COD settlements"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Email Address</label>
            <div className="relative">
              <FiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                autoComplete="email"
                placeholder="delivery@delivery.com"
                className="w-full h-12 pl-10 pr-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600"
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-gray-700">Password</label>
              <Link
                to="/delivery/forgot-password"
                className="text-xs font-semibold text-primary-700 hover:underline"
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
                className="w-full h-12 pl-10 pr-11 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700"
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
              className="w-4 h-4 text-primary-600 border-gray-300 rounded"
            />
            <span className="text-xs sm:text-sm text-gray-700">Keep me signed in</span>
          </label>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-12 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-semibold text-sm shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isLoading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {/* Demo Partner Account (dev only) */}
        {import.meta.env.DEV && (
          <div className="mt-5 p-3.5 rounded-2xl bg-[#F4F3F0] border border-gray-200/80 hidden sm:flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-800">Demo Partner Account</p>
              <p className="text-[11px] text-gray-500 truncate mt-0.5">
                delivery@delivery.com · delivery123
              </p>
            </div>
            <button
              type="button"
              onClick={handleFillDemo}
              className="h-9 px-3.5 rounded-xl bg-white border border-gray-300 text-xs font-semibold text-gray-800 hover:bg-gray-50 flex-shrink-0"
            >
              Fill
            </button>
          </div>
        )}

        <div className="text-center pt-5 mt-5 border-t border-gray-100">
          <p className="text-xs sm:text-sm text-gray-600">
            New delivery partner?{' '}
            <Link to="/delivery/register" className="text-primary-700 font-semibold hover:underline">
              Apply to join
            </Link>
          </p>
        </div>
      </DeliveryAuthShell>
    </PageTransition>
  );
};

export default DeliveryLogin;
