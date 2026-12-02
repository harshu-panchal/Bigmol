import React, { useState, useEffect } from 'react';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import { toast } from 'react-hot-toast';

const OtpModal = ({ orderId, isOpen, onClose, onSuccess, mode = 'delivery' }) => {
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const completeOrder = useDeliveryAuthStore((state) => state.completeOrder);
  const resendDeliveryOtp = useDeliveryAuthStore((state) => state.resendDeliveryOtp);
  const verifySellerPickup = useDeliveryAuthStore((state) => state.verifySellerPickup);
  const resendSellerPickupOtp = useDeliveryAuthStore((state) => state.resendSellerPickupOtp);
  const completePickup = useDeliveryAuthStore((state) => state.completePickup);
  const sendPickupOtp = useDeliveryAuthStore((state) => state.sendPickupOtp);

  useEffect(() => {
    if (isOpen) {
      setOtp(['', '', '', '', '', '']);
    }
  }, [isOpen, orderId, mode]);

  useEffect(() => {
    let timer;
    if (resendCooldown > 0) {
      timer = setInterval(() => setResendCooldown((c) => c - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [resendCooldown]);

  if (!isOpen) return null;

  const handleChange = (index, value) => {
    if (!/^\d*$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);

    // Auto focus next
    if (value && index < 5) {
      document.getElementById(`otp-${index + 1}`).focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      document.getElementById(`otp-${index - 1}`)?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      setOtp(pasted.split(''));
      document.getElementById('otp-5')?.focus();
    }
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
      onClose();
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-7 animate-in fade-in zoom-in duration-200 border border-gray-200">
        <h3 className="text-xl font-bold text-gray-900 mb-2 text-center">
          {mode === 'seller_pickup' ? 'Verify Seller Pickup' : mode === 'pickup' ? 'Verify Return Pickup' : 'Verify Delivery'}
        </h3>
        <p className="text-gray-500 text-sm text-center mb-6">
          {mode === 'seller_pickup'
            ? 'Enter the 6-digit pickup code shown by the seller to collect this parcel.'
            : `Enter the 6-digit code provided by the customer to complete ${mode === 'pickup' ? 'pickup' : 'delivery'}.`}
        </p>
        
        <form onSubmit={handleSubmit}>
          <div className="flex justify-between gap-2 mb-6">
            {otp.map((digit, idx) => (
              <input
                key={idx}
                id={`otp-${idx}`}
                type="text"
                inputMode="numeric"
                value={digit}
                onChange={(e) => handleChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                onPaste={idx === 0 ? handlePaste : undefined}
                className="w-11 h-13 sm:w-12 sm:h-14 text-center text-2xl font-bold border-2 border-gray-200 rounded-xl focus:border-primary-600 focus:ring-0 focus:outline-none transition-colors"
                maxLength={1}
                required
              />
            ))}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className={`w-full py-3.5 rounded-xl font-bold text-white transition-colors ${
              isSubmitting ? 'bg-gray-400' : 'bg-primary-600 hover:bg-primary-700'
            }`}
          >
            {isSubmitting
              ? 'Verifying...'
              : mode === 'seller_pickup'
                ? 'Verify & Pick Up'
                : mode === 'pickup'
                  ? 'Complete Pickup'
                  : 'Complete Delivery'}
          </button>
        </form>

        <div className="mt-5 text-center">
          <button
            onClick={handleResend}
            disabled={resendCooldown > 0}
            className={`text-sm font-medium ${
              resendCooldown > 0 ? 'text-gray-400' : 'text-primary-600 hover:text-primary-700'
            }`}
          >
            {resendCooldown > 0
              ? `Resend OTP in ${resendCooldown}s`
              : mode === 'seller_pickup'
                ? 'Resend pickup code to seller'
                : 'Resend OTP to customer'}
          </button>
        </div>

        <button
          onClick={onClose}
          className="mt-4 w-full py-2 text-gray-500 text-sm font-medium hover:text-gray-700"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

export default OtpModal;
