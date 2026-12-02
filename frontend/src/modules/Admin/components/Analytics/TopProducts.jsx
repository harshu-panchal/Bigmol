import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { FiArrowUpRight, FiPackage, FiShoppingBag } from 'react-icons/fi';
import { formatCurrency } from '../../utils/adminHelpers';

const TopProducts = ({ products = [] }) => {
  const navigate = useNavigate();

  // Find max sales to scale progress bars relative to the top product
  const maxSales = useMemo(() => {
    if (!products.length) return 1;
    return Math.max(...products.map((p) => p.totalSold ?? p.sales ?? 1), 1);
  }, [products]);

  const medals = [
    'bg-amber-100 text-amber-800 border-amber-300',
    'bg-slate-100 text-slate-700 border-slate-300',
    'bg-orange-100 text-orange-800 border-orange-300',
  ];

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-200/90 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-gray-900">
              Top Selling Products
            </h3>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Ranked by total quantity sold
            </p>
          </div>
          <button
            onClick={() => navigate('/admin/products')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline"
          >
            <span>Catalog</span>
            <FiArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {products.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <FiPackage className="w-10 h-10 mb-2 opacity-50" />
            <p className="text-sm font-medium">No sales recorded yet.</p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {products.slice(0, 5).map((product, index) => {
              const salesCount = product.totalSold ?? product.sales ?? 0;
              const rev = product.revenue || 0;
              const percentage = Math.round((salesCount / maxSales) * 100);
              const rankClass = medals[index] || 'bg-gray-100 text-gray-600 border-gray-200';

              return (
                <motion.div
                  key={product._id || product.id || index}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.05 }}
                  onClick={() => product._id && navigate(`/admin/products`)}
                  className="group relative p-3 rounded-xl bg-gray-50/80 hover:bg-gray-100/90 border border-gray-100 transition-all duration-150 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Rank badge */}
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border flex-shrink-0 ${rankClass}`}
                      >
                        {index + 1}
                      </span>

                      {/* Product Thumbnail */}
                      <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 overflow-hidden flex items-center justify-center flex-shrink-0">
                        {product.image ? (
                          <img
                            src={product.image}
                            alt={product.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            onError={(e) => {
                              e.target.style.display = 'none';
                            }}
                          />
                        ) : (
                          <FiShoppingBag className="w-4 h-4 text-gray-400" />
                        )}
                      </div>

                      {/* Product Name */}
                      <div className="min-w-0">
                        <h4 className="text-xs sm:text-sm font-semibold text-gray-900 truncate group-hover:text-primary-600 transition-colors">
                          {product.name}
                        </h4>
                        <span className="text-[11px] text-gray-500 font-medium">
                          {salesCount.toLocaleString()} units sold
                        </span>
                      </div>
                    </div>

                    {/* Revenue */}
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs sm:text-sm font-extrabold text-gray-900">
                        {formatCurrency(rev)}
                      </p>
                    </div>
                  </div>

                  {/* Relative Sales Progress Bar */}
                  <div className="w-full bg-gray-200 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {products.length > 5 && (
        <div className="pt-3 border-t border-gray-100 mt-4 text-center">
          <button
            onClick={() => navigate('/admin/products')}
            className="text-xs font-semibold text-gray-500 hover:text-gray-800"
          >
            +{products.length - 5} more products in catalog
          </button>
        </div>
      )}
    </div>
  );
};

export default TopProducts;
