import { useEffect, useMemo, useRef, useState } from "react";
import { FiPlus, FiEdit, FiTrash2, FiUpload, FiArrowUp, FiArrowDown, FiX } from "react-icons/fi";
import toast from "react-hot-toast";
import ConfirmModal from "../../components/ConfirmModal";
import { useBannerStore } from "../../../../shared/store/bannerStore";
import { reorderBanners, uploadAdminImage } from "../../services/adminService";

// Where each kind of banner appears in the shop, and the image shape that fits.
const KINDS = {
  home_slider: {
    label: "Home slider",
    plural: "Slider",
    where: "The large rotating banner at the top of the home page.",
    size: "Wide image, about 3:1 (e.g. 1800 × 600 px).",
    aspect: "aspect-[3/1]",
  },
  side_banner: {
    label: "Promo banner",
    plural: "Promo banners",
    where: "Two cards below the Deals row on the home page (the first two are shown).",
    size: "About 2:1 (e.g. 1200 × 600 px).",
    aspect: "aspect-[2/1]",
  },
};

const MAX_IMAGE_MB = 2;
const toInputDate = (d) => {
  if (!d) return "";
  const x = new Date(d);
  const off = x.getTimezoneOffset() * 60000;
  return new Date(x.getTime() - off).toISOString().slice(0, 16); // local datetime-local value
};
const fmt = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// What customers see right now.
const scheduleState = (b) => {
  const now = Date.now();
  if (b.isActive === false) return ["Off", "bg-gray-100 text-gray-700"];
  if (b.startDate && new Date(b.startDate).getTime() > now) return [`Starts ${fmt(b.startDate)}`, "bg-blue-100 text-blue-800"];
  if (b.endDate && new Date(b.endDate).getTime() < now) return [`Ended ${fmt(b.endDate)}`, "bg-gray-100 text-gray-700"];
  return [b.endDate ? `Live until ${fmt(b.endDate)}` : "Live", "bg-green-100 text-green-800"];
};

const linkProblem = (link) => {
  const v = String(link || "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return "";
  if (!v.startsWith("/")) return "Start with / for a shop page (e.g. /offers) or https:// for another site.";
  return "";
};

const emptyBanner = (type) => ({ type, title: "", subtitle: "", description: "", image: "", link: "", isActive: true, startDate: "", endDate: "" });

const BannerForm = ({ initial, onClose, onSaved }) => {
  const { createBanner, updateBanner } = useBannerStore();
  const [form, setForm] = useState(() => ({
    ...emptyBanner(initial.type),
    ...initial,
    startDate: toInputDate(initial.startDate),
    endDate: toInputDate(initial.endDate),
  }));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const baseline = useRef(JSON.stringify(form));
  const kind = KINDS[form.type === "hero" ? "home_slider" : form.type] || KINDS.home_slider;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const linkMsg = linkProblem(form.link);

  const requestClose = () => {
    if (saving) return;
    if (JSON.stringify(form) !== baseline.current && !window.confirm("Discard your changes to this banner?")) return;
    onClose();
  };

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type?.startsWith("image/")) return toast.error("Choose an image file");
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) return toast.error(`Image must be under ${MAX_IMAGE_MB} MB`);
    setUploading(true);
    try {
      const res = await uploadAdminImage(file, "banners");
      const url = res?.data?.url;
      if (url) set("image", url);
    } catch {
      // api.js shows the error
    } finally {
      setUploading(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.image) return toast.error("Upload an image");
    if (!form.title.trim()) return toast.error("Give the banner a title");
    if (linkMsg) return toast.error(linkMsg);
    if (form.startDate && form.endDate && new Date(form.endDate) <= new Date(form.startDate)) return toast.error("The end must be after the start");
    const payload = {
      type: form.type === "hero" ? "home_slider" : form.type,
      title: form.title.trim(),
      subtitle: form.subtitle.trim(),
      description: form.description.trim(),
      image: form.image,
      link: form.link.trim(),
      isActive: form.isActive,
      startDate: form.startDate ? new Date(form.startDate).toISOString() : null,
      endDate: form.endDate ? new Date(form.endDate).toISOString() : null,
    };
    setSaving(true);
    try {
      if (initial._id) await updateBanner(initial._id, payload);
      else await createBanner(payload);
      onSaved();
    } catch {
      // the server's reason is shown by api.js
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm";

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 flex items-end sm:items-center justify-center p-4" onClick={requestClose}>
      <form onSubmit={save} className="bg-white rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} noValidate>
        <div className="flex items-center justify-between p-5 border-b border-gray-200">
          <h2 className="text-lg font-bold text-gray-900">{initial._id ? "Edit" : "Add"} {kind.label.toLowerCase()}</h2>
          <button type="button" onClick={requestClose} aria-label="Close" className="p-2 rounded-lg hover:bg-gray-100"><FiX /></button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <div className={`w-full ${kind.aspect} rounded-xl overflow-hidden bg-gray-100 border border-dashed border-gray-300 flex items-center justify-center`}>
              {form.image ? <img src={form.image} alt="" className="w-full h-full object-cover" /> : <span className="text-sm text-gray-500">No image yet</span>}
            </div>
            <div className="flex items-center justify-between gap-3 mt-2">
              <p className="text-xs text-gray-500">{kind.size} Under {MAX_IMAGE_MB} MB. This is how it is cropped in the shop.</p>
              <label className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-100 text-sm font-semibold whitespace-nowrap ${uploading ? "opacity-60 cursor-wait" : "cursor-pointer hover:bg-gray-200"}`}>
                <FiUpload /> {uploading ? "Uploading…" : form.image ? "Change image" : "Upload image"}
                <input type="file" accept="image/*" onChange={upload} className="hidden" disabled={uploading} />
              </label>
            </div>
          </div>

          <label className="block text-sm font-semibold text-gray-700">Title
            <input value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={120} className={`${input} mt-1`} placeholder="e.g. Diwali sale: up to 40% off" />
            <span className="block text-xs font-normal text-gray-500 mt-1">Also read out by screen readers.</span>
          </label>

          {form.type === "home_slider" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block text-sm font-semibold text-gray-700">Subtitle <span className="font-normal text-gray-500">(optional)</span>
                <input value={form.subtitle} onChange={(e) => set("subtitle", e.target.value)} maxLength={120} className={`${input} mt-1`} />
              </label>
              <label className="block text-sm font-semibold text-gray-700">Short description <span className="font-normal text-gray-500">(optional)</span>
                <input value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={300} className={`${input} mt-1`} />
              </label>
            </div>
          )}

          <label className="block text-sm font-semibold text-gray-700">Opens <span className="font-normal text-gray-500">(optional)</span>
            <input value={form.link} onChange={(e) => set("link", e.target.value)} className={`${input} mt-1 ${linkMsg ? "border-red-400" : ""}`} placeholder="/offers, /category/…, /sale/diwali or https://…" />
            <span className={`block text-xs font-normal mt-1 ${linkMsg ? "text-red-600" : "text-gray-500"}`}>{linkMsg || "Leave empty if the banner shouldn't be clickable."}</span>
          </label>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-sm font-semibold text-gray-700">Show from <span className="font-normal text-gray-500">(optional)</span>
              <input type="datetime-local" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} className={`${input} mt-1`} />
            </label>
            <label className="block text-sm font-semibold text-gray-700">Until <span className="font-normal text-gray-500">(optional)</span>
              <input type="datetime-local" value={form.endDate} onChange={(e) => set("endDate", e.target.value)} className={`${input} mt-1`} />
            </label>
          </div>
          <p className="text-xs text-gray-500 -mt-2">The banner switches on and off by itself at these times.</p>

          <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
            <input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} className="w-4 h-4" />
            Switched on
          </label>
        </div>

        <div className="flex justify-end gap-2 p-5 border-t border-gray-200">
          <button type="button" onClick={requestClose} disabled={saving} className="px-4 py-2 rounded-lg border border-gray-300 font-semibold text-sm">Cancel</button>
          <button type="submit" disabled={saving || uploading} className="px-5 py-2 rounded-lg bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700 disabled:opacity-60">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
};

const HomeSliders = () => {
  const { banners, initialize, deleteBanner, updateBanner } = useBannerStore();
  const [kindKey, setKindKey] = useState("home_slider");
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    initialize();
  }, [initialize]);

  const byKind = useMemo(() => {
    const list = (banners || []).map((b) => ({ ...b, _id: b._id || b.id }));
    const sort = (arr) => [...arr].sort((a, b) => (a.order || 0) - (b.order || 0));
    return {
      // Older "hero" banners also appear in the shop's slider, so list them here.
      home_slider: sort(list.filter((b) => b.type === "home_slider" || b.type === "hero")),
      side_banner: sort(list.filter((b) => b.type === "side_banner" || b.type === "promotional")),
    };
  }, [banners]);
  const rows = byKind[kindKey];
  const kind = KINDS[kindKey];

  // Swap with the neighbour, then renumber the whole row 1..n so positions stay unique.
  const move = async (index, dir) => {
    const j = index + dir;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[index], next[j]] = [next[j], next[index]];
    setMoving(true);
    try {
      await reorderBanners(next.map((b, i) => ({ id: b._id, order: i + 1 })));
      await initialize();
    } catch {
      // api.js shows the error
    } finally {
      setMoving(false);
    }
  };

  const toggle = async (b) => {
    try {
      await updateBanner(b._id, { isActive: b.isActive === false });
      await initialize();
    } catch {
      // api.js shows the error
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteBanner(target._id);
      await initialize();
    } catch {
      // api.js shows the error
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 lg:hidden">Home banners</h1>
          <p className="text-sm text-gray-600">Banners on the shop&apos;s home page.</p>
        </div>
        <button type="button" onClick={() => setEditing(emptyBanner(kindKey))} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700">
          <FiPlus /> Add {kind.label.toLowerCase()}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200">
        <div className="flex gap-1 border-b border-gray-200 px-4">
          {Object.entries(KINDS).map(([key, k]) => (
            <button key={key} type="button" onClick={() => setKindKey(key)}
              className={`px-4 py-3 text-sm border-b-2 -mb-px ${kindKey === key ? "border-primary-600 text-primary-700 font-semibold" : "border-transparent text-gray-600 hover:text-gray-900"}`}>
              {k.plural} <span className="text-gray-400 tabular-nums">{byKind[key].length}</span>
            </button>
          ))}
        </div>
        <p className="px-5 pt-4 text-sm text-gray-600">{kind.where} {kind.size}</p>

        <div className={`p-4 sm:p-5 space-y-3 ${moving ? "opacity-60 pointer-events-none" : ""}`}>
          {rows.length === 0 && (
            <p className="text-center text-gray-500 py-10">
              No {kind.plural.toLowerCase()} yet.{kindKey === "home_slider" ? " Until you add one, the shop shows a product-based header instead." : ""}
            </p>
          )}
          {rows.map((b, i) => {
            const [state, tone] = scheduleState(b);
            const hidden = kindKey === "side_banner" && i >= 2;
            return (
              <div key={b._id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-gray-200">
                <div className={`w-full sm:w-44 ${kind.aspect} rounded-lg overflow-hidden bg-gray-100 flex-shrink-0`}>
                  {b.image && <img src={b.image} alt="" className="w-full h-full object-cover" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{b.title || "Untitled"}</p>
                  <p className="text-xs text-gray-500 truncate">{b.link ? `Opens ${b.link}` : "Not clickable"}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${tone}`}>{state}</span>
                    {hidden && <span className="text-xs text-amber-700">Not shown: only the first two appear</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1 self-end sm:self-center">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30" aria-label="Move up" title="Move up"><FiArrowUp /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="p-2 rounded-lg hover:bg-gray-100 disabled:opacity-30" aria-label="Move down" title="Move down"><FiArrowDown /></button>
                  <button type="button" onClick={() => toggle(b)} className="px-2 py-1 rounded-lg text-xs font-semibold border border-gray-300 hover:bg-gray-50">{b.isActive === false ? "Switch on" : "Switch off"}</button>
                  <button type="button" onClick={() => setEditing(b)} className="p-2 rounded-lg text-blue-600 hover:bg-blue-50" aria-label="Edit" title="Edit"><FiEdit /></button>
                  <button type="button" onClick={() => setDeleteTarget(b)} className="p-2 rounded-lg text-red-600 hover:bg-red-50" aria-label="Delete" title="Delete"><FiTrash2 /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {editing && (
        <BannerForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await initialize(); }}
        />
      )}

      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={deleteTarget ? `Delete "${deleteTarget.title || "this banner"}"?` : ""}
        message="This removes it for good. To hide it for a while instead, use Switch off."
        confirmText="Delete"
        cancelText="Cancel"
        type="danger"
      />
    </div>
  );
};

export default HomeSliders;
