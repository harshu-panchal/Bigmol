import { useState, useEffect, useMemo } from 'react';
import { FiPlus, FiSearch, FiTrash2, FiEdit, FiEye, FiEyeOff } from 'react-icons/fi';
import { useCategoryStore } from '../../../../shared/store/categoryStore';
import CategoryForm from '../../components/Categories/CategoryForm';
import CategoryTree, { parentIdOf } from '../../components/Categories/CategoryTree';
import ConfirmModal from '../../components/ConfirmModal';
import Pagination from '../../components/Pagination';
import AnimatedSelect from '../../components/AnimatedSelect';
import Badge from '../../../../shared/components/Badge';
import { generateCSV } from '../../utils/adminHelpers';
import toast from 'react-hot-toast';

const ITEMS_PER_PAGE = 15;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const ManageCategories = () => {
  const { categories, initialize, deleteCategory, updateCategory } = useCategoryStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [parentCategoryId, setParentCategoryId] = useState(null);
  const [viewMode, setViewMode] = useState('tree');
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    initialize();
  }, [initialize]);

  // Family relationships and product counts, worked out once per load.
  const info = useMemo(() => {
    const byId = new Map(categories.map((c) => [String(c.id), c]));
    const kids = new Map();
    categories.forEach((c) => {
      const p = parentIdOf(c);
      if (p) kids.set(p, [...(kids.get(p) || []), String(c.id)]);
    });
    const descendants = (id) => (kids.get(id) || []).flatMap((k) => [k, ...descendants(k)]);
    const path = (c) => {
      const names = [c.name];
      const seen = new Set([String(c.id)]);
      let p = parentIdOf(c);
      while (p && byId.has(p) && !seen.has(p)) {
        seen.add(p);
        names.unshift(byId.get(p).name);
        p = parentIdOf(byId.get(p));
      }
      return names.join(' › ');
    };
    const counts = {};
    categories.forEach((c) => {
      const id = String(c.id);
      const own = Number(c.productCount) || 0;
      const total = own + descendants(id).reduce((s, d) => s + (Number(byId.get(d)?.productCount) || 0), 0);
      counts[id] = { own, total, subs: (kids.get(id) || []).length, allSubs: descendants(id).length };
    });
    const hiddenAncestor = (c) => {
      let p = parentIdOf(c);
      const seen = new Set();
      while (p && byId.has(p) && !seen.has(p)) {
        seen.add(p);
        if (byId.get(p).isActive === false) return byId.get(p);
        p = parentIdOf(byId.get(p));
      }
      return null;
    };
    return { byId, counts, path, hiddenAncestor };
  }, [categories]);

  const filtering = Boolean(searchQuery.trim()) || selectedStatus !== 'all';

  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories.filter((c) => {
      const matchesSearch = !q || c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q);
      const matchesStatus =
        selectedStatus === 'all' ||
        (selectedStatus === 'active' && c.isActive !== false) ||
        (selectedStatus === 'inactive' && c.isActive === false);
      return matchesSearch && matchesStatus;
    });
  }, [categories, searchQuery, selectedStatus]);

  // In the tree, a match is shown together with its parents so it has a place to sit.
  const treeFilter = useMemo(() => {
    if (!filtering) return { visibleIds: null, matchIds: null };
    const matchIds = new Set(matches.map((c) => String(c.id)));
    const visibleIds = new Set(matchIds);
    matches.forEach((c) => {
      let p = parentIdOf(c);
      while (p && !visibleIds.has(p) && info.byId.has(p)) {
        visibleIds.add(p);
        p = parentIdOf(info.byId.get(p));
      }
    });
    return { visibleIds, matchIds };
  }, [filtering, matches, info]);

  const listRows = useMemo(
    () => [...matches].sort((a, b) => info.path(a).localeCompare(info.path(b))),
    [matches, info],
  );
  const totalPages = Math.max(1, Math.ceil(listRows.length / ITEMS_PER_PAGE));
  const pageRows = listRows.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedStatus]);

  const openCreate = () => { setEditingCategory(null); setParentCategoryId(null); setShowForm(true); };
  const openAddSub = (parentId) => { setEditingCategory(null); setParentCategoryId(parentId); setShowForm(true); };
  const openEdit = (category) => { setEditingCategory(category); setParentCategoryId(null); setShowForm(true); };
  const closeForm = () => { setShowForm(false); setEditingCategory(null); setParentCategoryId(null); };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusy(true);
    // The store shows "deleted" only if the server really deleted it,
    // and the server's reason if it refused.
    const ok = await deleteCategory(target.id);
    setBusy(false);
    if (ok) initialize();
  };

  const confirmToggle = async () => {
    const target = toggleTarget;
    setToggleTarget(null);
    setBusy(true);
    try {
      await updateCategory(target.id, { isActive: target.isActive === false });
      initialize();
    } catch {
      // api.js shows the error
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    if (!listRows.length) return toast('Nothing to export');
    generateCSV(listRows, [
      { label: 'ID', accessor: (r) => r.id },
      { label: 'Category', accessor: (r) => r.name },
      { label: 'Full path', accessor: (r) => info.path(r) },
      { label: 'Parent', accessor: (r) => info.byId.get(parentIdOf(r))?.name || '' },
      { label: 'Products (directly)', accessor: (r) => info.counts[String(r.id)]?.own ?? 0 },
      { label: 'Products (incl. sub-categories)', accessor: (r) => info.counts[String(r.id)]?.total ?? 0 },
      { label: 'Status', accessor: (r) => (r.isActive === false ? 'Inactive' : 'Active') },
      { label: 'Description', accessor: (r) => r.description || '' },
    ], 'categories');
  };

  // ----- dialog text -----
  const deleteInfo = deleteTarget ? info.counts[String(deleteTarget.id)] : null;
  const deleteBlocked = deleteInfo && (deleteInfo.subs > 0 || deleteInfo.own > 0);
  const toggleInfo = toggleTarget ? info.counts[String(toggleTarget.id)] : null;
  const hiding = toggleTarget && toggleTarget.isActive !== false;
  const blockedBy = toggleTarget && !hiding ? info.hiddenAncestor(toggleTarget) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 lg:hidden">Manage Categories</h1>
          <p className="text-sm text-gray-600">
            {plural(categories.length, 'category', 'categories')} · inactive categories also hide their sub-categories and products from the store.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 font-semibold text-sm">
          <FiPlus /> Add category
        </button>
      </div>

      <div className="bg-white rounded-xl p-4 border border-gray-200 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search categories and sub-categories"
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm"
            />
          </div>
          <AnimatedSelect
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]}
            className="w-full sm:w-auto min-w-[150px]"
          />
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1 w-full sm:w-auto">
            {[['tree', 'Tree'], ['list', 'List']].map(([mode, label]) => (
              <button key={mode} type="button" onClick={() => setViewMode(mode)}
                className={`flex-1 sm:flex-initial px-3 py-1.5 rounded text-sm font-medium ${viewMode === mode ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-600'}`}>
                {label}
              </button>
            ))}
          </div>
          {filtering && <p className="text-sm text-gray-600">{plural(matches.length, 'match', 'matches')}</p>}
          <button type="button" onClick={exportCsv} className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold hover:bg-gray-50">Export CSV</button>
        </div>
      </div>

      <div className={`bg-white rounded-xl p-3 sm:p-5 border border-gray-200 ${busy ? 'opacity-60 pointer-events-none' : ''}`}>
        {!categories.length ? (
          <p className="text-center text-gray-500 py-12">No categories yet. Add your first one.</p>
        ) : !matches.length ? (
          <p className="text-center text-gray-500 py-12">No categories match. Try a different search or status.</p>
        ) : viewMode === 'tree' ? (
          <CategoryTree
            categories={categories}
            visibleIds={treeFilter.visibleIds}
            matchIds={treeFilter.matchIds}
            forceExpand={filtering}
            counts={info.counts}
            onEdit={openEdit}
            onDelete={setDeleteTarget}
            onAddSubcategory={openAddSub}
            onToggleStatus={setToggleTarget}
          />
        ) : (
          <>
            <div className="divide-y divide-gray-100">
              {pageRows.map((c) => {
                const count = info.counts[String(c.id)] || { own: 0, total: 0 };
                const parent = info.byId.get(parentIdOf(c));
                return (
                  <div key={c.id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 py-3">
                    {c.image ? (
                      <img src={c.image} alt="" className="w-10 h-10 object-cover rounded-lg" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 text-xs font-semibold">{c.name.charAt(0).toUpperCase()}</div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-800 truncate">{c.name}</p>
                      <p className="text-xs text-gray-500 truncate">{parent ? `in ${info.path(parent)}` : 'Main category'}</p>
                    </div>
                    <span className="text-xs text-gray-600 tabular-nums w-28 text-right">
                      {plural(count.total, 'product', 'products')}
                    </span>
                    <Badge variant={c.isActive === false ? 'error' : 'success'}>{c.isActive === false ? 'Inactive' : 'Active'}</Badge>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setToggleTarget(c)} title={c.isActive === false ? 'Show in store' : 'Hide from store'} className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg">
                        {c.isActive === false ? <FiEye /> : <FiEyeOff />}
                      </button>
                      <button type="button" onClick={() => openEdit(c)} title="Edit" className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg"><FiEdit /></button>
                      <button type="button" onClick={() => setDeleteTarget(c)} title="Delete" className="p-2 text-red-600 hover:bg-red-50 rounded-lg"><FiTrash2 /></button>
                    </div>
                  </div>
                );
              })}
            </div>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={listRows.length}
              itemsPerPage={ITEMS_PER_PAGE}
              onPageChange={setCurrentPage}
              className="mt-4"
            />
          </>
        )}
      </div>

      {showForm && (
        <CategoryForm
          category={editingCategory}
          parentId={parentCategoryId}
          onClose={closeForm}
          onSave={() => {
            initialize();
            closeForm();
          }}
        />
      )}

      {/* Delete: either a real confirmation, or why it can't be deleted yet */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        // Blocked: offer to hide it instead (nothing to do if it's already hidden).
        onConfirm={deleteBlocked ? () => { if (deleteTarget.isActive !== false) setToggleTarget(deleteTarget); } : confirmDelete}
        type={deleteBlocked ? 'warning' : 'danger'}
        title={deleteTarget ? (deleteBlocked ? `"${deleteTarget.name}" can't be deleted yet` : `Delete "${deleteTarget.name}"?`) : ''}
        message={deleteTarget ? (deleteBlocked
          ? `It still has ${[
            deleteInfo.subs ? plural(deleteInfo.subs, 'sub-category', 'sub-categories') : null,
            deleteInfo.own ? plural(deleteInfo.own, 'product', 'products') : null,
          ].filter(Boolean).join(' and ')}. Move ${deleteInfo.subs ? 'or delete them' : 'the products to another category'} first, or hide the category so customers can't see it.`
          : 'This permanently removes the category. It has no products or sub-categories.') : ''}
        confirmText={deleteBlocked ? (deleteTarget?.isActive === false ? 'OK' : 'Hide instead') : 'Delete'}
        cancelText={deleteBlocked ? 'Close' : 'Cancel'}
      />

      {/* Hide / show: say exactly what customers lose or get back */}
      <ConfirmModal
        isOpen={!!toggleTarget && !deleteTarget}
        onClose={() => setToggleTarget(null)}
        onConfirm={confirmToggle}
        type={hiding ? 'warning' : 'info'}
        title={toggleTarget ? (hiding ? `Hide "${toggleTarget.name}" from the store?` : `Show "${toggleTarget.name}" in the store?`) : ''}
        message={toggleTarget && toggleInfo ? (hiding
          ? `Customers won't see this category${toggleInfo.allSubs ? `, its ${plural(toggleInfo.allSubs, 'sub-category', 'sub-categories')}` : ''}${toggleInfo.total ? `, or the ${plural(toggleInfo.total, 'product', 'products')} in ${toggleInfo.allSubs ? 'them' : 'it'}` : ''}. Nothing is deleted; you can show it again anytime.`
          : blockedBy
            ? `It will be marked active, but customers still won't see it while its parent "${blockedBy.name}" is hidden.`
            : `Customers will see this category${toggleInfo.total ? ` and its ${plural(toggleInfo.total, 'product', 'products')}` : ''} again.`) : ''}
        confirmText={hiding ? 'Hide' : 'Show'}
        cancelText="Cancel"
      />
    </div>
  );
};

export default ManageCategories;
