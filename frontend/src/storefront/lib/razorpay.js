import api from '../../shared/utils/api';
import { useStoreSettings } from './storeSettings';

let razorpayScriptPromise = null;

const loadRazorpayScript = () => {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve();
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      if (window.Razorpay) return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayScriptPromise = null;
          reject(new Error('Payment window could not load. Check your connection.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Payment window could not load. Check your connection.'));
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
};

const resolveRazorpayKey = async (order) => {
  const fromEnv = import.meta.env.VITE_RAZORPAY_KEY_ID;
  if (fromEnv) return fromEnv;
  if (order?.razorpayKeyId) return order.razorpayKeyId;
  const cached = useStoreSettings.getState()?.settings?.razorpayKeyId;
  if (cached) return cached;
  await useStoreSettings.getState().load(true);
  return useStoreSettings.getState()?.settings?.razorpayKeyId || '';
};

/**
 * Opens Razorpay for an order that already has a razorpayOrderId and verifies the result.
 * Resolves 'paid' or 'dismissed'; rejects with the server's message if verification fails.
 */
export const payForOrder = async ({ order, user, description = 'Order payment' }) => {
  if (!order?.razorpayOrderId) {
    throw new Error('Payment could not start. Please try again.');
  }

  const [key] = await Promise.all([resolveRazorpayKey(order), loadRazorpayScript()]);
  if (!window.Razorpay) {
    throw new Error('Payment window could not load. Check your connection.');
  }
  if (!key) {
    throw new Error('Payment gateway key is not configured.');
  }

  return new Promise((resolve, reject) => {
    const orderId = order.orderId || order.id;
    const rzp = new window.Razorpay({
      key,
      amount: Math.round((order.downPaymentAmount || order.total) * 100),
      currency: 'INR',
      name: 'BigMol',
      description,
      order_id: order.razorpayOrderId,
      prefill: { name: user?.name, email: user?.email, contact: user?.phone?.replace(/\D/g, '').slice(-10) },
      theme: { color: '#3049C2' },
      handler: async (res) => {
        try {
          await api.post('/user/payments/verify', {
            razorpay_order_id: res.razorpay_order_id,
            razorpay_payment_id: res.razorpay_payment_id,
            razorpay_signature: res.razorpay_signature,
            orderId,
          });
          resolve('paid');
        } catch (err) {
          reject(new Error(err?.response?.data?.message || err?.message || 'We couldn’t verify the payment'));
        }
      },
      modal: { ondismiss: () => resolve('dismissed') },
    });
    rzp.open();
  });
};
