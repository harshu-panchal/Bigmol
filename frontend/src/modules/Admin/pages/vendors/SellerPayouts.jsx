import { useCallback, useEffect, useState } from 'react';
import { FiDollarSign, FiX, FiAlertTriangle, FiCopy } from 'react-icons/fi';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import ExportButton from '../../components/ExportButton';
import { formatPrice } from '../../../../shared/utils/helpers';
import * as adminService from '../../services/adminService';

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const METHOD = { bank_transfer: 'Bank transfer', upi: 'UPI', cheque: 'Cheque', other: 'Other' };
const unwrap = (res) => res?.data ?? res;

const copy = (text) => navigator.clipboard?.writeText(String(text)).then(() => toast.success('Copied'));

/** Review a seller's ready earnings and record the transfer. */
const PayModal = ({ vendorId, onClose, onPaid }) => {
  const [d, setD] = useState(null);
  const [form, setForm] = useState({ paymentMethod: 'bank_transfer', transactionId: '', notes: '' });
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    adminService.getSellerPayout(vendorId).then((res) => setD(unwrap(res))).catch(() => onClose());
  }, [vendorId, onClose]);

  const pay = async (e) => {
    e.preventDefault();
    setPaying(true);
    try {
      await adminService.paySeller(vendorId, form);
      toast.success('Payout recorded and seller notified');
      onPaid();
    } catch {
      // api.js shows the reason
    } finally {
      setPaying(false);
    }
  };

  const p = d?.preview;
  const bank = d?.bank || {};
  const bankReady = Boolean(bank.accountNumber && bank.ifscCode && bank.accountName);
  const heldUntil = d?.payoutsHeldUntil ? new Date(d.payoutsHeldUntil) : null;
  const missingForMethod = (form.paymentMethod === 'bank_transfer' && !bankReady) || (form.paymentMethod === 'upi' && !bank.upiId);
  return (
    <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-800">Pay {d?.vendor?.storeName || 'seller'}</h3>
          <button type="button" onClick={onClose} className="p-2 hover:bg-gray-100 rounded-lg" aria-label="Close"><FiX /></button>
        </div>
        {!d ? (
          <p className="text-gray-500">Loading…</p>
        ) : (
          <div className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-gray-200 p-4">
                <p className="text-sm font-semibold text-gray-700 mb-2">Amount</p>
                <dl className="space-y-1 text-sm tabular-nums">
                  <div className="flex justify-between"><dt className="text-gray-600">Sales ({p.orderCount} orders)</dt><dd>{formatPrice(p.grossSales)}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-600">Commission</dt><dd>−{formatPrice(p.commission)}</dd></div>
                  {p.earnings !== p.grossSales - p.commission && <div className="flex justify-between"><dt className="text-gray-600">Return adjustments</dt><dd>{formatPrice(p.earnings - (p.grossSales - p.commission))}</dd></div>}
                  <div className="flex justify-between"><dt className="text-gray-600">GST on commission ({p.rates.gstOnCommissionRate}%)</dt><dd>−{formatPrice(p.gstOnCommission)}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-600">TCS ({p.rates.tcsRate}%)</dt><dd>−{formatPrice(p.tcs)}</dd></div>
                  <div className="flex justify-between"><dt className="text-gray-600">TDS ({p.rates.tdsRate}%)</dt><dd>−{formatPrice(p.tds)}</dd></div>
                  <div className="flex justify-between border-t border-gray-100 pt-1.5 text-base font-bold"><dt>Transfer</dt><dd>{formatPrice(p.amount)}</dd></div>
                </dl>
              </div>
              <div className="rounded-lg border border-gray-200 p-4">
                <p className="text-sm font-semibold text-gray-700 mb-2">Seller bank account</p>
                {bankReady ? (
                  <dl className="space-y-1 text-sm">
                    {[['Name', bank.accountName], ['Account', bank.accountNumber], ['IFSC', bank.ifscCode], ['Bank', bank.bankName]].map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2">
                        <dt className="text-gray-600">{k}</dt>
                        <dd className="font-medium text-gray-900 flex items-center gap-1">{v || '—'}{v && <button type="button" onClick={() => copy(v)} className="text-gray-400 hover:text-gray-700" aria-label={`Copy ${k}`}><FiCopy /></button>}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-amber-700 flex gap-2"><FiAlertTriangle className="flex-shrink-0 mt-0.5" />No bank details yet. Ask the seller to add them in Settings → Payment, or pay by UPI / cheque.</p>
                )}
                <div className="flex justify-between gap-2 text-sm mt-2 pt-2 border-t border-gray-100">
                  <span className="text-gray-600">UPI ID</span>
                  <span className="font-medium text-gray-900 flex items-center gap-1">{bank.upiId || '—'}{bank.upiId && <button type="button" onClick={() => copy(bank.upiId)} className="text-gray-400 hover:text-gray-700" aria-label="Copy UPI ID"><FiCopy /></button>}</span>
                </div>
                {d.bankChangedAt && <p className="text-xs text-gray-500 mt-2">Payout details last changed {fmtDate(d.bankChangedAt)}.</p>}
              </div>
            </div>

            <div>
              <p className="text-sm font-semibold text-gray-700 mb-2">Included ({d.ready.length})</p>
              <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100 text-sm">
                {d.ready.map((l) => (
                  <div key={l.id} className="flex justify-between px-3 py-2">
                    <span>{l.orderId || '—'}{l.type === 'adjustment' && <span className="ml-2 text-xs text-red-600">{l.note}</span>}</span>
                    <span className="tabular-nums">{formatPrice(l.earnings)}</span>
                  </div>
                ))}
                {!d.ready.length && <p className="px-3 py-2 text-gray-500">Nothing ready.</p>}
              </div>
              {d.onHold.length > 0 && <p className="text-xs text-gray-500 mt-1">{d.onHold.length} more on hold ({formatPrice(d.summary.onHold)}), not included.</p>}
            </div>

            {heldUntil && (
              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 flex gap-2"><FiAlertTriangle className="flex-shrink-0 mt-0.5" />The seller changed their payout details recently. Payouts are paused until {heldUntil.toLocaleString('en-IN')}. If the change looks suspicious, confirm with the seller by phone before paying.</p>
            )}
            {p.amount > 0 && (
              <form onSubmit={pay} className="space-y-3 border-t border-gray-200 pt-4">
                <p className="text-sm text-gray-600">Make the transfer from your bank, then record it here. The seller is notified with the reference.</p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className="text-sm font-semibold text-gray-700">Paid by
                    <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className="block w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg font-normal">
                      {Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-semibold text-gray-700">Transfer reference (UTR / UPI ref)
                    <input required value={form.transactionId} onChange={(e) => setForm({ ...form, transactionId: e.target.value })} className="block w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg font-normal" />
                  </label>
                </div>
                <label className="block text-sm font-semibold text-gray-700">Note (optional)
                  <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="block w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg font-normal" />
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={onClose} className="px-4 py-2 bg-gray-100 rounded-lg text-sm font-semibold">Cancel</button>
                  <button
                    type="submit"
                    disabled={paying || Boolean(heldUntil) || missingForMethod || (p.minimumPayout > 0 && p.amount < p.minimumPayout)}
                    className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold disabled:opacity-50"
                  >
                    {paying ? 'Recording…' : `Record payout of ${formatPrice(p.amount)}`}
                  </button>
                </div>
                {p.minimumPayout > 0 && p.amount < p.minimumPayout && <p className="text-xs text-amber-700 text-right">Below the minimum payout of {formatPrice(p.minimumPayout)}.</p>}
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const SellerPayouts = () => {
  const [tab, setTab] = useState('due');
  const [data, setData] = useState({ sellers: [], totals: null });
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payFor, setPayFor] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, hist] = await Promise.all([adminService.getSellerPayouts(), adminService.getPayoutHistory()]);
      setData(unwrap(list) || { sellers: [], totals: null });
      setHistory(unwrap(hist) || []);
    } catch {
      // api.js shows the error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const t = data.totals;
  const sellerColumns = [
    { key: 'storeName', label: 'Seller', sortable: true, render: (v, r) => <div><p className="font-semibold text-gray-800">{v}</p><p className="text-xs text-gray-500">{r.email}</p></div> },
    { key: 'payable', label: 'Ready to pay', sortable: true, render: (v, r) => <span className={`font-bold tabular-nums ${v > 0 ? 'text-green-700' : 'text-gray-400'}`}>{formatPrice(v)}{r.belowMinimum && <span className="block text-[11px] font-normal text-amber-700">below minimum</span>}</span> },
    { key: 'onHold', label: 'On hold', sortable: true, render: (v, r) => <span className="tabular-nums">{formatPrice(v)}{r.nextReleaseAt && <span className="block text-[11px] text-gray-500">next {fmtDate(r.nextReleaseAt)}</span>}</span> },
    { key: 'paid', label: 'Paid so far', sortable: true, render: (v) => <span className="tabular-nums">{formatPrice(v)}</span> },
    { key: 'lastPayout', label: 'Last payout', render: (v) => (v ? <span className="text-sm">{formatPrice(v.amount)} · {fmtDate(v.at)}</span> : <span className="text-gray-400 text-sm">—</span>) },
    { key: 'bankReady', label: 'Bank', render: (v, r) => (
      <span className="text-xs font-semibold">
        {v ? <span className="text-green-700">Added</span> : <span className="text-amber-700">Missing</span>}
        {r.upiReady && <span className="block text-gray-500 font-normal">+ UPI</span>}
        {r.payoutsHeldUntil && <span className="block text-amber-700 font-normal">changed recently, paused</span>}
      </span>
    ) },
    {
      key: 'actions',
      label: '',
      render: (_, r) => (
        <button type="button" onClick={() => setPayFor(r.vendorId)} className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${r.payable > 0 ? 'bg-primary-600 text-white hover:bg-primary-700' : 'border border-gray-300 text-gray-700'}`}>
          {r.payable > 0 ? 'Pay' : 'View'}
        </button>
      ),
    },
  ];
  const historyColumns = [
    { key: 'createdAt', label: 'Date', sortable: true, render: (v) => fmtDate(v) },
    { key: 'storeName', label: 'Seller', sortable: true },
    { key: 'amount', label: 'Paid', sortable: true, render: (v) => <span className="font-semibold tabular-nums">{formatPrice(v)}</span> },
    { key: 'orderCount', label: 'Orders', sortable: true },
    { key: 'paymentMethod', label: 'Method', render: (v, r) => `${METHOD[v] || v}${r.bankSnapshot?.accountLast4 ? ` ••••${r.bankSnapshot.accountLast4}` : ''}` },
    { key: 'transactionId', label: 'Reference' },
    { key: 'tcs', label: 'Deductions', render: (_, r) => <span className="text-sm tabular-nums">{formatPrice((r.gstOnCommission || 0) + (r.tcs || 0) + (r.tds || 0))}</span> },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2"><FiDollarSign /> Seller Payouts</h1>
        <p className="text-sm text-gray-600">Money becomes payable once an order is delivered and its return window has passed. Transfer it from your bank, then record the reference here.</p>
      </div>

      {t && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {[['Ready to pay', t.payable, 'text-green-700'], ['On hold', t.onHold, 'text-amber-700'], ['Paid so far', t.paid, 'text-gray-800']].map(([k, v, cls]) => (
            <div key={k} className="bg-white rounded-xl p-4 border border-gray-200">
              <p className="text-sm text-gray-600">{k}</p>
              <p className={`text-2xl font-bold tabular-nums ${cls}`}>{formatPrice(v)}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-gray-200">
        {[['due', 'Sellers'], ['history', 'Payout history']].map(([k, text]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === k ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-600'}`}>{text}</button>
        ))}
        {tab === 'history' && (
          <div className="ml-auto pb-1">
            <ExportButton
              data={history}
              headers={[
                { label: 'Date', accessor: (r) => fmtDate(r.createdAt) },
                { label: 'Seller', accessor: (r) => r.storeName },
                { label: 'Orders', accessor: (r) => r.orderCount },
                { label: 'Sales', accessor: (r) => r.grossSales },
                { label: 'Commission', accessor: (r) => r.commission },
                { label: 'GST on commission', accessor: (r) => r.gstOnCommission },
                { label: 'TCS', accessor: (r) => r.tcs },
                { label: 'TDS', accessor: (r) => r.tds },
                { label: 'Paid', accessor: (r) => r.amount },
                { label: 'Method', accessor: (r) => METHOD[r.paymentMethod] || r.paymentMethod },
                { label: 'Reference', accessor: (r) => r.transactionId },
              ]}
              filename="seller-payouts"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-xl p-10 text-center text-gray-500 border border-gray-200">Loading…</div>
      ) : tab === 'due' ? (
        data.sellers.length ? <DataTable data={data.sellers} columns={sellerColumns} pagination itemsPerPage={20} /> : <div className="bg-white rounded-xl p-10 text-center text-gray-500 border border-gray-200">No seller earnings yet.</div>
      ) : history.length ? (
        <DataTable data={history} columns={historyColumns} pagination itemsPerPage={20} />
      ) : (
        <div className="bg-white rounded-xl p-10 text-center text-gray-500 border border-gray-200">No payouts recorded yet.</div>
      )}

      {payFor && <PayModal vendorId={payFor} onClose={() => setPayFor(null)} onPaid={() => { setPayFor(null); load(); }} />}
    </motion.div>
  );
};

export default SellerPayouts;
