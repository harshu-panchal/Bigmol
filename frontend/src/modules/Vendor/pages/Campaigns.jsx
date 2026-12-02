import { useState, useEffect, useMemo } from 'react';
import {
  FiTag,
  FiCalendar,
  FiCheckCircle,
  FiXCircle,
  FiBox,
  FiSearch,
  FiCheck,
  FiX,
  FiAlertCircle,
  FiRefreshCw,
  FiShoppingBag,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  getVendorCampaigns,
  joinVendorCampaign,
  leaveVendorCampaign,
} from '../services/vendorService';
import { formatPrice } from '../../../shared/utils/helpers';

const statusBadge = (status) => {
  switch (status) {
    case 'Running':
      return 'bg-green-100 text-green-800 border-green-200';
    case 'Scheduled':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    case 'Ended':
      return 'bg-gray-100 text-gray-700 border-gray-200';
    default:
      return 'bg-gray-100 text-gray-600 border-gray-200';
  }
};

const formatDate = (iso) => {
  if (!iso) return 'No expiration';
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const Campaigns = () => {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeModal, setActiveModal] = useState(null); // campaign object
  const [allEligible, setAllEligible] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getVendorCampaigns();
      const payload = res?.data || res || {};
      setCampaigns(payload.campaigns || []);
    } catch (err) {
      toast.error('Failed to load campaigns.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openModal = (camp) => {
    setActiveModal(camp);
    setAllEligible(camp.allEligibleProducts !== false);
    setSelectedIds(camp.selectedProductIds || []);
    setSearchQuery('');
  };

  const closeModal = () => {
    setActiveModal(null);
  };

  const handleJoinOrUpdate = async () => {
    if (!activeModal) return;
    if (!allEligible && selectedIds.length === 0) {
      toast.error('Please select at least one product, or choose "All eligible products".');
      return;
    }

    setSubmitting(true);
    try {
      await joinVendorCampaign(activeModal.id, {
        allEligibleProducts: allEligible,
        selectedProductIds: allEligible ? [] : selectedIds,
      });
      toast.success(`Updated participation for "${activeModal.name}".`);
      closeModal();
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update campaign.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeave = async (camp) => {
    if (!window.confirm(`Are you sure you want to opt out of "${camp.name}"?`)) {
      return;
    }
    try {
      await leaveVendorCampaign(camp.id);
      toast.success(`Opted out of "${camp.name}".`);
      await loadData();
    } catch (err) {
      toast.error('Failed to leave campaign.');
    }
  };

  const filteredModalProducts = useMemo(() => {
    if (!activeModal) return [];
    const list = activeModal.eligibleProducts || [];
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(
      (p) =>
        p.name?.toLowerCase().includes(q) ||
        p.categoryName?.toLowerCase().includes(q)
    );
  }, [activeModal, searchQuery]);

  const toggleProductSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllFiltered = () => {
    const ids = filteredModalProducts.map((p) => p.id);
    setSelectedIds((prev) => [...new Set([...prev, ...ids])]);
  };

  const deselectAllFiltered = () => {
    const ids = new Set(filteredModalProducts.map((p) => p.id));
    setSelectedIds((prev) => prev.filter((id) => !ids.has(id)));
  };

  const joinedCount = campaigns.filter((c) => c.joined).length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <FiTag className="text-primary-600" /> Campaigns & Promotions
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Opt into marketplace campaigns to offer free delivery or promotions on your products.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 self-start sm:self-auto"
        >
          <FiRefreshCw className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-gray-200">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Available Campaigns</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{campaigns.length}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-gray-200">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Campaigns You Joined</p>
          <p className="text-2xl font-bold text-green-600 mt-1">{joinedCount}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-gray-200">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Participation Mode</p>
          <p className="text-sm font-semibold text-gray-800 mt-2">Seller-Choice Products</p>
          <p className="text-xs text-gray-500 mt-0.5">You pick which items participate</p>
        </div>
      </div>

      {/* Campaign List */}
      {loading ? (
        <div className="flex items-center justify-center py-20 bg-white rounded-xl border border-gray-200">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
        </div>
      ) : campaigns.length === 0 ? (
        <div className="bg-white p-12 text-center rounded-xl border border-gray-200">
          <FiTag className="mx-auto text-4xl text-gray-400 mb-3" />
          <h3 className="text-base font-semibold text-gray-900">No Active Campaigns</h3>
          <p className="text-sm text-gray-500 mt-1">
            The platform admin has not scheduled any free delivery campaigns right now. Check back soon!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {campaigns.map((camp) => {
            const isJoined = camp.joined;
            const participatingCount = camp.allEligibleProducts
              ? camp.eligibleProductsCount
              : camp.selectedProductIds.length;

            return (
              <div
                key={camp.id}
                className={`bg-white rounded-xl border p-5 transition-shadow hover:shadow-sm ${
                  isJoined ? 'border-primary-300 ring-1 ring-primary-100' : 'border-gray-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  {/* Left Column: Details */}
                  <div className="space-y-3 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-gray-900">{camp.name}</h2>
                      <span className={`px-2.5 py-0.5 text-xs font-medium rounded-full border ${statusBadge(camp.status)}`}>
                        {camp.status}
                      </span>
                      {isJoined ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-full bg-green-50 text-green-700 border border-green-200">
                          <FiCheckCircle className="text-green-600" /> Joined
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                          <FiXCircle /> Not Joined
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600">
                      <div className="flex items-center gap-1">
                        <FiCalendar className="text-gray-400" />
                        <span>Starts: <strong>{formatDate(camp.startsAt)}</strong></span>
                      </div>
                      <div className="flex items-center gap-1">
                        <FiCalendar className="text-gray-400" />
                        <span>Ends: <strong>{formatDate(camp.endsAt)}</strong></span>
                      </div>
                    </div>

                    {/* Eligible Categories (decided by Admin) */}
                    <div>
                      <p className="text-xs font-semibold text-gray-700 mb-1.5">
                        Admin-Eligible Categories & Subcategories:
                      </p>
                      {camp.allCategories ? (
                        <span className="inline-block px-2.5 py-1 text-xs bg-purple-50 text-purple-700 font-medium rounded-md border border-purple-200">
                          All Categories & Subcategories Eligible
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {camp.categoryNames.map((name, idx) => (
                            <span
                              key={idx}
                              className="inline-block px-2 py-0.5 text-xs bg-gray-100 text-gray-700 rounded-md border border-gray-200"
                            >
                              {name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Seller Products Summary */}
                    <div className="flex items-center gap-2 text-xs text-gray-600 bg-gray-50 px-3 py-2 rounded-lg border border-gray-200">
                      <FiBox className="text-primary-600 shrink-0" />
                      <span>
                        You have <strong>{camp.eligibleProductsCount}</strong> products in the eligible categories.
                        {isJoined && (
                          <span className="text-primary-700 font-semibold ml-1">
                            ({participatingCount} currently enrolled)
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Right Column: Actions */}
                  <div className="flex flex-row lg:flex-col items-center lg:items-end gap-2 shrink-0">
                    {isJoined ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openModal(camp)}
                          className="px-4 py-2 text-xs font-semibold text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-lg border border-primary-200 transition-colors"
                        >
                          Manage Products
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLeave(camp)}
                          className="px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          Leave Campaign
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openModal(camp)}
                        className="px-5 py-2.5 text-xs font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-lg shadow-sm transition-colors"
                      >
                        Join Campaign
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Product Selection Modal */}
      {activeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-950/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  {activeModal.joined ? 'Manage Products' : 'Join Campaign'} - {activeModal.name}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Select which of your products will participate in this campaign.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100"
              >
                <FiX className="text-lg" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
              <div className="bg-blue-50 border border-blue-200 text-blue-900 p-3 rounded-xl text-xs space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <FiAlertCircle /> Admin Category Rule
                </p>
                <p className="text-blue-800">
                  Only products in the categories designated by the Admin can qualify. You have full control over whether all eligible products or only chosen items join.
                </p>
              </div>

              {/* Selection Mode Radios */}
              <div className="space-y-2">
                <label className="flex items-start gap-3 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors">
                  <input
                    type="radio"
                    name="productMode"
                    checked={allEligible}
                    onChange={() => setAllEligible(true)}
                    className="mt-0.5 text-primary-600 focus:ring-primary-500"
                  />
                  <div>
                    <span className="text-sm font-semibold text-gray-900 block">
                      All my eligible products ({activeModal.eligibleProductsCount})
                    </span>
                    <span className="text-xs text-gray-500">
                      Include all current and future products belonging to the campaign's eligible categories.
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors">
                  <input
                    type="radio"
                    name="productMode"
                    checked={!allEligible}
                    onChange={() => setAllEligible(false)}
                    className="mt-0.5 text-primary-600 focus:ring-primary-500"
                  />
                  <div>
                    <span className="text-sm font-semibold text-gray-900 block">
                      Select specific products ({selectedIds.length} selected)
                    </span>
                    <span className="text-xs text-gray-500">
                      Manually check individual products from your inventory below.
                    </span>
                  </div>
                </label>
              </div>

              {/* Product Checklist if specific is chosen */}
              {!allEligible && (
                <div className="space-y-2 border-t border-gray-200 pt-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="relative flex-1">
                      <FiSearch className="absolute left-3 top-2.5 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Search products by title or category..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={selectAllFiltered}
                        className="text-primary-600 hover:underline font-medium"
                      >
                        Select All
                      </button>
                      <span className="text-gray-300">|</span>
                      <button
                        type="button"
                        onClick={deselectAllFiltered}
                        className="text-gray-500 hover:underline"
                      >
                        Deselect All
                      </button>
                    </div>
                  </div>

                  <div className="max-h-64 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100">
                    {filteredModalProducts.length === 0 ? (
                      <div className="p-6 text-center text-xs text-gray-500">
                        No products match your search.
                      </div>
                    ) : (
                      filteredModalProducts.map((p) => {
                        const isSelected = selectedIds.includes(p.id);
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center gap-3 p-2.5 cursor-pointer hover:bg-gray-50 transition-colors ${
                              isSelected ? 'bg-primary-50/40' : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleProductSelect(p.id)}
                              className="rounded text-primary-600 focus:ring-primary-500"
                            />
                            {p.image ? (
                              <img
                                src={p.image}
                                alt=""
                                className="w-10 h-10 object-cover rounded-md bg-gray-100 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 bg-gray-100 rounded-md flex items-center justify-center shrink-0 text-gray-400">
                                <FiShoppingBag />
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-gray-800 truncate">{p.name}</p>
                              <div className="flex items-center gap-2 text-[11px] text-gray-500">
                                <span>{p.categoryName || 'General'}</span>
                                <span>•</span>
                                <span className="font-medium text-gray-700">{formatPrice(p.price)}</span>
                              </div>
                            </div>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:p-5 border-t border-gray-200 flex items-center justify-end gap-3 bg-gray-50">
              <button
                type="button"
                onClick={closeModal}
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleJoinOrUpdate}
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-primary-600 hover:bg-primary-700 rounded-lg shadow-sm transition-colors disabled:opacity-50"
              >
                {submitting && <FiRefreshCw className="animate-spin" />}
                {activeModal.joined ? 'Update Product Selection' : 'Confirm & Join Campaign'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Campaigns;
