import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiCheck, FiHeart, FiPlus, FiShoppingBag } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { useCartStore } from '../../shared/store/useStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { withMediaWidth } from '../../shared/utils/mediaUrl';
import { hasVariants } from '../lib/catalog';
import { prefetchStorefrontRoute } from '../lib/prefetch';
import { Price, Rating, Skeleton, cx } from '../ui';
import { useFeature } from '../lib/storeSettings';
import { VariantOptionSheet } from './VariantPicker';

/**
 * Product tile. Clean studio frame, legible title & pricing,
 * and an explicit inline Add to cart action (opening option selector when variants exist).
 */
const ProductCard = memo(function ProductCard({ product, sale = false, eager = false, className }) {
  const addItem = useCartStore((s) => s.addItem);
  const cartQty = useCartStore((s) => {
    let total = 0;
    for (const i of s.items) {
      if (String(i.id) === String(product.id)) total += Number(i.quantity) || 1;
    }
    return total;
  });
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const saved = useWishlistStore((s) =>
    Boolean(isAuthenticated && s.hasFetched && s.items.some((i) => String(i.id) === String(product.id))),
  );
  const addToWishlist = useWishlistStore((s) => s.addItem);
  const removeFromWishlist = useWishlistStore((s) => s.removeItem);
  const wishlistOn = useFeature('wishlistEnabled');
  const [imgFailed, setImgFailed] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const link = `/product/${product.id}`;
  const price = product.price;
  const outOfStock = product.stock === 'out_of_stock' || (Number.isFinite(product.stockQuantity) && product.stockQuantity <= 0);
  const withOptions = hasVariants(product);
  const discountPct = product.originalPrice > price && price > 0 ? Math.round(((product.originalPrice - price) / product.originalPrice) * 100) : 0;

  const handleAdd = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (outOfStock) return;
    if (withOptions) {
      setPickerOpen(true);
      return;
    }
    const added = addItem({
      id: product.id,
      name: product.name,
      price,
      image: product.image,
      quantity: 1,
      stockQuantity: product.stockQuantity,
      vendorId: product.vendorId,
      vendorName: product.vendorName,
    });
    if (added) toast.success('Added to cart');
  };

  const handleSave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (saved) {
      removeFromWishlist(product.id);
      toast('Removed from wishlist');
    } else if (
      addToWishlist({
        id: product.id,
        name: product.name,
        price,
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

  return (
    <article
      onMouseEnter={() => prefetchStorefrontRoute(link)}
      className={cx(
        'group flex flex-col h-full min-w-0 rounded-2xl bg-white border border-gray-200/80 hover:border-gray-300 hover:shadow-[0_14px_30px_-12px_rgba(28,41,98,0.12)] hover:-translate-y-1 transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden',
        className,
      )}
    >
      <div className="relative aspect-square sm:aspect-[4/5] bg-gray-100/80 overflow-hidden">
        <Link to={link} tabIndex={-1} aria-hidden="true" className="block w-full h-full">
          {product.image && !imgFailed ? (
            <img
              src={withMediaWidth(product.image, 400)}
              alt=""
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              onError={() => setImgFailed(true)}
              className={cx(
                'w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]',
                outOfStock && 'opacity-50 grayscale',
              )}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-400">
              <FiShoppingBag className="w-9 h-9" aria-hidden />
            </div>
          )}
        </Link>

        <div className="absolute top-2 left-2 flex flex-col gap-1 items-start pointer-events-none">
          {discountPct > 0 && (
            <span className="h-5 sm:h-6 px-2 inline-flex items-center rounded-full bg-discount-600 text-white text-[10px] sm:text-[11px] font-semibold tabular-nums shadow-sm">
              -{discountPct}%
            </span>
          )}
          {product.flashSale && !outOfStock && (
            <span className="h-5 px-2 inline-flex items-center rounded-full bg-gray-900/90 text-white text-[10px] font-semibold">
              Flash
            </span>
          )}
        </div>

        {wishlistOn && (
          <button
            type="button"
            onClick={handleSave}
            aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
            aria-pressed={saved}
            className="absolute top-2 right-2 w-9 h-9 rounded-full bg-white/95 border border-gray-200/80 flex items-center justify-center text-gray-700 hover:text-gray-900 hover:scale-105 active:scale-90 shadow-sm transition-[transform,color] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] touch-manipulation"
          >
            <FiHeart
              className={cx(
                'text-[16px] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
                saved && 'fill-discount-500 text-discount-500 scale-110',
              )}
              strokeWidth={1.75}
              aria-hidden
            />
          </button>
        )}

        {outOfStock && (
          <span className="absolute left-2 bottom-2 h-6 px-2.5 inline-flex items-center rounded-full bg-white/95 border border-gray-200 text-[11px] font-medium text-gray-700 pointer-events-none">
            Sold out
          </span>
        )}
      </div>

      <div className="flex-1 flex flex-col p-2 sm:p-3 min-w-0">
        {product.vendorName ? (
          <p className="hidden sm:block text-xs text-gray-600 truncate">{product.vendorName}</p>
        ) : null}
        <Link to={link} className="sm:mt-0.5 block min-w-0">
          <h3 className="text-[13px] sm:text-sm font-medium leading-[17px] sm:leading-5 text-gray-900 line-clamp-2 min-h-[34px] sm:min-h-[40px] group-hover:text-primary-700 transition-colors break-words">
            {product.name}
          </h3>
        </Link>

        <Price value={price} original={product.originalPrice} size="sm" tone={sale ? 'sale' : 'default'} className="mt-1.5" />

        {product.rating > 0 && (
          <div className="mt-1 flex items-center gap-1.5 min-w-0">
            <Rating value={product.rating} count={product.reviewCount} />
          </div>
        )}

        <div className="mt-auto pt-2.5">
          {outOfStock ? (
            <button
              type="button"
              disabled
              className="w-full h-9 rounded-xl bg-gray-100 text-gray-500 text-xs font-medium cursor-not-allowed"
            >
              Sold out
            </button>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              className={cx(
                'w-full h-9 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] active:scale-[0.97] whitespace-nowrap touch-manipulation',
                cartQty > 0
                  ? 'bg-primary-600 text-white hover:bg-primary-700'
                  : 'bg-primary-50 text-primary-800 hover:bg-primary-600 hover:text-white',
              )}
            >
              {cartQty > 0 ? (
                <>
                  <FiCheck className="text-[13px] flex-shrink-0" aria-hidden />
                  <span className="truncate">In cart ({cartQty})</span>
                </>
              ) : (
                <>
                  <FiPlus className="text-[14px] flex-shrink-0" aria-hidden />
                  <span className="truncate">Add to cart</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
      {withOptions && pickerOpen && (
        <VariantOptionSheet product={product} open={pickerOpen} onClose={() => setPickerOpen(false)} />
      )}
    </article>
  );
});

export const ProductCardSkeleton = ({ className }) => (
  <div className={cx('flex flex-col h-full w-full rounded-2xl border border-gray-200/70 bg-white overflow-hidden', className)}>
    <Skeleton className="aspect-square sm:aspect-[4/5] rounded-none" />
    <div className="flex-1 flex flex-col p-2 sm:p-3">
      <Skeleton className="h-3 w-1/2" />
      <Skeleton className="mt-2 h-4 w-5/6" />
      <Skeleton className="mt-2 h-4 w-2/3" />
      <div className="mt-auto pt-2.5">
        <Skeleton className="h-9 w-full rounded-xl" />
      </div>
    </div>
  </div>
);

/** Responsive product grid: 2 → 3 → 4 → 5 columns. */
export const ProductGrid = ({ products, loading, sale, eager = false, skeletonCount = 10, className }) => (
  <div className={cx('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-4', className)}>
    {loading
      ? Array.from({ length: skeletonCount }).map((_, i) => <ProductCardSkeleton key={i} />)
      : products.map((p) => <ProductCard key={p.id} product={p} sale={sale} eager={eager} />)}
  </div>
);

/** Fixed-width cards for horizontal rails. */
export const RailCard = ({ eager = false, className, ...props }) => (
  <div className="w-[152px] sm:w-[204px] lg:w-[224px] flex-shrink-0 snap-start flex">
    <ProductCard eager={eager} className={cx('w-full h-full', className)} {...props} />
  </div>
);

export default ProductCard;
