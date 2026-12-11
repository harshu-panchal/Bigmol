import { useState } from 'react';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import { useVendorAuthStore } from '../../store/vendorAuthStore';

/**
 * "Your password" box for confirming a sensitive change (bank account, tax details).
 * Admin, seller, customer and delivery logins share one site, so the browser keeps all their saved
 * passwords together. The hidden username tells it which account this is, so it fills the
 * seller's password and not, say, the admin's. The eye shows what is actually in the box.
 */
const ReauthPassword = ({ value, onChange, label = 'Your password', hint = 'The password you use to log in to the seller panel.', inputClassName = '' }) => {
  const email = useVendorAuthStore((s) => s.vendor?.email) || '';
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-700 mb-2">{label}</label>
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          autoComplete="current-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full pl-4 pr-10 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 ${inputClassName}`}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute inset-y-0 right-0 px-3 text-gray-500 hover:text-gray-800"
          aria-label={show ? 'Hide password' : 'Show password'}
        >
          {show ? <FiEyeOff /> : <FiEye />}
        </button>
      </div>
      {hint && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
    </div>
  );
};

export default ReauthPassword;
