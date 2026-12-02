import { useState } from "react";
import { FiX } from "react-icons/fi";
import toast from "react-hot-toast";
import { useVendorStore } from "../../store/vendorStore";

/**
 * Approve / reject / suspend / reinstate a seller, with everything the admin
 * needs to decide in one place.
 * - approve: shows PAN / GSTIN; needs "I've checked these" unless already checked.
 * - reject / suspend: a reason is required (the seller is told it).
 * - suspend: shows open orders and offers to cancel them (customers refunded).
 *
 * action: 'approve' | 'reject' | 'suspend'
 */
const TITLES = {
  approve: (name, status) => (status === "suspended" ? `Reinstate ${name}?` : status === "rejected" ? `Approve ${name} after all?` : `Approve ${name}?`),
  reject: (name) => `Reject ${name}?`,
  suspend: (name) => `Suspend ${name}?`,
};

const VendorStatusDialog = ({ vendor, action, onClose, onDone }) => {
  const { updateVendorStatus } = useVendorStore();
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const name = vendor.storeName || vendor.name;
  const tax = vendor.taxDetails || {};
  const openOrders = Number(vendor.stats?.openOrders || 0);
  const needsCheck = action === "approve" && tax.status === "unverified";
  const missingPan = action === "approve" && tax.status === "missing";
  const needsReason = action !== "approve";

  const canSubmit = !saving && !missingPan && (!needsCheck || checked) && (!needsReason || reason.trim().length >= 5);

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "suspended";
    const result = await updateVendorStatus(vendor.id, status, reason.trim(), {
      ...(needsCheck ? { documentsChecked: true } : {}),
      ...(action === "suspend" ? { cancelOpenOrders: cancelOpen } : {}),
    });
    setSaving(false);
    if (result) {
      toast.success(typeof result === "string" ? result : `Seller ${status}`);
      onDone?.();
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 flex items-end sm:items-center justify-center p-4" onClick={() => !saving && onClose()}>
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-gray-200">
          <h2 className="text-lg font-bold text-gray-900">{TITLES[action](name, vendor.status)}</h2>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="p-2 rounded-lg hover:bg-gray-100"><FiX /></button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          {action === "approve" && (
            <>
              <p className="text-gray-600">They can log in and start selling straight away. We email them.</p>
              {missingPan ? (
                <p className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800">
                  This seller has no PAN on file, so they can&apos;t be approved yet. Ask them to add it in Store Settings → Tax details.
                </p>
              ) : (
                <div className="rounded-lg border border-gray-200 p-3">
                  <p className="font-semibold text-gray-800 mb-2">Tax details</p>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                    <dt className="text-gray-500">PAN</dt><dd className="font-mono font-semibold">{tax.pan}</dd>
                    <dt className="text-gray-500">GSTIN</dt><dd className="font-mono font-semibold">{tax.gstin || <span className="font-sans font-normal text-gray-500">Not registered for GST</span>}</dd>
                  </dl>
                  {needsCheck ? (
                    <label className="flex items-start gap-2 mt-3 p-2 rounded bg-amber-50 border border-amber-200 text-amber-900">
                      <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5" />
                      <span>I&apos;ve checked the PAN{tax.gstin ? " and GSTIN" : ""} on the government portals and they belong to this seller.</span>
                    </label>
                  ) : (
                    <p className="mt-2 text-green-700">Already checked.</p>
                  )}
                </div>
              )}
            </>
          )}

          {action === "suspend" && (
            <>
              <p className="text-gray-600">They can&apos;t log in and their products disappear from the store until you reinstate them.</p>
              {openOrders > 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <p className="font-semibold">{openOrders} order{openOrders === 1 ? " is" : "s are"} waiting for this seller to accept or ship.</p>
                  <p className="mt-1">A suspended seller can&apos;t act on them, so customers would wait with nobody to fulfil.</p>
                  <label className="flex items-start gap-2 mt-2">
                    <input type="checkbox" checked={cancelOpen} onChange={(e) => setCancelOpen(e.target.checked)} className="mt-0.5" />
                    <span>Cancel their part of these orders. Items go back in stock and customers are refunded for them.</span>
                  </label>
                </div>
              ) : (
                <p className="text-gray-500">They have no orders waiting.</p>
              )}
            </>
          )}

          {action === "reject" && <p className="text-gray-600">They won&apos;t be able to sell. You can approve them later if they fix the problem.</p>}

          {needsReason && (
            <label className="block font-semibold text-gray-700">
              Reason <span className="font-normal text-gray-500">(the seller is told this)</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder={action === "reject" ? "e.g. PAN doesn't match the business name" : "e.g. repeated late shipments"}
                className="block w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg font-normal focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </label>
          )}
        </div>

        <div className="flex justify-end gap-2 p-5 border-t border-gray-200">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold">Cancel</button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className={`px-4 py-2 rounded-lg text-white font-semibold disabled:opacity-50 ${action === "approve" ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"}`}
          >
            {saving ? "Saving…" : action === "approve" ? (vendor.status === "suspended" ? "Reinstate" : "Approve") : action === "reject" ? "Reject" : "Suspend"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default VendorStatusDialog;
