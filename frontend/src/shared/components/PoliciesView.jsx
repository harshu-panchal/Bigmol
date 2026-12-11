import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../utils/api";

export const POLICY_TYPES = [
  { type: "terms-conditions", label: "Terms & conditions" },
  { type: "privacy-policy", label: "Privacy policy" },
  { type: "refund-policy", label: "Returns & refunds" },
];

/**
 * Read-only view of the store policies written in Admin → Policies.
 * The open policy is kept in ?type= so links can point at one directly.
 */
const PoliciesView = ({ title = "Policies", subtitle = "Rules that apply to everyone using the store" }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("type");
  const active = POLICY_TYPES.some((p) => p.type === requested) ? requested : POLICY_TYPES[0].type;
  const [policy, setPolicy] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get(`/policies/${active}`)
      .then((res) => alive && setPolicy(res?.data || null))
      .catch(() => alive && setPolicy(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [active]);

  const content = String(policy?.content || "").trim();
  const updated = policy?.updatedAt
    ? new Date(policy.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">{title}</h1>
        {subtitle && <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p>}
      </div>

      <div className="flex gap-1 p-1 rounded-xl bg-gray-100 overflow-x-auto" role="tablist" aria-label="Policies">
        {POLICY_TYPES.map((p) => (
          <button
            key={p.type}
            type="button"
            role="tab"
            aria-selected={active === p.type}
            onClick={() => setSearchParams({ type: p.type }, { replace: true })}
            className={`flex-1 whitespace-nowrap px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${active === p.type ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
              }`}>
            {p.label}
          </button>
        ))}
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
