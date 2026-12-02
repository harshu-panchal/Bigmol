import { FiHeart, FiShoppingBag, FiStar, FiTrash2 } from "react-icons/fi";
import { Link, useNavigate } from "react-router-dom";
import { useCartStore, useUIStore } from "../store/useStore";
import { useAuthStore } from "../store/authStore";
import { useWishlistStore } from "../store/wishlistStore";
import { formatPrice, getPlaceholderImage } from "../utils/helpers";
import toast from "react-hot-toast";
import LazyImage from "./LazyImage";
import { useState, useRef } from "react";
import useLongPress from "../../modules/UserApp/hooks/useLongPress";
import LongPressMenu from "../../modules/UserApp/components/Mobile/LongPressMenu";
import FlyingItem from "../../modules/UserApp/components/Mobile/FlyingItem";
import { getVariantSignature } from "../utils/variant";

const ProductCard = ({ product, hideRating = false, isFlashSale = false }) => {
  const navigate = useNavigate();
  const productLink = `/product/${product.id}`;
  const { items, addItem, removeItem } = useCartStore();
  const { user } = useAuthStore();
  const triggerCartAnimation = useUIStore((state) => state.triggerCartAnimation);
  const {
    addItem: addToWishlist,
    removeItem: removeFromWishlist,
    isInWishlist,
  } = useWishlistStore();
  
  const displayPrice = product.price;

  const hasNoVariant = (cartItem) => !getVariantSignature(cartItem?.variant || {});
  const isFavorite = isInWishlist(product.id);
  const isInCart = items.some((item) => item.id === product.id && hasNoVariant(item));
  const [isAdding, setIsAdding] = useState(false);
  const [showLongPressMenu, setShowLongPressMenu] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 });
  const [showFlyingItem, setShowFlyingItem] = useState(false);
  const [flyingItemPos, setFlyingItemPos] = useState({
    start: { x: 0, y: 0 },
    end: { x: 0, y: 0 },
  });
  const buttonRef = useRef(null);

  const discountPercent =
    product.originalPrice && product.originalPrice > displayPrice
      ? Math.round(((product.originalPrice - displayPrice) / product.originalPrice) * 100)
      : null;

  const handleAddToCart = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    const hasDynamicAxes =
      Array.isArray(product?.variants?.attributes) &&
      product.variants.attributes.some((attr) => Array.isArray(attr?.values) && attr.values.length > 0);
    const hasSizeVariants = Array.isArray(product?.variants?.sizes) && product.variants.sizes.length > 0;
    const hasColorVariants = Array.isArray(product?.variants?.colors) && product.variants.colors.length > 0;
    if (hasDynamicAxes || hasSizeVariants || hasColorVariants) {
      toast.error("Please select variant on product page");
      navigate(productLink);
      return;
    }

    const isLargeScreen = window.innerWidth >= 1024;
    if (!isLargeScreen) {
      setIsAdding(true);
      const buttonRect = buttonRef.current?.getBoundingClientRect();
      const startX = buttonRect ? buttonRect.left + buttonRect.width / 2 : 0;
      const startY = buttonRect ? buttonRect.top + buttonRect.height / 2 : 0;
      setTimeout(() => {
        const cartBar = document.querySelector("[data-cart-bar]");
        let endX = window.innerWidth / 2;
        let endY = window.innerHeight - 100;
        if (cartBar) {
          const cartRect = cartBar.getBoundingClientRect();
          endX = cartRect.left + cartRect.width / 2;
          endY = cartRect.top + cartRect.height / 2;
        } else {
          const cartIcon = document.querySelector("[data-cart-icon]");
          if (cartIcon) {
            const cartRect = cartIcon.getBoundingClientRect();
            endX = cartRect.left + cartRect.width / 2;
            endY = cartRect.top + cartRect.height / 2;
          }
        }
        setFlyingItemPos({ start: { x: startX, y: startY }, end: { x: endX, y: endY } });
        setShowFlyingItem(true);
      }, 50);
      setTimeout(() => setIsAdding(false), 600);
    }

    const addedToCart = addItem({
      id: product.id,
      name: product.name,
      price: displayPrice,
      image: product.image,
      quantity: 1,
      stockQuantity: product.stockQuantity,
      vendorId: product.vendorId,
      vendorName: product.vendorName,
    });
    if (!addedToCart) return;
    triggerCartAnimation();
    toast.success("Added to cart");
  };

  const handleRemoveFromCart = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    removeItem(product.id, {});
    toast.success("Removed from cart");
  };

  const handleLongPress = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    setShowLongPressMenu(true);
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({ title: product.name, text: `Check out ${product.name}`, url: window.location.origin + productLink });
    } else {
      navigator.clipboard.writeText(window.location.origin + productLink);
      toast.success("Link copied to clipboard");
    }
  };

  const longPressHandlers = useLongPress(handleLongPress, 500);

  const handleFavorite = (e) => {
    e.stopPropagation();
    if (isFavorite) {
      removeFromWishlist(product.id);
      toast.success("Removed from wishlist");
    } else {
      const addedToWishlist = addToWishlist({
        id: product.id,
        name: product.name,
        price: displayPrice,
        image: product.image,
      });
      if (addedToWishlist) toast.success("Added to wishlist");
    }
  };

  const outOfStock = product.stock === "out_of_stock";
  const lowStock =
    isFlashSale && Number.isFinite(product.stockQuantity) && product.stockQuantity > 0 && product.stockQuantity <= 20;

  return (
    <>
      <div
        className="group bg-white rounded-xl overflow-hidden cursor-pointer h-full flex flex-col border border-gray-200 transition-shadow duration-150 hover:shadow-lg"
        {...longPressHandlers}
      >
        {/* Image */}
        <Link to={productLink} className="block relative">
          <div className="w-full aspect-square overflow-hidden bg-gray-100 relative">
            <LazyImage
              src={product.image}
              alt={product.name}
              className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${outOfStock ? "opacity-60" : ""}`}
              onError={(e) => { e.target.src = getPlaceholderImage(300, 300, "Product Image"); }}
            />

            {discountPercent && (
              <span className="absolute top-2 left-2 h-5 px-1.5 inline-flex items-center rounded-md bg-discount-500 text-white text-[11px] font-semibold tabular-nums">
                {discountPercent}% off
              </span>
            )}

            <button
              type="button"
              onClick={handleFavorite}
              aria-label={isFavorite ? "Remove from wishlist" : "Add to wishlist"}
              aria-pressed={isFavorite}
              className="absolute top-1.5 right-1.5 w-8 h-8 flex items-center justify-center bg-white/90 rounded-full text-gray-600 hover:text-gray-900 transition-colors"
            >
              <FiHeart
                className={`text-sm ${isFavorite ? "text-discount-500 fill-discount-500" : ""}`}
              />
            </button>

            {product.rating && !hideRating && (
              <span className="absolute bottom-2 left-2 h-5 inline-flex items-center gap-1 bg-white/95 px-1.5 rounded-md text-[11px] font-medium text-gray-800 tabular-nums">
                <FiStar className="text-[10px] text-amber-500 fill-amber-500" aria-hidden />
                {Number(product.rating).toFixed(1)}
              </span>
            )}
          </div>
        </Link>

        {/* Info */}
        <div className="p-2.5 sm:p-3 flex flex-col flex-1 gap-1">
          {(product.vendorName || product.category || product.unit) && (
            <span className="text-[11px] leading-4 text-gray-500 truncate">
              {product.vendorName || product.category || product.unit}
            </span>
          )}

          <Link to={productLink}>
            <h3 className="text-[13px] sm:text-sm leading-[18px] sm:leading-5 font-medium text-gray-900 line-clamp-2 min-h-[36px] sm:min-h-[40px]">
              {product.name}
            </h3>
          </Link>

          <div className="mt-auto pt-1">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className={`text-[15px] sm:text-base font-semibold tabular-nums ${isFlashSale ? "text-discount-600" : "text-gray-900"}`}>
                {formatPrice(displayPrice)}
              </span>
              {product.originalPrice && product.originalPrice > displayPrice && (
                <span className="text-xs text-gray-400 line-through tabular-nums">
                  {formatPrice(product.originalPrice)}
                </span>
              )}
            </div>
            {lowStock && (
              <p className="text-[11px] leading-4 text-discount-600 mt-0.5 tabular-nums">
                Only {product.stockQuantity} left
              </p>
            )}
          </div>

          {isInCart ? (
            <button
              type="button"
              onClick={handleRemoveFromCart}
              className="mt-2 w-full h-9 rounded-lg text-[13px] font-medium bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 transition-colors flex items-center justify-center gap-1.5"
            >
              <FiTrash2 className="text-sm" aria-hidden />
              Remove
            </button>
          ) : (
            <button
              ref={buttonRef}
              type="button"
              onClick={handleAddToCart}
              disabled={outOfStock || isAdding}
              className={`mt-2 w-full h-9 rounded-lg text-[13px] font-medium transition-colors flex items-center justify-center gap-1.5 ${
                outOfStock
                  ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                  : "bg-primary-600 text-white hover:bg-primary-700"
              }`}
            >
              {!outOfStock && <FiShoppingBag className="text-sm" aria-hidden />}
              {outOfStock ? "Out of stock" : isAdding ? "Adding" : "Add to cart"}
            </button>
          )}
        </div>
      </div>

      <LongPressMenu
        isOpen={showLongPressMenu}
        onClose={() => setShowLongPressMenu(false)}
        position={menuPosition}
        onAddToCart={handleAddToCart}
        onAddToWishlist={handleFavorite}
        onShare={handleShare}
        isInWishlist={isFavorite}
      />

      {showFlyingItem && (
        <FlyingItem
          image={product.image}
          startPosition={flyingItemPos.start}
          endPosition={flyingItemPos.end}
          onComplete={() => setShowFlyingItem(false)}
        />
      )}
    </>
  );
};

export default ProductCard;
