import { useEffect, useState } from 'react';
import { FiTruck } from 'react-icons/fi';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';
import { unwrap } from '../lib/catalog';

const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
const dateRange = (eta) => {
  if (!eta?.from) return '';
  const a = fmt(eta.from);
  const b = fmt(eta.to);
  return a === b ? a : `${a} – ${b}`;
};

/** Product page: the seller's real delivery terms. */
const DeliveryCheck = ({ productId, quantity = 1 }) => {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!productId) return;
    setBusy(true);
    api
      .get('/shipping/check', { params: { productId, quantity } })
      .then((res) => setResult(unwrap(res)))
      .catch(() => setResult(null))
      .finally(() => setBusy(false));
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
        </div>
      </div>
    </li>
  );
};

export default DeliveryCheck;
