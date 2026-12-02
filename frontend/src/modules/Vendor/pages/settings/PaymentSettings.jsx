import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { FiCreditCard, FiSmartphone, FiLock, FiCheckCircle, FiAlertTriangle, FiClock } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { getVendorBankDetails, updateVendorBankDetails } from '../../services/vendorService';

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_RE = /^\d{9,18}$/;
const UPI_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;
const HOLD_HOURS = 24;

const EMPTY_BANK = { accountName: '', accountNumber: '', confirmAccountNumber: '', ifscCode: '', bankName: '' };

const inputCls = (bad) =>
  `w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 ${bad ? 'border-red-400' : 'border-gray-300'}`;

const formatDate = (d) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

const Field = ({ label, error, hint, children }) => (
  <div>
    <label className="block text-sm font-semibold text-gray-700 mb-2">{label}</label>
    {children}
    {error ? <p className="text-xs text-red-600 mt-1">{error}</p> : hint ? <p className="text-xs text-gray-500 mt-1">{hint}</p> : null}
  </div>
);

const PasswordField = ({ value, onChange }) => (
  <Field label="Your password" hint="Needed to change where your money is paid.">
    <input type="password" autoComplete="current-password" value={value} onChange={(e) => onChange(e.target.value)} className={inputCls(false)} required />
  </Field>
);

const StatusBanner = ({ info }) => {
  if (info.payoutsHeldUntil) {
    return (
      <div className="flex gap-3 p-4 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-900">
        <FiClock className="mt-0.5 shrink-0" />
        <p>Your payout details changed recently, so payouts are paused until <strong>{formatDate(info.payoutsHeldUntil)}</strong>. This protects you if someone else got into your account.</p>
      </div>
    );
  }
  if (!info.ready) {
    return (
      <div className="flex gap-3 p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
        <FiAlertTriangle className="mt-0.5 shrink-0" />
        <p>Add your bank account to get paid. Your earnings are held until you do. <Link to="/vendor/earnings" className="underline font-semibold">See earnings</Link></p>
      </div>
    );
  }
  return (
    <div className="flex gap-3 p-4 rounded-lg bg-green-50 border border-green-200 text-sm text-green-900">
      <FiCheckCircle className="mt-0.5 shrink-0" />
      <p>Payouts go to <strong>{info.bankName} ••••{info.accountLast4}</strong>. <Link to="/vendor/earnings" className="underline font-semibold">See earnings and payouts</Link></p>
    </div>
  );
};

const PaymentSettings = () => {
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState(null); // 'bank' | 'upi' | null
  const [bank, setBank] = useState(EMPTY_BANK);
  const [upiId, setUpiId] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const res = await getVendorBankDetails();
      const data = res?.data ?? res;
      setInfo(data);
      if (!data?.ready) setEditing((e) => e || 'bank');
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Fill the bank name from the IFSC (public Razorpay IFSC directory; only the IFSC code is sent).
  useEffect(() => {
    if (!IFSC_RE.test(bank.ifscCode)) return undefined;
    const ctrl = new AbortController();
    fetch(`https://ifsc.razorpay.com/${bank.ifscCode}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.BANK) setBank((b) => ({ ...b, bankName: d.BANK }));
        else if (d === null) setErrors((e) => ({ ...e, ifscCode: 'We could not find this IFSC. Please check it.' }));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [bank.ifscCode]);

  const setBankField = (name, value) => {
    setBank((b) => ({ ...b, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const startEdit = (which) => {
    setEditing(which);
    setBank(EMPTY_BANK);
    setUpiId('');
    setPassword('');
    setErrors({});
  };

  const cancelEdit = () => {
    setEditing(info?.ready ? null : 'bank');
    setPassword('');
    setErrors({});
  };

  const validateBank = () => {
    const e = {};
    if (bank.accountName.trim().length < 2) e.accountName = 'Enter the name exactly as on the bank account.';
    if (!ACCOUNT_RE.test(bank.accountNumber)) e.accountNumber = 'Account number must be 9 to 18 digits.';
    if (bank.confirmAccountNumber !== bank.accountNumber) e.confirmAccountNumber = 'The account numbers do not match.';
    if (!IFSC_RE.test(bank.ifscCode)) e.ifscCode = 'IFSC is 11 characters, e.g. HDFC0001234.';
    if (bank.bankName.trim().length < 2) e.bankName = 'Enter the bank name.';
    return e;
  };

  const save = async (payload) => {
    setSaving(true);
    try {
      const res = await updateVendorBankDetails({ ...payload, currentPassword: password });
      setInfo(res?.data ?? res);
      setEditing(null);
      setPassword('');
      toast.success(`Saved. Payouts are paused for ${HOLD_HOURS} hours for your safety.`);
    } catch {
      // api.js shows the error toast
    } finally {
      setSaving(false);
    }
  };

  const submitBank = (ev) => {
    ev.preventDefault();
    const e = validateBank();
    setErrors(e);
    if (Object.keys(e).length) return;
    save({ bank });
  };

  const submitUpi = (ev) => {
    ev.preventDefault();
    if (!UPI_RE.test(upiId.trim())) {
      setErrors({ upiId: 'Enter a valid UPI ID, e.g. yourname@okhdfc.' });
      return;
    }
    save({ upiId: upiId.trim() });
  };

  const removeUpi = () => {
    if (!password) {
      setErrors({ upiId: 'Enter your password below to remove the UPI ID.' });
      return;
    }
    save({ upiId: '' });
  };

  if (loadError) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-600 mb-3">Could not load your payout details.</p>
        <button type="button" onClick={load} className="px-4 py-2 rounded-lg bg-purple-600 text-white font-semibold">Try again</button>
      </div>
    );
  }
  if (!info) {
    return <div className="text-center py-12 text-gray-600">Loading payout details…</div>;
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="lg:hidden">
        <h1 className="text-2xl font-bold text-gray-800 mb-1">Payment Settings</h1>
        <p className="text-sm text-gray-600">Where the marketplace pays your earnings.</p>
      </div>

      <StatusBanner info={info} />

      {/* Bank account */}
      <section className="border border-gray-200 rounded-xl p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <FiCreditCard className="text-purple-600" />
          <h2 className="text-lg font-bold text-gray-800">Bank account</h2>
        </div>

        {editing !== 'bank' && info.ready ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
              <dt className="text-gray-500">Account holder</dt><dd className="font-medium text-gray-800">{info.accountName}</dd>
              <dt className="text-gray-500">Account number</dt><dd className="font-medium text-gray-800">••••••{info.accountLast4}</dd>
              <dt className="text-gray-500">Bank</dt><dd className="font-medium text-gray-800">{info.bankName}</dd>
              <dt className="text-gray-500">IFSC</dt><dd className="font-medium text-gray-800">{info.ifscCode}</dd>
              {info.updatedAt && (<><dt className="text-gray-500">Last changed</dt><dd className="text-gray-700">{formatDate(info.updatedAt)}</dd></>)}
            </dl>
            <button type="button" onClick={() => startEdit('bank')} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm hover:bg-gray-50">Change</button>
          </div>
        ) : editing === 'bank' ? (
          <form onSubmit={submitBank} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Account holder name" error={errors.accountName}>
                <input value={bank.accountName} onChange={(e) => setBankField('accountName', e.target.value)} className={inputCls(errors.accountName)} autoComplete="name" />
              </Field>
              <Field label="IFSC code" error={errors.ifscCode} hint="11 characters, printed on your cheque book.">
                <input value={bank.ifscCode} maxLength={11} onChange={(e) => setBankField('ifscCode', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} className={inputCls(errors.ifscCode)} placeholder="HDFC0001234" />
              </Field>
              <Field label="Account number" error={errors.accountNumber}>
                <input value={bank.accountNumber} inputMode="numeric" autoComplete="off" maxLength={18} onChange={(e) => setBankField('accountNumber', e.target.value.replace(/\D/g, ''))} className={inputCls(errors.accountNumber)} />
              </Field>
              <Field label="Re-enter account number" error={errors.confirmAccountNumber}>
                <input value={bank.confirmAccountNumber} inputMode="numeric" autoComplete="off" maxLength={18} onPaste={(e) => e.preventDefault()} onChange={(e) => setBankField('confirmAccountNumber', e.target.value.replace(/\D/g, ''))} className={inputCls(errors.confirmAccountNumber)} />
              </Field>
              <Field label="Bank name" error={errors.bankName} hint="Filled in from the IFSC when we can.">
                <input value={bank.bankName} onChange={(e) => setBankField('bankName', e.target.value)} className={inputCls(errors.bankName)} />
              </Field>
              <PasswordField value={password} onChange={setPassword} />
            </div>
            <FormButtons saving={saving} onCancel={info.ready ? cancelEdit : null} label="Save bank account" />
          </form>
        ) : null}
      </section>

      {/* UPI */}
      <section className="border border-gray-200 rounded-xl p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-1">
          <FiSmartphone className="text-purple-600" />
          <h2 className="text-lg font-bold text-gray-800">UPI ID <span className="text-sm font-normal text-gray-500">(optional)</span></h2>
        </div>
        <p className="text-sm text-gray-500 mb-4">The marketplace may pay you by UPI instead of bank transfer.</p>

        {editing === 'upi' ? (
          <form onSubmit={submitUpi} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="UPI ID" error={errors.upiId}>
                <input value={upiId} onChange={(e) => { setUpiId(e.target.value); setErrors({}); }} className={inputCls(errors.upiId)} placeholder="yourname@okhdfc" autoComplete="off" />
              </Field>
              <PasswordField value={password} onChange={setPassword} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {info.hasUpi ? (
                <button type="button" disabled={saving} onClick={removeUpi} className="text-sm font-semibold text-red-600 hover:underline disabled:opacity-50">Remove UPI ID</button>
              ) : <span />}
              <FormButtons saving={saving} onCancel={cancelEdit} label="Save UPI ID" />
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-gray-800">{info.hasUpi ? info.upiId : 'No UPI ID added.'}</p>
            <button type="button" disabled={editing === 'bank' && !info.ready} onClick={() => startEdit('upi')} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm hover:bg-gray-50 disabled:opacity-50">
              {info.hasUpi ? 'Change' : 'Add UPI ID'}
            </button>
          </div>
        )}
      </section>

      <p className="flex gap-2 text-xs text-gray-500">
        <FiLock className="mt-0.5 shrink-0" />
        Your account number and UPI ID are stored encrypted. Whenever they change we email you and pause payouts for {HOLD_HOURS} hours, so nobody can quietly redirect your money.
      </p>
    </div>
  );
};

const FormButtons = ({ saving, onCancel, label }) => (
  <div className="flex justify-end gap-2">
    {onCancel && (
      <button type="button" onClick={onCancel} disabled={saving} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm hover:bg-gray-50">Cancel</button>
    )}
    <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-purple-600 text-white font-semibold text-sm hover:bg-purple-700 disabled:opacity-60">
      {saving ? 'Saving…' : label}
    </button>
  </div>
);

export default PaymentSettings;
