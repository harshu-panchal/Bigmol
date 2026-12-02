import { useState, useEffect, useCallback } from "react";
import { FiMapPin, FiPlus, FiEdit, FiTrash2, FiSearch, FiX, FiStar, FiAlertTriangle } from "react-icons/fi";
import { motion } from "framer-motion";
import DataTable from "../../Admin/components/DataTable";
import ConfirmModal from "../../Admin/components/ConfirmModal";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import api from "../../../shared/utils/api";
import toast from "react-hot-toast";
import {
  getPickupLocations,
  createPickupLocation,
  updatePickupLocation,
  deletePickupLocation,
  setDefaultPickupLocation,
  getVendorProfile,
} from "../services/vendorService";

const input = "w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500";
const label = "block text-sm font-semibold text-gray-700 mb-2";
const EMPTY = { name: "", address: "", city: "", state: "", zipCode: "", phone: "", email: "", isActive: true, isDefault: false };

const fromApi = (l) => ({
  id: l._id,
  name: l.name || "",
  address: l.address || "",
  city: l.city || "",
  state: l.state || "",
  zipCode: l.zipCode || "",
  phone: l.phone || "",
  email: l.email || "",
  isActive: l.isActive !== false,
  isDefault: Boolean(l.isDefault),
});

const PickupLocations = () => {
  const { vendor } = useVendorAuthStore();
  const [locations, setLocations] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [states, setStates] = useState([]);
  const [profile, setProfile] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [modal, setModal] = useState({ isOpen: false, location: null });
  const [toDelete, setToDelete] = useState(null);
  const vendorId = vendor?.id;

  const load = useCallback(async () => {
    try {
      const res = await getPickupLocations();
      const list = res?.data ?? res;
      setLocations(Array.isArray(list) ? list.map(fromApi) : []);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!vendorId) return;
    load().catch(() => {});
    api.get("/states").then((res) => setStates(res?.data || [])).catch(() => {});
    getVendorProfile().then((res) => setProfile(res?.data ?? res)).catch(() => {});
  }, [vendorId, load]);

  const q = searchQuery.toLowerCase();
  const filtered = locations.filter(
    (l) => !q || [l.name, l.address, l.city, l.state, l.zipCode].some((v) => v.toLowerCase().includes(q))
  );
  const activeDefault = locations.find((l) => l.isDefault && l.isActive);

  // The store address from the seller profile, ready to confirm as a pickup address.
  const storeAddress = (() => {
    const a = profile?.address || {};
    if (!a.street || !a.city || !a.zipCode) return null;
    const state = states.find((st) => st.toLowerCase() === String(a.state || "").trim().toLowerCase()) || "";
    return { ...EMPTY, name: "Store", address: a.street, city: a.city, state, zipCode: String(a.zipCode), phone: profile?.phone || "", email: profile?.email || "", isDefault: true };
  })();

  const handleSave = async (form) => {
    const editingId = modal.location?.id;
    const res = editingId ? await updatePickupLocation(editingId, form) : await createPickupLocation(form);
    const warning = (res?.data ?? res)?.warning;
    await load();
    setModal({ isOpen: false, location: null });
    toast.success(editingId ? "Location updated" : "Location added");
    if (warning) toast(warning, { icon: "⚠️", duration: 6000 });
  };

  const makeDefault = async (row) => {
    try {
      await setDefaultPickupLocation(row.id);
      await load();
      toast.success(`${row.name} is now your default pickup address`);
    } catch {
      // api.js shows the reason
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await deletePickupLocation(toDelete.id);
      await load();
      toast.success("Location deleted");
    } catch {
      // api.js shows the reason
    } finally {
      setToDelete(null);
    }
  };

  const columns = [
    {
      key: "name",
      label: "Location",
      sortable: true,
      render: (value, row) => (
        <div className="flex items-center gap-3">
          <FiMapPin className="text-primary-600 flex-shrink-0" />
          <div>
            <span className="font-medium">{value}</span>
            {row.isDefault && <span className="ml-2 text-xs px-2 py-0.5 bg-primary-100 text-primary-700 rounded">Default</span>}
          </div>
        </div>
      ),
    },
    {
      key: "address",
      label: "Address",
      sortable: false,
      render: (value, row) => (
        <div className="text-sm">
          <p>{value}</p>
          <p className="text-gray-500">{row.city}, {row.state} {row.zipCode}</p>
        </div>
      ),
    },
    {
      key: "phone",
      label: "Contact",
      sortable: false,
      render: (value, row) => (
        <div className="text-sm">
          <p>{value}</p>
          {row.email && <p className="text-gray-500">{row.email}</p>}
        </div>
      ),
    },
    {
      key: "isActive",
      label: "Status",
      sortable: true,
      render: (value) => (
        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${value ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}`}>
          {value ? "Active" : "Off"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-1">
          {!row.isDefault && row.isActive && (
            <button onClick={() => makeDefault(row)} className="flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-50 rounded-lg" title="Make default">
              <FiStar /> Make default
            </button>
          )}
          <button onClick={() => setModal({ isOpen: true, location: row })} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" title="Edit">
            <FiEdit />
          </button>
          <button onClick={() => setToDelete(row)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg" title="Delete">
            <FiTrash2 />
          </button>
        </div>
      ),
    },
  ];

  if (!vendorId) {
    return <div className="text-center py-12 text-gray-500">Please log in to manage pickup locations</div>;
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-1">Pickup Locations</h1>
          <p className="text-sm text-gray-600">
            The courier collects parcels from your <strong>default</strong> address. It is also where your Local and Same-state delivery zones are measured from.
          </p>
        </div>
        <button
          onClick={() => setModal({ isOpen: true, location: null })}
          className="flex items-center gap-2 px-4 py-2 gradient-green text-white rounded-lg hover:shadow-glow-green transition-all font-semibold whitespace-nowrap"
        >
          <FiPlus /> Add Location
        </button>
      </div>

      {loaded && !activeDefault && (
        <div className="flex gap-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-4 text-sm">
          <FiAlertTriangle className="flex-shrink-0 mt-0.5" />
          <p>
            {locations.length
              ? "None of your locations is switched on. Turn one on so couriers can collect parcels."
              : "Add a pickup address. Without it you can't book couriers, and Local / Same-state delivery charges can't be worked out."}
          </p>
        </div>
      )}

      {locations.length > 1 && (
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
          <div className="relative">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, city, state or PIN"
              className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
        {filtered.length > 0 ? (
          <DataTable data={filtered} columns={columns} pagination itemsPerPage={10} />
        ) : (
          <div className="text-center py-12">
            <FiMapPin className="mx-auto text-4xl text-gray-400 mb-4" />
            {locations.length ? (
              <p className="text-gray-500">No locations match "{searchQuery}"</p>
            ) : (
              <>
                <p className="text-gray-500 mb-4">No pickup locations yet</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {storeAddress && (
                    <button
                      onClick={() => setModal({ isOpen: true, location: null, prefill: storeAddress })}
                      className="px-4 py-2 gradient-green text-white rounded-lg hover:shadow-glow-green transition-all font-semibold"
                    >
                      Use my store address
                    </button>
                  )}
                  <button
                    onClick={() => setModal({ isOpen: true, location: null })}
                    className={storeAddress ? "px-4 py-2 border border-gray-300 rounded-lg font-semibold hover:bg-gray-50" : "px-4 py-2 gradient-green text-white rounded-lg hover:shadow-glow-green transition-all font-semibold"}
                  >
                    {storeAddress ? "Enter a different address" : "Add Your First Location"}
                  </button>
                </div>
                {storeAddress && (
                  <p className="mt-3 text-xs text-gray-500">
                    {storeAddress.address}, {storeAddress.city} {storeAddress.zipCode}. You can check and edit it before saving.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {modal.isOpen && (
        <LocationModal
          location={modal.location}
          prefill={modal.prefill}
          states={states}
          isOnlyLocation={!locations.some((l) => l.id !== modal.location?.id)}
          onClose={() => setModal({ isOpen: false, location: null })}
          onSave={handleSave}
        />
      )}

      <ConfirmModal
        isOpen={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        onConfirm={handleDelete}
        title="Delete location?"
        message={
          toDelete?.isDefault
            ? `"${toDelete?.name}" is your default pickup address. Your oldest other active location becomes the default. Parcels already booked are not affected.`
            : `Delete "${toDelete?.name}"? Parcels already booked are not affected.`
        }
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
      />
    </motion.div>
  );
};

const LocationModal = ({ location, prefill, states, isOnlyLocation, onClose, onSave }) => {
  const [form, setForm] = useState(location ? { ...location } : { ...EMPTY, ...(prefill || {}), isDefault: isOnlyLocation || Boolean(prefill?.isDefault) });
  const [saving, setSaving] = useState(false);
  const [pinHint, setPinHint] = useState("");

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  // Fill the state from the PIN code (the seller can still change it).
  const onPin = async (e) => {
    const zipCode = e.target.value.replace(/\D/g, "").slice(0, 6);
    setForm((f) => ({ ...f, zipCode }));
    setPinHint("");
    if (zipCode.length !== 6) return;
    try {
      const res = await api.get(`/pincode/${zipCode}`);
      const info = res?.data;
      const match = states.find((s) => s.toLowerCase() === String(info?.state || "").toLowerCase());
      if (match) {
        setForm((f) => (f.state ? f : { ...f, state: match }));
        setPinHint(`${zipCode} is in ${match}${info?.metro ? ` (${info.metro})` : ""}.`);
      }
    } catch {
      setPinHint("That doesn't look like a valid PIN code.");
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onSave(form);
    } catch {
      // api.js shows the reason; keep the form open
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 bg-black/50 z-50" />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto pointer-events-auto">
          <div className="p-6 border-b border-gray-200 flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-800">{location ? "Edit Location" : "Add Pickup Location"}</h2>
            <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-lg" aria-label="Close"><FiX className="text-gray-500" /></button>
          </div>

          <form onSubmit={submit} className="p-6 space-y-4">
            <div>
              <label className={label}>Location name <span className="text-red-500">*</span></label>
              <input className={input} value={form.name} onChange={set("name")} required maxLength={60} placeholder="e.g. Main store, Warehouse" />
            </div>
            <div>
              <label className={label}>Address <span className="text-red-500">*</span></label>
              <textarea className={input} rows={2} value={form.address} onChange={set("address")} required minLength={10} maxLength={200} placeholder="Shop / house no., building, street, area" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={label}>PIN code <span className="text-red-500">*</span></label>
                <input className={input} value={form.zipCode} onChange={onPin} required inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} />
              </div>
              <div>
                <label className={label}>City <span className="text-red-500">*</span></label>
                <input className={input} value={form.city} onChange={set("city")} required />
              </div>
              <div>
                <label className={label}>State <span className="text-red-500">*</span></label>
                <select className={input} value={form.state} onChange={set("state")} required>
                  <option value="">Choose state</option>
                  {states.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            {pinHint && <p className="-mt-2 text-xs text-gray-500">{pinHint}</p>}
            <p className="-mt-2 text-xs text-gray-500">Country: India (couriers deliver within India only).</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={label}>Mobile for courier pickup <span className="text-red-500">*</span></label>
                <input className={input} type="tel" value={form.phone} onChange={set("phone")} required placeholder="10-digit mobile" />
              </div>
              <div>
                <label className={label}>Email</label>
                <input className={input} type="email" value={form.email} onChange={set("email")} />
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.isActive} onChange={set("isActive")} className="w-4 h-4" />
                Switched on (couriers can collect from here)
              </label>
              {!(location?.isDefault) && (
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={form.isDefault} onChange={set("isDefault")} disabled={!form.isActive} className="w-4 h-4" />
                  Make this my default pickup address
                </label>
              )}
              {location?.isDefault && (
                <p className="text-xs text-gray-500">This is your default. To change it, use "Make default" on another location.</p>
              )}
              {location && (
                <p className="text-xs text-gray-500">Changing the address registers it again with the courier; parcels already booked keep the old address.</p>
              )}
            </div>

            <div className="flex gap-3 pt-4">
              <button type="button" onClick={onClose} className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 font-semibold">Cancel</button>
              <button type="submit" disabled={saving} className="flex-1 px-4 py-2 gradient-green text-white rounded-lg font-semibold disabled:opacity-60">
                {saving ? "Saving..." : location ? "Update Location" : "Add Location"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
};

export default PickupLocations;
