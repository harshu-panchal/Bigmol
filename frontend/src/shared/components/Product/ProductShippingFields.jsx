import { useEffect } from "react";
import { useStoreSettings } from "../../../storefront/lib/storeSettings";

/**
 * Weight, box size and delivery exceptions for a product. Used by the seller and admin product forms.
 * value: { weightGrams, dimensions: { length, breadth, height }, shippingRules: { freeShipping, extraCharge, shipsSeparately, fallbackCharge } }
 * When the store prices delivery from Shiprocket, "free delivery" and "extra charge" don't apply and are hidden;
 * fallbackCharge is what customers pay when Shiprocket can't price the route.
 */
const field = "w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm";
const lbl = "block text-xs font-semibold text-gray-700 mb-1";

export const emptyProductShipping = () => ({
  weightGrams: "",
  dimensions: { length: "", breadth: "", height: "" },
  shippingRules: { freeShipping: false, extraCharge: "", shipsSeparately: false, fallbackCharge: "" },
});

export const productShippingFromProduct = (product = {}) => ({
  weightGrams: product.weightGrams ?? "",
  dimensions: {
    length: product.dimensions?.length ?? "",
    breadth: product.dimensions?.breadth ?? "",
    height: product.dimensions?.height ?? "",
  },
  shippingRules: {
    freeShipping: Boolean(product.shippingRules?.freeShipping),
    extraCharge: product.shippingRules?.extraCharge || "",
    shipsSeparately: Boolean(product.shippingRules?.shipsSeparately),
    fallbackCharge: product.shippingRules?.fallbackCharge ?? "",
  },
});

const toNum = (v) => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.max(0, Number(v)));

/** Shape to send to the API (numbers, nulls for empty). */
export const productShippingPayload = (v = {}) => ({
  weightGrams: toNum(v.weightGrams),
  dimensions: {
    length: toNum(v.dimensions?.length),
    breadth: toNum(v.dimensions?.breadth),
    height: toNum(v.dimensions?.height),
  },
  shippingRules: {
    freeShipping: Boolean(v.shippingRules?.freeShipping),
    extraCharge: toNum(v.shippingRules?.extraCharge) || 0,
    shipsSeparately: Boolean(v.shippingRules?.shipsSeparately),
    fallbackCharge: toNum(v.shippingRules?.fallbackCharge),
  },
});

const ProductShippingFields = ({ value, onChange, title = "Shipping" }) => {
  const storePriced = useStoreSettings((s) => s.settings.shipping?.pricingMode !== "seller");
  const loadSettings = useStoreSettings((s) => s.load);
  useEffect(() => { loadSettings(); }, [loadSettings]);
  const v = value || emptyProductShipping();
  const setDim = (k, x) => onChange({ ...v, dimensions: { ...v.dimensions, [k]: x } });
  const setRule = (k, x) => onChange({ ...v, shippingRules: { ...v.shippingRules, [k]: x } });
  const d = v.dimensions || {};
  const volumetric = Number(d.length) * Number(d.breadth) * Number(d.height) / 5;
  const actual = Number(v.weightGrams) || 0;
  const billed = Math.max(actual, Number.isFinite(volumetric) ? volumetric : 0);

  return (
    <div>
      <h2 className="text-base font-bold text-gray-800 mb-1">{title}</h2>
      <p className="text-xs text-gray-500 mb-2">
        {storePriced ? "Customers pay the Shiprocket courier price for this weight and box size." : "Used to work out the delivery charge."} Packed weight and box size, not the item alone.
      </p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div>
          <label className={lbl}>Weight (g)</label>
          <input className={field} type="number" min="0" value={v.weightGrams} onChange={(e) => onChange({ ...v, weightGrams: e.target.value })} placeholder="500" />
        </div>
        {[["length", "Length (cm)"], ["breadth", "Width (cm)"], ["height", "Height (cm)"]].map(([k, text]) => (
          <div key={k}>
            <label className={lbl}>{text}</label>
            <input className={field} type="number" min="0" value={d[k]} onChange={(e) => setDim(k, e.target.value)} />
          </div>
        ))}
      </div>
      {billed > 0 && (
        <p className="mt-1 text-xs text-gray-500">
          Charged as {billed >= 1000 ? `${(billed / 1000).toFixed(2)} kg` : `${Math.round(billed)} g`}
          {volumetric > actual ? " (box size is bigger than the weight, couriers charge for size)" : ""}.
          {!v.weightGrams && " No weight set: 500 g is assumed."}
        </p>
      )}
      {!billed && <p className="mt-1 text-xs text-gray-500">No weight set: 500 g is assumed.</p>}

      <div className="mt-3 space-y-2">
        {!storePriced && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={Boolean(v.shippingRules?.freeShipping)} onChange={(e) => setRule("freeShipping", e.target.checked)} />
            Free delivery on this product
          </label>
        )}
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={Boolean(v.shippingRules?.shipsSeparately)} onChange={(e) => setRule("shipsSeparately", e.target.checked)} />
          Ships in its own parcel (each unit is charged separately)
        </label>
        {!storePriced && (
          <div className="max-w-xs">
            <label className={lbl}>Extra delivery charge per unit (₹)</label>
            <input className={field} type="number" min="0" value={v.shippingRules?.extraCharge} onChange={(e) => setRule("extraCharge", e.target.value)} placeholder="0, for bulky or fragile items" />
          </div>
        )}
        {storePriced && (
          <div className="max-w-xs">
            <label className={lbl}>Delivery charge if Shiprocket can&apos;t price it (₹)</label>
            <input className={field} type="number" min="0" value={v.shippingRules?.fallbackCharge ?? ""} onChange={(e) => setRule("fallbackCharge", e.target.value)} placeholder="Store default" />
            <p className="mt-1 text-[11px] text-gray-500">Used when there&apos;s no courier quote (no courier on the route, Shiprocket down, or no address yet). Empty = the store&apos;s default charge.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProductShippingFields;
