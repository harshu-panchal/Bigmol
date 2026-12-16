import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiCheck, FiMail, FiRefreshCw } from 'react-icons/fi';
import toast from 'react-hot-toast';
import PageTransition from '../../../shared/components/PageTransition';
import DeliveryAuthShell from '../components/DeliveryAuthShell';
import { useDeliveryAuthStore } from '../store/deliveryStore';

const OTP_LENGTH = 6;

const DeliveryForgotPassword = () => {
  const navigate = useNavigate();
  const { forgotPassword, resetPassword, isLoading } = useDeliveryAuthStore();
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('request');
  const [codes, setCodes] = useState(Array(OTP_LENGTH).fill(''));
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const inputRefs = useRef([]);

  useEffect(() => {
    if (step === 'verify' && inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }
  }, [step]);

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    if (!email.trim()) {
      toast.error('Please enter your email.');
      return;
    }

    try {
      await forgotPassword(email.trim().toLowerCase());
      toast.success('If the account exists, a code was sent by SMS.');
      setCodes(Array(OTP_LENGTH).fill(''));
      setStep('verify');
    } catch {
      // Global API interceptor shows toast
    }
  };

  const handleCodeChange = (index, value) => {
    if (value.length > 1 || (value && !/^\d$/.test(value))) return;
    const next = [...codes];
    next[index] = value;
    setCodes(next);
    if (value && index < OTP_LENGTH - 1) inputRefs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !codes[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').trim();
    if (!/^\d{6}$/.test(pasted)) return;
    setCodes(pasted.split(''));
    inputRefs.current[OTP_LENGTH - 1]?.focus();
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    const otp = codes.join('');
    if (otp.length !== OTP_LENGTH) {
      toast.error('Please enter the full OTP.');
      return;
    }

    if (password.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }

    try {
      await resetPassword(email.trim().toLowerCase(), otp, password, confirmPassword);
      toast.success('Password reset. Please log in.');
      navigate('/delivery/login', { replace: true });
    } catch {
      // Global API interceptor shows toast
    }
  };

  return (
    <PageTransition>
      <DeliveryAuthShell
        badgeLabel="Account Recovery"
        title="Forgot Password"
        subtitle={
          step === 'request'
            ? 'Enter your email and we\'ll send a 6-digit OTP by SMS to your registered mobile number.'
            : `Enter the OTP sent by SMS to the mobile number registered for ${email}`
        }
      >
        {step === 'request' ? (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Email Address</label>
              <div className="relative">
                <FiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="delivery@delivery.com"
                  className="w-full h-12 pl-10 pr-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-primary-600"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-12 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-semibold text-sm shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Sending OTP...' : 'Send Reset OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-5">
            <div className="grid grid-cols-6 gap-2">
              {codes.map((code, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  aria-label={`Digit ${index + 1}`}
                  value={code}
                  onChange={(e) => handleCodeChange(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  onPaste={index === 0 ? handlePaste : undefined}
                  className="w-full h-12 sm:h-14 text-center text-lg font-bold bg-[#FAFAF8] border border-gray-300 rounded-xl focus:bg-white focus:outline-none focus:border-primary-600 text-gray-900 tabular-nums"
                />
              ))}
            </div>

            {[
              ['New password', password, setPassword],
              ['Confirm new password', confirmPassword, setConfirmPassword],
            ].map(([label, value, setValue]) => (
              <input
                key={label}
                type="password"
                autoComplete="new-password"
                aria-label={label}
                placeholder={label}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="w-full h-12 px-3.5 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 focus:outline-none focus:border-primary-600"
                required
              />
            ))}

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={handleRequestOtp}
                disabled={isLoading}
                className="text-primary-700 hover:underline font-semibold disabled:text-gray-400 inline-flex items-center gap-1.5"
              >
                <FiRefreshCw className="w-3.5 h-3.5" />
                <span>Resend OTP</span>
              </button>
              <button
                type="button"
                onClick={() => setStep('request')}
                className="text-gray-500 hover:text-gray-900 font-medium"
              >
                Change Email
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading || codes.some((c) => !c)}
              className="w-full h-12 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-semibold text-sm shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              {isLoading ? (
                'Saving...'
              ) : (
                <>
                  <FiCheck />
                  <span>Save Password</span>
                </>
              )}
            </button>
          </form>
        )}
      </DeliveryAuthShell>
    </PageTransition>
  );
};

export default DeliveryForgotPassword;
