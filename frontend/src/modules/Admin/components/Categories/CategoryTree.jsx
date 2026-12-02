import { useState } from 'react';
import { FiChevronDown, FiChevronRight, FiEdit, FiTrash2, FiEye, FiEyeOff, FiPlus } from 'react-icons/fi';
import Badge from '../../../../shared/components/Badge';
import Button from '../Button';

export const parentIdOf = (cat) => {
  const p = typeof cat?.parentId === 'object' ? (cat.parentId?._id ?? cat.parentId?.id ?? null) : cat?.parentId;
  return p ? String(p) : null;
};

const byOrder = (a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name);

/**
 * Category tree.
 * - categories: every category (the tree is always built from the full list)
 * - visibleIds: Set of ids to show (matches plus their parents), or null for all
 * - matchIds: Set of ids that matched the search/filter, highlighted
 * - forceExpand: open every branch (used while searching/filtering)
 * - counts: { [id]: { own, total } } products directly in / in the whole branch
 */
const CategoryTree = ({
  categories,
  visibleIds = null,
  matchIds = null,
  forceExpand = false,
  counts = {},
  onEdit,
  onDelete,
  onAddSubcategory,
  onToggleStatus,
}) => {
  const [expanded, setExpanded] = useState({});
  const toggleExpand = (id) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const shown = (cat) => !visibleIds || visibleIds.has(String(cat.id));
  const childrenOf = (id) => categories.filter((c) => parentIdOf(c) === String(id) && shown(c)).sort(byOrder);

  const renderCategory = (category, level) => {
    const id = String(category.id);
    const children = childrenOf(id);
    const allChildren = categories.filter((c) => parentIdOf(c) === id).length;
    const hasChildren = children.length > 0;
    const isExpanded = forceExpand || expanded[id];
    const isMatch = !matchIds || matchIds.has(id);
    const count = counts[id] || { own: 0, total: 0 };
    const productLabel = `${count.total} product${count.total === 1 ? '' : 's'}`;

    const actions = (compact) => (
      <>
        {onAddSubcategory && (
          <Button onClick={() => onAddSubcategory(category.id)} variant={compact ? 'iconBlue' : 'ghostBlue'} size="sm" icon={FiPlus} title="Add sub-category" className={compact ? '' : 'flex-1'}>
            {compact ? null : 'Add sub'}
          </Button>
        )}
        <Button
          onClick={() => onToggleStatus(category)}
          variant={compact ? 'icon' : 'ghost'}
          size="sm"
          icon={category.isActive ? FiEyeOff : FiEye}
          title={category.isActive ? 'Hide from store' : 'Show in store'}
          className={compact ? '' : 'flex-1'}
        >
          {compact ? null : category.isActive ? 'Hide' : 'Show'}
        </Button>
        <Button onClick={() => onEdit(category)} variant={compact ? 'iconBlue' : 'ghostBlue'} size="sm" icon={FiEdit} title="Edit" className={compact ? '' : 'flex-1'}>
          {compact ? null : 'Edit'}
        </Button>
        <Button onClick={() => onDelete(category)} variant={compact ? 'iconRed' : 'ghostRed'} size="sm" icon={FiTrash2} title="Delete" className={compact ? '' : 'flex-1'}>
          {compact ? null : 'Delete'}
        </Button>
      </>
    );

    const image = (size) => (category.image ? (
      <img
        src={category.image}
        alt=""
        className={`${size} object-cover rounded-lg flex-shrink-0 border border-gray-100`}
        onError={(e) => { e.currentTarget.style.display = 'none'; }}
      />
    ) : (
      <div className={`${size} rounded-lg bg-gray-100 flex-shrink-0 flex items-center justify-center text-gray-400 text-xs font-semibold`}>
        {category.name.charAt(0).toUpperCase()}
      </div>
    ));

    const expandButton = hasChildren ? (
      <Button
        onClick={() => toggleExpand(id)}
        variant="icon"
        icon={isExpanded ? FiChevronDown : FiChevronRight}
        className="text-gray-600 flex-shrink-0"
        aria-label={isExpanded ? `Collapse ${category.name}` : `Expand ${category.name}`}
        disabled={forceExpand}
      />
    ) : <div className="w-6 flex-shrink-0" />;

    return (
      <div key={id} className="select-none">
        {/* Phone */}
        <div className="sm:hidden" style={{ marginLeft: `${level * 14}px` }}>
          <div className={`bg-white border rounded-2xl p-3 mb-2 ${isMatch ? 'border-gray-200' : 'border-dashed border-gray-200 opacity-70'}`}>
            <div className="flex items-start gap-2 mb-2">
              {expandButton}
              {image('w-12 h-12')}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-gray-900 leading-tight line-clamp-1">{category.name}</h3>
                  <Badge variant={category.isActive ? 'success' : 'error'} className="flex-shrink-0 text-[10px] px-2 py-0.5">
                    {category.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  {productLabel}{allChildren ? ` · ${allChildren} sub-categor${allChildren === 1 ? 'y' : 'ies'}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-gray-100">{actions(false)}</div>
          </div>
        </div>

        {/* Desktop */}
        <div
          className={`hidden sm:flex items-center gap-2 p-2.5 rounded-lg hover:bg-gray-50 transition-colors ${isMatch ? '' : 'opacity-60'}`}
          style={{ paddingLeft: `${level * 24 + 10}px` }}
        >
          {expandButton}
          {image('w-9 h-9')}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <p className="font-semibold text-gray-800 truncate">{category.name}</p>
              {allChildren > 0 && <span className="text-xs text-gray-500">{allChildren} sub</span>}
            </div>
            {category.description && <p className="text-xs text-gray-500 truncate">{category.description}</p>}
          </div>
          <span className="text-xs text-gray-600 tabular-nums w-24 text-right" title={count.total !== count.own ? `${count.own} directly in this category` : undefined}>
            {productLabel}
          </span>
          <Badge variant={category.isActive ? 'success' : 'error'}>{category.isActive ? 'Active' : 'Inactive'}</Badge>
          <div className="flex items-center gap-1">{actions(true)}</div>
        </div>

        {hasChildren && isExpanded && (
          <div>
            {children.map((child) => renderCategory(child, level + 1))}
          </div>
        )}
      </div>
    );
  };

  const roots = categories.filter((c) => !parentIdOf(c) && shown(c)).sort(byOrder);
  // Categories whose parent no longer exists still need a place in the tree.
  const orphans = categories.filter((c) => parentIdOf(c) && !categories.some((p) => String(p.id) === parentIdOf(c)) && shown(c));

  return (
    <div className="space-y-1">
      {[...roots, ...orphans].map((category) => renderCategory(category, 0))}
    </div>
  );
};

export default CategoryTree;
