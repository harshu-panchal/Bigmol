import { useState } from "react";
import { createPortal } from "react-dom";
import { FiDownload, FiUpload, FiX } from "react-icons/fi";
import toast from "react-hot-toast";
import api from "../utils/api";
import { useCategoryStore } from "../store/categoryStore";
import { useBrandStore } from "../store/brandStore";
import Button from "../../modules/Admin/components/Button";
import { categoryPaths, columnsFor, downloadTemplate, MAX_ROWS, readExcel } from "../utils/excelUpload";

const active = (items) => items.filter((i) => i.isActive !== false);

// The names the template's Lists sheet offers.
const loadLists = async (kind, panel) => {
  const categories = useCategoryStore.getState().initialize(true);
  if (kind === "categories") {
    await categories;
    return [{ title: "Categories in the store", values: categoryPaths(useCategoryStore.getState().categories) }];
  }
  const [sellers] = await Promise.all([
    panel === "admin" ? api.get("/admin/vendors", { params: { limit: 500 } }) : null,
    categories,
    useBrandStore.getState().initialize(),
  ]);
  return [
    { title: "Categories", values: categoryPaths(active(useCategoryStore.getState().categories)) },
    { title: "Brands", values: active(useBrandStore.getState().brands).map((b) => b.name) },
    ...(sellers ? [{ title: "Sellers", values: (sellers.data?.vendors || []).map((v) => v.storeName) }] : []),
  ];
};

/**
 * "Upload Excel" button with its window: template, file check, then upload.
 * kind: "products" | "categories"; panel: "admin" | "vendor".
 * onDone runs when the window closes after something was saved.
 */
const ExcelUpload = ({ kind, panel = "admin", onDone, size = "md" }) => {
  const columns = columnsFor(kind, panel === "admin");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(""); // "template" | "check" | "upload"
  const [problem, setProblem] = useState("");
  const [file, setFile] = useState(null); // { name, rows, ignored }
  const [result, setResult] = useState(null); // the server's answer; `saved` once uploaded

  const count = (n) => `${n} ${n === 1 ? (kind === "categories" ? "category" : "product") : kind}`;
  const reset = () => { setFile(null); setResult(null); setProblem(""); };
  const close = () => {
    if (busy === "upload") return;
    const saved = result?.created > 0;
    setOpen(false);
    reset();
    if (saved) onDone?.();
  };

  const send = async (rows, dryRun) =>
    (await api.post(`/${panel}/${kind}/bulk-upload`, { rows, dryRun }, { timeout: 120000 })).data;

  const getTemplate = async () => {
    setBusy("template");
    try {
      await downloadTemplate({ kind, columns, lists: await loadLists(kind, panel) });
    } catch (error) {
      if (!error?.isAxiosError) toast.error("The template could not be created. Please try again.");
    } finally {
      setBusy("");
    }
  };

  const choose = async (e) => {
    const picked = e.target.files?.[0];
    e.target.value = ""; // lets the same file be chosen again after fixing it
    if (!picked) return;
    reset();
    setBusy("check");
    try {
      const { rows, ignored } = await readExcel(picked, columns);
      const checked = await send(rows, true);
      setFile({ name: picked.name, rows, ignored });
      setResult(checked);
    } catch (error) {
      setProblem(error?.isAxiosError ? "The file could not be checked. Please choose it again." : error.message);
    } finally {
      setBusy("");
    }
  };

  const upload = async () => {
    setBusy("upload");
    try {
      const done = await send(file.rows, false);
      setResult({ ...done, saved: true });
      if (done.created) toast.success(`${count(done.created)} added`);
    } catch {
      // The connection may have dropped after saving; checking the file again shows what is already in.
      setResult(null);
      setFile(null);
      setProblem("The upload did not finish. Choose the file again: rows already saved will be marked as existing, so nothing is added twice.");
    } finally {
      setBusy("");
    }
  };

  const errors = result?.errors || [];

  return (
    <>
      <Button variant="secondary" size={size} icon={FiUpload} onClick={() => setOpen(true)}>Upload Excel</Button>
      {open && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/50 flex items-center justify-center p-4" onClick={close}>
          <div role="dialog" aria-modal="true" aria-label={`Upload ${kind} from Excel`} onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === "Escape") close(); }}
            className="bg-white rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between gap-3 p-5 border-b border-gray-200">
              <h2 className="text-lg font-bold text-gray-900">Upload {kind} from Excel</h2>
              <Button variant="icon" icon={FiX} onClick={close} disabled={busy === "upload"} aria-label="Close" autoFocus />
            </div>

            <div className="p-5 space-y-5 overflow-y-auto text-sm text-gray-700">
              {!result?.saved && (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p><span className="font-semibold text-gray-900">1. Fill the template.</span> One row per {kind === "categories" ? "category" : "product"}, up to {MAX_ROWS} rows.</p>
                    <Button variant="secondary" icon={FiDownload} onClick={getTemplate} isLoading={busy === "template"} disabled={!!busy} className="flex-shrink-0">Download template</Button>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p><span className="font-semibold text-gray-900">2. Choose your file.</span> It is checked first; nothing is saved yet.</p>
                    <label className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-gray-300 font-medium text-gray-800 flex-shrink-0 focus-within:ring-2 focus-within:ring-primary-600 ${busy ? "opacity-50" : "cursor-pointer hover:bg-gray-50"}`}>
                      <FiUpload /> {busy === "check" ? "Checking…" : "Choose file"}
                      <input type="file" accept=".xlsx" className="sr-only" onChange={choose} disabled={!!busy} />
                    </label>
                  </div>
                </>
              )}

              {problem && <p role="alert" className="p-3 rounded-lg bg-red-50 text-red-700">{problem}</p>}

              {result && (
                <div className="space-y-3" aria-live="polite">
                  <p className="font-semibold text-gray-900">
                    {result.saved
                      ? `${count(result.created)} added${errors.length ? `, ${errors.length} not added` : ""}.`
                      : `${file.name}: ${count(result.ready)} ready${errors.length ? `, ${errors.length} with problems` : ""}.`}
                  </p>
                  {file.ignored.length > 0 && <p>Columns not used: {file.ignored.join(", ")}</p>}
                  {errors.length > 0 && (
                    <>
                      <p>
                        {result.saved
                          ? "Fix these rows and upload the same file again. Rows already added will be skipped."
                          : "Fix these rows and choose the file again, or upload only the ready ones now."}
                      </p>
                      <div className="border border-gray-200 rounded-lg overflow-auto max-h-72">
                        <table className="w-full text-left">
                          <thead className="bg-gray-50 text-gray-600 sticky top-0">
                            <tr><th className="px-3 py-2 font-medium">Row</th><th className="px-3 py-2 font-medium">Name</th><th className="px-3 py-2 font-medium">Problem</th></tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {errors.map((e) => (
                              <tr key={e.row} className="align-top">
                                <td className="px-3 py-2 tabular-nums">{e.row}</td>
                                <td className="px-3 py-2 break-words">{e.name || "(empty)"}</td>
                                <td className="px-3 py-2 text-red-700">{e.problems.map((p) => <p key={p}>{p}</p>)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 p-5 border-t border-gray-200">
              {result?.saved ? (
                <Button onClick={close}>Done</Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={close} disabled={busy === "upload"}>Cancel</Button>
                  <Button icon={FiUpload} onClick={upload} isLoading={busy === "upload"} disabled={!!busy || !result?.ready}>
                    {result?.ready ? `Upload ${count(result.ready)}` : "Upload"}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};

export default ExcelUpload;
