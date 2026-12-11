import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { FiTruck, FiMapPin, FiPlus, FiEdit, FiTrash2, FiX, FiInfo, FiSearch } from "react-icons/fi";
import { motion } from "framer-motion";
import ConfirmModal from "../../Admin/components/ConfirmModal";
import { formatPrice } from "../../../shared/utils/helpers";
import { useVendorAuthStore } from "../store/vendorAuthStore";
import {
  getVendorShippingZones,
  createVendorShippingZone,
  updateVendorShippingZone,
  deleteVendorShippingZone,
  getVendorShippingRates,
  createVendorShippingRate,
  updateVendorShippingRate,
  deleteVendorShippingRate,
  getVendorDeliverySettings,
  updateVendorDeliverySettings,
  previewVendorShipping,
} from "../services/vendorService";
import toast from "react-hot-toast";

const ZONE_TYPES = [
  { value: "local", label: "Local", help: "Customers in the same area as your pickup address (same first 3 PIN digits)." },
  { value: "same_state", label: "Same state", help: "Customers in the same state as your pickup address." },
  { value: "metro", label: "Metro cities", help: "Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Ahmedabad, Pune." },
  { value: "states", label: "Chosen states", help: "Only the states you tick." },
  { value: "pincodes", label: "Chosen PIN codes", help: "Exact PINs, or the first digits (e.g. 400 = all of 400xxx)." },
  { value: "special", label: "Remote areas", help: "North-East, J&K, Ladakh, Andaman & Nicobar, Lakshadweep." },
  { value: "rest_of_india", label: "Rest of India", help: "Everyone not covered by a more specific zone. Add this one or customers elsewhere cannot order." },
];
const ZONE_LABEL = Object.fromEntries(ZONE_TYPES.map((z) => [z.value, z.label]));
ZONE_LABEL.countries = "Countries (old)";
const METHOD_LABEL = { standard: "Standard", express: "Express", same_day: "Same-day" };

const input = "w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm";
const label = "block text-xs font-semibold text-gray-700 mb-1";
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : "");

/* ---------------- Modals ---------------- */

const Modal = ({ title, onClose, children }) => (
  <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-4" onClick={onClose}>
    <div className="bg-white rounded-xl p-5 max-w-lg w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-gray-800">{title}</h3>
        <button type="button" onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg" aria-label="Close"><FiX /></button>
      </div>
      {children}
    </div>
  </div>
);

const ZoneForm = ({ zone, states, onSave, onClose, saving }) => {
  const [form, setForm] = useState({
    name: zone?.name || "",
    type: zone?.type && zone.type !== "countries" ? zone.type : "rest_of_india",
    states: zone?.states || [],
    pincodes: (zone?.pincodes || []).join(", "),
  });
  const help = ZONE_TYPES.find((t) => t.value === form.type)?.help;
  return (
    <Modal title={zone ? "Edit zone" : "Add zone"} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(form);
        }}
      >
        <div>
          <label className={label}>Zone name</label>
          <input className={input} value={form.name} maxLength={60} required placeholder="e.g. Metro cities" onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className={label}>Who is in this zone</label>
          <select className={input} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {ZONE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <p className="mt-1 text-[11px] text-gray-500">{help}</p>
        </div>
        {form.type === "states" && (
          <div>
            <label className={label}>States</label>
            <div className="grid grid-cols-2 gap-1 max-h-48 overflow-y-auto border border-gray-200 rounded-lg p-2">
              {states.map((s) => (
                <label key={s} className="flex items-center gap-2 text-xs text-gray-700">
                  <input
                    type="checkbox"
                    checked={form.states.includes(s)}
                    onChange={(e) => setForm({ ...form, states: e.target.checked ? [...form.states, s] : form.states.filter((x) => x !== s) })}
                  />
                  {s}
                </label>
              ))}
            </div>
          </div>
        )}
        {form.type === "pincodes" && (
          <div>
            <label className={label}>PIN codes</label>
            <textarea className={input} rows={3} value={form.pincodes} placeholder="110001, 110002, 4000" onChange={(e) => setForm({ ...form, pincodes: e.target.value })} />
            <p className="mt-1 text-[11px] text-gray-500">Separate with commas. A shorter number covers every PIN that starts with it.</p>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 bg-gray-100 rounded-lg text-sm font-semibold">Cancel</button>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">{saving ? "Saving..." : "Save zone"}</button>
        </div>
      </form>
    </Modal>
  );
};

const RateForm = ({ rate, zone, deliveryMode, onSave, onClose, saving }) => {
  const canLive = deliveryMode !== "manual";
  const canSameDay = zone?.type === "local" || zone?.type === "pincodes";
  const [form, setForm] = useState({
    method: rate?.method || "standard",
    rate: rate?.rate ?? "",
    baseWeightGrams: rate?.baseWeightGrams ?? 500,
    extraPerStep: rate?.extraPerStep ?? 0,
    stepGrams: rate?.stepGrams ?? 500,
    freeShippingThreshold: rate?.freeShippingThreshold || "",
    transitDaysMin: rate?.transitDaysMin ?? "",
    transitDaysMax: rate?.transitDaysMax ?? "",
    useLiveRate: canLive && Boolean(rate?.useLiveRate),
    liveRateMarkup: rate?.liveRateMarkup ?? 0,
  });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return (
    <Modal title={`${rate ? "Edit" : "Add"} rate · ${zone?.name || ""}`} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...form, zoneId: zone._id, freeShippingThreshold: form.freeShippingThreshold || 0 });
        }}
      >
        <div>
          <label className={label}>Delivery type</label>
          <select className={input} value={form.method} onChange={set("method")}>
            <option value="standard">Standard</option>
            <option value="express">Express (faster, customers can choose it at checkout)</option>
            {canSameDay && <option value="same_day">Same-day (local delivery)</option>}
          </select>
          {!canSameDay && <p className="mt-1 text-[11px] text-gray-500">Same-day is available on Local and PIN-code zones.</p>}
        </div>

        {canLive && (
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-1" checked={form.useLiveRate} onChange={set("useLiveRate")} />
            <span>
              Use the real courier price from Shiprocket
              <span className="block text-[11px] text-gray-500">Checkout asks Shiprocket for the cheapest courier to the customer's PIN.</span>
            </span>
          </label>
        )}
        {form.useLiveRate && (
          <div>
            <label className={label}>Add on top of courier price (₹)</label>
            <input className={input} type="number" min="0" step="0.01" value={form.liveRateMarkup} onChange={set("liveRateMarkup")} />
          </div>
        )}

        {form.useLiveRate && (
          <p className="text-xs font-semibold text-gray-700 pt-1">Fallback price, used if Shiprocket doesn&apos;t answer</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>{form.useLiveRate ? "Fallback charge (₹)" : "Charge (₹)"}</label>
            <input className={input} type="number" min={form.useLiveRate ? "1" : "0"} step="0.01" required value={form.rate} onChange={set("rate")} placeholder="40" />
          </div>
          <div>
            <label className={label}>Covers weight up to (g)</label>
            <input className={input} type="number" min="1" value={form.baseWeightGrams} onChange={set("baseWeightGrams")} />
          </div>
          <div>
            <label className={label}>Then add (₹)</label>
            <input className={input} type="number" min="0" step="0.01" value={form.extraPerStep} onChange={set("extraPerStep")} />
          </div>
          <div>
            <label className={label}>For every extra (g)</label>
            <input className={input} type="number" min="1" value={form.stepGrams} onChange={set("stepGrams")} />
          </div>
        </div>
        <p className="text-[11px] text-gray-500">
          Example: a 1.6 kg parcel costs ₹{Number(form.rate || 0) + Math.ceil(Math.max(0, 1600 - Number(form.baseWeightGrams || 500)) / Math.max(1, Number(form.stepGrams || 500))) * Number(form.extraPerStep || 0)}
          {form.useLiveRate ? " when Shiprocket is unavailable" : ""}.
          Weight is the higher of actual weight and box size (L×B×H ÷ 5000).
        </p>

        <div>
          <label className={label}>Free delivery when your items reach (₹)</label>
          <input className={input} type="number" min="0" step="0.01" value={form.freeShippingThreshold} onChange={set("freeShippingThreshold")} placeholder="Leave empty to always charge" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Delivery days after dispatch: fastest</label>
            <input className={input} type="number" min="0" max="30" value={form.transitDaysMin} onChange={set("transitDaysMin")} placeholder="Auto" />
          </div>
          <div>
            <label className={label}>slowest</label>
            <input className={input} type="number" min="0" max="30" value={form.transitDaysMax} onChange={set("transitDaysMax")} placeholder="Auto" />
          </div>
        </div>
        <p className="text-[11px] text-gray-500">Leave empty to use a typical time for this zone. Your packing days are added on top.</p>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 bg-gray-100 rounded-lg text-sm font-semibold">Cancel</button>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">{saving ? "Saving..." : "Save rate"}</button>
        </div>
      </form>
    </Modal>
  );
};

const STARTER_ZONES = [
  { type: "local", name: "Local", rate: 40, extra: 15 },
  { type: "same_state", name: "Same state", rate: 50, extra: 20 },
  { type: "rest_of_india", name: "Rest of India", rate: 70, extra: 30 },
  { type: "special", name: "Remote areas", rate: 120, extra: 50 },
];

/** One click to a sensible starting setup: four zones, each with a Standard rate the seller can edit first. */
const StarterZonesForm = ({ onClose, onDone }) => {
  const [rows, setRows] = useState(STARTER_ZONES);
  const [busy, setBusy] = useState(false);
  const setRow = (i, key) => (e) => setRows(rows.map((r, idx) => (idx === i ? { ...r, [key]: e.target.value } : r)));
  const create = async () => {
    setBusy(true);
    let made = 0;
    try {
      for (const row of rows) {
        const res = await createVendorShippingZone({ name: row.name, type: row.type });
        const zone = res?.data ?? res;
        await createVendorShippingRate({
          zoneId: zone._id,
          method: "standard",
          rate: Number(row.rate) || 0,
          baseWeightGrams: 500,
          extraPerStep: Number(row.extra) || 0,
          stepGrams: 500,
        });
        made += 1;
      }
      toast.success("Zones created. You can edit them any time.");
      onDone();
    } catch {
      // api.js shows the reason; keep whatever was created
      if (made) onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Set up recommended zones" onClose={onClose}>
      <p className="text-sm text-gray-600 mb-3">Four zones with a Standard rate each. Adjust the prices, then create them. You can add Express rates later.</p>
      <div className="space-y-2">
        <div className="grid grid-cols-[1fr_90px_110px] gap-2 text-[11px] font-semibold text-gray-500 px-1">
          <span>Zone</span><span>Up to 500 g (₹)</span><span>Each extra 500 g (₹)</span>
        </div>
        {rows.map((r, i) => (
          <div key={r.type} className="grid grid-cols-[1fr_90px_110px] gap-2 items-center">
            <div>
              <p className="text-sm font-medium text-gray-800">{r.name}</p>
              <p className="text-[11px] text-gray-500 leading-tight">{ZONE_TYPES.find((t) => t.value === r.type)?.help}</p>
            </div>
            <input className={input} type="number" min="0" value={r.rate} onChange={setRow(i, "rate")} aria-label={`${r.name} charge`} />
            <input className={input} type="number" min="0" value={r.extra} onChange={setRow(i, "extra")} aria-label={`${r.name} extra per 500 g`} />
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-4">
        <button type="button" onClick={onClose} className="px-4 py-2 bg-gray-100 rounded-lg text-sm font-semibold">Cancel</button>
        <button type="button" onClick={create} disabled={busy} className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">{busy ? "Creating..." : "Create zones"}</button>
      </div>
    </Modal>
  );
};

/* ---------------- Tabs ---------------- */

const DeliverySettings = ({ settings, onSaved }) => {
  const [form, setForm] = useState(null);
  const [holiday, setHoliday] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (settings) {
      setForm({
        ...settings,
        deliveryMode: settings.deliveryMode === "manual" ? "manual" : "shiprocket",
        defaultShippingRate: settings.defaultShippingRate ?? "",
        freeShippingThreshold: settings.freeShippingThreshold ?? "",
        codCharge: settings.codCharge ?? "",
        codMaxOrderValue: settings.codMaxOrderValue ?? "",
        blockedPincodes: (settings.blockedPincodes || []).join(", "),
        codBlockedPincodes: (settings.codBlockedPincodes || []).join(", "),
      });
    }
  }, [settings]);
  if (!form) return <p className="text-sm text-gray-500 p-6">Loading...</p>;
  const storePriced = form.pricingMode !== "seller";
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateVendorDeliverySettings(form);
      toast.success("Delivery settings saved");
      onSaved();
    } catch {
      // api.js shows the reason
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="bg-white rounded-xl p-5 shadow-sm border border-gray-200 space-y-6">
      <section className="space-y-3">
        <h3 className="font-semibold text-gray-800">General</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            ["shiprocket", "Shiprocket (Courier)", "Book Shiprocket couriers and print AWB labels."],
            ["manual", "Manual Delivery (Own Rider)", "Deliver using your own delivery boys and customer OTP."],
          ].map(([mode, title, desc]) => (
            <label
              key={mode}
              className={`flex items-start gap-2.5 p-3 border rounded-lg cursor-pointer ${
                form.deliveryMode === mode ? "border-primary-500 bg-primary-50/40" : "border-gray-200 hover:bg-gray-50"
              }`}
            >
              <input
                type="radio"
                name="deliveryMode"
                checked={form.deliveryMode === mode}
                onChange={() => setForm({ ...form, deliveryMode: mode })}
                className="mt-1"
              />
              <span>
                <span className="block text-sm font-semibold text-gray-800">{title}</span>
                <span className="block text-xs text-gray-500">{desc}</span>
              </span>
            </label>
          ))}
        </div>
        {form.deliveryMode === "manual" && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Manual mode uses your zone &amp; default rates at checkout instead of live Shiprocket quotes.
          </p>
        )}
        {form.pickupPincode ? (
          <p className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
            Delivery charges are worked out from <strong>PIN {form.pickupPincode}</strong>
            {form.pickupState ? ` (${form.pickupState})` : ""}
            {form.pickupSource === "pickup_location" ? `, your pickup location${form.pickupName ? ` "${form.pickupName}"` : ""}` : ", your store address"}.
            {" "}Local and Same-state zones are measured from here.{" "}
            <Link to="/vendor/pickup-locations" className="font-semibold text-primary-700 hover:underline">Change pickup location</Link>
          </p>
        ) : (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            You have no pickup address yet, so Local and Same-state zones can&apos;t match any customer.{" "}
            <Link to="/vendor/pickup-locations" className="font-semibold underline">Add a pickup location</Link>
          </p>
        )}
        {!storePriced && (
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={form.shippingEnabled} onChange={set("shippingEnabled")} />
          Charge customers for delivery (untick to offer free delivery on everything)
        </label>
        )}
        {!storePriced && (
        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" className="mt-1" checked={form.offerExpress !== false} onChange={set("offerExpress")} />
          <span>
            Offer express delivery at double the charge
            <span className="block text-[11px] text-gray-500">Only when you have no zones. With zones, customers get Express only where you add an Express rate.</span>
          </span>
        </label>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={label}>Packing days before dispatch</label>
            <input className={input} type="number" min="0" max="30" value={form.handlingTime} onChange={set("handlingTime")} />
          </div>
          {!storePriced && <>
          <div>
            <label className={label}>Charge when you have no rates (₹)</label>
            <input className={input} type="number" min="0" value={form.defaultShippingRate} onChange={set("defaultShippingRate")} placeholder="Store default" />
          </div>
          <div>
            <label className={label}>Free above, when you have no rates (₹)</label>
            <input className={input} type="number" min="0" value={form.freeShippingThreshold} onChange={set("freeShippingThreshold")} placeholder="Store default" />
          </div>
          </>}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold text-gray-800">Holidays</h3>
        <p className="text-xs text-gray-500">Days you don't dispatch. Sundays are already skipped. Delivery dates shown to customers move automatically.</p>
        <div className="flex flex-wrap gap-2">
          {(form.holidays || []).map((d) => (
            <span key={d} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs text-amber-800">
              {fmtDate(d)}
              <button type="button" onClick={() => setForm({ ...form, holidays: form.holidays.filter((x) => x !== d) })} aria-label="Remove"><FiX className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
        <div className="flex gap-2 max-w-sm">
          <input className={input} type="date" value={holiday} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setHoliday(e.target.value)} />
          <button
            type="button"
            className="px-3 py-2 text-sm font-semibold border border-gray-300 rounded-lg"
            onClick={() => {
              if (holiday && !(form.holidays || []).includes(holiday)) setForm({ ...form, holidays: [...(form.holidays || []), holiday].sort() });
              setHoliday("");
            }}
          >
            Add
          </button>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold text-gray-800">Areas you don't deliver to</h3>
        <textarea className={input} rows={2} value={form.blockedPincodes} onChange={set("blockedPincodes")} placeholder="e.g. 744, 682551" />
        <p className="text-xs text-gray-500">PIN codes or their first digits. Customers there are told you don't deliver and can't place the order.</p>
      </section>

      <section className="space-y-3">
        <h3 className="font-semibold text-gray-800">Cash on delivery</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {!storePriced && (
          <div>
            <label className={label}>COD fee per order (₹)</label>
            <input className={input} type="number" min="0" value={form.codCharge} onChange={set("codCharge")} placeholder="Store default" />
          </div>
          )}
          <div>
            <label className={label}>Allow COD only up to (₹)</label>
            <input className={input} type="number" min="0" value={form.codMaxOrderValue} onChange={set("codMaxOrderValue")} placeholder="No limit" />
          </div>
        </div>
        <div>
          <label className={label}>No COD to these PIN codes</label>
          <textarea className={input} rows={2} value={form.codBlockedPincodes} onChange={set("codBlockedPincodes")} placeholder="e.g. 781, 795" />
        </div>
      </section>

      <div className="flex justify-end">
        <button type="submit" disabled={saving} className="px-5 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">{saving ? "Saving..." : "Save settings"}</button>
      </div>
    </form>
  );
};

const Preview = () => {
  const [form, setForm] = useState({ pincode: "", subtotal: 500, weightGrams: 500, paymentMethod: "online" });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await previewVendorShipping(form);
      setResult(res?.data ?? res);
    } catch {
      setResult(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-200 space-y-4">
      <p className="text-sm text-gray-600">See exactly what a customer would pay and when they'd get it, using your current zones and settings.</p>
      <form onSubmit={run} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
        <div>
          <label className={label}>Customer PIN code</label>
          <input className={input} inputMode="numeric" maxLength={6} required value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "") })} placeholder="400001" />
        </div>
        <div>
          <label className={label}>Order value (₹)</label>
          <input className={input} type="number" min="0" value={form.subtotal} onChange={(e) => setForm({ ...form, subtotal: e.target.value })} />
        </div>
        <div>
          <label className={label}>Parcel weight (g)</label>
          <input className={input} type="number" min="1" value={form.weightGrams} onChange={(e) => setForm({ ...form, weightGrams: e.target.value })} />
        </div>
        <div>
          <label className={label}>Payment</label>
          <select className={input} value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
            <option value="online">Prepaid</option>
            <option value="cod">Cash on delivery</option>
          </select>
        </div>
        <button type="submit" disabled={busy} className="flex items-center justify-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">
          <FiSearch /> {busy ? "Checking..." : "Check"}
        </button>
      </form>
      {result && (
        <div className="space-y-2">
          <p className="text-xs text-gray-500">
            {result.pincode}: {result.area?.state || "Unknown state"}
            {result.area?.metro ? ` · ${result.area.metro} (metro)` : ""}
            {result.area?.special ? " · remote area" : ""}
          </p>
          {result.notDeliverable && (
            <p className="border border-red-200 bg-red-50 rounded-lg px-3 py-2 text-sm text-red-700">{result.notDeliverable}</p>
          )}
          {Object.entries(result.results || {}).map(([method, v]) => (
            <div key={method} className="flex flex-wrap items-center justify-between gap-2 border border-gray-200 rounded-lg px-3 py-2 text-sm">
              <span className="font-medium text-gray-800">{METHOD_LABEL[method]}</span>
              {v.deliverable ? (
                <>
                  <span className="text-gray-600">{v.zone ? `Zone: ${v.zone}` : "Default charge"}</span>
                  <span className="font-semibold">{v.amount > 0 ? formatPrice(v.amount) : "Free"}</span>
                  <span className="text-gray-600">Arrives {fmtDate(v.eta?.from)} – {fmtDate(v.eta?.to)}</span>
                  <span className="text-xs text-gray-500 w-full">
                    {v.freeReason || (v.amountToFree > 0 ? `Free if order is ₹${v.amountToFree} higher` : "")}
                    {v.codAllowed
                      ? (result.paymentMethod === "cod" ? ` · COD fee +₹${v.codCharge || 0}` : " · COD available")
                      : ` · ${v.codReason}`}
                  </span>
                </>
              ) : (
                <span className="text-red-600">{v.reason}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ---------------- Page ---------------- */

const ShippingManagement = () => {
  const { vendor } = useVendorAuthStore();
  const [zones, setZones] = useState([]);
  const [rates, setRates] = useState([]);
  const [settings, setSettings] = useState(null);
  const [tab, setTab] = useState("zones");
  const [zoneModal, setZoneModal] = useState(null); // { zone? }
  const [rateModal, setRateModal] = useState(null); // { zone, rate? }
  const [saving, setSaving] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [starterOpen, setStarterOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [z, r, s] = await Promise.all([getVendorShippingZones(), getVendorShippingRates(), getVendorDeliverySettings()]);
      setZones((z?.data ?? z) || []);
      setRates((r?.data ?? r) || []);
      setSettings(s?.data ?? s);
    } catch {
      // api.js shows the error
    }
  }, []);

  useEffect(() => {
    if (vendor?.id) load();
  }, [vendor?.id, load]);

  const saveZone = async (form) => {
    setSaving(true);
    try {
      if (zoneModal?.zone) await updateVendorShippingZone(zoneModal.zone._id, form);
      else await createVendorShippingZone(form);
      toast.success("Zone saved");
      setZoneModal(null);
      load();
    } catch {
      // api.js shows the reason
    } finally {
      setSaving(false);
    }
  };

  const saveRate = async (form) => {
    setSaving(true);
    try {
      if (rateModal?.rate) await updateVendorShippingRate(rateModal.rate._id, form);
      else await createVendorShippingRate(form);
      toast.success("Rate saved");
      setRateModal(null);
      load();
    } catch {
      // api.js shows the reason
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === "zone") await deleteVendorShippingZone(deleteTarget.id);
      else await deleteVendorShippingRate(deleteTarget.id);
      toast.success("Deleted");
      load();
    } catch {
      // api.js shows the reason
    }
    setDeleteTarget(null);
  };

  if (!vendor?.id) return <div className="text-center py-12 text-gray-500">Please log in to manage delivery charges</div>;

  const storePriced = settings && settings.pricingMode !== "seller";
  const activeTab = storePriced && tab === "zones" ? "settings" : tab;
  const hasRest = zones.some((z) => z.type === "rest_of_india" || (z.type === "countries" && !(z.countries || []).length));
  const zonesWithoutRates = zones.filter((z) => !rates.some((r) => String(r.zoneId) === String(z._id)));

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2"><FiTruck /> Delivery Charges</h1>
          <p className="text-sm text-gray-600">What customers pay for delivery from your store, and when it arrives.</p>
        </div>
        {!storePriced && <button type="button" onClick={() => setShowHelp((s) => !s)} className="flex items-center gap-1 text-sm text-primary-700 font-semibold">
          <FiInfo /> How it works
        </button>}
      </div>

      {storePriced && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-gray-700">
          <p className="font-semibold text-gray-900">Delivery charges are set by the store</p>
          <p className="mt-1">
            Customers pay the Shiprocket courier price from your pickup PIN{settings.pickupPincode ? ` (${settings.pickupPincode})` : ""} to their address,
            whether you ship with Shiprocket or your own rider. Your packing days, holidays, blocked PIN codes and cash-on-delivery limits below still apply.
          </p>
        </div>
      )}

      {showHelp && !storePriced && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-gray-700 space-y-1">
          <p><strong>1.</strong> Zones group customers by where they live: Local, Same state, Metro cities, Chosen states, Chosen PIN codes, Remote areas or Rest of India.</p>
          <p><strong>2.</strong> At checkout the customer's PIN picks your <em>most specific</em> zone (PIN codes → Local → Same state → States → Metro → Remote → Rest of India).</p>
          <p><strong>3.</strong> The zone's rate gives the charge: a base price for the first grams, plus extra for every further step. Products' weight and box size are used, so set them on your products.</p>
          <p><strong>4.</strong> Free once your items in the order reach the rate's free amount. Products marked "free delivery" are never charged.</p>
          <p><strong>5.</strong> Arrival date = your packing days (skipping Sundays and your holidays) + the rate's delivery days.</p>
          <p><strong>6.</strong> No zones at all? Your default charge from Delivery settings applies, else the store default.</p>
        </div>
      )}

      <div className="flex gap-2">
        {[...(storePriced ? [] : [["zones", "Zones & rates"]]), ["settings", "Delivery settings"], ["preview", "Check a PIN code"]].map(([key, text]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold ${activeTab === key ? "bg-primary-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
          >
            {text}
          </button>
        ))}
      </div>

      {activeTab === "zones" && (
        <div className="space-y-4">
          {zones.length > 0 && !hasRest && (
            <p className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
              You have no "Rest of India" zone, so customers outside your zones cannot order from you.
            </p>
          )}
          {zonesWithoutRates.length > 0 && (
            <p className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
              {zonesWithoutRates.map((z) => z.name).join(", ")} {zonesWithoutRates.length > 1 ? "have" : "has"} no rate yet, so {zonesWithoutRates.length > 1 ? "they are" : "it is"} skipped: customers there are charged by your next matching zone.
            </p>
          )}
          <div className="flex justify-end">
            <button type="button" onClick={() => setZoneModal({})} className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold">
              <FiPlus /> Add zone
            </button>
          </div>

          {zones.length === 0 ? (
            <div className="bg-white rounded-xl p-8 text-center border border-gray-200">
              <FiMapPin className="mx-auto text-3xl text-gray-400 mb-3" />
              <p className="text-gray-700 font-medium">No zones yet</p>
              <p className="text-sm text-gray-500 mt-1">
                Customers are charged {settings?.defaultShippingRate != null ? formatPrice(settings.defaultShippingRate) : "the store default"} per order until you add zones
                {settings?.offerExpress !== false ? ", and Express costs double" : ""}.
                Start with a "Rest of India" zone, then add cheaper Local or Metro zones.
              </p>
              <button type="button" onClick={() => setStarterOpen(true)} className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-semibold">
                <FiPlus /> Set up recommended zones
              </button>
            </div>
          ) : (
            zones.map((zone) => {
              const zoneRates = rates.filter((r) => String(r.zoneId) === String(zone._id));
              return (
                <div key={zone._id} className="bg-white rounded-xl border border-gray-200 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-gray-100">
                    <div>
                      <p className="font-semibold text-gray-800">{zone.name}</p>
                      <p className="text-xs text-gray-500">
                        {ZONE_LABEL[zone.type || "countries"]}
                        {zone.type === "states" && zone.states?.length ? `: ${zone.states.join(", ")}` : ""}
                        {zone.type === "pincodes" && zone.pincodes?.length ? `: ${zone.pincodes.slice(0, 8).join(", ")}${zone.pincodes.length > 8 ? ` +${zone.pincodes.length - 8} more` : ""}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setRateModal({ zone })} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-gray-300 rounded-lg hover:bg-gray-50"><FiPlus /> Rate</button>
                      <button type="button" onClick={() => setZoneModal({ zone })} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" title="Edit zone"><FiEdit /></button>
                      <button type="button" onClick={() => setDeleteTarget({ type: "zone", id: zone._id })} className="p-2 text-red-600 hover:bg-red-50 rounded-lg" title="Delete zone"><FiTrash2 /></button>
                    </div>
                  </div>
                  {zoneRates.length === 0 ? (
                    <p className="p-4 text-sm text-gray-500">No rates yet.</p>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {zoneRates.map((r) => (
                        <div key={r._id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                          <div>
                            <p className="font-medium text-gray-800">{METHOD_LABEL[r.method || "standard"]}</p>
                            <p className="text-xs text-gray-500">
                              {r.useLiveRate && settings?.deliveryMode !== "manual"
                                ? `Real courier price${r.liveRateMarkup ? ` + ${formatPrice(r.liveRateMarkup)}` : ""} · fallback ${r.rate > 0 ? formatPrice(r.rate) : "store default"}`
                                : `${formatPrice(r.rate)} up to ${r.baseWeightGrams || 500} g${r.extraPerStep ? `, +${formatPrice(r.extraPerStep)} per ${r.stepGrams || 500} g` : ""}`}
                              {r.freeShippingThreshold > 0 ? ` · free above ${formatPrice(r.freeShippingThreshold)}` : ""}
                              {r.transitDaysMin != null ? ` · ${r.transitDaysMin}${r.transitDaysMax && r.transitDaysMax !== r.transitDaysMin ? `–${r.transitDaysMax}` : ""} days` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => setRateModal({ zone, rate: r })} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" title="Edit rate"><FiEdit /></button>
                            <button type="button" onClick={() => setDeleteTarget({ type: "rate", id: r._id })} className="p-2 text-red-600 hover:bg-red-50 rounded-lg" title="Delete rate"><FiTrash2 /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === "settings" && <DeliverySettings settings={settings} onSaved={load} />}
      {activeTab === "preview" && <Preview />}

      {zoneModal && <ZoneForm zone={zoneModal.zone} states={settings?.states || []} saving={saving} onSave={saveZone} onClose={() => setZoneModal(null)} />}
      {rateModal && <RateForm zone={rateModal.zone} rate={rateModal.rate} deliveryMode={settings?.deliveryMode} saving={saving} onSave={saveRate} onClose={() => setRateModal(null)} />}
      {starterOpen && <StarterZonesForm onClose={() => setStarterOpen(false)} onDone={() => { setStarterOpen(false); load(); }} />}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={deleteTarget?.type === "zone" ? "Delete zone" : "Delete rate"}
        message={deleteTarget?.type === "zone" ? "This also deletes the zone's rates. Customers in it will use your other zones." : "Customers in this zone will no longer be offered this delivery type."}
        confirmText="Delete"
        type="danger"
      />
    </motion.div>
  );
};

export default ShippingManagement;
