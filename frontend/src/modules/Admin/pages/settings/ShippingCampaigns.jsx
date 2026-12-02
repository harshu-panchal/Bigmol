import { useEffect, useState } from 'react';
import { FiPlus, FiTrash2, FiArrowRight, FiTruck, FiChevronDown, FiChevronUp } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useCategoryStore } from '../../../../shared/store/categoryStore';
import * as adminService from '../../services/adminService';

const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';
const toLocal = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');
const statusOf = (c) => {
  const now = Date.now();
  if (c.isActive === false) return ['Off', 'bg-gray-100 text-gray-600'];
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return ['Scheduled', 'bg-blue-50 text-blue-700'];
  if (c.endsAt && new Date(c.endsAt).getTime() < now) return ['Ended', 'bg-gray-100 text-gray-600'];
  return ['Running', 'bg-green-50 text-green-700'];
};

const Picker = ({ label, options, selected, onChange }) => (
  <div>
    <p className="text-xs font-semibold text-gray-700 mb-1">{label} <span className="font-normal text-gray-500">(none ticked = all)</span></p>
    <div className="max-h-36 overflow-y-auto border border-gray-200 rounded-lg p-2 grid sm:grid-cols-2 gap-1">
      {options.length === 0 && <span className="text-xs text-gray-500">Loading…</span>}
      {options.map((o) => (
        <label key={o.id} className="flex items-center gap-2 text-xs text-gray-700">
          <input
            type="checkbox"
            checked={selected.includes(o.id)}
            onChange={(e) => onChange(e.target.checked ? [...selected, o.id] : selected.filter((x) => x !== o.id))}
          />
          {o.name}
        </label>
      ))}
    </div>
  </div>
);

/** Admin → Settings → Free delivery campaigns. Saved with the rest of the tab. */
const ShippingCampaigns = ({ value = [], onChange }) => {
  const { categories, initialize } = useCategoryStore();
  const [vendors, setVendors] = useState([]);
  const [showInline, setShowInline] = useState(false);

  useEffect(() => {
    initialize();
    adminService
      .getAllVendors({ status: 'approved', limit: 200 })
      .then((res) => setVendors(((res?.data ?? res)?.vendors || []).map((v) => ({ id: String(v.id || v._id), name: v.storeName || v.name }))))
      .catch(() => setVendors([]));
  }, [initialize]);

  const cats = (categories || []).map((c) => ({ id: String(c.id || c._id), name: c.parentId ? `  ${c.name}` : c.name }));
  const update = (i, patch) => onChange(value.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));

  const activeCount = value.filter((c) => c.isActive !== false).length;

  return (
    <div className="space-y-4">
      {/* Centralized Promotions Notice */}
      <div className="bg-gradient-to-r from-amber-50 to-primary-50 border border-amber-200 rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center text-lg flex-shrink-0 mt-0.5">
              <FiTruck />
            </div>
            <div>
              <h4 className="text-sm font-bold text-gray-900">
                Free Delivery Campaigns are now managed in Promotions
              </h4>
              <p className="text-xs text-gray-600 mt-0.5 max-w-xl">
                All marketing and discount campaigns (sales, festivals, and free delivery offers) are centralized under the{' '}
                <Link to="/admin/promotions/delivery" className="text-primary-700 font-semibold underline hover:text-primary-800">
                  Promotions → Free Delivery
                </Link>{' '}
                menu with full scheduling and seller enrollment.
              </p>
            </div>
          </div>
          <Link
            to="/admin/promotions/delivery"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-all whitespace-nowrap"
          >
            Open in Promotions <FiArrowRight />
          </Link>
        </div>

        <div className="pt-2 border-t border-amber-200/60 flex items-center justify-between text-xs">
          <span className="text-gray-700 font-medium">
            {value.length === 0
              ? 'No campaigns configured yet.'
              : `${value.length} campaign${value.length > 1 ? 's' : ''} configured (${activeCount} active)`}
          </span>
          <button
            type="button"
            onClick={() => setShowInline(!showInline)}
            className="inline-flex items-center gap-1 text-primary-700 hover:text-primary-800 font-semibold cursor-pointer"
          >
            {showInline ? 'Hide quick editor' : 'Quick inline editor'} {showInline ? <FiChevronUp /> : <FiChevronDown />}
          </button>
        </div>
      </div>

      {/* Inline Editor (Collapsed by default) */}
      {showInline && (
        <div className="bg-gray-50/70 border border-gray-200 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-gray-200 pb-2">
            <h5 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Quick Campaign List</h5>
            <span className="text-xs text-gray-500">Saves when you click Save Settings below</span>
          </div>

          {value.length === 0 && (
            <p className="text-sm text-gray-500 py-2">No campaigns yet. Click Add campaign below to create one.</p>
          )}

          {value.map((c, i) => {
            const [status, tone] = statusOf(c);
            return (
              <div key={c.id || i} className="bg-white border border-gray-200 rounded-lg p-3 space-y-3 shadow-sm">
                <div className="flex items-center gap-2">
                  <input
                    className={inputCls}
                    placeholder="Campaign name, e.g. Diwali free delivery"
                    value={c.name || ''}
                    onChange={(e) => update(i, { name: e.target.value })}
                  />
                  <span className={`px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap ${tone}`}>{status}</span>
                  <button
                    type="button"
                    onClick={() => onChange(value.filter((_, idx) => idx !== i))}
                    className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                    aria-label="Remove campaign"
                  >
                    <FiTrash2 />
                  </button>
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <p className="text-xs font-semibold text-gray-700 mb-1">Starts</p>
                    <input
                      className={inputCls}
                      type="datetime-local"
                      value={toLocal(c.startsAt)}
                      onChange={(e) => update(i, { startsAt: e.target.value ? new Date(e.target.value).toISOString() : null })}
                    />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-700 mb-1">Ends</p>
                    <input
                      className={inputCls}
                      type="datetime-local"
                      value={toLocal(c.endsAt)}
                      onChange={(e) => update(i, { endsAt: e.target.value ? new Date(e.target.value).toISOString() : null })}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-gray-700 mt-5">
                    <input type="checkbox" checked={c.isActive !== false} onChange={(e) => update(i, { isActive: e.target.checked })} />
                    Switched on
                  </label>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Picker label="Categories" options={cats} selected={(c.categoryIds || []).map(String)} onChange={(ids) => update(i, { categoryIds: ids })} />
                  <Picker label="Sellers" options={vendors} selected={(c.vendorIds || []).map(String)} onChange={(ids) => update(i, { vendorIds: ids })} />
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() =>
              onChange([
                ...value,
                { name: '', startsAt: new Date().toISOString(), endsAt: null, categoryIds: [], vendorIds: [], isActive: true },
              ])
            }
            className="flex items-center gap-2 px-3 py-2 border border-gray-300 bg-white rounded-lg text-sm font-medium hover:bg-gray-50 shadow-sm"
          >
            <FiPlus /> Add campaign
          </button>
        </div>
      )}
    </div>
  );
};

export default ShippingCampaigns;
