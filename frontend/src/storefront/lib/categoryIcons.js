import {
  FiAward,
  FiBox,
  FiCpu,
  FiGift,
  FiGrid,
  FiHome,
  FiLayers,
  FiShoppingBag,
  FiTrendingUp,
} from 'react-icons/fi';
import { toId } from './catalog';

const DEPT_ICON_MATCHERS = [
  [/cloth|apparel|fashion|ethnic|wear/i, FiLayers],
  [/shoe|foot|athletic|sport/i, FiTrendingUp],
  [/bag|luggage/i, FiShoppingBag],
  [/jewel|watch|accessor/i, FiAward],
  [/electr|tech|gadget/i, FiCpu],
  [/home|kitchen|cook|living/i, FiHome],
  [/beauty|care|skin/i, FiGift],
  [/grocery|food|fresh/i, FiBox],
];

/** Returns a crisp fallback vector icon matched to a department name. */
export const iconForDepartment = (name = '') => {
  const found = DEPT_ICON_MATCHERS.find(([rx]) => rx.test(name));
  return found ? found[1] : FiGrid;
};

/** Returns active top-level categories normalized with string `id`. */
export const getRootCategories = (categories = []) =>
  categories
    .filter((c) => c.isActive !== false && !c.parentId)
    .map((c) => ({ ...c, id: toId(c.id || c._id) }))
    .filter((c) => Boolean(c.id));
