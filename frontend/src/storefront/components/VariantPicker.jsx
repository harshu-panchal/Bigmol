import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiShoppingBag } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { useCartStore } from '../../shared/store/useStore';
import {
  getAvailableStock,
  getInStockDefaultSelection,
  getVariantAxes,
  getVariantImage,
  getVariantStock,
  resolveVariantPrice,
} from '../lib/catalog';
import { Button, Price, Sheet, cx } from '../ui';

/** Option chips selector shared between the product detail page and quick-add card sheet. */
export const VariantPicker = ({ axes, selection, onChange, isAvailable }) => {
  if (!axes.length) return null;
  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {axes.map((axis) => (
        <fieldset key={axis.key} className="min-w-0">
          <legend className="text-sm text-gray-600 mb-2 break-words max-w-full">
            {axis.label}
            {selection?.[axis.key] ? <span className="text-gray-900 font-medium"> · {selection[axis.key]}</span> : null}
          </legend>
          <div className="flex flex-wrap gap-2">
            {axis.values.map((value) => {
              const selected = String(selection?.[axis.key] || '') === String(value);
              const available = isAvailable(axis.key, value);
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  aria-label={available ? undefined : `${value}, out of stock`}
                  onClick={() => {
                    const next = { ...(selection || {}) };
                    if (selected) delete next[axis.key];
                    else next[axis.key] = value;
                    onChange(next);
                  }}
                  className={cx(
                    'min-w-[44px] max-w-full min-h-[40px] px-3.5 py-1.5 rounded-xl border text-sm text-left break-words transition-colors duration-150 touch-manipulation',
                    selected
                      ? available
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-900 bg-gray-100 text-gray-500'
                      : available
                        ? 'border-gray-300 bg-white text-gray-900 hover:border-gray-500'
                        : 'border-gray-200 bg-gray-50 text-gray-400',
                  )}
                >
                  <span className={available ? undefined : 'line-through'}>{value}</span>
                  {!available && (
                    <span className="block text-[10px] leading-tight font-semibold text-discount-600 no-underline">Out of stock</span>
                  )}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
};

/** Quick variant selector sheet opened when clicking Add to cart on a product card with options. */
export const VariantOptionSheet = ({ product, open, onClose }) => {
  const addItem = useCartStore((s) => s.addItem);
  const axes = useMemo(() => getVariantAxes(product?.variants), [product?.variants]);
  const [selection, setSelection] = useState({});

  useEffect(() => {
    if (open && product) {
      setSelection(getInStockDefaultSelection(product, axes));
    }
  }, [open, product, axes]);

  if (!product) return null;

  const activeStock = getAvailableStock(product, selection);
  const activePrice = resolveVariantPrice(product, selection);
  const activeImage = getVariantImage(product, selection) || product.image;
  const outOfStock = activeStock <= 0;
  const missingAxis = axes.find((a) => !selection?.[a.key]);

  const isAvailable = (key, value) => {
    const s = getVariantStock(product, { ...selection, [key]: value });
    return s === null ? true : s > 0;
  };

  const handleConfirm = () => {
    if (missingAxis) {
      toast.error(`Choose a ${missingAxis.label.toLowerCase()}`);
      return;
    }
    if (outOfStock) {
      toast.error('This option is out of stock');
      return;
    }
    const added = addItem({
      id: product.id,
      name: product.name,
      price: activePrice,
      image: activeImage,
      quantity: 1,
      variant: selection,
      stockQuantity: activeStock,
      vendorId: product.vendorId,
      vendorName: product.vendorName,
    });
    if (added) {
      toast.success('Added to cart');
      onClose?.();
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Choose options"
      footer={
        <Button size="lg" variant="dark" block icon={FiShoppingBag} disabled={outOfStock} onClick={handleConfirm}>
          {outOfStock ? 'Out of stock' : 'Add to cart'}
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3.5 pb-4 border-b border-gray-100">
          <div className="w-16 h-16 rounded-xl bg-gray-100 border border-gray-200/80 overflow-hidden flex-shrink-0 flex items-center justify-center">
            {activeImage ? (
              <img src={activeImage} alt="" className="w-full h-full object-cover" />
            ) : (
              <FiShoppingBag className="w-6 h-6 text-gray-400" aria-hidden />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-gray-900 line-clamp-2 break-words">{product.name}</p>
            <Price value={activePrice} original={product.originalPrice} size="sm" className="mt-1" />
            <p className={cx('text-xs mt-1 font-medium', outOfStock ? 'text-discount-600' : 'text-gray-500')}>
              {outOfStock ? 'Out of stock' : activeStock <= 5 ? `Only ${activeStock} left` : 'In stock'}
            </p>
          </div>
        </div>

        <VariantPicker axes={axes} selection={selection} onChange={setSelection} isAvailable={isAvailable} />

        <div className="pt-1">
          <Link
            to={`/product/${product.id}`}
            onClick={onClose}
            className="text-xs font-semibold text-primary-700 hover:underline"
          >
            View full product details
          </Link>
        </div>
      </div>
    </Sheet>
  );
};
