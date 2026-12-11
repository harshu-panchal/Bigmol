import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FiArrowLeft, FiCheckCircle, FiHeart, FiRotateCcw, FiShare2, FiShield, FiShoppingBag, FiStar, FiTrash2, FiZap } from 'react-icons/fi';
import api from '../../shared/utils/api';
import { useCartStore, useUIStore } from '../../shared/store/useStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useReviewsStore } from '../../shared/store/reviewsStore';
import { useAuthStore } from '../../shared/store/authStore';
import { getVariantSignature } from '../../shared/utils/variant';
import { formatPrice } from '../../shared/utils/helpers';
import {
  formatDate, getAvailableStock, getInStockDefaultSelection, getVariantAxes, getVariantImage, getVariantStock,
  normalizeProduct, resolveVariantPrice, unwrap,
} from '../lib/catalog';
import { Container } from '../layout/StoreLayout';
import { NotFound, VariantPicker } from '../components/Blocks';
import { ProductGrid } from '../components/ProductCard';
import DeliveryCheck from '../components/DeliveryCheck';
import { Button, Card, IconButton, Price, QtyStepper, SectionHeader, Skeleton, Textarea, Input, cx, useIsDesktop } from '../ui';
import { useStoreSettings } from '../lib/storeSettings';
import { withMediaWidth } from '../../shared/utils/mediaUrl';

/* ---------------- Gallery ---------------- */

const GalleryImage = ({ src, alt, className, priority = false, width = 800 }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) {
    return (
      <div className={cx('w-full h-full flex items-center justify-center text-gray-400 bg-gray-100', className)}>
        <FiShoppingBag className="w-12 h-12" aria-hidden />
      </div>
    );
  }
  return (
    <img
      src={withMediaWidth(src, width)}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchpriority={priority ? 'high' : 'auto'}
      decoding={priority ? 'sync' : 'async'}
      onError={() => setFailed(true)}
      className={cx('w-full h-full object-cover', className)}
    />
  );
};

const Gallery = ({ images, name }) => {
  const isDesktop = useIsDesktop('(min-width: 768px)');
  const [active, setActive] = useState(0);
  const trackRef = useRef(null);
  useEffect(() => setActive(0), [images]);
  if (!images.length) {
    return (
      <div className="aspect-square md:rounded-3xl bg-gray-100 flex items-center justify-center text-gray-400">
        <FiShoppingBag className="w-12 h-12" aria-hidden />
      </div>
    );
  }

  const jumpTo = (i) => {
    setActive(i);
    const el = trackRef.current;
    if (el && el.clientWidth) {
      el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
    }
  };

  if (!isDesktop) {
    return (
      <div className="relative">
        <div
          ref={trackRef}
          className="flex overflow-x-auto snap-x snap-mandatory scrollbar-hide bg-gray-100"
          onScroll={(e) => {
            const w = e.currentTarget.clientWidth;
            if (w) setActive(Math.round(e.currentTarget.scrollLeft / w));
          }}
        >
          {images.map((src, i) => (
            <div key={src + i} className="w-full flex-shrink-0 snap-center aspect-square">
              <GalleryImage src={src} priority={i === 0} width={800} alt={i === 0 ? name : `${name} image ${i + 1}`} />
            </div>
          ))}
        </div>
        {images.length > 1 && (
          <>
            <span className="absolute bottom-11 right-3 h-6 px-2.5 inline-flex items-center rounded-full bg-gray-950/70 text-white text-xs tabular-nums pointer-events-none">
              {active + 1} / {images.length}
            </span>
            <div className="flex justify-center gap-0.5 py-1.5 bg-white">
              {images.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => jumpTo(i)}
                  aria-label={`View image ${i + 1} of ${images.length}`}
                  aria-current={i === active ? 'true' : undefined}
                  className="p-2 inline-flex items-center justify-center touch-manipulation"
                >
                  <span className={cx('block h-1.5 rounded-full transition-all', i === active ? 'w-4 bg-gray-900' : 'w-1.5 bg-gray-300')} />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex gap-4">
      {images.length > 1 && (
        <div className="flex flex-col gap-3 w-20 flex-shrink-0">
          {images.slice(0, 6).map((src, i) => (
            <button
              key={src + i}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`Show image ${i + 1}`}
              aria-current={i === active ? 'true' : undefined}
              className={cx(
                'aspect-square rounded-xl overflow-hidden bg-gray-100 border-2 transition-colors',
                i === active ? 'border-gray-900' : 'border-transparent hover:border-gray-300',
              )}
            >
              <GalleryImage src={src} width={400} alt="" />
            </button>
          ))}
        </div>
      )}
      <div className="flex-1 aspect-square rounded-3xl overflow-hidden bg-gray-100 border border-gray-200/70">
        <GalleryImage src={images[active] || images[0]} priority={active === 0} width={800} alt={name} />
      </div>
    </div>
  );
};

/* ---------------- Reviews ---------------- */

const Stars = ({ value, size = 'text-sm' }) => (
  <span className="inline-flex gap-0.5 flex-shrink-0" aria-label={`${value} out of 5`}>
    {[1, 2, 3, 4, 5].map((n) => (
      <FiStar key={n} className={cx(size, n <= Math.round(value) ? 'text-amber-500 fill-amber-500' : 'text-gray-300')} aria-hidden />
    ))}
  </span>
);

const RATING_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

const ReviewForm = ({ onSubmit, onCancel }) => {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = hover || rating;
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!rating) return toast.error('Choose a star rating');
        if (comment.trim().length < 10) return toast.error('Write at least 10 characters');
        setBusy(true);
        const ok = await onSubmit({ rating, title: title.trim() || `${rating} star review`, comment: comment.trim(), images: [] });
        setBusy(false);
        if (ok) {
          setRating(0);
          setTitle('');
          setComment('');
        }
      }}
    >
      <div>
        <p className="text-[13px] font-medium text-gray-700 mb-1">Your rating</p>
        <div className="flex items-center gap-3">
          <div className="flex -ml-1.5" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n > 1 ? 's' : ''}`}
                onClick={() => setRating(n)}
                onMouseEnter={() => setHover(n)}
                className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-amber-50 transition-colors"
              >
                <FiStar className={cx('w-6 h-6 transition-colors', n <= shown ? 'text-amber-500 fill-amber-500' : 'text-gray-300')} />
              </button>
            ))}
          </div>
          <span className="text-sm font-medium text-gray-700 min-w-[72px]">{RATING_WORDS[shown]}</span>
        </div>
      </div>
      <Input label="Title" optional value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Sum it up in a few words" />
      <Textarea label="Review" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What did you like or dislike? How was the quality?" maxLength={1000} />
      <div className="flex items-center gap-2">
        <Button type="submit" loading={busy}>Post review</Button>
        {onCancel && <Button type="button" variant="text" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
};

const reviewDate = (r) => (r.date || r.createdAt ? formatDate(r.date || r.createdAt) : '');

const ReviewItem = ({ r }) => {
  const name = r.user || 'Shopper';
  const reply = typeof r.vendorResponse === 'object' ? r.vendorResponse?.message || r.vendorResponse?.text : r.vendorResponse;
  return (
    <li className="py-4 first:pt-0 last:pb-0 min-w-0">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-full bg-primary-50 text-primary-700 text-sm font-semibold flex items-center justify-center flex-shrink-0 uppercase" aria-hidden>
          {name.charAt(0)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <p className="text-sm font-semibold text-gray-900 break-words">{name}</p>
            {(r.verified || r.verifiedPurchase) && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <FiCheckCircle className="w-3 h-3" aria-hidden /> Verified purchase
              </span>
            )}
            {reviewDate(r) && <span className="text-xs text-gray-400 sm:ml-auto">{reviewDate(r)}</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Stars value={r.rating} size="w-3.5 h-3.5" />
            {r.title && <p className="text-sm font-medium text-gray-900 break-words">{r.title}</p>}
          </div>
          {r.comment && <p className="mt-1.5 text-sm leading-6 text-gray-700 break-words whitespace-pre-line">{r.comment}</p>}
          {reply && (
            <div className="mt-2.5 border-l-2 border-primary-200 bg-gray-50 rounded-r-lg px-3 py-2 text-sm text-gray-700 break-words">
              <p className="text-xs font-semibold text-gray-900 mb-0.5">Response from the seller</p>
              {reply}
            </div>
          )}
        </div>
      </div>
    </li>
  );
};

const INITIAL_REVIEWS = 5;

const Reviews = ({ product, reviews, canReview, onSubmit, verifiedOnlyNote, myStatus }) => {
  const fromOrder = typeof window !== 'undefined' && window.location.hash === '#reviews';
  const [writing, setWriting] = useState(fromOrder);
  const [showAll, setShowAll] = useState(false);

  // Opened from "Rate this product" on an order: bring the review form into view.
  // Waits a moment so the app's scroll-to-top on page change runs first.
  useEffect(() => {
    if (!fromOrder) return undefined;
    const t = setTimeout(() => document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    return () => clearTimeout(t);
  }, [fromOrder]);

  const total = reviews.length;
  const count = product.reviewCount || total;
  const average = product.rating > 0 ? product.rating : total ? reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / total : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => reviews.filter((r) => Math.round(r.rating) === n).length);
  const visible = showAll ? reviews.slice(0, 50) : reviews.slice(0, INITIAL_REVIEWS);

  return (
    <section className="mt-10 sm:mt-12 scroll-mt-24" id="reviews">
      <SectionHeader title="Ratings & reviews" />
      <Card className="p-4 sm:p-6">
        {/* Summary */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-8">
          <div className="flex items-center gap-4 sm:flex-col sm:items-start sm:gap-1 sm:min-w-[140px]">
            <span className="text-4xl sm:text-5xl font-semibold text-gray-900 tabular-nums leading-none">
              {average > 0 ? average.toFixed(1) : '–'}
            </span>
            <div>
              <Stars value={average} size="w-4 h-4" />
              <p className="text-xs text-gray-500 mt-1 tabular-nums">
                {count > 0 ? `${count.toLocaleString('en-IN')} ${count === 1 ? 'review' : 'reviews'}` : 'No reviews yet'}
              </p>
            </div>
          </div>

          {total > 0 && (
            <ul className="flex-1 space-y-1.5 min-w-0 sm:max-w-sm">
              {dist.map((c, i) => {
                const pct = Math.round((c / total) * 100);
                return (
                  <li key={i} className="flex items-center gap-2.5 text-xs text-gray-600 tabular-nums">
                    <span className="w-6 inline-flex items-center gap-0.5">
                      {5 - i}
                      <FiStar className="w-3 h-3 text-amber-500 fill-amber-500" aria-hidden />
                    </span>
                    <span className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden">
                      <span className="block h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="w-9 text-right text-gray-500">{pct}%</span>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="sm:ml-auto sm:text-right sm:max-w-[240px]">
            {canReview && !writing ? (
              <>
                <p className="text-sm font-medium text-gray-900">Bought this product?</p>
                <p className="text-xs text-gray-500 mt-0.5 mb-2.5">Share your thoughts with other shoppers.</p>
                <Button icon={FiStar} onClick={() => setWriting(true)}>Write a review</Button>
              </>
            ) : (
              myStatus && !canReview && <p className="text-sm text-gray-600 break-words">{myStatus}</p>
            )}
          </div>
        </div>

        {/* Write a review */}
        {canReview && writing && (
          <div className="mt-5 pt-5 border-t border-gray-100">
            <h3 className="text-[15px] font-semibold text-gray-900 mb-3">Review this product</h3>
            <div className="max-w-xl">
              <ReviewForm onSubmit={async (review) => {
                const ok = await onSubmit(review);
                if (ok) setWriting(false);
                return ok;
              }} onCancel={() => setWriting(false)} />
            </div>
          </div>
        )}

        {/* Reviews list */}
        <div className="mt-5 pt-5 border-t border-gray-100">
          {total === 0 ? (
            <div className="flex items-center gap-3 text-sm text-gray-500">
              <span className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                <FiStar className="w-4 h-4 text-gray-400" aria-hidden />
              </span>
              <p className="break-words">
                {verifiedOnlyNote ? 'Reviews from shoppers who received this product will appear here.' : 'No reviews yet. Be the first to review this product.'}
              </p>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-gray-100">
                {visible.map((r) => <ReviewItem key={r.id} r={r} />)}
              </ul>
              {total > INITIAL_REVIEWS && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="mt-4 w-full sm:w-auto px-4 py-2 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  {showAll ? 'Show fewer reviews' : `Show all ${total} reviews`}
                </button>
              )}
            </>
          )}
        </div>
      </Card>
    </section>
  );
};

/* ---------------- Page ---------------- */

const Product = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const items = useCartStore((s) => s.items);
  const addItem = useCartStore((s) => s.addItem);
  const removeItem = useCartStore((s) => s.removeItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const toggleCart = useUIStore((s) => s.toggleCart);
  const addToWishlist = useWishlistStore((s) => s.addItem);
  const removeFromWishlist = useWishlistStore((s) => s.removeItem);
  const wishlistItems = useWishlistStore((s) => s.items);
  const wishlistFetched = useWishlistStore((s) => s.hasFetched);
  const fetchReviews = useReviewsStore((s) => s.fetchReviews);
  const sortReviews = useReviewsStore((s) => s.sortReviews);
  const addReview = useReviewsStore((s) => s.addReview);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['product', id],
    queryFn: async ({ signal }) => {
      const [detail, similar] = await Promise.allSettled([
        api.get(`/products/${id}`, { signal }),
        api.get(`/similar/${id}`, { signal }),
      ]);
      const product = detail.status === 'fulfilled' ? normalizeProduct(unwrap(detail.value)) : null;
      const related =
        similar.status === 'fulfilled'
          ? (Array.isArray(unwrap(similar.value)) ? unwrap(similar.value) : [])
              .map(normalizeProduct)
              .filter((p) => p?.id && p.id !== product?.id)
              .slice(0, 10)
          : [];
      return { product, related };
    },
    staleTime: 60 * 1000,
  });
  const product = data?.product || null;
  const related = data?.related || [];

  const axes = useMemo(() => getVariantAxes(product?.variants), [product]);
  const [selection, setSelection] = useState({});
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setSelection(getInStockDefaultSelection(product, axes));
    setQty(1);
  }, [product, axes]);

  useEffect(() => {
    if (product?.name) document.title = `${product.name} · BigMol`;
  }, [product?.name]);

  useEffect(() => {
    if (product?.id) fetchReviews(product.id, { sort: 'newest', limit: 50 });
  }, [product?.id, fetchReviews]);

  const price = useMemo(() => resolveVariantPrice(product, selection), [product, selection]);
  const stock = useMemo(() => getAvailableStock(product, selection), [product, selection]);
  const images = useMemo(() => {
    if (!product) return [];
    const v = getVariantImage(product, selection);
    const base = product.images.length ? product.images : product.image ? [product.image] : [];
    return v ? [v, ...base.filter((x) => x !== v)] : base;
  }, [product, selection]);

  const signature = getVariantSignature(selection || {});
  const cartItem = product
    ? items.find((i) => String(i.id) === String(product.id) && getVariantSignature(i.variant || {}) === signature) || null
    : null;
  const inCart = Boolean(cartItem);
  const saved = Boolean(
    isAuthenticated &&
      wishlistFetched &&
      product &&
      wishlistItems.some((item) => String(item.id) === String(product.id)),
  );
  const { features, tax: taxSettings, reviews: reviewSettings } = useStoreSettings((st) => st.settings);
  const wishlistOn = features.wishlistEnabled !== false;
  const reviewsOn = features.reviewsEnabled !== false;
  const productReviews = useReviewsStore((s) => (product ? s.reviews[String(product.id)] : undefined));
  const reviews = useMemo(() => (product ? sortReviews(product.id, 'newest') : []), [product, productReviews, sortReviews]);

  const { data: eligibility, refetch: refetchEligibility } = useQuery({
    queryKey: ['review-eligibility', product?.id, user?.id],
    enabled: Boolean(isAuthenticated && product?.id && reviewsOn),
    queryFn: async () => unwrap(await api.get(`/user/reviews/eligibility/${product.id}`, { silent: true })),
  });
  const myStatus = !isAuthenticated
    ? 'Sign in to review this product.'
    : eligibility?.reason === 'already_reviewed'
      ? eligibility.state === 'pending'
        ? 'Thanks! Your review is waiting for approval.'
        : eligibility.state === 'hidden'
          ? 'Your review is not shown on the store.'
          : 'You have reviewed this product.'
      : eligibility?.reason === 'not_delivered'
        ? 'You can review this product once your order is delivered.'
        : '';

  if (isLoading) {
    return (
      <Container className="md:pt-8">
        <Skeleton className="hidden md:block h-5 w-48 mb-6" />
        <div className="grid md:grid-cols-2 gap-6 md:gap-10 lg:gap-14">
          <Skeleton className="aspect-square md:rounded-3xl -mx-4 md:mx-0 rounded-none" />
          <div className="space-y-4">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-8 w-4/5" />
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-12 w-full mt-8" />
          </div>
        </div>
      </Container>
    );
  }
  if (!product) return <NotFound title="Product not found" body="It may have been removed by the seller." />;

  const outOfStock = product.stock === 'out_of_stock' || stock <= 0;
  const lowAt = Number.isFinite(Number(product.lowStockThreshold)) ? Number(product.lowStockThreshold) : 10;
  const minQty = 1;
  const maxQty = stock > 0 ? stock : 10;
  const vendor = product.vendor;
  const vendorName = vendor?.storeName || vendor?.name || product.vendorName;
  const missingAxis = axes.find((a) => !String(selection?.[a.key] || '').trim());
  const savings = product.originalPrice > price && price > 0 ? Math.round((product.originalPrice - price) * 100) / 100 : 0;
  const activeQty = cartItem ? cartItem.quantity : qty;

  const buildPayload = () => ({
    id: product.id,
    name: product.name,
    price,
    image: product.image,
    quantity: activeQty,
    variant: selection,
    stockQuantity: stock,
    vendorId: product.vendorId,
    vendorName,
  });

  const handleQtyChange = (nextQty) => {
    if (nextQty < minQty || nextQty > maxQty) return;
    if (inCart) {
      updateQuantity(product.id, nextQty, selection);
    } else {
      setQty(nextQty);
    }
  };

  const validateAdd = () => {
    if (outOfStock) {
      toast.error('This option is out of stock');
      return false;
    }
    if (missingAxis) {
      toast.error(`Choose a ${missingAxis.label.toLowerCase()}`);
      return false;
    }
    if (activeQty > stock) {
      toast.error(`Only ${stock} available for this option`);
      return false;
    }
    return true;
  };

  const handleAdd = () => {
    if (!validateAdd()) return;
    if (addItem(buildPayload())) toast.success('Added to cart');
  };

  const handleBuyNow = () => {
    if (!validateAdd()) return;
    if (inCart || addItem(buildPayload())) navigate('/checkout');
  };

  const handleSave = () => {
    if (saved) {
      removeFromWishlist(product.id);
      toast('Removed from wishlist');
    } else if (
      addToWishlist({
        id: product.id,
        name: product.name,
        price: product.price,
        image: product.image,
        stock: product.stock,
        stockQuantity: product.stockQuantity,
        vendorId: product.vendorId,
        vendorName: product.vendorName,
        variants: product.variants,
      })
    ) {
      toast.success('Saved to wishlist');
    }
  };

  const share = () => {
    const url = window.location.href;
    if (navigator.share) navigator.share({ title: product.name, url }).catch(() => null);
    else navigator.clipboard?.writeText(url).then(() => toast.success('Link copied'));
  };

  const isAvailable = (key, value) => {
    const s = getVariantStock(product, { ...selection, [key]: value });
    return s === null ? true : s > 0;
  };

  const faqs = (Array.isArray(product.faqs) ? product.faqs : [])
    .map((f) => ({ q: String(f?.question || '').trim(), a: String(f?.answer || '').trim() }))
    .filter((f) => f.q && f.a);

  const renderPrimaryAction = (compact = false) =>
    inCart ? (
      <Button size="lg" variant="dark" block icon={FiShoppingBag} onClick={toggleCart} className={compact ? 'px-3 text-sm' : undefined}>
        View in cart ({cartItem.quantity})
      </Button>
    ) : (
      <Button size="lg" block icon={FiShoppingBag} disabled={outOfStock} onClick={handleAdd} className={compact ? 'px-3 text-sm' : undefined}>
        {outOfStock ? 'Out of stock' : 'Add to cart'}
      </Button>
    );

  return (
    <div className="relative">
      {/* Mobile floating controls over gallery */}
      <div className="md:hidden absolute top-0 inset-x-0 z-40 flex justify-between pt-3 px-4 pointer-events-none">
        <IconButton icon={FiArrowLeft} label="Back" onClick={() => navigate(-1)} className="pointer-events-auto bg-white/95 backdrop-blur border border-gray-200/80 shadow-sm" />
        <div className="flex gap-2 pointer-events-auto">
          <IconButton icon={FiShare2} label="Share" onClick={share} className="bg-white/95 backdrop-blur border border-gray-200/80 shadow-sm" />
          <IconButton icon={FiShoppingBag} label="Cart" onClick={toggleCart} className="bg-white/95 backdrop-blur border border-gray-200/80 shadow-sm" badge={items.reduce((n, i) => n + i.quantity, 0)} />
        </div>
      </div>

      <Container className="md:pt-8 pb-28 md:pb-8">
        <nav className="hidden md:flex items-center gap-2 text-[13px] text-gray-500 mb-6 min-w-0" aria-label="Breadcrumb">
          <Link to="/home" className="hover:text-gray-900 flex-shrink-0">Home</Link>
          {product.categoryName && (
            <>
              <span aria-hidden>/</span>
              <Link to={`/category/${product.categoryId}`} className="hover:text-gray-900 truncate max-w-[180px]">{product.categoryName}</Link>
            </>
          )}
          <span aria-hidden>/</span>
          <span className="text-gray-900 truncate">{product.name}</span>
        </nav>

        <div className="grid md:grid-cols-2 gap-6 md:gap-10 lg:gap-14 items-start">
          <div className="-mx-4 sm:-mx-6 md:mx-0 md:sticky md:top-[116px] lg:top-24 min-w-0">
            <Gallery images={images} name={product.name} />
          </div>

          <div className="min-w-0">
            {vendorName && (
              <Link to={product.vendorId ? `/seller/${product.vendorId}` : '#'} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 max-w-full">
                <span className="truncate">{vendorName}</span>
                {vendor?.isVerified && <FiCheckCircle className="text-primary-600 text-[13px] flex-shrink-0" aria-label="Verified seller" />}
              </Link>
            )}
            <h1 className="mt-1 text-xl leading-7 sm:text-2xl md:text-[28px] md:leading-9 font-semibold text-gray-900 break-words">
              {product.name}
            </h1>
            {reviewsOn && product.rating > 0 && (
              <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-[13px] text-gray-600 hover:text-gray-900 tabular-nums">
                <Stars value={product.rating} size="text-xs" />
                <span>{product.rating.toFixed(1)} · {product.reviewCount.toLocaleString('en-IN')} reviews</span>
              </a>
            )}

            <div className="mt-4 sm:mt-5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <Price value={price} original={product.originalPrice} size="xl" />
                {savings > 0 && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-success-50 text-success-700 text-xs font-semibold tabular-nums">
                    Save {formatPrice(savings)}
                  </span>
                )}
              </div>
              <span
                className={cx(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium tabular-nums',
                  outOfStock
                    ? 'bg-discount-50 text-discount-700'
                    : stock <= lowAt
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-success-50 text-success-700',
                )}
              >
                <span
                  className={cx(
                    'w-1.5 h-1.5 rounded-full',
                    outOfStock ? 'bg-discount-500' : stock <= lowAt ? 'bg-amber-500' : 'bg-success-600',
                  )}
                  aria-hidden
                />
                {outOfStock ? 'Out of stock' : stock <= lowAt ? `Only ${stock} left` : 'In stock'}
              </span>
            </div>
            <p className="mt-1 text-[13px] text-gray-500">
              {taxSettings.taxCalculationMethod === 'inclusive'
                ? 'Inclusive of all taxes'
                : `+ ${Number.isFinite(Number(product.taxRate)) && product.taxRate !== null ? Number(product.taxRate) : Number(taxSettings.defaultTaxRate) || 0}% GST at checkout`}
            </p>

            {/* Redesigned interactive product cart & purchase box */}
            <div className="mt-5 rounded-2xl border border-gray-200/90 bg-white p-4 sm:p-5 shadow-[0_2px_14px_rgba(29,28,25,0.04)] space-y-4">
              {axes.length > 0 && (
                <div className="pb-4 border-b border-gray-100">
                  <VariantPicker axes={axes} selection={selection} onChange={setSelection} isAvailable={isAvailable} />
                </div>
              )}

              {inCart && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50/80 border border-emerald-200/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 min-w-0 text-xs sm:text-[13px] font-medium text-emerald-900">
                    <FiCheckCircle className="text-emerald-600 flex-shrink-0 text-sm" aria-hidden />
                    <span className="truncate">
                      In your cart · {cartItem.quantity} {cartItem.quantity === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleCart}
                    className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2 flex-shrink-0"
                  >
                    Open cart
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-4">
                <div>
                  <span className="block text-xs font-medium text-gray-500 mb-1.5">
                    {inCart ? 'Cart quantity' : 'Quantity'}
                  </span>
                  <div className={outOfStock ? 'opacity-50 pointer-events-none' : ''}>
                    <QtyStepper value={activeQty} min={minQty} max={maxQty} onChange={handleQtyChange} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-gray-500">Subtotal</p>
                  <p className="text-lg sm:text-xl font-bold text-gray-900 tabular-nums mt-0.5">
                    {formatPrice(price * activeQty)}
                  </p>
                </div>
              </div>

              <div className="hidden md:block space-y-2.5 pt-1">
                {outOfStock ? (
                  <Button size="lg" variant="outlined" block disabled>
                    Out of stock
                  </Button>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {renderPrimaryAction(false)}
                    <Button size="lg" variant={inCart ? 'filled' : 'dark'} block icon={FiZap} onClick={handleBuyNow}>
                      Buy now
                    </Button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {wishlistOn && (
                    <button
                      type="button"
                      onClick={handleSave}
                      aria-pressed={saved}
                      className={cx(
                        'flex-1 h-9 px-3.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors',
                        saved
                          ? 'border-discount-200 bg-discount-50/70 text-discount-600'
                          : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-300',
                      )}
                    >
                      <FiHeart className={cx('text-sm', saved && 'fill-current')} aria-hidden />
                      <span>{saved ? 'Saved in wishlist' : 'Save for later'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={share}
                    className="h-9 px-3.5 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-300 inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <FiShare2 className="text-sm" aria-hidden />
                    <span>Share</span>
                  </button>
                  {inCart && (
                    <button
                      type="button"
                      onClick={() => removeItem(product.id, selection || {})}
                      className="h-9 px-3.5 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-600 hover:border-discount-200 hover:bg-discount-50 hover:text-discount-600 inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <FiTrash2 className="text-sm" aria-hidden />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <ul className="mt-4 rounded-2xl border border-gray-200/80 bg-[#FAF9F6] divide-y divide-gray-200/80 px-4">
              <DeliveryCheck productId={product.id} quantity={activeQty} />
              <li className="flex gap-3 py-3.5 text-sm">
                <FiRotateCcw className="text-lg text-gray-500 flex-shrink-0 mt-0.5" aria-hidden />
                <span className="text-gray-600 break-words">Easy returns · Request returns from your order page after delivery.</span>
              </li>
              <li className="flex gap-3 py-3.5 text-sm">
                <FiShield className="text-lg text-gray-500 flex-shrink-0 mt-0.5" aria-hidden />
                <span className="text-gray-600 break-words">Verified seller &amp; secure checkout · Online payment or cash on delivery where eligible.</span>
              </li>
            </ul>

            {product.description && (
              <section className="mt-7">
                <h2 className="text-[15px] font-semibold text-gray-900">About this product</h2>
                <p className="mt-2 text-sm sm:text-[15px] leading-6 sm:leading-7 text-gray-700 whitespace-pre-line break-words">
                  {product.description}
                </p>
              </section>
            )}

            {(product.brandName || product.categoryName || product.unit) && (
              <dl className="mt-7 grid grid-cols-[100px_1fr] sm:grid-cols-[120px_1fr] gap-y-2 gap-x-3 text-sm rounded-2xl bg-gray-50 border border-gray-200/70 p-4">
                {product.brandName && (
                  <>
                    <dt className="text-gray-500">Brand</dt>
                    <dd className="min-w-0 break-words">
                      {product.brandId ? (
                        <Link to={`/brand/${product.brandId}`} className="text-gray-900 font-medium underline underline-offset-4 decoration-gray-300 hover:decoration-gray-900">
                          {product.brandName}
                        </Link>
                      ) : product.brandName}
                    </dd>
                  </>
                )}
                {product.categoryName && (<><dt className="text-gray-500">Category</dt><dd className="text-gray-900 min-w-0 break-words">{product.categoryName}</dd></>)}
                {product.unit && (<><dt className="text-gray-500">Unit</dt><dd className="text-gray-900 min-w-0 break-words">{product.unit}</dd></>)}
              </dl>
            )}

            {faqs.length > 0 && (
              <section className="mt-7">
                <h2 className="text-[15px] font-semibold text-gray-900 mb-2">Questions</h2>
                <div className="divide-y divide-gray-200 border-y border-gray-200">
                  {faqs.map((f, i) => (
                    <details key={i} className="group py-4">
                      <summary className="flex justify-between gap-4 cursor-pointer list-none text-sm font-medium text-gray-900 break-words">
                        <span className="min-w-0 flex-1">{f.q}</span>
                        <span className="text-gray-400 group-open:rotate-45 transition-transform flex-shrink-0" aria-hidden>+</span>
                      </summary>
                      <p className="mt-2 text-sm leading-6 text-gray-600 break-words">{f.a}</p>
                    </details>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>

        {reviewsOn && (
          <Reviews
            product={product}
            reviews={reviews}
            verifiedOnlyNote={reviewSettings.purchaseRequired !== false}
            canReview={Boolean(eligibility?.canReview)}
            myStatus={myStatus}
            onSubmit={async (review) => {
              const created = await addReview(product.id, { ...review, orderId: eligibility?.orderId || undefined });
              if (!created) return false;
              toast.success(created.isApproved ? 'Review posted' : 'Thanks! Your review will appear once it is approved.');
              await Promise.all([
                fetchReviews(product.id, { sort: 'newest', limit: 50 }),
                refetchEligibility(),
                queryClient.invalidateQueries({ queryKey: ['product', id] }),
              ]);
              return true;
            }}
          />
        )}

        {related.length > 0 && (
          <section className="mt-12 sm:mt-14">
            <SectionHeader title="You may also like" />
            <ProductGrid products={related} />
          </section>
        )}
      </Container>

      {/* Mobile sticky action bar with live price */}
      <div
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-gray-200 px-3 sm:px-4 pt-2.5 flex items-center gap-2"
        style={{ paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="min-w-0 pr-1">
          <p className="text-[11px] text-gray-500">
            Subtotal{activeQty > 1 ? ` · ${activeQty}` : ''}
          </p>
          <p className="text-base font-bold text-gray-900 tabular-nums leading-tight">{formatPrice(price * activeQty)}</p>
        </div>
        {wishlistOn && (
          <IconButton
            icon={FiHeart}
            label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
            onClick={handleSave}
            size={44}
            className={cx('border border-gray-300', saved && 'text-discount-600')}
          />
        )}
        <div className="flex-1 min-w-0">{renderPrimaryAction(true)}</div>
        {!outOfStock && (
          <Button size="lg" variant={inCart ? 'filled' : 'dark'} icon={FiZap} onClick={handleBuyNow} className="px-3 text-sm">
            Buy
          </Button>
        )}
      </div>
    </div>
  );
};

export default Product;
