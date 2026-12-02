import { useCallback, useEffect, useState } from 'react';
import { FiTruck } from 'react-icons/fi';
import { motion } from 'framer-motion';
import DataTable from '../../components/DataTable';
import ExportButton from '../../components/ExportButton';
import { formatPrice } from '../../../../shared/utils/helpers';
import * as adminService from '../../services/adminService';

const inputCls = 'px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';

/** Delivery charged to customers vs. what couriers billed, per seller. */
const ShippingReport = () => {
  const [range, setRange] = useState({ startDate: '', endDate: '' });
  const [data, setData] = useState({ sellers: [], totals: null });
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.getShippingReport(range);
      setData(res?.data ?? res ?? { sellers: [], totals: null });
    } catch {
      // api.js shows the error
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  const t = data.totals;
  const columns = [
    { key: 'vendorName', label: 'Seller', sortable: true },
    { key: 'orders', label: 'Orders', sortable: true },
    { key: 'freeOrders', label: 'Free delivery', sortable: true },
    { key: 'charged', label: 'Customers paid', sortable: true, render: (v) => formatPrice(v) },
    { key: 'codFees', label: 'COD fees', sortable: true, render: (v) => formatPrice(v) },
    { key: 'booked', label: 'Parcels booked', sortable: true },
    { key: 'courierCost', label: 'Courier billed', sortable: true, render: (v, row) => (row.comparedParcels ? formatPrice(v) : '—') },
    {
      key: 'difference',
      label: 'Gain / loss',
      sortable: true,
      render: (v, row) =>
        row.comparedParcels ? (
          <span className={v < 0 ? 'text-red-600 font-semibold' : 'text-green-700 font-semibold'}>{v < 0 ? '−' : '+'}{formatPrice(Math.abs(v))}</span>
        ) : (
          <span className="text-gray-400">No courier bills yet</span>
        ),
    },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2"><FiTruck /> Shipping Report</h1>
        <p className="text-sm text-gray-600">
          What customers paid for delivery against what the courier billed each seller. A loss means the seller's delivery charges are too low.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3 bg-white rounded-xl p-4 border border-gray-200">
        <label className="text-xs font-semibold text-gray-700">
          From
          <input type="date" className={`${inputCls} block mt-1`} value={range.startDate} onChange={(e) => setRange({ ...range, startDate: e.target.value })} />
        </label>
        <label className="text-xs font-semibold text-gray-700">
          To
          <input type="date" className={`${inputCls} block mt-1`} value={range.endDate} onChange={(e) => setRange({ ...range, endDate: e.target.value })} />
        </label>
        <div className="ml-auto">
          <ExportButton
            data={data.sellers}
            headers={[
              { label: 'Seller', accessor: (r) => r.vendorName },
              { label: 'Orders', accessor: (r) => r.orders },
              { label: 'Free delivery orders', accessor: (r) => r.freeOrders },
              { label: 'Customers paid', accessor: (r) => r.charged },
              { label: 'COD fees', accessor: (r) => r.codFees },
              { label: 'Parcels booked', accessor: (r) => r.booked },
              { label: 'Courier billed', accessor: (r) => r.courierCost },
              { label: 'Gain/loss', accessor: (r) => r.difference },
            ]}
            filename="shipping-report"
          />
        </div>
      </div>

      {t && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['Orders', t.orders],
            ['Customers paid', formatPrice(t.charged)],
            ['Courier billed', formatPrice(t.courierCost)],
            ['Gain / loss', `${t.difference < 0 ? '−' : '+'}${formatPrice(Math.abs(t.difference))}`],
          ].map(([k, v]) => (
            <div key={k} className="bg-white rounded-xl p-4 border border-gray-200">
              <p className="text-xs text-gray-500">{k}</p>
              <p className="text-xl font-bold text-gray-800 mt-1">{v}</p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-xl p-10 text-center text-gray-500 border border-gray-200">Loading…</div>
      ) : data.sellers.length ? (
        <DataTable data={data.sellers} columns={columns} pagination itemsPerPage={20} />
      ) : (
        <div className="bg-white rounded-xl p-10 text-center text-gray-500 border border-gray-200">No orders in this period.</div>
      )}
      <p className="text-xs text-gray-500">
        Courier bills are recorded when a seller books a parcel through Shiprocket. Gain / loss only compares parcels whose bill is known.
      </p>
    </motion.div>
  );
};

export default ShippingReport;
