import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FiCheck, FiCopy, FiSearch, FiStar } from 'react-icons/fi';
import api from '../../shared/utils/api';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { formatPrice } from '../../shared/utils/helpers';
import { withMediaWidth } from '../../shared/utils/mediaUrl';
import { asList, normalizeBrand, normalizeProducts, normalizeVendor, toId, unwrap } from '../lib/catalog';
import { Container } from '../layout/StoreLayout';
import { ListingView, NotFound } from '../components/Blocks';
import { Button, Card, EmptyState, PageHeader, Rail, SectionHeader, Skeleton, Stamp } from '../ui';

const emptyList = (title = 'Nothing here yet', body = 'Check back soon — sellers add products every day.') => (
  <EmptyState icon={FiSearch} title={title} body={body} action={<Button as={Link} to="/" variant="tonal">Back to home</Button>} />
);

/** Fetch every page of a paged products endpoint in parallel (capped) and flatten. */
const fetchAllPages = async (url, params, maxPages = 5) => {
  const first = unwrap(await api.get(url, { params: { ...params, page: 1 } }));
  const list = [...asList(first?.products)];
  const pages = Math.min(Number(first?.pages || 1), maxPages);
  if (pages > 1) {
    const rest = await Promise.all(
      Array.from({ length: pages - 1 }, (_, i) => api.get(url, { params: { ...params, page: i + 2 } }).then(unwrap)),
    );
    rest.forEach((p) => list.push(...asList(p?.products)));
  }
  return normalizeProducts(list);
};

/** Products across all active campaigns of one type, de-duplicated. */
const fetchCampaignProducts = async (type) => {
  const campaigns = asList(unwrap(await api.get('/campaigns', { params: { type, limit: 20 } })));
  const slugs = [...new Set(campaigns.map((c) => String(c?.slug || '').trim()).filter(Boolean))];
  const details = await Promise.allSettled(slugs.map((s) => api.get(`/campaigns/${s}`)));
  const byId = new Map();
  details
    .filter((d) => d.status === 'fulfilled')
    .forEach((d) => normalizeProducts(unwrap(d.value)?.products).forEach((p) => byId.set(p.id, p)));
  return { campaigns, products: [...byId.values()] };
};

/* ---------------- Category ---------------- */

export const CategoryPage = () => {
  const { id } = useParams();
  const { categories, initialize } = useCategoryStore();
  useEffect(() => {
    initialize();
  }, [initialize]);

  const category = categories.find((c) => toId(c.id || c._id) === toId(id));
  const parentOf = (c) => toId(typeof c?.parentId === 'object' ? c.parentId?._id || c.parentId?.id : c?.parentId);
  const children = categories.filter((c) => parentOf(c) === toId(id) && c.isActive !== false);
  const parent = category ? categories.find((c) => toId(c.id || c._id) === parentOf(category)) : null;

  const { data = [], isLoading } = useQuery({
    queryKey: ['category-products', id],
    queryFn: async ({ signal }) => {
      const all = [];
      let page = 1;
      let pages = 1;
      do {
        const payload = unwrap(
          await api.get('/products', { params: { category: id, page, limit: 100, sort: 'newest' }, signal })
        );
        const rows = normalizeProducts(payload?.products);
        all.push(...rows);
        pages = Math.max(Number(payload?.pages || 1), 1);
        page += 1;
      } while (page <= pages);
      return all;
    },
  });

  return (
    <>
      <PageHeader title={category?.name || 'Category'} subtitle={parent ? `In ${parent.name}` : category?.description || null} />
      <Container className="pt-3 lg:pt-0 pb-8">
        {children.length > 0 && (
          <div className="-mx-4 px-4 sm:mx-0 sm:px-0 pb-4 overflow-x-auto scrollbar-hide">
            <div className="flex gap-2 w-max">
              {children.map((c) => (
                <Link
                  key={c.id || c._id}
                  to={`/category/${toId(c.id || c._id)}`}
                  className="h-9 px-4 inline-flex items-center rounded-full border border-gray-300 bg-white text-sm text-gray-800 hover:bg-gray-50 whitespace-nowrap"
                >
                  {c.name}
                </Link>
              ))}
            </div>
          </div>
        )}
        <ListingView products={data} loading={isLoading} empty={emptyList('No products in this category yet')} />
      </Container>
    </>
  );
};

/* ---------------- Brand ---------------- */

export const BrandPage = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['brand-page', id],
    queryFn: async () => {
      const [brands, products] = await Promise.all([
        queryClient
          .ensureQueryData({
            queryKey: ['brands'],
            queryFn: async ({ signal }) => unwrap(await api.get('/brands/all', { signal })),
            staleTime: 30 * 60 * 1000,
          })
          .then((r) => asList(r).map(normalizeBrand))
          .catch(() => []),
        fetchAllPages('/products', { brand: id, limit: 100, sort: 'newest' }),
      ]);
      return { brand: brands.find((b) => b.id === toId(id)) || null, products };
    },
  });
  const brand = data?.brand;
  const [logoErr, setLogoErr] = useState(false);

  return (
    <>
      <PageHeader title={brand?.name || 'Brand'} />
      <Container className="pt-4 lg:pt-0 pb-8">
        {brand?.logo && !logoErr && (
          <div className="mb-6 h-16 sm:h-20 w-36 sm:w-44 rounded-2xl border border-gray-200 bg-white flex items-center justify-center p-4">
            <img src={withMediaWidth(brand.logo, 320)} alt={brand.name} loading="lazy" decoding="async" onError={() => setLogoErr(true)} className="max-h-full max-w-full object-contain" />
          </div>
        )}
        <ListingView products={data?.products || []} loading={isLoading} empty={emptyList(`No ${brand?.name || 'brand'} products yet`)} />
      </Container>
    </>
  );
};

/* ---------------- Seller ---------------- */

export const SellerPage = () => {
  const { id } = useParams();
  const { data, isLoading } = useQuery({
    queryKey: ['seller-page', id],
    queryFn: async () => {
      const [vendor, products] = await Promise.all([
        api.get(`/vendors/${id}`).then((r) => normalizeVendor(unwrap(r)?.vendor || unwrap(r))).catch(() => null),
        fetchAllPages(`/vendors/${id}/products`, { limit: 100 }),
      ]);
      return { vendor, products };
    },
  });
  const v = data?.vendor;

  if (!isLoading && !v?.id) {
    return (
      <>
        <PageHeader title="Seller" />
        <NotFound title="Seller not found" body="This store may no longer be on BigMol." />
      </>
    );
  }

  return (
    <>
      <PageHeader title={v?.name || 'Seller'} />
      <Container className="pt-4 lg:pt-0 pb-8">
        <Card className="p-4 sm:p-6 mb-6 flex flex-col sm:flex-row sm:items-center gap-4">
          {isLoading ? (
            <Skeleton className="h-16 w-64 max-w-full" />
          ) : (
            <>
              <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gray-100 overflow-hidden flex items-center justify-center text-2xl font-semibold text-gray-500 flex-shrink-0 border border-gray-200/80">
                {v.storeLogo ? <img src={withMediaWidth(v.storeLogo, 320)} alt={v.name} loading="lazy" decoding="async" className="w-full h-full object-cover" /> : v.name?.charAt(0)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-semibold text-gray-900 break-words">{v.name}</h2>
                  {v.isVerified && <Stamp tone="ink">Verified seller</Stamp>}
                </div>
                {v.storeDescription || v.description ? (
                  <p className="mt-1 text-sm text-gray-600 line-clamp-2 break-words">{v.storeDescription || v.description}</p>
                ) : null}
                <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-gray-500 tabular-nums">
                  {v.rating > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <FiStar className="text-amber-500 fill-amber-500 text-xs" aria-hidden />
                      {v.rating.toFixed(1)} rating ·
                    </span>
                  )}
                  <span>{(data?.products.length || 0).toLocaleString('en-IN')} products</span>
                  {v.address?.city ? <span>· {v.address.city}</span> : null}
                </p>
              </div>
            </>
          )}
        </Card>
        <ListingView products={data?.products || []} loading={isLoading} empty={emptyList('This seller has no live products')} />
      </Container>
    </>
  );
};

/* ---------------- New arrivals (server-paged) ---------------- */

export const NewArrivalsPage = () => {
  const q = useInfiniteQuery({
    queryKey: ['new-arrivals'],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const payload = unwrap(await api.get('/new-arrivals', { params: { page: pageParam, limit: 20, sort: 'newest' } }));
      return { products: normalizeProducts(payload?.products), page: Number(payload?.page || pageParam), pages: Number(payload?.pages || 1) };
    },
    getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
  });
  const products = useMemo(() => (q.data?.pages || []).flatMap((p) => p.products), [q.data]);
  return (
    <>
      <PageHeader title="New in" subtitle="Latest listings from sellers" />
      <Container className="pt-4 lg:pt-0 pb-8">
        <ListingView products={products} loading={q.isLoading} empty={emptyList('No new listings this week')} />
        {q.hasNextPage && (
          <div className="mt-10 flex justify-center">
            <Button variant="outlined" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Show more</Button>
          </div>
        )}
      </Container>
    </>
  );
};

/* ---------------- Campaign-driven pages ---------------- */

export const DailyDealsPage = () => {
  const { data, isLoading } = useQuery({ queryKey: ['campaign-type', 'daily_deal'], queryFn: () => fetchCampaignProducts('daily_deal') });
  return (
    <>
      <PageHeader title="Daily deals" subtitle="Prices set by sellers for today" />
      <Container className="pt-4 lg:pt-0 pb-8">
        <ListingView products={data?.products || []} loading={isLoading} sale empty={emptyList('No deals running today')} />
      </Container>
    </>
  );
};

export const FlashSalePage = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['campaign-type', 'flash_sale'],
    queryFn: async () => {
      const res = await fetchCampaignProducts('flash_sale');
      if (res.products.length) return res;
      const fallback = unwrap(await api.get('/flash-sale'));
      return { campaigns: [], products: normalizeProducts(Array.isArray(fallback) ? fallback : fallback?.products) };
    },
  });
  const ends = data?.campaigns?.map((c) => c?.endDate).filter(Boolean).sort()[0];
  return (
    <>
      <PageHeader title="Flash sale" subtitle={ends ? `Ends ${new Date(ends).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Limited stock at sale prices'} />
      <Container className="pt-4 lg:pt-0 pb-8">
        <ListingView products={data?.products || []} loading={isLoading} sale empty={emptyList('No flash sale right now')} />
      </Container>
    </>
  );
};

const CouponTile = ({ coupon }) => {
  const [copied, setCopied] = useState(false);
  const off =
    coupon.type === 'percentage' ? `${coupon.value}% off` : coupon.type === 'fixed' ? `${formatPrice(coupon.value)} off` : 'Free delivery';

  const copy = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(coupon.code).then(() => {
        setCopied(true);
        toast.success(`Copied ${coupon.code}`);
        setTimeout(() => setCopied(false), 2000);
      }).catch(() => toast.success(`Code: ${coupon.code}`));
    } else {
      toast.success(`Code: ${coupon.code}`);
    }
  };

  return (
    <div className="w-[244px] sm:w-[260px] flex-shrink-0 snap-start rounded-2xl border border-dashed border-gray-300 bg-white p-4">
      <p className="text-lg font-semibold text-gray-900">{off}</p>
      <p className="mt-0.5 text-[13px] text-gray-500">
        {coupon.minOrderValue ? `On orders over ${formatPrice(coupon.minOrderValue)}` : 'No minimum order'}
      </p>
      <button
        type="button"
        onClick={copy}
        className="mt-3.5 w-full h-10 rounded-xl bg-gray-100 hover:bg-gray-200 transition-colors flex items-center justify-between px-3.5 font-mono text-sm tracking-wide text-gray-900"
      >
        <span className="truncate">{coupon.code}</span>
        {copied ? <FiCheck className="text-success-600 flex-shrink-0" aria-label="Copied" /> : <FiCopy className="text-gray-500 flex-shrink-0" aria-label="Copy code" />}
      </button>
    </div>
  );
};

export const OffersPage = () => {
  const { data, isLoading } = useQuery({ queryKey: ['campaign-type', 'special_offer'], queryFn: () => fetchCampaignProducts('special_offer') });
  const { data: allCampaigns = [] } = useQuery({
    queryKey: ['campaigns-all'],
    queryFn: async () => asList(unwrap(await api.get('/campaigns', { params: { limit: 12 } }))),
  });
  const { data: coupons = [] } = useQuery({
    queryKey: ['coupons-available'],
    queryFn: async () => asList(unwrap(await api.get('/coupons/available'))),
  });
  return (
    <>
      <PageHeader title="Offers & Events" subtitle="Seasonal store events, coupons and member promotions" />
      <Container className="pt-4 lg:pt-0 pb-8">
        {allCampaigns.length > 0 && (
          <section className="mb-10">
            <SectionHeader title="Live seasonal events" subtitle="Explore multi-store curated campaigns" />
            <div className="grid sm:grid-cols-2 gap-4">
              {allCampaigns.map((c) => {
                const imgSrc = c?.bannerConfig?.image || c?.bannerImage;
                const badge =
                  c.discountValue > 0
                    ? c.discountType === 'percentage'
                      ? `${c.discountValue}% off`
                      : `${formatPrice(c.discountValue)} off`
                    : 'Featured event';
                const href = c.route || `/sale/${c.slug}`;
                return (
                  <Link
                    key={c._id || c.slug}
                    to={href}
                    className="group rounded-2xl border border-gray-200 bg-[#F4F3F0] hover:border-gray-300 overflow-hidden grid grid-cols-1 sm:grid-cols-[1.1fr_1fr] items-stretch transition-colors"
                  >
                    <div className="p-5 flex flex-col justify-center min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-primary-700">{badge}</span>
                      <h3 className="mt-1 text-base sm:text-lg font-bold text-gray-900 line-clamp-2">{c?.bannerConfig?.title || c.name}</h3>
                      {c?.bannerConfig?.subtitle && (
                        <p className="mt-1 text-xs text-gray-600 line-clamp-2">{c.bannerConfig.subtitle}</p>
                      )}
                      <span className="mt-3 inline-flex w-fit h-8 px-3.5 items-center rounded-full bg-gray-900 text-white text-xs font-semibold group-hover:bg-primary-700 transition-colors">
                        Explore event
                      </span>
                    </div>
                    {imgSrc && (
                      <div className="aspect-[16/9] sm:aspect-auto sm:min-h-[160px] bg-[#EFECE5] overflow-hidden border-t sm:border-t-0 sm:border-l border-gray-200/80">
                        <img src={withMediaWidth(imgSrc, 640)} alt={c.name} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500" />
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          </section>
        )}
        {coupons.length > 0 && (
          <section className="mb-10">
            <SectionHeader title="Coupons" subtitle="Tap a code to copy and apply at checkout" />
            <Rail showArrows>
              {coupons.map((c) => (
                <CouponTile key={c._id || c.code} coupon={c} />
              ))}
            </Rail>
          </section>
        )}
        <SectionHeader title="Special offers" />
        <ListingView products={data?.products || []} loading={isLoading} sale empty={emptyList('No offers running right now')} />
      </Container>
    </>
  );
};

export const CampaignPage = () => {
  const { slug } = useParams();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['campaign', slug],
    queryFn: async () => {
      const c = unwrap(await api.get(`/campaigns/${slug}`));
      return { campaign: c, products: normalizeProducts(c?.products) };
    },
  });
  const c = data?.campaign;
  if (isError || (!isLoading && !c)) {
    return (
      <>
        <PageHeader title="Sale" />
        <NotFound title="This sale has ended" body="Take a look at today's offers instead." to="/offers" action="See offers" />
      </>
    );
  }
  const off = c?.discountType === 'percentage' ? `Up to ${c.discountValue}% off` : c?.discountValue ? `${formatPrice(c.discountValue)} off` : null;
  const heroImg = c?.bannerConfig?.image || c?.bannerImage || c?.banner;
  const subtitle = [off, c?.bannerConfig?.subtitle || c?.description].filter(Boolean).join(' · ') || null;
  return (
    <>
      <PageHeader title={c?.name || 'Sale'} subtitle={subtitle} />
      <Container className="pt-4 lg:pt-0 pb-8">
        {heroImg ? (
          <img src={withMediaWidth(heroImg, 1280)} alt={c?.name || ''} loading="eager" fetchpriority="high" decoding="async" className="w-full aspect-[16/9] sm:aspect-[3/1] max-h-[340px] object-cover rounded-2xl md:rounded-3xl mb-6 sm:mb-8" />
        ) : null}
        <ListingView products={data?.products || []} loading={isLoading} sale empty={emptyList('No products in this sale')} />
      </Container>
    </>
  );
};
