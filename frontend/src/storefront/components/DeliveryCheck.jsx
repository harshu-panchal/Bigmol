import { useEffect, useState } from 'react';
import { FiTruck } from 'react-icons/fi';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';
import { unwrap } from '../lib/catalog';

const PIN_KEY = 'bm-delivery-pin';
const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
const dateRange = (eta) => {
  if (!eta?.from) return '';
  const a = fmt(eta.from);
  const b = fmt(eta.to);
  return a === b ? a : `${a} – ${b}`;
};

/** Product page: the seller's real delivery terms, and a PIN code check. */
const DeliveryCheck = ({ productId, quantity = 1 }) => {
  const [pin, setPin] = useState(() => {
    try {
      return localStorage.getItem(PIN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (pincode) => {
    setBusy(true);
    setError('');
    try {
      const res = await api.get('/shipping/check', { params: { productId, pincode: pincode || undefined, quantity } });
      setResult(unwrap(res));
      if (pincode) {
        try {
          localStorage.setItem(PIN_KEY, pincode);
        } catch {
          // storage unavailable
        }
      }
    } catch (e) {
      setError(e?.response?.data?.message || 'Could not check delivery right now.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (productId) check(/^[1-9]\d{5}$/.test(pin) ? pin : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, quantity]);

  const r = result;
  const checked = Boolean(r?.pincode);

  let headline = '';
  let detail = '';
  if (r) {
    if (!r.deliverable) {
      headline = checked ? `Not deliverable to ${r.pincode}` : 'Delivery not available';
      detail = r.reason;
    } else {
      const price = r.amount > 0 ? `${formatPrice(r.amount)} delivery` : 'Free delivery';
      headline = checked ? `${price} · arrives ${dateRange(r.eta)}` : `${price}${r.amount > 0 ? ' (from)' : ''} · usually arrives ${dateRange(r.eta)}`;
      const bits = [];
      if (r.freeReason && r.amount === 0) bits.push(r.freeReason);
      else if (r.freeThreshold > 0) bits.push(`Free delivery on orders from this seller over ${formatPrice(r.freeThreshold)}`);
      if (r.methods?.includes('same_day')) bits.push('Same-day delivery available');
      else if (r.methods?.includes('express')) bits.push('Faster delivery available at checkout');
      if (checked) bits.push(r.codAllowed ? `Cash on delivery available${r.codCharge ? ` (+${formatPrice(r.codCharge)})` : ''}` : 'No cash on delivery here');
      detail = bits.join(' · ');
    }
  }

  return (
    <li className="py-4 text-sm min-w-0">
      <div className="flex gap-3 min-w-0">
        <FiTruck className="text-lg text-gray-500 flex-shrink-0 mt-0.5" aria-hidden />
        <div className="flex-1 min-w-0">
          {r ? (
            <>
              <p className={r.deliverable ? 'text-gray-900 font-medium break-words' : 'text-discount-600 font-medium break-words'}>{headline}</p>
              {detail && <p className="text-gray-500 mt-0.5 break-words">{detail}</p>}
            </>
          ) : (
            <p className="text-gray-500">{busy ? 'Checking delivery…' : 'Delivery details unavailable.'}</p>
          )}
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!/^[1-9]\d{5}$/.test(pin)) {
                setError('Enter a valid 6-digit PIN code.');
                return;
              }
              check(pin);
            }}
          >
            <input
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              aria-label="Delivery PIN code"
              placeholder="Enter PIN code"
              className="w-36 sm:w-40 h-9 rounded-full border border-gray-300 px-3.5 text-sm focus:outline-none focus:border-gray-900"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-full border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:border-gray-900 disabled:opacity-60"
            >
              {busy ? 'Checking…' : 'Check'}
            </button>
          </form>
          {error && <p className="mt-1.5 text-[13px] text-discount-600">{error}</p>}
        </div>
      </div>
    </li>
  );
};

export default DeliveryCheck;
