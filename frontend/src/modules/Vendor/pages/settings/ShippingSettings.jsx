import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FiEye, FiTruck } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { useVendorAuthStore } from '../../store/vendorAuthStore';
import { getVendorProfile } from '../../services/vendorService';

const inputCls = 'w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500';

const toForm = (v) => ({
  chargeForDelivery: v.shippingEnabled !== false,
  deliveryMode: v.deliveryMode === 'manual' ? 'manual' : 'shiprocket',
  defaultShippingRate: v.defaultShippingRate ?? '',
  freeShippingThreshold: v.freeShippingThreshold ?? '',
  handlingTime: v.handlingTime ?? 1,
});

// '' = use the marketplace default (Admin → Settings → Shipping).
const money = (v) => (v === '' || v === null ? null : Math.max(0, Number(v) || 0));

const ShippingSettings = () => {
  const { vendor: authVendor, updateProfile } = useVendorAuthStore();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  // The login record has no shipping fields, so always load the full profile:
  // saving defaults over real settings was a bug.
  useEffect(() => {
    if (!authVendor) return;
    getVendorProfile()
      .then((res) => setForm(toForm(res?.data ?? res)))
      .catch(() => toast.error('Could not load your shipping settings'));
  }, [authVendor]);

  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const handling = Number.parseInt(form.handlingTime, 10);
    if (!Number.isFinite(handling) || handling < 0 || handling > 30) {
      return toast.error('Handling time must be between 0 and 30 days');
    }
    setSaving(true);
    try {
      const result = await updateProfile({
        shippingEnabled: form.chargeForDelivery,
        deliveryMode: form.deliveryMode,
        defaultShippingRate: money(form.defaultShippingRate),
        freeShippingThreshold: money(form.freeShippingThreshold),
        handlingTime: handling,
      });
      if (result?.vendor) setForm(toForm(result.vendor));
      toast.success('Shipping settings saved');
    } catch {
      // api.js shows the error
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return <div className="text-center py-12 text-gray-600">Loading shipping settings…</div>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
      <div className="lg:hidden">
        <h1 className="text-2xl font-bold text-gray-800 mb-1">Shipping Settings</h1>
        <p className="text-sm text-gray-600">What customers pay for delivery and when it arrives.</p>
      </div>

      <p className="flex gap-2 p-4 rounded-lg bg-purple-50 border border-purple-100 text-sm text-purple-900">
        <FiEye className="mt-0.5 shrink-0" />
        Customers see the results in their cart and at checkout: the delivery charge, &ldquo;free delivery over ₹X&rdquo;, and the estimated delivery date.
      </p>

      <section className="border border-gray-200 rounded-xl p-4 sm:p-6 space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-gray-800"><FiTruck className="text-purple-600" /> Default delivery partner</h2>
        <p className="text-xs text-gray-500">Choose your default method when dispatching orders. You can still switch between Shiprocket and Manual per order.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            {
              value: 'shiprocket',
              title: 'Shiprocket (Courier Partner)',
              desc: 'Book couriers, generate AWB & labels, and sync live courier tracking automatically.',
            },
            {
              value: 'manual',
              title: 'Manual Delivery (Own Delivery Boy)',
              desc: 'Use your own delivery boys created in Delivery Boys and verify handover with the customer 6-digit OTP.',
            },
          ].map((opt) => (
            <label
              key={opt.value}
              className={`flex items-start gap-3 p-4 border rounded-lg cursor-pointer transition-colors ${
                form.deliveryMode === opt.value ? 'border-purple-500 bg-purple-50/50' : 'border-gray-200 hover:bg-gray-50'
              }`}
            >
              <input
                type="radio"
                name="deliveryMode"
                value={opt.value}
                checked={form.deliveryMode === opt.value}
                onChange={() => set('deliveryMode', opt.value)}
                className="mt-1 text-purple-600 focus:ring-purple-500"
              />
              <span>
                <span className="block text-sm font-semibold text-gray-800">{opt.title}</span>
                <span className="block text-xs text-gray-500 mt-1">{opt.desc}</span>
              </span>
            </label>
          ))}
        </div>
        {form.deliveryMode === 'manual' && (
          <p className="text-xs text-purple-800 bg-purple-50 border border-purple-100 rounded-lg px-3 py-2">
            Make sure you have added at least one active rider on the{' '}
            <Link to="/vendor/delivery-boys" className="font-semibold underline">Delivery Boys</Link> page (or create one directly when dispatching an order).
          </p>
        )}
      </section>

      <section className="border border-gray-200 rounded-xl p-4 sm:p-6 space-y-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-gray-800"><FiTruck className="text-purple-600" /> Delivery charges</h2>

        <label className="flex items-start gap-3 p-4 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50">
          <input type="checkbox" checked={form.chargeForDelivery} onChange={(e) => set('chargeForDelivery', e.target.checked)} className="mt-0.5 w-4 h-4 text-purple-600 rounded focus:ring-purple-500" />
          <span>
            <span className="block text-sm font-semibold text-gray-700">Charge customers for delivery</span>
            <span className="block text-xs text-gray-500 mt-1">
              {form.chargeForDelivery
                ? 'Customers pay the delivery charge below (or your zone rates).'
                : 'All your orders show “Free delivery from this seller”. You pay the shipping cost yourself.'}
            </span>
          </span>
        </label>

        {form.chargeForDelivery && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Delivery charge per parcel (₹)</label>
              <input type="number" min="0" step="1" value={form.defaultShippingRate} placeholder="Marketplace default" onChange={(e) => set('defaultShippingRate', e.target.value)} className={inputCls} />
              <p className="text-xs text-gray-500 mt-1">Used where you have no zone rate. Express costs double. Blank = marketplace default.</p>
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Free delivery on orders over (₹)</label>
              <input type="number" min="0" step="1" value={form.freeShippingThreshold} placeholder="Marketplace default" onChange={(e) => set('freeShippingThreshold', e.target.value)} className={inputCls} />
              <p className="text-xs text-gray-500 mt-1">Customers see &ldquo;Add ₹X more for free delivery&rdquo;. 0 = never free. Blank = marketplace default.</p>
            </div>
          </div>
        )}
      </section>

      <section className="border border-gray-200 rounded-xl p-4 sm:p-6 space-y-4">
        <h2 className="text-lg font-bold text-gray-800">Delivery time</h2>
        <div className="max-w-xs">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Handling time (days)</label>
          <input type="number" min="0" max="30" step="1" value={form.handlingTime} onChange={(e) => set('handlingTime', e.target.value)} className={inputCls} />
          <p className="text-xs text-gray-500 mt-1">Days you need to pack an order before the courier picks it up. Added to the courier time in the delivery date customers see. 0 = same day.</p>
        </div>
      </section>

      <p className="text-sm text-gray-600">
        Zone rates, express and same-day delivery, cash on delivery rules and holidays are on the{' '}
        <Link to="/vendor/shipping-management" className="font-semibold text-purple-700 underline">Delivery Charges</Link> page.
      </p>

      <div className="flex justify-end">
        <button type="submit" disabled={saving} className="px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 font-semibold text-sm disabled:opacity-60 w-full sm:w-auto">
          {saving ? 'Saving…' : 'Save shipping settings'}
        </button>
      </div>
    </form>
  );
};

export default ShippingSettings;
