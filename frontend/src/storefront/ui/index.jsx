// BigMol storefront UI kit — Material 3 roles on paper neutrals with one ink accent.
// Every size sits on a 4px grid; motion is colour/opacity only, 150–250ms.
import { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { FiArrowLeft, FiChevronLeft, FiChevronRight, FiLoader, FiMinus, FiPlus, FiSearch, FiShoppingBag, FiStar, FiX } from 'react-icons/fi';
import { debounce, formatPrice } from '../../shared/utils/helpers';
import { useCartStore, useUIStore } from '../../shared/store/useStore';

const cx = (...parts) => parts.filter(Boolean).join(' ');
export { cx };

export const useIsDesktop = (query = '(min-width: 768px)') => {
  const [matches, setMatches] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false));
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia(query);
    const sync = () => setMatches(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [query]);
  return matches;
};

/** Renders `<h2>` below 768px where PageHeader renders `<h1>`, and `<h1>` at `md:`+. */
export const PortalHeading = ({ className, children, ...rest }) => {
  const desktop = useIsDesktop();
  const Tag = desktop ? 'h1' : 'h2';
  return (
    <Tag className={className} {...rest}>
      {children}
    </Tag>
  );
};

/* ---------------- Buttons ---------------- */

const BUTTON_VARIANTS = {
  filled: 'bg-primary-600 text-white hover:bg-primary-700 disabled:bg-gray-200 disabled:text-gray-400',
  tonal: 'bg-primary-50 text-primary-800 hover:bg-primary-100 disabled:bg-gray-100 disabled:text-gray-400',
  outlined: 'bg-white text-gray-900 border border-gray-300 hover:bg-gray-50 disabled:text-gray-400',
  text: 'text-primary-700 hover:bg-primary-50 disabled:text-gray-400',
  dark: 'bg-gray-900 text-white hover:bg-gray-800 disabled:bg-gray-200 disabled:text-gray-400',
  danger: 'bg-white text-discount-600 border border-discount-200 hover:bg-discount-50',
};

const BUTTON_SIZES = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 sm:px-6 text-[15px] gap-2',
};

export const Button = forwardRef(function Button(
  { as: As = 'button', variant = 'filled', size = 'md', loading = false, icon: Icon, trailingIcon: Trailing, block, wrap = false, className, children, disabled, type, ...rest },
  ref,
) {
  const props = As === 'button' ? { type: type || 'button', disabled: disabled || loading } : {};
  return (
    <As
      ref={ref}
      className={cx(
        'inline-flex items-center justify-center rounded-full font-medium transition-[background-color,border-color,color,transform,box-shadow] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] active:scale-[0.97] disabled:cursor-not-allowed select-none touch-manipulation max-w-full min-w-0',
        variant === 'filled' && 'bm-btn-shine',
        !wrap && 'whitespace-nowrap',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        block && 'w-full',
        className,
      )}
      {...props}
      {...rest}
    >
      {loading ? <FiLoader className="animate-spin text-[1.1em] flex-shrink-0" aria-hidden /> : Icon ? <Icon className="text-[1.1em] flex-shrink-0" aria-hidden /> : null}
      <span className={cx('min-w-0', !wrap && 'truncate')}>{children}</span>
      {Trailing && !loading ? <Trailing className="text-[1.1em] flex-shrink-0" aria-hidden /> : null}
    </As>
  );
});

export const IconButton = forwardRef(function IconButton({ icon: Icon, label, className, badge, size = 40, variant = 'light', ...rest }, ref) {
  const fullLabel = badge ? `${label} (${badge > 99 ? '99+' : badge})` : label;
  const variantCls =
    variant === 'dark'
      ? 'rounded-full text-white/75 hover:bg-white/10 hover:text-white'
      : variant === 'nav'
        ? 'rounded-lg text-gray-700 hover:bg-black hover:text-white'
        : 'rounded-full text-gray-700 hover:bg-gray-100 hover:text-gray-900';
  return (
    <button
      ref={ref}
      type="button"
      className={cx(
        'relative inline-flex items-center justify-center transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] active:scale-90 flex-shrink-0 touch-manipulation',
        variantCls,
        className,
      )}
      style={{ width: size, height: size }}
      {...rest}
    >
      <Icon className="text-[20px]" strokeWidth={1.75} aria-hidden="true" />
      <span className="sr-only">{fullLabel}</span>
      {badge ? <Badge count={badge} className="absolute top-0.5 right-0.5" ariaHidden /> : null}
    </button>
  );
});

export const Badge = ({ count, className, tone = 'ink', ariaHidden = false }) => (
  <span
    aria-hidden={ariaHidden || undefined}
    className={cx(
      'min-w-[16px] h-4 px-1 rounded-full text-white text-[10px] leading-4 text-center font-semibold tabular-nums pointer-events-none',
      tone === 'red' ? 'bg-discount-600' : 'bg-primary-600',
      className,
    )}
  >
    {count > 99 ? '99+' : count}
  </span>
);

/* ---------------- Status stamp (signature) ---------------- */

const STAMP_TONES = {
  ink: 'text-primary-700 bg-primary-50',
  green: 'text-success-700 bg-success-50',
  amber: 'text-amber-800 bg-amber-50',
  red: 'text-discount-600 bg-discount-50',
  neutral: 'text-gray-600 bg-gray-100',
};

export const Stamp = ({ tone = 'neutral', children, className }) => (
  <span className={cx('stamp flex-shrink-0', STAMP_TONES[tone], className)}>{children}</span>
);

/* ---------------- Form fields ---------------- */

export const Field = ({ label, hint, error, children, id, optional, className }) => {
  const msgId = id ? `${id}-msg` : undefined;
  return (
    <div className={cx('min-w-0', className)}>
      {label && (
        <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] font-medium text-gray-800">
          <span className="truncate">{label}</span>
          {optional && <span className="text-xs font-normal text-gray-600 flex-shrink-0">Optional</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={msgId} className="mt-1.5 text-xs text-discount-600 break-words" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="mt-1.5 text-xs text-gray-600 break-words">{hint}</p>
      ) : null}
    </div>
  );
};

export const Input = forwardRef(function Input({ label, hint, error, optional, className, leading: Leading, trailing, id, ...rest }, ref) {
  const auto = useId();
  const inputId = id || auto;
  const describedBy = error || hint ? `${inputId}-msg` : undefined;
  return (
    <Field label={label} hint={hint} error={error} id={inputId} optional={optional} className={className}>
      <div className="relative">
        {Leading && <Leading className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 text-lg pointer-events-none" aria-hidden />}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          className={cx(
            'w-full min-w-0 h-12 rounded-xl border bg-white px-4 text-[15px] text-gray-900 placeholder:text-gray-500 transition-colors duration-150 disabled:bg-gray-100 disabled:text-gray-600',
            error ? 'border-discount-500' : 'border-gray-300',
            Leading && 'pl-11',
            trailing && 'pr-12',
          )}
          {...rest}
        />
        {trailing && <div className="absolute right-1 top-1/2 -translate-y-1/2">{trailing}</div>}
      </div>
    </Field>
  );
});

export const Select = forwardRef(function Select({ label, hint, error, className, children, id, ...rest }, ref) {
  const auto = useId();
  const selectId = id || auto;
  const describedBy = error || hint ? `${selectId}-msg` : undefined;
  return (
    <Field label={label} hint={hint} error={error} id={selectId} className={className}>
      <select
        ref={ref}
        id={selectId}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        className={cx(
          'w-full min-w-0 h-12 rounded-xl border bg-white px-4 text-[15px] text-gray-900 transition-colors duration-150 disabled:bg-gray-100 disabled:text-gray-600 appearance-none pr-10 bg-no-repeat',
          error ? 'border-discount-500' : 'border-gray-300',
        )}
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%235B5952' stroke-width='1.75' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
          backgroundPosition: 'right 14px center',
        }}
        {...rest}
      >
        {children}
      </select>
    </Field>
  );
});

export const Textarea = forwardRef(function Textarea({ label, hint, error, className, id, ...rest }, ref) {
  const auto = useId();
  const tId = id || auto;
  const describedBy = error || hint ? `${tId}-msg` : undefined;
  return (
    <Field label={label} hint={hint} error={error} id={tId} className={className}>
      <textarea
        ref={ref}
        id={tId}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        className={cx(
          'w-full min-w-0 rounded-xl border bg-white px-4 text-[15px] text-gray-900 placeholder:text-gray-500 transition-colors duration-150 disabled:bg-gray-100 disabled:text-gray-600 h-auto min-h-[96px] py-3 resize-y',
          error ? 'border-discount-500' : 'border-gray-300',
        )}
        {...rest}
      />
    </Field>
  );
});

/** Six single-digit boxes; supports paste and backspace navigation. */
export const OtpInput = ({ value, onChange, length = 6, autoFocus = true }) => {
  const refs = useRef([]);
  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);

  const set = (i, digit) => {
    const next = [...value];
    next[i] = digit;
    onChange(next);
  };

  return (
    <div
      className="grid grid-cols-6 gap-1.5 sm:gap-3"
      onPaste={(e) => {
        const text = e.clipboardData.getData('text').trim();
        if (new RegExp(`^\\d{${length}}$`).test(text)) {
          e.preventDefault();
          onChange(text.split(''));
          refs.current[length - 1]?.focus();
        }
      }}
    >
      {Array.from({ length }).map((_, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          value={value[i] || ''}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '');
            // Phones autofill the whole SMS code into one box
            if (digits.length >= length) {
              onChange(digits.slice(0, length).split(''));
              refs.current[length - 1]?.focus();
              return;
            }
            if (e.target.value && !digits) return;
            const v = digits.slice(-1);
            set(i, v);
            if (v && i < length - 1) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus();
          }}
          className="w-full h-12 sm:h-14 rounded-xl border border-gray-300 bg-white text-center text-lg sm:text-xl font-semibold text-gray-900 tabular-nums px-0"
        />
      ))}
    </div>
  );
};

/* ---------------- Commerce atoms ---------------- */

export const Price = ({ value, original, size = 'md', tone = 'default', className }) => {
  const sizes = {
    xs: 'text-sm',
    sm: 'text-[15px]',
    md: 'text-lg',
    lg: 'text-2xl',
    xl: 'text-2xl sm:text-[28px] sm:leading-9',
  };
  const off = original && original > value ? Math.round(((original - value) / original) * 100) : 0;
  return (
    <div className={cx('flex items-baseline gap-x-2 gap-y-0.5 flex-wrap tabular-nums min-w-0', className)}>
      <span className={cx(sizes[size] || sizes.md, 'font-semibold', tone === 'sale' ? 'text-discount-600' : 'text-gray-900')}>
        {formatPrice(value)}
      </span>
      {off > 0 && (
        <>
          <span className="text-xs sm:text-[13px] text-gray-600 line-through">{formatPrice(original)}</span>
          <span className="text-xs sm:text-[13px] font-medium text-success-600">{off}% off</span>
        </>
      )}
    </div>
  );
};

export const Rating = ({ value, count, className }) => {
  if (!value) return null;
  return (
    <span className={cx('inline-flex items-center gap-1 text-xs sm:text-[13px] text-gray-700 tabular-nums', className)}>
      <FiStar className="text-amber-500 fill-amber-500 text-xs flex-shrink-0" aria-hidden />
      <span className="font-medium">{Number(value).toFixed(1)}</span>
      {count ? <span className="text-gray-600">({count.toLocaleString('en-IN')})</span> : null}
    </span>
  );
};

export const QtyStepper = ({ value, onChange, min = 1, max = 99, size = 'md' }) => {
  const h = size === 'sm' ? 'h-8' : 'h-10';
  const w = size === 'sm' ? 'w-8' : 'w-10';
  return (
    <div className={cx('inline-flex items-center rounded-full border border-gray-300 bg-white flex-shrink-0', h)}>
      <button
        type="button"
        aria-label="Decrease quantity"
        onClick={() => onChange(value - 1)}
        disabled={value <= min && min > 0}
        className={cx(w, h, 'inline-flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 disabled:text-gray-300 touch-manipulation')}
      >
        <FiMinus aria-hidden />
      </button>
      <span className="min-w-[28px] text-center text-sm font-medium tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        className={cx(w, h, 'inline-flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 disabled:text-gray-300 touch-manipulation')}
      >
        <FiPlus aria-hidden />
      </button>
    </div>
  );
};

export const Chip = ({ selected, children, className, ...rest }) => (
  <button
    type="button"
    aria-pressed={!!selected}
    className={cx(
      'h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border text-[13px] whitespace-nowrap transition-colors duration-150 touch-manipulation flex-shrink-0',
      selected ? 'bg-primary-50 border-primary-300 text-primary-800 font-medium' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50',
      className,
    )}
    {...rest}
  >
    {children}
  </button>
);

/* ---------------- Surfaces ---------------- */

export const Card = ({ as: As = 'div', className, children, ...rest }) => (
  <As className={cx('bg-white rounded-2xl border border-gray-200 min-w-0', className)} {...rest}>
    {children}
  </As>
);

export const Divider = ({ className }) => <hr className={cx('border-0 h-px bg-gray-200', className)} />;

export const SectionHeader = ({ title, subtitle, action, to, right, className }) => (
  <div className={cx('flex items-end justify-between gap-3 mb-3 sm:mb-4', className)}>
    <div className="min-w-0 flex-1">
      <h2 className="text-base sm:text-xl font-semibold text-gray-900 truncate">{title}</h2>
      {subtitle && <p className="hidden sm:block text-[13px] text-gray-600 mt-0.5 line-clamp-2">{subtitle}</p>}
    </div>
    <div className="flex items-center gap-2 flex-shrink-0">
      {right}
      {to && (
        <Link to={to} className="min-h-[44px] sm:min-h-0 -my-2 sm:my-0 inline-flex items-center gap-0.5 text-sm font-medium text-primary-700 hover:text-primary-800 whitespace-nowrap">
          {action || 'See all'}
          <FiChevronRight aria-hidden />
        </Link>
      )}
    </div>
  </div>
);

/**
 * Page title row.
 * Renders a single semantic `<h1>` matching the active breakpoint (`< 768px` mobile bar, `>= 768px` desktop/tablet header).
 */
export const PageHeader = ({ title, subtitle, back = true, actions, backTo, fallbackBackTo, showShopActions = true }) => {
  const navigate = useNavigate();
  const cartCount = useCartStore((s) => s.getItemCount());
  const toggleCart = useUIStore((s) => s.toggleCart);
  const desktop = useIsDesktop();

  useEffect(() => {
    if (title) document.title = `${title} · BigMol`;
  }, [title]);

  const handleBack = () => {
    if (backTo) {
      navigate(backTo);
      return;
    }
    const hasHistory = typeof window !== 'undefined' && Number(window.history.state?.idx) > 0;
    if (!hasHistory && fallbackBackTo) {
      navigate(fallbackBackTo);
      return;
    }
    navigate(-1);
  };

  if (!desktop) {
    return (
      <div className="md:hidden bg-white border-b border-gray-200">
        <div className={cx('h-14 flex items-center gap-1.5 pr-2', back ? 'pl-2' : 'pl-4')}>
          {back && <IconButton icon={FiArrowLeft} label="Back" onClick={handleBack} />}
          <div className="flex-1 min-w-0">
            <h1 className="text-base font-semibold text-gray-900 truncate">{title}</h1>
          </div>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            {actions}
            {showShopActions && (
              <>
                <Link
                  to="/search"
                  aria-label="Search products"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100"
                >
                  <FiSearch className="text-[19px]" aria-hidden />
                </Link>
                <IconButton icon={FiShoppingBag} label="Cart" badge={cartCount} onClick={toggleCart} data-cart-icon />
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="hidden md:block max-w-[1320px] mx-auto px-6 lg:px-8 pt-6 lg:pt-8 pb-5 lg:pb-6">
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl lg:text-[28px] lg:leading-9 font-semibold text-gray-900 break-words">{title}</h1>
          {subtitle && <p className="mt-1 text-sm lg:text-[15px] text-gray-600 break-words">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
      </div>
    </div>
  );
};

export const EmptyState = ({ icon: Icon, title, body, action }) => (
  <div className="flex flex-col items-center text-center px-5 py-12 sm:py-20">
    {Icon && (
      <div className="w-14 h-14 rounded-2xl bg-gray-100 text-gray-600 flex items-center justify-center mb-4">
        <Icon className="text-2xl" strokeWidth={1.5} aria-hidden />
      </div>
    )}
    <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
    {body && <p className="mt-1.5 text-sm sm:text-[15px] text-gray-600 max-w-sm break-words">{body}</p>}
    {action && <div className="mt-6">{action}</div>}
  </div>
);

export const Skeleton = ({ className }) => <div className={cx('bg-gray-200/70 rounded-lg animate-pulse', className)} />;

export const Spinner = ({ label = 'Loading' }) => (
  <div className="flex items-center justify-center py-20 text-gray-600 gap-2 text-sm" role="status">
    <FiLoader className="animate-spin" aria-hidden />
    {label}
  </div>
);

/* ---------------- Sheet / dialog ---------------- */

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Bottom sheet on mobile, side panel (`side="right"`) or centred dialog on
 * desktop. Manages focus entry, Tab trapping, Escape dismissal, focus return, and body scroll lock.
 */
export const Sheet = ({ open, onClose, title, children, footer, side = 'center', width = 480 }) => {
  const titleId = useId();
  const panelRef = useRef(null);
  const returnFocusRef = useRef(null);
  // Callers often pass an inline onClose; keep it in a ref so typing (which re-renders) doesn't re-run focus setup.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusFirst = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR));
      (focusables[0] || panel).focus({ preventScroll: true });
    });

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(panelRef.current.querySelectorAll(FOCUSABLE_SELECTOR));
        if (!focusables.length) {
          e.preventDefault();
          panelRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(focusFirst);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      returnFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  const desktop =
    side === 'right'
      ? 'md:inset-y-0 md:right-0 md:left-auto md:bottom-auto md:top-0 md:h-full md:max-h-none md:rounded-none md:rounded-l-2xl'
      : 'md:left-1/2 md:top-1/2 md:bottom-auto md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:max-h-[85vh]';

  return createPortal(
    <div
      className="fixed inset-0 z-[10050]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      aria-label={!title ? 'Dialog' : undefined}
    >
      <div className="absolute inset-0 bg-gray-950/45 sheet-scrim" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cx(
          'absolute inset-x-0 bottom-0 max-h-[92vh] max-w-full bg-white rounded-t-3xl flex flex-col sheet-panel overflow-hidden outline-none',
          side === 'right' ? 'sheet-panel-right' : '',
          desktop,
        )}
        style={{ '--sheet-w': `${width}px` }}
      >
        <div className="md:hidden pt-2 pb-1 flex justify-center flex-shrink-0" aria-hidden="true">
          <span className="w-8 h-1 rounded-full bg-gray-300" />
        </div>
        {title && (
          <div className="flex items-center justify-between gap-2 pl-5 pr-2 h-14 flex-shrink-0 border-b border-gray-100">
            <h2 id={titleId} className="text-base font-semibold text-gray-900 truncate">{title}</h2>
            <IconButton icon={FiX} label="Close" onClick={onClose} />
          </div>
        )}
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-5 py-4">{children}</div>
        {footer && (
          <div className="flex-shrink-0 border-t border-gray-200 px-4 sm:px-5 pt-3 bg-white" style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

/** Horizontally scrolling row with desktop prev/next arrow buttons when overflowing. */
export const Rail = ({ children, className, showArrows = false }) => {
  const ref = useRef(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const sync = () => {
    const el = ref.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    sync();
    const handleResize = debounce(sync, 120);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      handleResize.cancel();
    };
  }, [children]);

  const scrollBy = (dir) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(260, el.clientWidth * 0.72), behavior: 'smooth' });
  };

  return (
    <div className="relative group/rail">
      <div
        ref={ref}
        onScroll={sync}
        className={cx('-mx-4 px-4 md:mx-0 md:px-0 overflow-x-auto scrollbar-hide snap-x snap-mandatory scroll-px-4', className)}
      >
        <div className="flex items-stretch gap-3 md:gap-4 w-max">{children}</div>
      </div>
      {showArrows && canPrev && (
        <button
          type="button"
          aria-label="Scroll left"
          onClick={() => scrollBy(-1)}
          className="hidden md:flex absolute left-2 top-[42%] -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/95 border border-gray-200 shadow-md text-gray-800 items-center justify-center hover:bg-gray-50 transition-opacity opacity-0 group-hover/rail:opacity-100 focus-visible:opacity-100"
        >
          <FiChevronLeft className="text-lg" aria-hidden />
        </button>
      )}
      {showArrows && canNext && (
        <button
          type="button"
          aria-label="Scroll right"
          onClick={() => scrollBy(1)}
          className="hidden md:flex absolute right-2 top-[42%] -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/95 border border-gray-200 shadow-md text-gray-800 items-center justify-center hover:bg-gray-50 transition-opacity opacity-0 group-hover/rail:opacity-100 focus-visible:opacity-100"
        >
          <FiChevronRight className="text-lg" aria-hidden />
        </button>
      )}
    </div>
  );
};
