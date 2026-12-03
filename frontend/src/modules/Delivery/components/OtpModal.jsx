import { useState, useEffect, useRef } from 'react';
import { toast } from 'react-hot-toast';
import { FiCheckCircle, FiKey, FiPackage, FiRefreshCw } from 'react-icons/fi';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import BottomSheet from './BottomSheet';

const MODE_COPY = {
  seller_pickup: {
    title: 'Verify Seller Pickup',
    subtitle: 'Enter the 6-digit pickup code from the seller to collect this order.',
    submitLabel: 'Verify & Collect Parcel',
    resendLabel: 'Resend pickup code to seller',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    buttonClass: 'bg-orange-600 hover:bg-orange-700 text-white',
    icon: FiPackage,
  },
  pickup: {
    title: 'Verify Return Pickup',
    subtitle: 'Enter the 6-digit return pickup OTP provided by the customer.',
    submitLabel: 'Complete Return Pickup',
    resendLabel: 'Resend OTP to customer',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    buttonClass: 'bg-gray-900 hover:bg-gray-800 text-white',
    icon: FiKey,
  },
  delivery: {
    title: 'Verify Customer Delivery',
    subtitle: 'Confirm payment receipt (if COD), then enter the customer delivery OTP.',
    submitLabel: 'Complete Delivery',
    resendLabel: 'Resend OTP to customer',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    icon: FiCheckCircle,
  },
};

const OtpModal = ({ orderId, isOpen, onClose, onSuccess, mode = 'delivery' }) => {
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const inputRefs = useRef([]);

  const completeOrder = useDeliveryAuthStore((state) => state.completeOrder);
  const resendDeliveryOtp = useDeliveryAuthStore((state) => state.resendDeliveryOtp);
  const verifySellerPickup = useDeliveryAuthStore((state) => state.verifySellerPickup);
  const resendSellerPickupOtp = useDeliveryAuthStore((state) => state.resendSellerPickupOtp);
  const completePickup = useDeliveryAuthStore((state) => state.completePickup);
  const sendPickupOtp = useDeliveryAuthStore((state) => state.sendPickupOtp);

  const meta = MODE_COPY[mode] || MODE_COPY.delivery;
  const ModeIcon = meta.icon;

  useEffect(() => {
    if (isOpen) {
      setOtp(['', '', '', '', '', '']);
      setTimeout(() => inputRefs.current[0]?.focus(), 60);
    }
  }, [isOpen, orderId, mode]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleChange = (index, value) => {
    const clean = value.replace(/\D/g, '');
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split('');
      const next = [...otp];
      chars.forEach((ch, offset) => {
        if (index + offset < 6) next[index + offset] = ch;
      });
      setOtp(next);
      inputRefs.current[Math.min(5, index + chars.length)]?.focus();
      return;
    }

    const next = [...otp];
    next[index] = clean;
    setOtp(next);
    if (clean && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = Array(6).fill('');
    pasted.split('').forEach((digit, idx) => {
      next[idx] = digit;
    });
    setOtp(next);
    inputRefs.current[Math.min(5, pasted.length - 1)]?.focus();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const otpString = otp.join('');
    if (otpString.length !== 6) {
      toast.error('Please enter all 6 digits');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'pickup') {
        await completePickup(orderId, otpString);
        toast.success('Return pickup completed successfully!');
      } else if (mode === 'seller_pickup') {
        await verifySellerPickup(orderId, otpString);
        toast.success('Seller pickup verified! Order is now out for delivery.');
      } else {
        await completeOrder(orderId, otpString);
        toast.success('Order delivered successfully!');
      }
      onSuccess?.();
      onClose?.();
    } catch (error) {
      if (!error?.response) {
        toast.error(error?.message || 'Invalid OTP. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    try {
      if (mode === 'pickup') {
        await sendPickupOtp(orderId);
        toast.success('OTP resent to customer!');
      } else if (mode === 'seller_pickup') {
        await resendSellerPickupOtp(orderId);
        toast.success('New pickup code sent to seller!');
      } else {
        await resendDeliveryOtp(orderId);
        toast.success('OTP resent to customer!');
      }
      setResendCooldown(60);
    } catch (error) {
      if (!error?.response) {
        toast.error(error?.message || 'Failed to resend OTP');
      }
    }
  };

  const isComplete = otp.every((d) => /^\d$/.test(d));

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={meta.title}
      subtitle={meta.subtitle}
      maxWidthClass="sm:max-w-sm"
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${meta.badgeClass}`}>
            <ModeIcon className="w-3.5 h-3.5" />
            <span>{mode === 'seller_pickup' ? 'Seller Code' : mode === 'pickup' ? 'Return Code' : 'Customer Code'}</span>
          </span>
          {orderId && (
            <span className="text-xs font-mono font-semibold text-gray-500 truncate max-w-[170px]">
              #{orderId}
            </span>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-6 gap-2">
            {otp.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                id={`otp-${idx}`}
                type="text"
                inputMode="numeric"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                aria-label={`OTP digit ${idx + 1}`}
                value={digit}
                onChange={(e) => handleChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                onPaste={handlePaste}
                className="w-full h-12 sm:h-14 text-center text-xl font-bold bg-[#FAFAF8] border border-gray-300 rounded-xl focus:bg-white focus:border-primary-600 focus:outline-none transition-colors tabular-nums"
                maxLength={6}
                required
              />
            ))}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !isComplete}
            className={`w-full h-12 rounded-xl font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${meta.buttonClass}`}
          >
            {isSubmitting ? 'Verifying...' : meta.submitLabel}
          </button>
        </form>

        <div className="flex items-center justify-between pt-1 text-xs">
          <button
            type="button"
            onClick={handleResend}
            disabled={resendCooldown > 0}
            className={`inline-flex items-center gap-1.5 font-semibold ${
              resendCooldown > 0 ? 'text-gray-400 cursor-not-allowed' : 'text-primary-600 hover:underline'
            }`}
          >
            <FiRefreshCw className="w-3.5 h-3.5" />
            <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : meta.resendLabel}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="font-semibold text-gray-500 hover:text-gray-800 px-2 py-1"
          >
            Cancel
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};

export default OtpModal;
