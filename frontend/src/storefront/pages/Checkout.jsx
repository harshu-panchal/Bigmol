import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FiCalendar, FiCheck, FiChevronDown, FiChevronUp, FiCreditCard, FiLock, FiPlus, FiShoppingBag, FiTag, FiTruck } from 'react-icons/fi';
import api from '../../shared/utils/api';
import { useCartStore } from '../../shared/store/useStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { useOrderStore } from '../../shared/store/orderStore';
import { formatPrice } from '../../shared/utils/helpers';
import { asList, unwrap } from '../lib/catalog';
import { Container } from '../layout/StoreLayout';
import { AddressForm, AddressSummary, EMPTY_ADDRESS, validateAddress } from '../components/Blocks';
import { CartLine } from '../components/CartSheet';
import { payForOrder } from '../lib/razorpay';
import { Button, Card, EmptyState, Input, PageHeader, Sheet, Skeleton, cx } from '../ui';
import { computeTax, useStoreSettings } from '../lib/storeSettings';

const EMI_PROVIDERS = [
  { id: 'bajaj', name: 'Bajaj Finserv', note: 'No-cost EMI' },
  { id: 'tvs', name: 'TVS Credit', note: 'Instant approval' },
];
const PAYMENT_METHODS = [
  { id: 'online', name: 'Pay now', note: 'UPI, cards, net banking, wallets', icon: FiCreditCard },
  { id: 'emi', name: 'EMI', note: 'Split into monthly payments', icon: FiCalendar },
  { id: 'cod', name: 'Cash on delivery', note: 'Pay the rider when it arrives', icon: FiTruck },
];

const Step = ({ n, title, done, children, action }) => (
  <Card className="p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
      <h2 className="flex items-center gap-2.5 sm:gap-3 text-base sm:text-[17px] font-semibold text-gray-900 min-w-0">
        <span className={cx('w-7 h-7 rounded-full text-[13px] flex items-center justify-center flex-shrink-0', done ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700')}>
          {done ? <FiCheck aria-hidden /> : n}
        </span>
        <span className="truncate">{title}</span>
      </h2>
      {action}
    </div>
    {children}
  </Card>
);

const RadioCard = ({ checked, onChange, title, note, icon: Icon, name, value }) => (
  <label
    className={cx(
      'flex items-center gap-3 sm:gap-4 p-3.5 sm:p-4 rounded-xl border cursor-pointer transition-colors min-w-0 focus-within:ring-2 focus-within:ring-primary-600 focus-within:ring-offset-1',
      checked ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300',
    )}
  >
    <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="sr-only" />
    <span className={cx('w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0', checked ? 'border-gray-900' : 'border-gray-400')}>
      {checked && <span className="w-2.5 h-2.5 rounded-full bg-gray-900" />}
    </span>
    <span className="flex-1 min-w-0">
      <span className="block text-sm sm:text-[15px] font-medium text-gray-900 break-words">{title}</span>
      {note && <span className="block text-xs sm:text-[13px] text-gray-600 mt-0.5 break-words">{note}</span>}
    </span>
    {Icon && <Icon className="text-lg text-gray-500 flex-shrink-0" aria-hidden />}
  </label>
);

const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
const arrives = (eta) => {
  if (!eta?.from) return '';
  const a = fmtDay(eta.from);
  const b = fmtDay(eta.to);
  return a === b ? `Arrives ${a}` : `Arrives ${a} – ${b}`;
};

/** What each seller charges for delivery and when it arrives. */
const DeliveryOptions = ({ quote, loading, hasPin }) => {
  if (!quote) {
    return loading ? (
      <div className="h-[72px] rounded-xl bg-gray-100 animate-pulse" aria-label="Loading delivery options" />
    ) : (
      <p className="text-sm text-gray-500">Add an address to see delivery options.</p>
    );
  }
  const sellers = Object.values(quote.details || {});
  return (
    <div className="space-y-4">
      {!hasPin && <p className="text-[13px] text-gray-500">Add a PIN code to your address for exact charges and dates.</p>}
      <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200">
        {sellers.map((v) => (
          <li key={v.vendorId} className="px-3.5 sm:px-4 py-3 text-sm min-w-0">
            <div className="flex items-start justify-between gap-3">
              <span className="font-medium text-gray-900 break-words min-w-0 flex-1">{v.vendorName}</span>
              <span className={cx('tabular-nums flex-shrink-0', v.deliverable ? 'text-gray-900 font-medium' : 'text-discount-600 font-medium')}>
                {!v.deliverable ? 'Not deliverable' : v.amount > 0 ? formatPrice(v.amount) : 'Free'}
              </span>
            </div>
            {v.deliverable ? (
              <p className="mt-0.5 text-xs sm:text-[13px] text-gray-500 break-words">
                {arrives(v.eta)}
                {v.freeReason && v.amount === 0 ? ` · ${v.freeReason}` : ''}
                {v.amount > 0 && v.amountToFree > 0 ? ` · add ${formatPrice(v.amountToFree)} from this seller for free delivery` : ''}
              </p>
            ) : (
              <p className="mt-0.5 text-xs sm:text-[13px] text-discount-600 break-words">{v.reason} Remove these items or use another address.</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

const Checkout = () => {
  const navigate = useNavigate();
  const items = useCartStore((s) => s.items);
  const getTotal = useCartStore((s) => s.getTotal);
  const clearCart = useCartStore((s) => s.clearCart);
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const addresses = useAddressStore((s) => s.addresses);
  const addressesLoading = useAddressStore((s) => s.isLoading);
  const getDefaultAddress = useAddressStore((s) => s.getDefaultAddress);
  const addAddress = useAddressStore((s) => s.addAddress);
  const fetchAddresses = useAddressStore((s) => s.fetchAddresses);
  const createOrder = useOrderStore((s) => s.createOrder);

  const [shippingAddress, setShippingAddress] = useState(() => getDefaultAddress() || null);
  const [addressSheet, setAddressSheet] = useState(false);
  const [draft, setDraft] = useState(EMPTY_ADDRESS);
  const [draftErrors, setDraftErrors] = useState({});
  const [savingAddress, setSavingAddress] = useState(false);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [discount, setDiscount] = useState(0);
  const [applying, setApplying] = useState(false);

  const { payment, orders: orderRules, features, tax: taxSettings } = useStoreSettings((st) => st.settings);
  const [useWallet, setUseWallet] = useState(false);
  const { data: wallet } = useQuery({
    queryKey: ['wallet'],
    enabled: isAuthenticated,
    queryFn: async () => unwrap(await api.get('/user/wallet', { params: { limit: 1 }, silent: true })),
    staleTime: 30 * 1000,
  });
  const walletBalance = Number(wallet?.balance || 0);
  const onlineOn = payment.onlineEnabled !== false;
  // Wallet balance is spent first and the rest is paid online, so it needs online payments switched on.
  const walletUsable = walletBalance > 0 && onlineOn;
  const methods = useMemo(
    () => PAYMENT_METHODS.filter((m) => payment[{ online: 'onlineEnabled', cod: 'codEnabled', emi: 'emiEnabled' }[m.id]] !== false)
      .filter((m) => !useWallet || m.id === 'online'),
    [payment, useWallet],
  );
  const couponsOn = features.couponCodesEnabled !== false;
  const [paymentMethod, setPaymentMethod] = useState('online');
  const [quote, setQuote] = useState(null);
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingError, setShippingError] = useState(false);
  const shippingOption = 'standard'; // only standard delivery is offered
  const [emiProvider, setEmiProvider] = useState('bajaj');
  const [emiTenure, setEmiTenure] = useState(3);
  const [placing, setPlacing] = useState(false);

  const { data: availableCoupons = [] } = useQuery({
    queryKey: ['coupons-available'],
    enabled: couponsOn && items.length > 0,
    queryFn: async () => asList(unwrap(await api.get('/coupons/available', { silent: true }))),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchAddresses().then(() => {
      const def = getDefaultAddress();
      if (def) setShippingAddress(def);
    });
  }, [isAuthenticated, fetchAddresses, getDefaultAddress]);

  useEffect(() => {
    if (methods.length && !methods.some((m) => m.id === paymentMethod)) setPaymentMethod(methods[0].id);
  }, [methods, paymentMethod]);

  const subtotal = useMemo(() => getTotal(), [items, getTotal]);
  const gst = computeTax(subtotal - discount, taxSettings);
  const serverTax = quote && Number.isFinite(Number(quote.tax)) ? Number(quote.tax) : null;
  const tax = serverTax ?? gst.tax;
  const taxAdded = gst.inclusive ? 0 : tax;
  const shipping = Number(quote?.shipping || 0);
  const codCharge = paymentMethod === 'cod' ? Number(quote?.codChargeIfCod || 0) : 0;
  const total = Math.round((subtotal + shipping + codCharge + taxAdded - discount) * 100) / 100;
  // Same rule as the server: Razorpay can't charge under ₹1, so leave at least that much to pay online.
  const walletRaw = useWallet && walletUsable ? Math.floor(Math.min(walletBalance, total) * 100) / 100 : 0;
  const walletApplied = total - walletRaw > 0 && total - walletRaw < 1 ? Math.max(0, Math.floor((total - 1) * 100) / 100) : walletRaw;
  const payNow = Math.round((total - walletApplied) * 100) / 100;
  const walletCoversAll = walletApplied > 0 && payNow <= 0;
  const undeliverable = quote && quote.deliverable === false ? quote.undeliverable || [] : [];
  const codBlocked = paymentMethod === 'cod' && quote && quote.codAllowed === false;
  const minimumOrder = Number(orderRules.minimumOrderValue || 0);
  const belowMinimum = minimumOrder > 0 && subtotal < minimumOrder;

  const shippingKey = JSON.stringify([
    items.map((i) => [i.productId || i.id, i.quantity, i.variant]),
    shippingAddress?.zipCode, shippingAddress?.state, shippingAddress?.country,
    appliedCoupon?.type, shippingOption, discount,
  ]);
  useEffect(() => {
    if (!items.length) return undefined;
    const controller = new AbortController();
    setShippingLoading(true);
    setShippingError(false);
    const timer = setTimeout(() => {
      api
        .post(
          '/shipping/estimate',
          {
            items: items.map((i) => ({ productId: i.productId || i.id, quantity: Number(i.quantity || 1), variant: i.variant })),
            shippingAddress: {
              zipCode: shippingAddress?.zipCode || '',
              state: shippingAddress?.state || '',
              city: shippingAddress?.city || '',
              country: shippingAddress?.country || 'India',
            },
            shippingOption,
            paymentMethod: 'cod',
            couponType: appliedCoupon?.type || null,
            couponDiscount: discount || 0,
          },
          { signal: controller.signal },
        )
        .then((res) => {
          if (controller.signal.aborted) return;
          const data = res?.data || {};
          setShippingError(false);
          setQuote(data);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setQuote(null);
          setShippingError(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) setShippingLoading(false);
        });
    }, 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shippingKey]);
  const downPayment = 0; // EMI is financed in full through Razorpay (Bajaj / TVS)
  const installment = paymentMethod === 'emi' ? Math.round((total - downPayment) / emiTenure) : 0;
  const itemCount = items.reduce((n, i) => n + i.quantity, 0);

  const applyCoupon = async (overrideCode) => {
    const codeToTry = (overrideCode || couponCode).trim().toUpperCase();
    if (!codeToTry) return;
    setApplying(true);
    try {
      const res = await api.post('/coupons/validate', { code: codeToTry, cartTotal: subtotal });
      setAppliedCoupon(res.data.coupon);
      setDiscount(res.data.discount);
      setCouponCode(codeToTry);
      toast.success('Coupon applied');
    } catch {
      toast.error('That code isn’t valid for this order');
    } finally {
      setApplying(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setDiscount(0);
    setCouponCode('');
  };

  const saveAddress = async () => {
    const errs = validateAddress(draft);
    setDraftErrors(errs);
    if (Object.keys(errs).length) return;
    setSavingAddress(true);
    try {
      await addAddress({
        ...draft,
        name: draft.label || 'Home',
        zipCode: draft.zipCode.trim(),
        state: draft.state.trim(),
        country: 'India',
        isDefault: addresses.length === 0,
      });
      await fetchAddresses();
      const saved = getDefaultAddress() || useAddressStore.getState().addresses.slice(-1)[0];
      if (saved) setShippingAddress(saved);
      toast.success('Address saved');
      setAddressSheet(false);
      setDraft(EMPTY_ADDRESS);
    } catch {
      toast.error('Could not save the address');
    } finally {
      setSavingAddress(false);
    }
  };

  const placeOrder = async () => {
    if (placing) return;
    if (!items.length) return toast.error('Your cart is empty');
    if (!shippingAddress?.address) return toast.error('Choose a delivery address');
    if (belowMinimum) return toast.error(`Minimum order value is ${formatPrice(minimumOrder)}`);
    if (!methods.length) return toast.error('Ordering is paused right now. Please try again later.');
    if (undeliverable.length) return toast.error(undeliverable[0]);
    if (codBlocked) return toast.error(quote.codReasons?.[0] || 'Cash on delivery is not available for this order.');

    setPlacing(true);
    try {
      const order = await createOrder({
        items: items.map((i) => ({
          productId: i.productId || i.id,
          quantity: Number(i.quantity || 1),
          variant: i.variant,
          price: Number(i.price || 0),
          name: i.name,
          image: i.image,
        })),
        shippingAddress: {
          name: (shippingAddress.fullName || shippingAddress.name || '').trim(),
          phone: (shippingAddress.phone || '').replace(/\D/g, '').slice(-10),
          address: (shippingAddress.address || '').trim(),
          city: (shippingAddress.city || '').trim(),
          state: (shippingAddress.state || '').trim(),
          zipCode: (shippingAddress.zipCode || '').trim(),
          country: (shippingAddress.country || 'India').trim(),
          email: (user?.email || '').trim(),
        },
        paymentMethod,
        totalAmount: Number(total || 0),
        shippingOption,
        couponCode: appliedCoupon?.code,
        useWallet: walletApplied > 0,
        emiDetails:
          paymentMethod === 'emi'
            ? { provider: String(emiProvider || '').toLowerCase(), tenure: Number(emiTenure || 0), installment: Number(installment || 0) }
            : undefined,
      });

      const orderId = order.orderId || order.id;
      if (paymentMethod === 'cod' || order.paymentStatus === 'paid') {
        clearCart();
        navigate(`/order-confirmation/${orderId}`);
        return;
      }
      clearCart();
      let result;
      try {
        result = await payForOrder({
          order: { ...order, orderId },
          user,
          description: paymentMethod === 'emi' ? `EMI order · ${emiProvider.toUpperCase()}` : 'Order payment',
        });
      } catch (payErr) {
        toast.error(payErr.message);
        navigate(`/orders/${orderId}`);
        return;
      }
      if (result === 'paid') {
        toast.success('Payment received');
        navigate(`/order-confirmation/${orderId}`);
      } else {
        toast('Payment not finished. You can pay from this page within 30 minutes.');
        navigate(`/orders/${orderId}`);
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Order could not be placed');
      setPlacing(false);
    }
  };

  if (!items.length) {
    return (
      <>
        <PageHeader title="Checkout" showShopActions={false} />
        <EmptyState
          icon={FiShoppingBag}
          title="Nothing to check out"
          body="Add a few products to your cart first."
          action={<Button as={Link} to="/home" variant="tonal">Continue shopping</Button>}
        />
      </>
    );
  }

  const payLabel =
    paymentMethod === 'cod' || walletCoversAll
      ? 'Place order'
      : paymentMethod === 'emi' && downPayment ? `Pay ${formatPrice(downPayment)} now` : `Pay ${formatPrice(payNow)}`;

  const blockReason = !shippingAddress?.address
    ? 'Select or add a delivery address to place your order.'
    : belowMinimum
      ? `Minimum order is ${formatPrice(minimumOrder)} — add ${formatPrice(minimumOrder - subtotal)} more.`
      : undeliverable.length > 0
        ? undeliverable[0]
        : codBlocked
          ? quote?.codReasons?.[0] || 'Cash on delivery is not available for this order.'
          : '';

  const summaryBreakdown = (
    <>
      <ul className="divide-y divide-gray-200 max-h-[420px] overflow-y-auto -mx-1 px-1">
        {items.map((item, i) => (
          <CartLine key={item.cartLineKey || `${item.id}-${i}`} item={item} />
        ))}
      </ul>
      <dl className="mt-4 pt-4 border-t border-gray-200 space-y-2 text-sm tabular-nums">
        <div className="flex justify-between gap-2"><dt className="text-gray-600">Items ({itemCount})</dt><dd className="text-gray-900">{formatPrice(subtotal)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-gray-600">Delivery</dt><dd className="text-gray-900">{shippingLoading && !quote ? '…' : shippingError ? <span className="text-amber-700">Unavailable</span> : shipping ? formatPrice(shipping) : 'Free'}</dd></div>
        {codCharge > 0 && (
          <div className="flex justify-between gap-2"><dt className="text-gray-600">Cash on delivery fee</dt><dd className="text-gray-900">{formatPrice(codCharge)}</dd></div>
        )}
        {discount > 0 && (
          <div className="flex justify-between gap-2"><dt className="text-gray-600 truncate">Coupon {appliedCoupon?.code}</dt><dd className="text-success-600">−{formatPrice(discount)}</dd></div>
        )}
        <div className="flex justify-between gap-2">
          <dt className="text-gray-600">GST{gst.inclusive ? ' · included' : ''}</dt>
          <dd className="text-gray-900">{gst.inclusive ? `(${formatPrice(tax)})` : formatPrice(tax)}</dd>
        </div>
        <div className="flex justify-between gap-2 pt-3 mt-1 border-t border-gray-200 text-base">
          <dt className="font-semibold text-gray-900">Total</dt>
          <dd className="font-semibold text-gray-900">{formatPrice(total)}</dd>
        </div>
        {walletApplied > 0 && (
          <>
            <div className="flex justify-between gap-2"><dt className="text-gray-600">From wallet</dt><dd className="text-success-600">−{formatPrice(walletApplied)}</dd></div>
            <div className="flex justify-between gap-2 font-semibold"><dt className="text-gray-900">To pay</dt><dd className="text-gray-900">{formatPrice(payNow)}</dd></div>
          </>
        )}
        {paymentMethod === 'emi' && (
          <p className="text-[13px] text-gray-500 pt-1">
            {downPayment ? `${formatPrice(downPayment)} now, then ` : ''}
            {emiTenure} × {formatPrice(installment)} a month
          </p>
        )}
      </dl>
    </>
  );

  const summary = (
    <Card className="p-5 sm:p-6">
      <h2 className="text-[17px] font-semibold text-gray-900 mb-2">Order summary</h2>
      {summaryBreakdown}
      {blockReason && (
        <p className="mt-3 text-xs text-discount-600 break-words">{blockReason}</p>
      )}
      <Button
        size="lg"
        block
        className="hidden md:flex mt-5"
        loading={placing}
        disabled={!shippingAddress?.address || belowMinimum || !methods.length || undeliverable.length > 0 || codBlocked}
        onClick={placeOrder}
        icon={paymentMethod === 'cod' ? undefined : FiLock}
      >
        {payLabel}
      </Button>
    </Card>
  );

  return (
    <>
      <PageHeader title="Checkout" subtitle={`${itemCount} ${itemCount === 1 ? 'item' : 'items'} from your cart`} showShopActions={false} />
      <Container className="pt-4 lg:pt-0 pb-36 md:pb-8">
        {/* Mobile collapsible order summary */}
        <div className="lg:hidden mb-4">
          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => setMobileSummaryOpen((o) => !o)}
              aria-expanded={mobileSummaryOpen}
              aria-controls="checkout-mobile-summary"
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left bg-gray-50/70"
            >
              <div className="flex items-center gap-2 min-w-0">
                <FiShoppingBag className="text-primary-600 flex-shrink-0" aria-hidden />
                <span className="text-sm font-semibold text-gray-900 truncate">
                  Order summary ({itemCount} {itemCount === 1 ? 'item' : 'items'})
                </span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-sm font-bold text-gray-900 tabular-nums">{formatPrice(total)}</span>
                {mobileSummaryOpen ? <FiChevronUp className="text-gray-600" aria-hidden /> : <FiChevronDown className="text-gray-600" aria-hidden />}
              </div>
            </button>
            {mobileSummaryOpen && (
              <div id="checkout-mobile-summary" className="px-4 pb-4 pt-2 border-t border-gray-200">
                {summaryBreakdown}
              </div>
            )}
          </Card>
        </div>

        <div className="grid lg:grid-cols-[1fr_400px] gap-4 lg:gap-8 items-start">
          <div className="space-y-4 min-w-0">
            <Step
              n={1}
              title="Delivery address"
              done={!!shippingAddress}
              action={<Button variant="text" size="sm" icon={FiPlus} onClick={() => setAddressSheet(true)}>Add new</Button>}
            >
              {addressesLoading && addresses.length === 0 ? (
                <Skeleton className="h-[116px] rounded-xl" />
              ) : addresses.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setAddressSheet(true)}
                  className="w-full p-6 rounded-xl border border-dashed border-gray-300 text-[15px] text-gray-600 hover:border-gray-400 hover:text-gray-900"
                >
                  Add a delivery address
                </button>
              ) : (
                <div className="space-y-2" role="radiogroup" aria-label="Delivery address">
                  {addresses.map((a) => {
                    const id = a.id || a._id;
                    const checked = String(shippingAddress?.id || shippingAddress?._id) === String(id);
                    return (
                      <label
                        key={id}
                        className={cx(
                          'flex gap-3 sm:gap-4 p-3.5 sm:p-4 rounded-xl border cursor-pointer transition-colors min-w-0 focus-within:ring-2 focus-within:ring-primary-600 focus-within:ring-offset-1',
                          checked ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300',
                        )}
                      >
                        <input type="radio" name="address" className="sr-only" checked={checked} onChange={() => setShippingAddress(a)} />
                        <span className={cx('mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0', checked ? 'border-gray-900' : 'border-gray-400')}>
                          {checked && <span className="w-2.5 h-2.5 rounded-full bg-gray-900" />}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="text-xs font-medium text-gray-600">{a.name || a.label || 'Address'}{a.isDefault ? ' · Default' : ''}</span>
                          <AddressSummary address={a} className="mt-0.5" />
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </Step>

            <Step n={2} title="Delivery" done={Boolean(quote?.deliverable)}>
              <DeliveryOptions
                quote={quote}
                loading={shippingLoading}
                hasPin={Boolean(shippingAddress?.zipCode)}
              />
              {shippingError && (
                <p className="mt-2 text-xs text-amber-700 break-words">
                  Could not estimate delivery charges right now. Final shipping will be confirmed when you place the order.
                </p>
              )}
            </Step>

            <Step n={3} title="Payment" done={Boolean(paymentMethod)}>
              {walletUsable && (
                <label
                  className={cx(
                    'flex items-center gap-3 sm:gap-4 p-3.5 sm:p-4 mb-3 rounded-xl border cursor-pointer transition-colors min-w-0 focus-within:ring-2 focus-within:ring-primary-600 focus-within:ring-offset-1',
                    useWallet ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300',
                  )}
                >
                  <input type="checkbox" className="sr-only" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} />
                  <span className={cx('w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0', useWallet ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-400')}>
                    {useWallet && <FiCheck className="w-3.5 h-3.5" aria-hidden />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm sm:text-[15px] font-medium text-gray-900">Use wallet balance</span>
                    <span className="block text-xs sm:text-[13px] text-gray-600 mt-0.5">
                      {formatPrice(walletBalance)} available
                      {useWallet && !walletCoversAll ? ` · pay the remaining ${formatPrice(payNow)} online` : ''}
                      {useWallet && walletCoversAll ? ' · covers this whole order' : ''}
                    </span>
                  </span>
                </label>
              )}
              {walletCoversAll ? (
                <p className="text-sm text-gray-600">Nothing more to pay. Your wallet covers this order.</p>
              ) : (
              <>
              <div className="space-y-2" role="radiogroup" aria-label="Payment method">
                {methods.length === 0 && <p className="text-sm text-gray-500">No payment methods are available right now.</p>}
                {methods.map((m) => (
                  <RadioCard
                    key={m.id}
                    name="payment"
                    value={m.id}
                    checked={paymentMethod === m.id}
                    onChange={() => setPaymentMethod(m.id)}
                    title={m.name}
                    note={m.id === 'cod' && quote?.codChargeIfCod > 0 ? `${m.note ? `${m.note} · ` : ''}+${formatPrice(quote.codChargeIfCod)} fee` : m.note}
                    icon={m.icon}
                  />
                ))}
              </div>
              {useWallet && (
                <p className="mt-2 text-xs text-gray-500">Wallet balance can be combined with Pay now only.</p>
              )}
              {codBlocked && (
                <p className="mt-3 text-[13px] text-discount-600 break-words">{quote.codReasons?.[0] || 'Cash on delivery is not available for this order.'} Choose another payment method.</p>
              )}
              {paymentMethod === 'emi' && (
                <div className="mt-5 pt-5 border-t border-gray-200 space-y-5">
                  <div>
                    <p className="text-[13px] font-medium text-gray-700 mb-2">Provider</p>
                    <div className="grid sm:grid-cols-3 gap-2">
                      {EMI_PROVIDERS.map((p) => (
                        <RadioCard key={p.id} name="emi" value={p.id} checked={emiProvider === p.id} onChange={() => setEmiProvider(p.id)} title={p.name} note={p.note} />
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[13px] font-medium text-gray-700 mb-2">Months</p>
                    <div className="flex flex-wrap gap-2">
                      {[3, 6, 9, 12].map((m) => (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={emiTenure === m}
                          onClick={() => setEmiTenure(m)}
                          className={cx('h-10 min-w-[56px] px-4 rounded-xl border text-sm tabular-nums transition-colors', emiTenure === m ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 text-gray-800 hover:border-gray-400')}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              </>
              )}
            </Step>

            {couponsOn && (
              <Card className="p-4 sm:p-6">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-gray-900 mb-3">
                  <FiTag className="text-gray-500 flex-shrink-0" aria-hidden />
                  <span>Coupon</span>
                </h2>
                {appliedCoupon ? (
                  <div className="flex items-center justify-between gap-3 min-h-[48px] px-4 py-2 rounded-xl bg-success-50 text-success-700">
                    <span className="text-sm break-words min-w-0">
                      <span className="font-mono font-semibold">{appliedCoupon.code}</span> · {formatPrice(discount)} off
                    </span>
                    <button type="button" className="text-sm font-medium hover:underline flex-shrink-0" onClick={removeCoupon}>Remove</button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col xs:flex-row gap-2">
                      <Input
                        aria-label="Coupon code"
                        placeholder="Enter code"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        className="flex-1"
                      />
                      <Button variant="outlined" size="lg" loading={applying} onClick={() => applyCoupon()} disabled={!couponCode.trim()}>
                        Apply
                      </Button>
                    </div>
                    {availableCoupons.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {availableCoupons.slice(0, 4).map((c) => (
                          <button
                            key={c._id || c.code}
                            type="button"
                            onClick={() => applyCoupon(c.code)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gray-100 hover:bg-primary-50 hover:text-primary-700 text-xs font-medium text-gray-700 transition-colors"
                          >
                            <span className="font-mono font-semibold">{c.code}</span>
                            <span>
                              · {c.type === 'percentage' ? `${c.value}% off` : c.type === 'fixed' ? `${formatPrice(c.value)} off` : 'Free shipping'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </Card>
            )}
          </div>

          <div className="hidden lg:block lg:sticky lg:top-24">{summary}</div>
        </div>
      </Container>

      {/* Mobile & tablet pay bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-gray-200 px-4 sm:px-6 pt-2.5 flex items-center gap-3" style={{ paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))' }}>
        <div className="flex-shrink-0">
          <p className="text-[11px] text-gray-500">{walletApplied > 0 ? 'To pay' : 'Total'}</p>
          <p className="text-lg font-bold text-gray-900 tabular-nums">{formatPrice(walletApplied > 0 ? payNow : total)}</p>
        </div>
        <Button
          size="lg"
          className="flex-1 min-w-0"
          loading={placing}
          disabled={!shippingAddress?.address || belowMinimum || !methods.length || undeliverable.length > 0 || codBlocked}
          onClick={placeOrder}
        >
          {payLabel}
        </Button>
      </div>

      <Sheet
        open={addressSheet}
        onClose={() => setAddressSheet(false)}
        title="New address"
        footer={<Button size="lg" block loading={savingAddress} onClick={saveAddress}>Save and use this address</Button>}
      >
        <AddressForm value={draft} onChange={setDraft} errors={draftErrors} />
      </Sheet>
    </>
  );
};

export default Checkout;
