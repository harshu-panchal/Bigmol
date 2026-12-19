import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FiArrowRight,
  FiCheckCircle,
  FiChevronRight,
  FiClock,
  FiMapPin,
  FiShoppingBag,
  FiStar,
  FiZap,
} from 'react-icons/fi';
import { useBanners, useBrands, useHomeCatalog, useVendors } from '../../shared/hooks/useCatalog';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { formatPrice } from '../../shared/utils/helpers';
import { asList, groupBanners, normalizeBrand, normalizeProducts, normalizeVendor, unwrap } from '../lib/catalog';
import { buildRootCategoryMap, getRootCategories, iconForDepartment } from '../lib/categoryIcons';
import { Container } from '../layout/StoreLayout';
import MarketplaceHero from '../components/MarketplaceHero';
import { ProductCardSkeleton, ProductGrid, RailCard } from '../components/ProductCard';
import { Chip, Rail, SectionHeader, Skeleton, cx, useIsDesktop } from '../ui';
import { useStoreSettings } from '../lib/storeSettings';
import { withMediaWidth } from '../../shared/utils/mediaUrl';
import { RevealSection } from '../../shared/components/SmoothOutlet';

const Section = ({ children, className = '', eager = false, defer = true }) => (
  <RevealSection eager={eager} defer={defer} className={className}>
    {children}
  </RevealSection>
);

/* ---------------- Safe studio image ---------------- */

const StudioImg = ({ src, alt = '', className, fallback: Fallback = FiShoppingBag, priority = false, width = 400 }) => {
  const [err, setErr] = useState(false);
  useEffect(() => setErr(false), [src]);
  if (!src || err) {
    return (
      <div className={cx('w-full h-full flex items-center justify-center bg-[#F4F3F0] text-gray-500', className)}>
        <Fallback className="w-7 h-7" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={withMediaWidth(src, width)}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchpriority={priority ? 'high' : 'auto'}
      decoding="async"
      onError={() => setErr(true)}
      className={cx('w-full h-full object-cover', className)}
    />
  );
};

/* ---------------- 2. Visual Department Showcase ---------------- */

const DepartmentShowcase = ({ categories, loading, countsByCat }) => {
  const ordered = useMemo(() => {
    const withImg = categories.filter((c) => Boolean(c.image));
    const withoutImg = categories.filter((c) => !c.image);
    return [...withImg, ...withoutImg].slice(0, 12);
  }, [categories]);

  return (
    <Section>
      <SectionHeader
        title="Shop by department"
        subtitle="Explore categories curated across our seller network"
        to="/categories"
        action="All departments"
      />
      <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
        {loading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-gray-200/80 bg-white p-2.5 sm:p-3">
                <Skeleton className="aspect-[4/3] rounded-xl" />
                <Skeleton className="h-3.5 w-3/4 mt-2.5" />
                <Skeleton className="h-3 w-1/2 mt-1.5" />
              </div>
            ))
          : ordered.map((c) => {
              const FallbackIcon = iconForDepartment(c.name);
              const count = countsByCat.get(c.id) || 0;
              return (
                <Link
                  key={c.id}
                  to={`/category/${c.id}`}
                  className="group rounded-2xl border border-gray-200/85 bg-white hover:border-primary-300 hover:shadow-[0_12px_26px_-12px_rgba(28,41,98,0.12)] hover:-translate-y-0.5 p-2.5 sm:p-3 flex flex-col min-w-0 transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                >
                  <div className="aspect-[4/3] rounded-xl bg-[#F4F3F0] overflow-hidden flex items-center justify-center">
                    {c.image ? (
                      <StudioImg
                        src={c.image}
                        alt=""
                        fallback={FallbackIcon}
                        className="transition-transform duration-300 group-hover:scale-[1.05]"
                      />
                    ) : (
                      <FallbackIcon className="w-7 h-7 text-primary-700/80 group-hover:scale-110 transition-transform" aria-hidden="true" />
                    )}
                  </div>
                  <div className="mt-2.5 min-w-0">
                    <h3 className="text-xs sm:text-sm font-semibold text-gray-900 group-hover:text-primary-700 truncate transition-colors">
                      {c.name}
                    </h3>
                    <p className="text-[11px] text-gray-600 mt-0.5 tabular-nums truncate">
                      {count > 0 ? `${count} ${count === 1 ? 'item' : 'items'}` : 'Browse items'}
                    </p>
                  </div>
                </Link>
              );
            })}
      </div>
    </Section>
  );
};

/* ---------------- 3. Today's Deals Showcase ---------------- */

const DealsShowcase = ({ deals, className = '' }) => {
  if (!deals.length) return null;

  const maxOff = deals.reduce((m, p) => {
    const off = p.originalPrice > p.price ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100) : 0;
    return Math.max(m, off);
  }, 0);

  const soonestEnd = deals
    .map((p) => p.campaign?.endsAt)
    .filter(Boolean)
    .sort()[0];
  const endsLabel = soonestEnd
    ? new Date(soonestEnd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    : '';

  return (
    <Section className={cx('rounded-2xl sm:rounded-3xl bg-[#F4F3F0] border border-gray-200/80 p-3.5 sm:p-6 lg:p-8', className)}>
      <div className="flex flex-wrap items-end justify-between gap-2.5 sm:gap-3 mb-3 sm:mb-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1 sm:mb-1.5">
            {maxOff > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-discount-600 text-white text-[11px] font-bold tabular-nums">
                <FiZap className="text-[11px]" aria-hidden="true" />
                Up to {maxOff}% off
              </span>
            )}
            {endsLabel && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-gray-200 text-[11px] font-semibold text-gray-700 tabular-nums">
                <FiClock className="text-[11px] text-gray-600" aria-hidden="true" />
                Ends {endsLabel}
              </span>
            )}
          </div>
          <h2 className="text-base sm:text-2xl font-bold text-gray-900">Deals &amp; markdowns</h2>
          <p className="hidden sm:block text-sm text-gray-600 mt-0.5">Live price drops direct from independent sellers</p>
        </div>
        <Link
          to="/daily-deals"
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white border border-gray-300 hover:border-gray-400 text-xs sm:text-sm font-semibold text-gray-900 whitespace-nowrap transition-colors"
        >
          <span>
            <span className="sm:hidden">See all</span>
            <span className="hidden sm:inline">See all deals</span>
          </span>
          <FiArrowRight aria-hidden="true" />
        </Link>
      </div>

      <Rail showArrows>
        {deals.map((p) => (
          <RailCard key={p.id} product={p} sale />
        ))}
      </Rail>
    </Section>
  );
};

/* ---------------- 4. Scalable Multi-Store Marketplace Directory ---------------- */

const StoreWindowCard = ({ vendor, vendorProducts }) => {
  const thumbs = vendorProducts.filter((p) => p.image).slice(0, 3);
  return (
    <div className="h-full rounded-2xl sm:rounded-3xl bg-white border border-gray-200/90 hover:border-gray-300 hover:shadow-[0_14px_30px_-12px_rgba(28,41,98,0.12)] hover:-translate-y-0.5 p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0 transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-12 h-12 rounded-xl bg-[#F4F3F0] border border-gray-200/70 overflow-hidden flex items-center justify-center flex-shrink-0 text-lg font-bold text-gray-700">
            {vendor.storeLogo || vendor.logo ? <StudioImg src={vendor.storeLogo || vendor.logo} alt="" /> : vendor.name?.charAt(0)}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm sm:text-base font-bold text-gray-900 truncate">{vendor.name}</h3>
              {vendor.isVerified && <FiCheckCircle className="text-primary-600 flex-shrink-0 text-sm" aria-label="Verified store" />}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-gray-600">
              {vendor.city && (
                <span className="inline-flex items-center gap-1 truncate">
                  <FiMapPin className="text-[11px]" aria-hidden="true" />
                  {vendor.city}
                </span>
              )}
              {vendor.rating > 0 && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <FiStar className="text-amber-500 fill-amber-500 text-[11px]" aria-hidden="true" />
                  {vendor.rating.toFixed(1)}
                </span>
              )}
            </div>
          </div>
        </div>

        <Link
          to={`/seller/${vendor.id}`}
          className="h-8 px-3.5 rounded-full bg-[#F4F3F0] hover:bg-gray-900 hover:text-white text-gray-900 text-xs font-semibold inline-flex items-center gap-1 flex-shrink-0 transition-colors whitespace-nowrap"
        >
          <span>Visit store</span>
          <FiArrowRight className="text-xs" aria-hidden="true" />
        </Link>
      </div>

      {vendor.description && (
        <p className="text-xs sm:text-[13px] text-gray-600 line-clamp-2 break-words leading-relaxed">{vendor.description}</p>
      )}

      {thumbs.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mt-auto">
          {thumbs.map((p) => (
            <Link
              key={p.id}
              to={`/product/${p.id}`}
              className="group rounded-xl border border-gray-200/80 bg-[#FAFAF8] hover:border-primary-300 overflow-hidden p-1.5 flex flex-col min-w-0 transition-colors"
            >
              <div className="aspect-square rounded-lg bg-white overflow-hidden p-1">
                <StudioImg src={p.image} alt="" className="!object-contain transition-transform duration-300 group-hover:scale-105" />
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-gray-800 truncate">{p.name}</p>
              <p className="text-[11px] font-bold text-gray-900 tabular-nums">{formatPrice(p.price)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

const StorefrontsShowcase = ({ vendors, products, loading }) => {
  if (loading && vendors.length === 0) {
    return (
      <Section>
        <Skeleton className="h-8 w-52 mb-4" />
        <Skeleton className="h-56 rounded-3xl" />
      </Section>
    );
  }
  if (!vendors.length) return null;

  // Scales seamlessly from 1 flagship storefront (wide split showcase) to N independent stores (clean directory grid)
  if (vendors.length === 1) {
    const v = vendors[0];
    const items = products.filter((p) => String(p.vendorId) === String(v.id)).slice(0, 3);
    return (
      <Section>
        <SectionHeader
          title="Storefronts on BigMol"
          subtitle="Verified independent stores — more makers joining every week"
          to={`/seller/${v.id}`}
          action="Visit storefront"
        />
        <div className="rounded-2xl sm:rounded-3xl bg-[#F4F3F0] border border-gray-200/90 p-5 sm:p-7 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 min-w-0">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white border border-gray-200 overflow-hidden flex items-center justify-center flex-shrink-0 text-xl font-bold text-gray-900">
                {v.storeLogo || v.logo ? <StudioImg src={v.storeLogo || v.logo} alt={v.name} /> : v.name?.charAt(0)}
              </div>
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700">
                  <FiCheckCircle aria-hidden="true" />
                  <span>Verified Partner Store</span>
                </span>
                <h3 className="text-lg sm:text-xl font-bold text-gray-900 truncate mt-0.5">{v.name}</h3>
                {v.city && <p className="text-xs text-gray-600 truncate">{v.city}</p>}
              </div>
            </div>

            {v.description && (
              <p className="mt-4 text-sm text-gray-700 leading-relaxed line-clamp-3 break-words">{v.description}</p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <Link
                to={`/seller/${v.id}`}
                className="inline-flex h-10 px-5 items-center gap-2 rounded-full bg-gray-900 text-white text-xs sm:text-sm font-semibold hover:bg-gray-800 transition-colors"
              >
                <span>Explore store items</span>
                <FiArrowRight aria-hidden="true" />
              </Link>
              <Link
                to="/vendor/register"
                className="inline-flex h-10 px-4 items-center rounded-full bg-white border border-gray-300 text-gray-800 text-xs sm:text-sm font-medium hover:bg-gray-50 transition-colors"
              >
                Open your store
              </Link>
            </div>
          </div>

          {items.length > 0 && (
            <div className="lg:col-span-7 grid grid-cols-1 xs:grid-cols-3 gap-2.5 sm:gap-3">
              {items.map((item) => (
                <Link
                  key={item.id}
                  to={`/product/${item.id}`}
                  className="group rounded-2xl bg-white border border-gray-200/90 hover:border-primary-300 hover:shadow-[0_12px_24px_-12px_rgba(28,41,98,0.12)] hover:-translate-y-0.5 p-2.5 flex flex-col min-w-0 transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                >
                  <div className="aspect-[4/3] sm:aspect-square rounded-xl bg-[#FAFAF8] p-2 overflow-hidden">
                    <StudioImg src={item.image} alt="" className="!object-contain transition-transform duration-300 group-hover:scale-105" />
                  </div>
                  <p className="mt-2 text-xs font-semibold text-gray-900 truncate group-hover:text-primary-700">{item.name}</p>
                  <p className="text-xs font-bold text-gray-900 tabular-nums mt-0.5">{formatPrice(item.price)}</p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </Section>
    );
  }

  return (
    <Section>
      <SectionHeader title="Storefronts on BigMol" subtitle="Shop directly from independent multi-category stores" />
      <div className={cx('grid gap-4', vendors.length >= 3 ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 md:grid-cols-2')}>
        {vendors.slice(0, 6).map((v) => (
          <StoreWindowCard
            key={v.id}
            vendor={v}
            vendorProducts={products.filter((p) => String(p.vendorId) === String(v.id))}
          />
        ))}
      </div>
    </Section>
  );
};

/* ---------------- 5. Brands Bar ---------------- */

const BrandTile = ({ brand }) => {
  const [imgErr, setImgErr] = useState(false);
  return (
    <Link
      to={`/brand/${brand.id}`}
      className="w-[128px] sm:w-[152px] h-16 flex-shrink-0 snap-start rounded-2xl border border-gray-200 bg-white flex items-center justify-center px-4 hover:border-primary-300 hover:shadow-sm hover:-translate-y-0.5 transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
    >
      {brand.logo && !imgErr ? (
        <img
          src={brand.logo}
          alt={brand.name}
          onError={() => setImgErr(true)}
          className="max-h-8 max-w-full object-contain"
          loading="lazy"
          decoding="async"
        />
      ) : (
        <span className="text-xs sm:text-sm font-semibold text-gray-700 truncate">{brand.name}</span>
      )}
    </Link>
  );
};

/* ---------------- Main Storefront Home Page ---------------- */

const BUDGET_PRESETS = [
  { id: 'all', label: 'Featured' },
  { id: 'under500', label: 'Under ₹500' },
  { id: 'discount', label: 'Best Savings' },
];

/** Round-robins products across departments and subcategories so curated grids show diverse categories. */
const interleaveByDepartment = (list, rootIdByCatId, limit) => {
  const deptBuckets = new Map();
  for (const p of list) {
    const subId = p.categoryId || 'other';
    const deptId = rootIdByCatId.get(subId) || subId;
    if (!deptBuckets.has(deptId)) deptBuckets.set(deptId, { subOrder: [], bySub: new Map(), cursor: 0 });
    const dept = deptBuckets.get(deptId);
    if (!dept.bySub.has(subId)) {
      dept.bySub.set(subId, []);
      dept.subOrder.push(subId);
    }
    dept.bySub.get(subId).push(p);
  }

  const depts = Array.from(deptBuckets.values());
  const out = [];
  while (out.length < limit && depts.length > 0) {
    let pickedAny = false;
    for (const dept of depts) {
      if (out.length >= limit) break;
      let attempts = dept.subOrder.length;
      while (attempts-- > 0) {
        const subId = dept.subOrder[dept.cursor % dept.subOrder.length];
        dept.cursor = (dept.cursor + 1) % dept.subOrder.length;
        const queue = dept.bySub.get(subId);
        if (queue && queue.length > 0) {
          out.push(queue.shift());
          pickedAny = true;
          break;
        }
      }
    }
    if (!pickedAny) break;
  }
  return out;
};

const Home = () => {
  const isDesktop = useIsDesktop('(min-width: 768px)');
  const {
    data: productsData,
    isLoading: productsLoading,
    isError: productsError,
    refetch: refetchProducts,
  } = useHomeCatalog({ pageLimit: 100, maxPages: 5 });
  const { data: vendorsData, isLoading: vendorsLoading } = useVendors(
    { status: 'approved', page: 1, limit: 24 },
    { enabled: isDesktop },
  );
  const { data: brandsData } = useBrands({ enabled: isDesktop });
  const {
    data: bannersData,
    isError: bannersError,
    refetch: refetchBanners,
  } = useBanners();

  const { categories, initialize, isLoading: categoriesLoading } = useCategoryStore();
  const loadSettings = useStoreSettings((st) => st.load);
  const { homepage, features, shipping, orders } = useStoreSettings((st) => st.settings);
  const show = (key) => homepage.sections?.[key]?.enabled !== false;
  const heroOn = homepage.heroBannerEnabled !== false;
  const dealsOn = show('deals') && features.dailyDealsEnabled !== false;

  const [searchParams, setSearchParams] = useSearchParams();
  const selectedCat = searchParams.get('cat') || 'all';
  const setSelectedCat = (catId) => {
    const next = new URLSearchParams(searchParams);
    if (!catId || catId === 'all') next.delete('cat');
    else next.set('cat', catId);
    setSearchParams(next, { replace: true });
  };
  const [quickMode, setQuickMode] = useState('all');

  useEffect(() => {
    initialize();
    loadSettings();
  }, [initialize, loadSettings]);

  const catalogPayload = useMemo(() => unwrap(productsData) || {}, [productsData]);
  const products = useMemo(() => normalizeProducts(catalogPayload?.products), [catalogPayload]);
  const totalCatalogCount = Number(catalogPayload?.total) || products.length;
  const vendors = useMemo(
    () =>
      asList(unwrap(vendorsData)?.vendors)
        .map(normalizeVendor)
        .filter((v) => v.id && v.status === 'approved')
        .sort((a, b) => b.rating - a.rating),
    [vendorsData],
  );
  const brands = useMemo(() => asList(unwrap(brandsData)).map(normalizeBrand).filter((b) => b.id), [brandsData]);
  const banners = useMemo(() => groupBanners(bannersData), [bannersData]);
  const rootCategories = useMemo(() => getRootCategories(categories), [categories]);
  const rootIdByCatId = useMemo(() => buildRootCategoryMap(categories), [categories]);
  const activeCatObj = useMemo(
    () => rootCategories.find((c) => c.id === selectedCat) || null,
    [rootCategories, selectedCat],
  );

  const countsByCat = useMemo(() => {
    const map = new Map();
    products.forEach((p) => {
      if (!p.categoryId) return;
      map.set(p.categoryId, (map.get(p.categoryId) || 0) + 1);
      const rootId = rootIdByCatId.get(p.categoryId);
      if (rootId && rootId !== p.categoryId) {
        map.set(rootId, (map.get(rootId) || 0) + 1);
      }
    });
    return map;
  }, [products, rootIdByCatId]);

  const quickCategories = useMemo(
    () => rootCategories.filter((c) => (countsByCat.get(c.id) || 0) > 0).slice(0, 10),
    [rootCategories, countsByCat],
  );

  const deals = useMemo(() => {
    const flash = products.filter((p) => p.flashSale);
    const discounted = products.filter((p) => p.originalPrice > p.price && !p.flashSale);
    const seen = new Set();
    return [...flash, ...discounted].filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 12);
  }, [products]);

  const fresh = useMemo(() => products.filter((p) => p.isNew).slice(0, 12), [products]);

  const curatedCatalog = useMemo(() => {
    const inDept = (p, catId) =>
      catId === 'all' || p.categoryId === catId || rootIdByCatId.get(p.categoryId) === catId;
    let list = products.filter((p) => inDept(p, selectedCat));
    const maxItems = selectedCat === 'all' ? 16 : 24;
    if (quickMode === 'under500') {
      list = list.filter((p) => Number(p.price) > 0 && Number(p.price) <= 500);
      return list.slice(0, maxItems);
    }
    if (quickMode === 'discount') {
      list = [...list].sort((a, b) => {
        const da = a.originalPrice > a.price ? (a.originalPrice - a.price) / a.originalPrice : 0;
        const db = b.originalPrice > b.price ? (b.originalPrice - b.price) / b.originalPrice : 0;
        return db - da;
      });
      return list.slice(0, maxItems);
    }
    return interleaveByDepartment(list, rootIdByCatId, maxItems);
  }, [products, selectedCat, quickMode, rootIdByCatId]);

  const mobileCategoryShelves = useMemo(
    () =>
      quickCategories
        .map((cat) => ({
          cat,
          items: products.filter((p) => p.categoryId === cat.id || rootIdByCatId.get(p.categoryId) === cat.id).slice(0, 10),
        }))
        .filter((entry) => entry.items.length >= 2)
        .slice(0, 4),
    [quickCategories, products, rootIdByCatId],
  );
  const catDeals = useMemo(
    () =>
      selectedCat === 'all'
        ? []
        : deals.filter((p) => p.categoryId === selectedCat || rootIdByCatId.get(p.categoryId) === selectedCat),
    [deals, selectedCat, rootIdByCatId],
  );

  const activeHeroBanner = heroOn ? banners.hero[0] : null;
  const uploadedHeroUrl = heroOn ? String(homepage.heroImage || '').trim() : '';
  const mobileFiltered = selectedCat !== 'all';

  return (
    <>
      {isDesktop && (
        <MarketplaceHero
          shipping={shipping}
          returnWindowDays={orders?.returnWindowDays || 7}
          heroBanner={activeHeroBanner}
          heroImage={uploadedHeroUrl}
          dealsOn={dealsOn}
        />
      )}

      <Container className="pt-3 md:pt-6 pb-6 flex flex-col">

      {/* Resilient API error notice */}
      {productsError && !productsLoading && products.length === 0 && (
        <div className="mt-2 md:mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-amber-900">We couldn&apos;t load the product catalog right now. Please try again.</p>
          <button
            type="button"
            onClick={() => {
              refetchProducts();
              if (bannersError) refetchBanners();
            }}
            className="px-4 py-2 rounded-full bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800 transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* 2. Visual Department Grid (desktop/tablet; mobile uses header category tabs) */}
      {isDesktop && show('categories') && (categoriesLoading || rootCategories.length > 0) && (
        <DepartmentShowcase
          categories={rootCategories}
          loading={categoriesLoading && !rootCategories.length}
          countsByCat={countsByCat}
        />
      )}

      {/* 3. Deals & Seasonal Markdowns */}
      {dealsOn && (
        <DealsShowcase
          deals={deals}
          className={cx('order-2 md:order-none', !show('popular') && 'mt-0 md:mt-14', mobileFiltered && 'hidden md:block')}
        />
      )}
      {dealsOn && mobileFiltered && catDeals.length > 0 && (
        <DealsShowcase deals={catDeals} className={cx('order-2 md:hidden', !show('popular') && 'mt-0')} />
      )}

      {/* 4. Interactive Curated Marketplace Catalog (horizontal swipe rail first on mobile app view) */}
      {show('popular') && (productsLoading || products.length > 0) && (
        <Section eager defer={false} className="order-1 md:order-none mt-0 md:mt-14">
          <div className="md:hidden mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <h1 className="text-[17px] font-semibold text-gray-900 truncate">
                {activeCatObj ? activeCatObj.name : 'Quick picks'}
              </h1>
              {!productsLoading && (
                <span className="text-xs text-gray-500 tabular-nums flex-shrink-0">
                  {curatedCatalog.length} {curatedCatalog.length === 1 ? 'item' : 'items'}
                </span>
              )}
            </div>
            <Link
              to={selectedCat === 'all' ? '/search' : `/category/${selectedCat}`}
              className="min-h-[44px] px-1 -my-2 inline-flex items-center gap-0.5 text-sm font-medium text-primary-700 hover:text-primary-800 whitespace-nowrap flex-shrink-0"
            >
              <span>See all</span>
              <FiChevronRight aria-hidden />
            </Link>
          </div>

          <div className="hidden md:block">
            <SectionHeader
              title="Curated marketplace"
              subtitle="Filter direct picks from across BigMol stores by department or budget"
              to={selectedCat === 'all' ? '/search' : `/category/${selectedCat}`}
              action="Browse catalog"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3 sm:mb-5">
            {quickCategories.length > 0 && (
              <div className="hidden md:block overflow-x-auto scrollbar-hide min-w-0">
                <div className="flex gap-2 w-max" role="group" aria-label="Filter catalog by department">
                  <Chip selected={selectedCat === 'all'} onClick={() => setSelectedCat('all')}>
                    All ({totalCatalogCount})
                  </Chip>
                  {quickCategories.map((c) => (
                    <Chip key={c.id} selected={selectedCat === c.id} onClick={() => setSelectedCat(c.id)}>
                      {c.name} ({countsByCat.get(c.id)})
                    </Chip>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide flex-shrink-0" role="group" aria-label="Sort or budget view">
              {BUDGET_PRESETS.map((m) => (
                <Chip
                  key={m.id}
                  selected={quickMode === m.id}
                  onClick={() => setQuickMode(m.id)}
                  className="h-8 text-xs"
                >
                  {m.label}
                </Chip>
              ))}
            </div>
          </div>

          {curatedCatalog.length > 0 || productsLoading ? (
            !isDesktop ? (
              <Rail>
                {productsLoading
                  ? Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="w-[152px] flex-shrink-0 flex">
                        <ProductCardSkeleton />
                      </div>
                    ))
                  : curatedCatalog.map((p, idx) => <RailCard key={p.id} product={p} eager={idx < 3} />)}
              </Rail>
            ) : (
              <ProductGrid
                products={curatedCatalog}
                loading={productsLoading}
                skeletonCount={8}
                className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4"
              />
            )
          ) : (
            <div className="rounded-2xl border border-gray-200 bg-[#F4F3F0]/60 p-8 text-center">
              <FiShoppingBag className="mx-auto mb-2 text-2xl text-gray-500" aria-hidden="true" />
              <p className="text-sm font-semibold text-gray-900">No items match this filter combination</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCat('all');
                  setQuickMode('all');
                }}
                className="mt-3 h-9 px-4 rounded-full bg-white border border-gray-300 text-xs font-semibold text-gray-800 hover:bg-gray-50"
              >
                Reset filters
              </button>
            </div>
          )}
        </Section>
      )}

      {/* 5. Framed Seasonal Events Showcase (desktop/tablet) */}
      {isDesktop && heroOn && banners.promo.length > 0 && (
        <Section>
          <SectionHeader
            title="Seasonal events & edits"
            subtitle="Curated promotional events across participating stores"
            to="/offers"
            action="All events & coupons"
          />
          <div className={cx('grid gap-4', banners.promo.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1')}>
            {banners.promo.slice(0, 4).map((b) => {
              const card = (
                <div className="h-full rounded-2xl sm:rounded-3xl bg-[#F4F3F0] border border-gray-200/90 hover:border-gray-300 hover:shadow-[0_14px_30px_-12px_rgba(28,41,98,0.12)] hover:-translate-y-0.5 overflow-hidden grid grid-cols-1 sm:grid-cols-[1.1fr_1fr] items-stretch transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                  <div className="p-5 sm:p-6 flex flex-col justify-center min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-primary-700">
                      Seasonal Event
                    </span>
                    {b.title && <h3 className="mt-1.5 text-lg sm:text-xl font-bold text-gray-900 line-clamp-2 break-words">{b.title}</h3>}
                    {b.subtitle && <p className="mt-1.5 text-xs sm:text-sm text-gray-600 line-clamp-2 break-words">{b.subtitle}</p>}
                    {b.link && (
                      <div className="mt-4">
                        <span className="inline-flex h-9 px-4 items-center gap-1.5 rounded-full bg-gray-900 text-white text-xs font-semibold group-hover:bg-primary-700 transition-colors">
                          Shop event <FiArrowRight aria-hidden="true" />
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="bg-[#EFECE5] aspect-[16/9] sm:aspect-auto sm:min-h-[195px] overflow-hidden border-t sm:border-t-0 sm:border-l border-gray-200/80">
                    <img
                      src={withMediaWidth(b.image, 800)}
                      alt={b.title || 'Seasonal campaign'}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </div>
                </div>
              );
              if (!b.link) return <div key={b.id} className="group block h-full">{card}</div>;
              if (/^https?:\/\//i.test(b.link)) {
                return (
                  <a key={b.id} href={b.link} target="_blank" rel="noopener noreferrer" className="group block h-full">
                    {card}
                  </a>
                );
              }
              return (
                <Link key={b.id} to={b.link} className="group block h-full">
                  {card}
                </Link>
              );
            })}
          </div>
        </Section>
      )}

      {/* 6. Just Landed Rail */}
      {show('newArrivals') && fresh.length > 0 && (
        <Section className={cx('order-3 md:order-none', mobileFiltered && 'hidden md:block')}>
          <SectionHeader title="Just landed" subtitle="Fresh additions across BigMol stores" to="/new-arrivals" />
          <Rail showArrows>
            {fresh.map((p) => (
              <RailCard key={p.id} product={p} />
            ))}
          </Rail>
        </Section>
      )}

      {/* Mobile Category Shelves (each horizontal scroll + See all) */}
      {!isDesktop && !mobileFiltered &&
        mobileCategoryShelves.map(({ cat, items }) => (
          <Section key={cat.id} className="order-4">
            <SectionHeader title={cat.name} to={`/category/${cat.id}`} action="See all" />
            <Rail>
              {items.map((p) => (
                <RailCard key={p.id} product={p} />
              ))}
            </Rail>
          </Section>
        ))}

      {/* 7. Multi-Store Storefront Directory (desktop/tablet) */}
      {isDesktop && show('sellers') && (
        <StorefrontsShowcase vendors={vendors} products={products} loading={vendorsLoading && !vendors.length} />
      )}

      {/* 8. Official & Featured Brands (desktop/tablet) */}
      {isDesktop && show('brands') && brands.length > 0 && (
        <Section>
          <SectionHeader title="Featured labels & brands" subtitle="Explore official storefronts and labels" />
          <Rail showArrows>
            {brands.slice(0, 16).map((b) => (
              <BrandTile key={b.id} brand={b} />
            ))}
          </Rail>
        </Section>
      )}
    </Container>
    </>
  );
};

export default Home;
