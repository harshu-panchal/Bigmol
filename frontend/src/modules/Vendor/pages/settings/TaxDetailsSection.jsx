import { useEffect, useState } from "react";
import { FiLock, FiCheckCircle, FiClock, FiAlertTriangle } from "react-icons/fi";
import toast from "react-hot-toast";
import { getVendorTaxDetails, updateVendorTaxDetails } from "../../services/vendorService";

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const clean = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const inputCls = "w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono";

const STATUS = {
  verified: [FiCheckCircle, "text-green-700", "Checked by the marketplace"],
  unverified: [FiClock, "text-amber-700", "Waiting for the marketplace to check"],
  missing: [FiAlertTriangle, "text-red-700", "Missing: add your PAN so the marketplace can approve and pay you"],
};

// PAN / GSTIN for KYC. Private: only the seller (masked) and the marketplace team see them.
const TaxDetailsSection = () => {
  const [info, setInfo] = useState(null);
  const [editing, setEditing] = useState(false);
  const [pan, setPan] = useState("");
  const [gstin, setGstin] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getVendorTaxDetails()
      .then((res) => {
        const d = res?.data ?? res;
        setInfo(d);
        if (!d?.hasPan) setEditing(true);
      })
      .catch(() => {});
  }, []);

  const startEdit = () => {
    setPan("");
    setGstin(info?.gstin || "");
    setPassword("");
    setEditing(true);
  };

  const save = async (e) => {
    e.preventDefault();
    const p = clean(pan);
    const g = clean(gstin);
    if (!info?.hasPan && !p) return toast.error("Enter your PAN");
    if (p && !PAN_RE.test(p)) return toast.error("Enter a valid PAN, e.g. ABCDE1234F");
    if (g && !GSTIN_RE.test(g)) return toast.error("Enter a valid GSTIN, e.g. 27ABCDE1234F1Z5");
    if (g && p && g.slice(2, 12) !== p) return toast.error("The GSTIN doesn't match the PAN (characters 3–12 of a GSTIN are the PAN)");
    if (!password) return toast.error("Enter your password");
    setSaving(true);
    try {
      const res = await updateVendorTaxDetails({ pan: p, gstin: g, currentPassword: password });
      setInfo(res?.data ?? res);
      setEditing(false);
      setPassword("");
      toast.success(res?.message || "Tax details saved");
    } catch {
      // api.js shows the error
    } finally {
      setSaving(false);
    }
  };

  if (!info) return null;
  const [Icon, tone, label] = STATUS[info.status] || STATUS.missing;

  return (
    <section className="border border-gray-200 rounded-xl p-4 sm:p-6 space-y-4 max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-gray-800">Tax details</h2>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-500"><FiLock /> Private</span>
      </div>
      <p className={`flex items-center gap-2 text-sm ${tone}`}><Icon /> {label}</p>

      {!editing ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-gray-500">PAN</dt><dd className="font-mono font-semibold">{info.pan}</dd>
            <dt className="text-gray-500">GSTIN</dt><dd className="font-mono font-semibold">{info.gstin || <span className="font-sans font-normal text-gray-500">Not registered</span>}</dd>
          </dl>
          <button type="button" onClick={startEdit} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm hover:bg-gray-50">Change</button>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-sm font-semibold text-gray-700">
              PAN {info.hasPan && <span className="font-normal text-gray-500">(leave blank to keep {info.pan})</span>}
              <input value={pan} onChange={(e) => setPan(clean(e.target.value).slice(0, 10))} placeholder="ABCDE1234F" autoComplete="off" className={`${inputCls} mt-1`} />
            </label>
            <label className="text-sm font-semibold text-gray-700">
              GSTIN <span className="font-normal text-gray-500">(optional)</span>
              <input value={gstin} onChange={(e) => setGstin(clean(e.target.value).slice(0, 15))} placeholder="27ABCDE1234F1Z5" autoComplete="off" className={`${inputCls} mt-1`} />
            </label>
            <label className="text-sm font-semibold text-gray-700">
              Your password
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 mt-1" />
            </label>
          </div>
          <p className="text-xs text-gray-500">After a change, the marketplace checks your details again.</p>
          <div className="flex justify-end gap-2">
            {info.hasPan && (
              <button type="button" onClick={() => setEditing(false)} disabled={saving} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm">Cancel</button>
            )}
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-purple-600 text-white font-semibold text-sm hover:bg-purple-700 disabled:opacity-60">
              {saving ? "Saving…" : "Save tax details"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};

export default TaxDetailsSection;
