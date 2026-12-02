import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FiArrowLeft, FiClock, FiGrid, FiSearch, FiShoppingBag, FiSliders, FiX } from 'react-icons/fi';
import api from '../../shared/utils/api';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useProducts } from '../../shared/hooks/useCatalog';
import { useCartStore, useUIStore } from '../../shared/store/useStore';
import { normalizeProducts, SORT_OPTIONS, toId, unwrap } from '../lib/catalog';
import { Container, SearchField } from '../layout/StoreLayout';
import { ProductGrid } from '../components/ProductCard';
import { Button, Chip, EmptyState, IconButton, Input, PageHeader, Select, Sheet, Skeleton, cx } from '../ui';
import { useStoreSettings } from '../lib/storeSettings';

const parentOf = (c) => toId(typeof c?.parentId === 'object' ? c.parentId?._id || c.parentId?.id : c?.parentId);

/* ---------------- Categories ---------------- */

export const CategoriesPage = () => {
  const { categories, initialize, isLoading } = useCategoryStore();
  useEffect(() => {
    initialize();
  }, [initialize]);

  const active = useMemo(
    () => categories.filter((c) => c.isActive !== false).map((c) => ({ ...c, id: toId(c.id || c._id) })),
    [categories],
  );
  const roots = useMemo(() => active.filter((c) => !parentOf(c)), [active]);
  const [selected, setSelected] = useState(null);
  const current = roots.find((r) => r.id === selected) || roots[0];
  const children = current ? active.filter((c) => parentOf(c) === current.id) : [];

  // Load products for the selected department so even departments without sub-categories feel rich & shoppable
  const { data: deptProducts = [], isLoading: deptLoading } = useQuery({
    queryKey: ['department-preview', current?.id],
    enabled: Boolean(current?.id),
    queryFn: async () =>
      normalizeProducts(unwrap(await api.get('/products', { params: { category: current.id, page: 1, limit: 8, sort: 'newest' } }))?.products),
    staleTime: 2 * 60 * 1000,
  });

  return (
    <>
      <PageHeader title="Categories" back={false} subtitle="Everything sold on BigMol, by department" />
      {isLoading && !roots.length ? (
        <Container className="pt-4"><Skeleton className="h-96 rounded-2xl" /></Container>
      ) : !roots.length ? (
        <EmptyState icon={FiSearch} title="No categories yet" body="Categories appear here once the catalogue is set up." />
      ) : (
        <Container className="pt-3 lg:pt-0 pb-10">
          {/* Mobile / Tablet horizontal department strip */}
          <div className="md:hidden -mx-4 px-4 py-2.5 bg-white border-b border-gray-200 overflow-x-auto scrollbar-hide mb-4">
            <div className="flex gap-2 w-max">
              {roots.map((r) => {
                const on = r.id === current?.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelected(r.id)}
                    aria-current={on ? 'true' : undefined}
                    className={cx(
                      'h-9 px-3.5 rounded-full text-xs font-medium whitespace-nowrap inline-flex items-center gap-2 border transition-colors touch-manipulation',
                      on
                        ? 'bg-primary-600 border-primary-600 text-white'
                        : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50',
                    )}
                  >
                    {r.image ? (
                      <img src={r.image} alt="" className="w-5 h-5 rounded-full object-cover flex-shrink-0" />
                    ) : (
                      <span className={cx('w-5 h-5 rounded-full text-[10px] font-semibold flex items-center justify-center flex-shrink-0', on ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600')}>
                        {r.name?.charAt(0)}
                      </span>
                    )}
                    <span>{r.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="md:grid md:grid-cols-[240px_1fr] lg:grid-cols-[260px_1fr] md:gap-8 min-h-[65vh] items-start">
            <nav aria-label="Departments" className="hidden md:block space-y-1 sticky top-[116px] lg:top-24 max-h-[calc(100vh-120px)] overflow-y-auto scrollbar-hide pr-1">
              {roots.map((r) => {
                const on = r.id === current?.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelected(r.id)}
                    aria-current={on ? 'true' : undefined}
                    className={cx(
                      'w-full flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-xl text-left text-sm transition-colors',
                      on ? 'bg-primary-50 text-primary-800 font-semibold' : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900',
                    )}
                  >
                    <span className="w-8 h-8 rounded-lg bg-gray-100 overflow-hidden flex items-center justify-center flex-shrink-0 text-xs font-semibold text-gray-500">
                      {r.image ? <img src={r.image} alt="" className="w-full h-full object-cover" /> : r.name?.charAt(0)}
                    </span>
                    <span className="line-clamp-2 min-w-0 break-words">{r.name}</span>
                  </button>
                );
              })}
            </nav>

            <section className="min-w-0 space-y-6">
              {current && (
                <>
                  {/* Department Overview Card */}
                  <div className="rounded-2xl bg-[#f4f3f0] border border-gray-200/80 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white border border-gray-200/80 overflow-hidden flex items-center justify-center flex-shrink-0 text-xl font-semibold text-gray-400">
                        {current.image ? (
                          <img src={current.image} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <FiGrid className="text-primary-600" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-lg sm:text-xl font-semibold text-gray-900 break-words">{current.name}</h2>
                        {current.description && (
                          <p className="text-xs sm:text-sm text-gray-600 mt-0.5 line-clamp-2 sm:line-clamp-none break-words">{current.description}</p>
                        )}
                      </div>
                    </div>
                    <Button as={Link} to={`/category/${current.id}`} variant="filled" size="sm" className="self-start sm:self-auto flex-shrink-0">
                      Shop all {current.name}
                    </Button>
                  </div>

                  {/* Subcategories */}
                  {children.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-gray-900 mb-3">Subcategories</h3>
                      <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-3">
                        {children.map((c) => (
                          <Link
                            key={c.id}
                            to={`/category/${c.id}`}
                            className="group rounded-2xl border border-gray-200 bg-white p-3 text-center hover:border-primary-300 transition-colors"
                          >
                            <span className="block aspect-square rounded-xl bg-gray-50 overflow-hidden mx-auto max-w-[96px]">
                              {c.image ? (
                                <img src={c.image} alt="" className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" />
                              ) : (
                                <span className="w-full h-full flex items-center justify-center text-xl font-semibold text-gray-500">{c.name?.charAt(0)}</span>
                              )}
                            </span>
                            <span className="mt-2 block text-[13px] font-medium leading-4 text-gray-800 line-clamp-2 break-words">{c.name}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Department Products Preview */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <h3 className="text-sm font-semibold text-gray-900">Popular in {current.name}</h3>
                      <Link to={`/category/${current.id}`} className="text-xs sm:text-sm font-medium text-primary-700 hover:underline whitespace-nowrap">
                        View all
                      </Link>
                    </div>
                    {deptLoading ? (
                      <ProductGrid products={[]} loading skeletonCount={4} className="grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" />
                    ) : deptProducts.length > 0 ? (
                      <ProductGrid products={deptProducts} className="grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" />
                    ) : (
                      <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-600">
                        <FiShoppingBag className="mx-auto mb-2 text-xl text-gray-500" aria-hidden />
                        No live products in {current.name} right now.
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        </Container>
      )}
    </>
  );
};

/* ---------------- Search ---------------- */

const RECENT_KEY = 'bigmol-recent-searches';
const readRecent = () => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
  } catch {
    return [];
  }
};

const PRICE_PRESETS = [
  { label: 'Under ₹500', min: '', max: '500' },
  { label: '₹500 – ₹1,500', min: '500', max: '1500' },
  { label: '₹1,500+', min: '1500', max: '' },
];

const Filters = ({ value, onChange, categories }) => {
  const set = (k, v) => onChange({ ...value, [k]: v });
  return (
    <div className="space-y-6">
      <Select label="Sort by" value={value.sort} onChange={(e) => set('sort', e.target.value)}>
        {SORT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </Select>
      <Select label="Category" value={value.category} onChange={(e) => set('category', e.target.value)}>
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </Select>
      <div>
        <p className="text-[13px] font-medium text-gray-700 mb-2">Price range</p>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {PRICE_PRESETS.map((p) => {
            const active = value.minPrice === p.min && value.maxPrice === p.max;
            return (
              <Chip
                key={p.label}
                selected={active}
                onClick={() =>
                  onChange(active ? { ...value, minPrice: '', maxPrice: '' } : { ...value, minPrice: p.min, maxPrice: p.max })
                }
                className="h-7 px-2.5 text-xs"
              >
                {p.label}
              </Chip>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Input aria-label="Minimum price" placeholder="Min ₹" inputMode="numeric" value={value.minPrice} onChange={(e) => set('minPrice', e.target.value.replace(/\D/g, ''))} />
          <Input aria-label="Maximum price" placeholder="Max ₹" inputMode="numeric" value={value.maxPrice} onChange={(e) => set('maxPrice', e.target.value.replace(/\D/g, ''))} />
        </div>
      </div>
      <div>
        <p className="text-[13px] font-medium text-gray-700 mb-2">Customer rating</p>
        <div className="flex flex-wrap gap-2">
          {['', '4', '3'].map((r) => (
            <Chip key={r || 'any'} selected={value.minRating === r} onClick={() => set('minRating', r)}>
              {r ? `${r}★ and up` : 'Any'}
            </Chip>
          ))}
        </div>
      </div>
    </div>
  );
};

const DEFAULT_FILTERS = { sort: 'newest', category: '', minPrice: '', maxPrice: '', minRating: '' };

export const SearchPage = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = String(params.get('q') || '').trim();
  const { categories, initialize } = useCategoryStore();
  const cartCount = useCartStore((s) => s.getItemCount());
  const toggleCart = useUIStore((s) => s.toggleCart);
  const [sheet, setSheet] = useState(false);
  const [recent, setRecent] = useState(readRecent);

  // Admin → Settings → Products: default sort and page size.
  const listing = useStoreSettings((st) => st.settings.products);
  const pageSize = Math.min(Math.max(Number(listing.itemsPerPage) || 24, 6), 100);
  const defaultSort = listing.defaultSort || 'newest';
  const [limit, setLimit] = useState(pageSize);
  useEffect(() => setLimit(pageSize), [pageSize]);

  useEffect(() => {
    initialize();
  }, [initialize]);

  const filters = {
    sort: params.get('sort') || defaultSort,
    category: params.get('category') || '',
    minPrice: params.get('minPrice') || '',
    maxPrice: params.get('maxPrice') || '',
    minRating: params.get('minRating') || '',
  };
  const applyFilters = (next) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    Object.entries(next).forEach(([k, v]) => v && !(k === 'sort' && v === defaultSort) && p.set(k, v));
    setParams(p, { replace: true });
    setLimit(pageSize);
  };
  const activeCount = ['category', 'minPrice', 'maxPrice', 'minRating'].filter((k) => filters[k]).length;
  const hasQuery = !!q || activeCount > 0 || params.has('sort');

  useEffect(() => {
    if (!q) return;
    const next = [q, ...readRecent().filter((s) => s !== q)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecent(next);
  }, [q]);

  const removeRecent = (term) => {
    const next = readRecent().filter((s) => s !== term);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecent(next);
  };

  const queryParams = useMemo(() => {
    const p = { page: 1, limit, sort: filters.sort };
    if (q) p.q = q;
    if (filters.category) p.category = filters.category;
    if (filters.minPrice) p.minPrice = filters.minPrice;
    if (filters.maxPrice) p.maxPrice = filters.maxPrice;
    if (filters.minRating) p.minRating = filters.minRating;
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, limit, params, defaultSort]);

  const { data, isLoading, isFetching } = useProducts(hasQuery ? queryParams : { page: 1, limit: 12, sort: 'popular' });
  const payload = unwrap(data) || data;
  const products = useMemo(() => normalizeProducts(payload?.products), [payload]);
  const total = Number(payload?.total || products.length || 0);
  const roots = useMemo(
    () => categories.filter((c) => c.isActive !== false && !parentOf(c)).map((c) => ({ ...c, id: toId(c.id || c._id) })),
    [categories],
  );
  const activeCatName = roots.find((r) => r.id === filters.category)?.name;

  return (
    <>
      {/* Single unified mobile/tablet search header */}
      <div
        className="md:hidden bg-white border-b border-gray-200 flex items-center gap-1.5 px-2 h-16"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <IconButton icon={FiArrowLeft} label="Back" onClick={() => navigate(-1)} />
        <SearchField autoFocus={!q} className="flex-1 min-w-0" />
        <IconButton icon={FiShoppingBag} label="Cart" badge={cartCount} onClick={toggleCart} data-cart-icon />
      </div>

      <Container className="pt-4 md:pt-8 pb-8">
        {!hasQuery ? (
          <div>
            <h1 className="sr-only">Search products</h1>
            {recent.length > 0 && (
              <section className="mb-8">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-[15px] font-semibold text-gray-900">Recent searches</h2>
                  <button
                    type="button"
                    className="text-xs font-medium text-gray-500 hover:text-gray-900"
                    onClick={() => {
                      localStorage.removeItem(RECENT_KEY);
                      setRecent([]);
                    }}
                  >
                    Clear all
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recent.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 h-9 pl-3 pr-1.5 rounded-full bg-gray-100 text-sm text-gray-800 max-w-full"
                    >
                      <FiClock className="text-gray-400 text-xs flex-shrink-0" aria-hidden />
                      <Link to={`/search?q=${encodeURIComponent(s)}`} className="truncate max-w-[200px] hover:underline">
                        {s}
                      </Link>
                      <button
                        type="button"
                        aria-label={`Remove ${s}`}
                        onClick={() => removeRecent(s)}
                        className="w-6 h-6 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200/70 flex items-center justify-center flex-shrink-0"
                      >
                        <FiX className="text-xs" aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
              </section>
            )}
            {roots.length > 0 && (
              <section className="mb-8">
                <h2 className="text-[15px] font-semibold text-gray-900 mb-3">Browse departments</h2>
                <div className="flex flex-wrap gap-2">
                  {roots.map((c) => (
                    <Link
                      key={c.id}
                      to={`/category/${c.id}`}
                      className="h-9 px-4 inline-flex items-center rounded-full border border-gray-300 bg-white text-sm text-gray-800 hover:bg-gray-50"
                    >
                      {c.name}
                    </Link>
                  ))}
                </div>
              </section>
            )}
            <h2 className="text-[15px] font-semibold text-gray-900 mb-4">Popular right now</h2>
            <ProductGrid products={products} loading={isLoading} skeletonCount={10} />
          </div>
        ) : (
          <div className="md:grid md:grid-cols-[240px_1fr] md:gap-8 lg:gap-10 items-start">
            <aside className="hidden md:block sticky top-[116px] lg:top-24">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-[15px] font-semibold text-gray-900">Filters</h2>
                {activeCount > 0 && (
                  <button
                    type="button"
                    onClick={() => applyFilters(DEFAULT_FILTERS)}
                    className="text-xs font-medium text-primary-700 hover:underline"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <Filters value={filters} onChange={applyFilters} categories={roots} />
            </aside>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="min-w-0 flex-1">
                  <h1 className="text-lg sm:text-2xl font-semibold text-gray-900 break-words">
                    {q ? `Results for “${q}”` : 'All products'}
                  </h1>
                  <p className="text-xs sm:text-[13px] text-gray-500 tabular-nums mt-0.5">
                    {isLoading ? 'Searching…' : `${total.toLocaleString('en-IN')} ${total === 1 ? 'result' : 'results'}`}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Button variant="outlined" size="sm" icon={FiSliders} className="md:hidden" onClick={() => setSheet(true)}>
                    Filters{activeCount ? ` · ${activeCount}` : ''}
                  </Button>
                </div>
              </div>

              {/* Active removable filter chips */}
              {activeCount > 0 && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {activeCatName && (
                    <Chip selected onClick={() => applyFilters({ ...filters, category: '' })}>
                      {activeCatName}
                      <FiX className="text-xs" aria-hidden />
                    </Chip>
                  )}
                  {(filters.minPrice || filters.maxPrice) && (
                    <Chip selected onClick={() => applyFilters({ ...filters, minPrice: '', maxPrice: '' })}>
                      {filters.minPrice ? `₹${filters.minPrice}` : '₹0'} – {filters.maxPrice ? `₹${filters.maxPrice}` : 'Any'}
                      <FiX className="text-xs" aria-hidden />
                    </Chip>
                  )}
                  {filters.minRating && (
                    <Chip selected onClick={() => applyFilters({ ...filters, minRating: '' })}>
                      {filters.minRating}★+
                      <FiX className="text-xs" aria-hidden />
                    </Chip>
                  )}
                </div>
              )}

              {!isLoading && products.length === 0 ? (
                <EmptyState
                  icon={FiSearch}
                  title="No matching products"
                  body="Try a different keyword or clear one of your filters."
                  action={
                    <div className="flex flex-wrap gap-2 justify-center">
                      {activeCount > 0 && (
                        <Button variant="tonal" icon={FiX} onClick={() => applyFilters(DEFAULT_FILTERS)}>
                          Clear filters
                        </Button>
                      )}
                      {q && (
                        <Button variant="outlined" onClick={() => navigate('/search')}>
                          Browse all
                        </Button>
                      )}
                    </div>
                  }
                />
              ) : (
                <>
                  <ProductGrid products={products} loading={isLoading} className="xl:grid-cols-4" />
                  {products.length < total && (
                    <div className="mt-10 flex justify-center">
                      <Button variant="outlined" loading={isFetching} onClick={() => setLimit((l) => l + pageSize)}>
                        Show more
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </Container>

      <FilterSheet open={sheet} onClose={() => setSheet(false)} initial={filters} onApply={applyFilters} categories={roots} />
    </>
  );
};

const FilterSheet = ({ open, onClose, initial, onApply, categories }) => {
  const [draft, setDraft] = useState(initial);
  useEffect(() => {
    if (open) setDraft(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filters & Sort"
      footer={
        <div className="flex gap-3">
          <Button variant="outlined" size="lg" className="flex-1" onClick={() => setDraft(DEFAULT_FILTERS)}>Reset</Button>
          <Button size="lg" className="flex-[2]" onClick={() => { onApply(draft); onClose(); }}>Show results</Button>
        </div>
      }
    >
      <Filters value={draft} onChange={setDraft} categories={categories} />
    </Sheet>
  );
};
