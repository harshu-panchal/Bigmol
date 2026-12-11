import { useState, useEffect } from "react";
import { FiStar, FiSearch, FiEye, FiX, FiTrash2, FiChevronLeft, FiChevronRight, FiCheckCircle } from "react-icons/fi";
import { motion } from "framer-motion";
import DataTable from "../../components/DataTable";
import ConfirmModal from "../../components/ConfirmModal";
import AnimatedSelect from "../../components/AnimatedSelect";
import { formatDateTime } from '../../utils/adminHelpers';
import {
  getAllReviews,
  updateReviewStatus,
  deleteReview,
} from "../../services/adminService";
import toast from "react-hot-toast";

const STATUSES = [
  { value: "approved", label: "Approved", pill: "bg-green-50 text-green-700 border-green-200", hint: "Shown on the product page" },
  { value: "pending", label: "Pending", pill: "bg-amber-50 text-amber-800 border-amber-200", hint: "Waiting for review, not shown yet" },
  { value: "hidden", label: "Hidden", pill: "bg-gray-100 text-gray-600 border-gray-200", hint: "Removed from the store" },
];
const statusOf = (value) => STATUSES.find((s) => s.value === value) || STATUSES[1];

const StatusPill = ({ status }) => {
  const s = statusOf(status);
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${s.pill}`}>
      {s.label}
    </span>
  );
};

const Stars = ({ rating, size = "text-sm" }) => (
  <div className="flex items-center gap-0.5" aria-label={`${rating} out of 5`}>
    {[1, 2, 3, 4, 5].map((star) => (
      <FiStar
        key={star}
        className={`${size} ${star <= rating ? "text-yellow-400 fill-current" : "text-gray-300"}`}
      />
    ))}
  </div>
);

const ProductRatings = () => {
  const [ratings, setRatings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  // Search only after typing pauses, not on every key.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ total: 0, pages: 1 });
  const [savingStatus, setSavingStatus] = useState(false);
  const PAGE_SIZE = 20;

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => { setPage(1); }, [debouncedSearch, statusFilter]);
  const [selectedRating, setSelectedRating] = useState(null);
  const [deleteModal, setDeleteModal] = useState({
    isOpen: false,
    ratingId: null,
  });

  const loadRatings = async () => {
    setIsLoading(true);
    try {
      const params = {
        search: debouncedSearch || undefined,
        status: statusFilter === "all" ? undefined : statusFilter,
        page,
        limit: PAGE_SIZE,
      };
      const response = await getAllReviews(params);
      const reviewRows = response.data?.reviews || [];
      const normalizedRows = reviewRows.map((row) => ({
        ...row,
        date: row.createdAt || row.date,
      }));
      setRatings(normalizedRows);
      const p = response.data?.pagination || {};
      setPageInfo({ total: Number(p.total) || normalizedRows.length, pages: Math.max(1, Number(p.pages) || 1) });
    } catch (error) {
      setRatings([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadRatings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, statusFilter, page]);

  const handleStatusChange = async (id, newStatus) => {
    setSavingStatus(true);
    try {
      await updateReviewStatus(id, newStatus);
      setRatings((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status: newStatus } : r))
      );
      setSelectedRating((prev) => (prev?.id === id ? { ...prev, status: newStatus } : prev));
      toast.success(`Review marked ${statusOf(newStatus).label.toLowerCase()}`);
    } catch (error) {
      // handled by interceptor
    } finally {
      setSavingStatus(false);
    }
  };

  const handleDelete = () => {
    const id = deleteModal.ratingId;
    if (!id) return;
    deleteReview(id)
      .then(() => {
        toast.success("Review deleted");
        setDeleteModal({ isOpen: false, ratingId: null });
        if (selectedRating?.id === id) setSelectedRating(null);
        loadRatings();
      })
      .catch(() => {
        setDeleteModal({ isOpen: false, ratingId: null });
      });
  };

  const columns = [
    {
      key: "productName",
      label: "Product",
      sortable: true,
      render: (value) => (
        <p className="font-medium text-gray-800 max-w-[220px] truncate" title={value}>{value}</p>
      ),
    },
    {
      key: "customerName",
      label: "Customer",
      sortable: true,
      render: (value, row) => (
        <div className="min-w-0">
          <p className="font-medium text-gray-800 truncate">{value}</p>
          {row.isVerifiedPurchase && (
            <p className="text-xs text-green-700 inline-flex items-center gap-1">
              <FiCheckCircle className="w-3 h-3" /> Verified buyer
            </p>
          )}
        </div>
      ),
    },
    {
      key: "rating",
      label: "Rating",
      sortable: true,
      render: (value) => <Stars rating={value} />,
    },
    {
      key: "review",
      label: "Review",
      sortable: false,
      render: (value, row) => (
        <div className="max-w-xs">
          {row.title && <p className="truncate text-sm font-medium text-gray-800">{row.title}</p>}
          <p className="truncate text-sm text-gray-600">{value || <span className="text-gray-400">No comment</span>}</p>
        </div>
      ),
    },
    {
      key: "date",
      label: "Date",
      sortable: true,
      render: (value) => <span className="whitespace-nowrap text-sm text-gray-600">{formatDateTime(value)}</span>,
    },
    {
      key: "status",
      label: "Status",
      sortable: true,
      render: (value) => <StatusPill status={value} />,
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedRating(row);
            }}
            className="p-2 text-gray-600 hover:text-primary-700 hover:bg-primary-50 rounded-lg transition-colors"
            aria-label={`View review for ${row.productName}`}
            title="View details">
            <FiEye />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteModal({ isOpen: true, ratingId: row.id });
            }}
            className="p-2 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            aria-label={`Delete review for ${row.productName}`}
            title="Delete review">
            <FiTrash2 />
          </button>
        </div>
      ),
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6">
      <div className="lg:hidden">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">
          Product Ratings
        </h1>
        <p className="text-sm sm:text-base text-gray-600">
          Manage customer reviews and ratings
        </p>
      </div>

      <div className="bg-white rounded-xl p-4 sm:p-6 shadow-sm border border-gray-200">
        <div className="mb-5 pb-5 border-b border-gray-200 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by product, customer, or review..."
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <AnimatedSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: "all", label: "All statuses" },
              ...STATUSES.map(({ value, label }) => ({ value, label })),
            ]}
            className="w-full sm:w-48"
          />
        </div>
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />)}
          </div>
        ) : ratings.length === 0 ? (
          <p className="text-center text-gray-500 py-12">
            {debouncedSearch || statusFilter !== "all" ? "No reviews match these filters." : "No reviews yet."}
          </p>
        ) : (
          <>
            <DataTable
              data={ratings}
              columns={columns}
              pagination={false}
              onRowClick={(row) => setSelectedRating(row)}
            />
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-4 text-sm">
              <p className="text-gray-600 tabular-nums">
                {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, pageInfo.total)} of {pageInfo.total.toLocaleString("en-IN")} reviews
              </p>
              {pageInfo.pages > 1 && (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || isLoading} className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-40" aria-label="Previous page"><FiChevronLeft /></button>
                  <span className="tabular-nums text-gray-700">Page {page} of {pageInfo.pages}</span>
                  <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page >= pageInfo.pages || isLoading} className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-40" aria-label="Next page"><FiChevronRight /></button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Review detail */}
      {selectedRating && (
        <div
          className="fixed inset-0 bg-black/50 z-[10000] flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setSelectedRating(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-detail-title"
            className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-gray-200">
              <div className="min-w-0">
                <h3 id="review-detail-title" className="text-lg font-bold text-gray-900 truncate">
                  {selectedRating.productName}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">{formatDateTime(selectedRating.date)}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRating(null)}
                aria-label="Close"
                className="p-2 -mr-2 hover:bg-gray-100 rounded-lg transition-colors flex-shrink-0">
                <FiX className="text-xl text-gray-600" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 px-5 sm:px-6 py-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{selectedRating.customerName}</p>
                  {selectedRating.customerEmail && selectedRating.customerEmail !== "N/A" && (
                    <p className="text-sm text-gray-500 truncate">{selectedRating.customerEmail}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Stars rating={selectedRating.rating} size="text-base" />
                  <span className="text-sm font-semibold text-gray-700 tabular-nums">{selectedRating.rating}/5</span>
                </div>
              </div>

              <div className="rounded-xl bg-gray-50 border border-gray-200 p-4">
                {selectedRating.title && (
                  <p className="font-semibold text-gray-900 mb-1">{selectedRating.title}</p>
                )}
                <p className="text-gray-800 whitespace-pre-wrap break-words">
                  {selectedRating.review || <span className="text-gray-400">No comment written.</span>}
                </p>
                {selectedRating.isVerifiedPurchase && (
                  <p className="text-xs text-green-700 mt-3 inline-flex items-center gap-1">
                    <FiCheckCircle className="w-3.5 h-3.5" /> Verified purchase
                  </p>
                )}
              </div>

              {Array.isArray(selectedRating.images) && selectedRating.images.length > 0 && (
                <div>
                  <p className="text-sm font-semibold text-gray-700 mb-2">Photos</p>
                  <div className="flex flex-wrap gap-2">
                    {selectedRating.images.map((src) => (
                      <a key={src} href={src} target="_blank" rel="noreferrer" className="block">
                        <img src={src} alt="" className="w-20 h-20 rounded-lg object-cover border border-gray-200" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {selectedRating.vendorResponse && (
                <div>
                  <p className="text-sm font-semibold text-gray-700 mb-1">Seller reply</p>
                  <p className="text-gray-800 whitespace-pre-wrap break-words border-l-2 border-primary-300 pl-3">
                    {selectedRating.vendorResponse}
                  </p>
                </div>
              )}

              <div>
                <p className="text-sm font-semibold text-gray-700 mb-2">Status</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {STATUSES.map((s) => {
                    const active = selectedRating.status === s.value;
                    return (
                      <button
                        key={s.value}
                        type="button"
                        disabled={savingStatus || active}
                        onClick={() => handleStatusChange(selectedRating.id, s.value)}
                        aria-pressed={active}
                        className={`text-left rounded-xl border px-3 py-2.5 transition-colors disabled:cursor-default ${active
                          ? "border-primary-500 bg-primary-50 ring-1 ring-primary-500"
                          : "border-gray-200 hover:bg-gray-50"
                          }`}>
                        <p className={`text-sm font-semibold ${active ? "text-primary-700" : "text-gray-800"}`}>{s.label}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{s.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-5 sm:px-6 py-3.5 border-t border-gray-200">
              <button
                type="button"
                onClick={() => setDeleteModal({ isOpen: true, ratingId: selectedRating.id })}
                className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                <FiTrash2 /> Delete
              </button>
              <button
                type="button"
                onClick={() => setSelectedRating(null)}
                className="px-5 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors text-sm font-semibold">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, ratingId: null })}
        onConfirm={handleDelete}
        title="Delete this review?"
        message="It will be removed for good and the product's rating will be recalculated. To just take it off the store, set it to Hidden instead."
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
      />
    </motion.div>
  );
};

export default ProductRatings;
