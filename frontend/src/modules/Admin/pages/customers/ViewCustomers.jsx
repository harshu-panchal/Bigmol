import { useState, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { FiSearch, FiDownload } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { useCustomerStore } from '../../../../shared/store/customerStore';
import CustomerCard from '../../components/Customers/CustomerCard';
import CustomerDetail from '../../components/Customers/CustomerDetail';
import DataTable from '../../components/DataTable';
import Pagination from '../../components/Pagination';
import AnimatedSelect from '../../components/AnimatedSelect';
import Badge from '../../../../shared/components/Badge';
import { formatPrice } from '../../../../shared/utils/helpers';
import { generateCSV } from '../../utils/adminHelpers';
import { getAllCustomers } from '../../services/adminService';

const ITEMS_PER_PAGE = 12;
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'spent', label: 'Highest spending' },
  { value: 'orders', label: 'Most orders' },
  { value: 'lastOrder', label: 'Ordered most recently' },
];

const ViewCustomers = () => {
  const { customers, pagination, initialize, fetchCustomerById, isLoading } = useCustomerStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [sort, setSort] = useState('newest');
  const [viewMode, setViewMode] = useState('grid');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [startInEditMode, setStartInEditMode] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  // Search after typing pauses, not on every key.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const queryParams = useCallback((extra = {}) => ({
    search: debouncedSearch || undefined,
    status: selectedStatus !== 'all' ? selectedStatus : undefined,
    sort,
    ...extra,
  }), [debouncedSearch, selectedStatus, sort]);

  const load = useCallback(() => initialize(queryParams({ page: currentPage, limit: ITEMS_PER_PAGE })), [initialize, queryParams, currentPage]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => { setCurrentPage(1); }, [debouncedSearch, selectedStatus, sort]);

  const openCustomer = (customer, editMode = false) => {
    setSelectedCustomer(customer);
    setStartInEditMode(editMode);
  };

  const closeCustomer = () => {
    setSelectedCustomer(null);
    setStartInEditMode(false);
    if (searchParams.get('edit')) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('edit');
        return next;
      });
    }
  };

  // ?edit=<id> (from the customer page) opens that customer for editing,
  // whichever page of the list they're on.
  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!editId || selectedCustomer) return;
    const inList = customers.find((c) => String(c.id) === String(editId));
    if (inList) {
      openCustomer(inList, true);
      return;
    }
    let alive = true;
    fetchCustomerById(editId).then((c) => {
      if (alive && c) openCustomer(c, true);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, customers]);

  // Every matching customer, not just this page.
  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = [];
      let page = 1;
      let pages = 1;
      do {
        const res = await getAllCustomers(queryParams({ page, limit: 200 }));
        all.push(...(res?.data?.customers || []));
        pages = Number(res?.data?.pagination?.pages || 1);
        page += 1;
      } while (page <= pages);
      if (!all.length) return toast('Nothing to export');
      generateCSV(all, [
        { label: 'Name', accessor: (r) => r.name },
        { label: 'Email', accessor: (r) => r.email },
        { label: 'Phone', accessor: (r) => r.phone || '' },
        { label: 'Orders', accessor: (r) => r.orders || 0 },
        { label: 'Cancelled orders', accessor: (r) => r.cancelledOrders || 0 },
        { label: 'Total spent (₹)', accessor: (r) => r.totalSpent || 0 },
        { label: 'Last order', accessor: (r) => fmtDate(r.lastOrderDate) },
        { label: 'Status', accessor: (r) => (r.isActive ? 'Active' : 'Blocked') },
        { label: 'Joined', accessor: (r) => fmtDate(r.createdAt) },
      ], 'customers');
    } catch {
      // api.js shows the error
    } finally {
      setExporting(false);
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'Customer',
      sortable: false,
      render: (value, row) => (
        <Link to={`/admin/customers/${row.id}`} className="block min-w-[180px]">
          <p className="font-semibold text-gray-800 hover:text-primary-700">{value}</p>
          <p className="text-xs text-gray-500">{row.email}</p>
        </Link>
      ),
    },
    { key: 'phone', label: 'Phone', sortable: false, render: (value) => value || <span className="text-gray-400">—</span> },
    {
      key: 'orders',
      label: 'Orders',
      sortable: false,
      render: (value, row) => (
        <span className="tabular-nums">
          {value || 0}
          {row.cancelledOrders > 0 && <span className="block text-xs text-gray-500">+{row.cancelledOrders} cancelled</span>}
        </span>
      ),
    },
    { key: 'totalSpent', label: 'Spent', sortable: false, render: (value) => <span className="tabular-nums font-medium">{formatPrice(value || 0)}</span> },
    { key: 'lastOrderDate', label: 'Last order', sortable: false, render: (value) => (value ? fmtDate(value) : <span className="text-gray-400">Never</span>) },
    {
      key: 'status',
      label: 'Status',
      sortable: false,
      render: (value) => <Badge variant={value === 'active' ? 'success' : 'error'}>{value === 'active' ? 'Active' : 'Blocked'}</Badge>,
    },
    {
      key: 'actions',
      label: '',
      sortable: false,
      render: (_, row) => (
        <button type="button" onClick={() => openCustomer(row)} className="px-3 py-1 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-semibold">
          View
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 lg:hidden">Customers</h1>
        <p className="text-sm text-gray-600">
          {pagination.total || 0} customers. &ldquo;Spent&rdquo; counts paid or delivered orders only; cancelled and returned orders are left out.
        </p>
      </div>

      <div className="bg-white rounded-xl p-4 border border-gray-200">
        <div className="flex flex-col lg:flex-row flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, email or phone"
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
            />
          </div>
          <AnimatedSelect
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'blocked', label: 'Blocked' },
            ]}
            className="min-w-[140px]"
          />
          <AnimatedSelect value={sort} onChange={(e) => setSort(e.target.value)} options={SORTS} className="min-w-[180px]" />
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
            {[['grid', 'Grid'], ['table', 'Table']].map(([mode, label]) => (
              <button key={mode} type="button" onClick={() => setViewMode(mode)}
                className={`flex-1 px-3 py-1.5 rounded text-sm font-medium ${viewMode === mode ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-600'}`}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={exportCsv} disabled={exporting} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50">
            <FiDownload /> {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
      </div>

      <div className={`bg-white rounded-xl p-4 sm:p-6 border border-gray-200 ${isLoading ? 'opacity-60' : ''}`}>
        {customers.length === 0 ? (
          <p className="text-center text-gray-500 py-12">
            {isLoading ? 'Loading customers…' : debouncedSearch || selectedStatus !== 'all' ? 'No customers match.' : 'No customers yet.'}
          </p>
        ) : (
          <>
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {customers.map((customer) => (
                  <CustomerCard key={customer.id} customer={customer} onView={openCustomer} />
                ))}
              </div>
            ) : (
              <DataTable data={customers} columns={columns} pagination={false} />
            )}
            {/* Paging for both views */}
            <Pagination
              currentPage={currentPage}
              totalPages={pagination.pages}
              totalItems={pagination.total}
              itemsPerPage={ITEMS_PER_PAGE}
              onPageChange={setCurrentPage}
              className="mt-6"
            />
          </>
        )}
      </div>

      {selectedCustomer && (
        <CustomerDetail
          key={selectedCustomer.id}
          customer={selectedCustomer}
          onClose={closeCustomer}
          startEditing={startInEditMode}
          onUpdate={load}
        />
      )}
    </div>
  );
};

export default ViewCustomers;
