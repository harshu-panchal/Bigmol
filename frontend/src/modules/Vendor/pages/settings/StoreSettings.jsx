import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { FiEye, FiMapPin, FiUpload } from "react-icons/fi";
import toast from "react-hot-toast";
import { useVendorAuthStore } from "../../store/vendorAuthStore";
import { getVendorProfile, uploadVendorImage } from "../../services/vendorService";
const DESCRIPTION_MAX = 500;

const inputCls =
  "w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500";

const toForm = (v) => ({
  storeName: v.storeName || "",
  storeLogo: v.storeLogo || "",
  storeDescription: v.storeDescription || "",
});

const Field = ({ label, hint, children, className = "" }) => (
  <div className={className}>
    <label className="block text-sm font-semibold text-gray-700 mb-2">{label}</label>
    {children}
    {hint && <p className="text-xs text-gray-500 mt-1">{hint}</p>}
  </div>
);

const ShownBadge = () => (
  <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700"><FiEye /> Shown to customers</span>
);

const StoreSettings = () => {
  const { vendor: authVendor, updateProfile } = useVendorAuthStore();
  // The login record only has a few fields; load the full profile.
  const [vendor, setVendor] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!authVendor) return;
    getVendorProfile()
      .then((res) => {
        const v = res?.data ?? res;
        setVendor(v);
        setForm(toForm(v));
      })
      .catch(() => toast.error("Could not load your store details"));
  }, [authVendor]);

  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }));

  const uploadLogo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file");
    if (file.size > 2 * 1024 * 1024) return toast.error("Logo must be under 2 MB");
    setUploading(true);
    try {
      const res = await uploadVendorImage(file, "vendors/logos");
      const url = (res?.data ?? res)?.url;
      if (url) set("storeLogo", url);
    } catch {
      // api.js shows the error
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.storeName.trim()) return toast.error("Store name is required");

    // Send only what changed, so untouched fields can never be blanked.
    const initial = toForm(vendor);
    const patch = {};
    for (const k of ["storeName", "storeLogo", "storeDescription"]) {
      if (form[k].trim() !== initial[k]) patch[k] = form[k].trim();
    }
    if (!Object.keys(patch).length) return toast("Nothing to save");

    setSaving(true);
    try {
      const result = await updateProfile(patch);
      if (result?.vendor) {
        setVendor(result.vendor);
        setForm(toForm(result.vendor));
      }
      toast.success("Store settings saved");
    } catch {
      // api.js shows the error
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return <div className="text-center py-12 text-gray-600">Loading store details…</div>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
      <p className="flex gap-2 p-4 rounded-lg bg-purple-50 border border-purple-100 text-sm text-purple-900">
        <FiEye className="mt-0.5 shrink-0" />
        Customers see your store name, logo, description and city. Your full address stays private.
      </p>

      <section className="border border-gray-200 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Store identity</h2>
          <ShownBadge />
        </div>

        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-xl border border-gray-200 bg-gray-50 overflow-hidden flex items-center justify-center text-2xl font-bold text-gray-400 shrink-0">
            {form.storeLogo ? (
              <img src={form.storeLogo} alt="Store logo" className="w-full h-full object-cover" />
            ) : (
              form.storeName.charAt(0).toUpperCase() || "?"
            )}
          </div>
          <div className="space-y-1">
            <input ref={fileRef} type="file" accept="image/*" onChange={uploadLogo} className="hidden" />
            <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50">
              <FiUpload /> {uploading ? "Uploading…" : form.storeLogo ? "Change logo" : "Upload logo"}
            </button>
            {form.storeLogo && (
              <button type="button" onClick={() => set("storeLogo", "")} className="block text-xs text-red-600 hover:underline">Remove logo</button>
            )}
            <p className="text-xs text-gray-500">Square image, under 2 MB.</p>
          </div>
        </div>

        <Field label="Store name *">
          <input value={form.storeName} onChange={(e) => set("storeName", e.target.value)} maxLength={80} className={inputCls} required />
        </Field>

        <Field label="Store description" hint={`${form.storeDescription.length}/${DESCRIPTION_MAX} · Shown on your store page.`}>
          <textarea value={form.storeDescription} onChange={(e) => set("storeDescription", e.target.value)} maxLength={DESCRIPTION_MAX} rows={3} className={inputCls} placeholder="What you sell and what makes your store different" />
        </Field>
      </section>

      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-gray-200 rounded-xl p-4 sm:p-6">
        <div className="flex gap-3">
          <FiMapPin className="mt-1 shrink-0 text-purple-600" />
          <div>
            <h2 className="text-sm font-bold text-gray-800">
              Store city: {vendor.address?.city ? `${vendor.address.city}${vendor.address.state ? `, ${vendor.address.state}` : ""}` : "not set"}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">Comes from your default pickup location. Only the city is shown to customers.</p>
          </div>
        </div>
        <Link to="/vendor/pickup-locations" className="shrink-0 px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold text-center hover:bg-gray-50">
          {vendor.address?.city ? "Change address" : "Add pickup location"}
        </Link>
      </section>

      <div className="flex justify-end">
        <button type="submit" disabled={saving || uploading} className="px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 font-semibold text-sm disabled:opacity-60 w-full sm:w-auto">
          {saving ? "Saving…" : "Save store settings"}
        </button>
      </div>
    </form>
  );
};

export default StoreSettings;
