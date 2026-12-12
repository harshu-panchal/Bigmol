import { Link, useSearchParams } from "react-router-dom";
import { usePolicyDocument } from "../hooks/usePolicyDocument";

export const POLICY_TYPES = [
  { type: "terms-conditions", label: "Terms & conditions" },
  { type: "privacy-policy", label: "Privacy policy" },
  { type: "refund-policy", label: "Returns & refunds" },
];

/**
 * Read-only view of the store policies written in Admin → Policies.
 * Supports either direct path navigation (when `type` + `basePath` are provided)
 * or ?type= search-param tabs when mounted on a single /policies route.
 */
const PoliciesView = ({
  title = "Policies",
  subtitle = "Rules that apply to everyone using the store",
  type = null,
  basePath = null,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = type || searchParams.get("type");
  const active = POLICY_TYPES.some((p) => p.type === requested) ? requested : POLICY_TYPES[0].type;
  const { content, updatedAt, loading } = usePolicyDocument(active);

  const updated = updatedAt
    ? new Date(updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">{title}</h1>
        {subtitle && <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p>}
      </div>

      <div className="flex gap-1 p-1 rounded-xl bg-gray-100 overflow-x-auto" role="tablist" aria-label="Policies">
        {POLICY_TYPES.map((p) => {
          const tabClass = `flex-1 text-center whitespace-nowrap px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${active === p.type ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
            }`;
          return basePath ? (
            <Link
              key={p.type}
              to={`${basePath}/${p.type}`}
              replace
              role="tab"
              aria-selected={active === p.type}
              className={tabClass}
            >
              {p.label}
            </Link>
          ) : (
            <button
              key={p.type}
              type="button"
              role="tab"
              aria-selected={active === p.type}
              onClick={() => setSearchParams({ type: p.type }, { replace: true })}
              className={tabClass}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <article className="bg-white rounded-2xl border border-gray-200 p-5 sm:p-8">
        {loading ? (
          <div className="space-y-3" aria-label="Loading">
            {[100, 92, 96, 70, 88, 60].map((w, i) => (
              <div key={i} className="h-3.5 bg-gray-100 rounded animate-pulse" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : content ? (
          <>
            {updated && <p className="text-xs text-gray-500 mb-4">Last updated {updated}</p>}
            <div className="text-[15px] leading-7 text-gray-700 whitespace-pre-wrap break-words">{content}</div>
          </>
        ) : (
          <p className="text-sm text-gray-500">This policy hasn&apos;t been published yet.</p>
        )}
      </article>
    </div>
  );
};

export default PoliciesView;
