import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiShield, FiShoppingBag, FiTruck } from 'react-icons/fi';
import { appLogo } from '../../data/logos';
import AbstractWaveBg from './Auth/AbstractWaveBg';
import PoliciesView, { POLICY_TYPES } from './PoliciesView';
import { isScopeAuthorized } from '../utils/panelAuth';

const PANEL_META = {
  admin: {
    badgeLabel: 'Admin',
    badgeIcon: FiShield,
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    backPillClass: 'border-primary-100/80 hover:text-primary-700',
    cardClass: 'border-primary-100/90 shadow-[0_14px_40px_-16px_rgba(28,41,98,0.14)]',
    waveVariant: 'primary',
    loginPath: '/admin/login',
    dashboardPath: '/admin/dashboard',
    subtitle: 'Store policies for marketplace administrators, sellers, riders and customers',
    footerLabel: 'BigMol Admin Portal',
  },
  vendor: {
    badgeLabel: 'Seller',
    badgeIcon: FiShoppingBag,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    backPillClass: 'border-emerald-100/90 hover:text-emerald-700',
    cardClass: 'border-emerald-100/90 shadow-[0_14px_40px_-16px_rgba(16,87,62,0.16)]',
    waveVariant: 'vendor',
    loginPath: '/vendor/login',
    dashboardPath: '/vendor/dashboard',
    subtitle: 'Store rules for sellers, customers and delivery partners',
    footerLabel: 'BigMol Seller Portal',
  },
  delivery: {
    badgeLabel: 'Delivery Fleet',
    badgeIcon: FiTruck,
    badgeClass: 'bg-primary-50 text-primary-700 border-primary-200/80',
    backPillClass: 'border-primary-100/80 hover:text-primary-700',
    cardClass: 'border-primary-100/90 shadow-[0_14px_40px_-16px_rgba(28,41,98,0.14)]',
    waveVariant: 'primary',
    loginPath: '/delivery/login',
    dashboardPath: '/delivery/dashboard',
    subtitle: 'Rules for delivery partners, sellers and customers',
    footerLabel: 'BigMol Delivery Partner App',
  },
};

const POLICY_HEADINGS = {
  'privacy-policy': 'Privacy Policy',
  'terms-conditions': 'Terms & Conditions',
  'refund-policy': 'Returns & Refunds Policy',
};

/**
 * Public read-only policy wrapper for Admin, Vendor, and Delivery panels.
 * Accessible without authentication while matching each panel's branding.
 */
const PublicPanelPolicyPage = ({ panel = 'vendor', type = null }) => {
  const meta = PANEL_META[panel] || PANEL_META.vendor;
  const BadgeIcon = meta.badgeIcon;
  const isLoggedIn = isScopeAuthorized(panel);
  const backTo = isLoggedIn ? meta.dashboardPath : meta.loginPath;
  const backLabel = isLoggedIn ? 'Back to Dashboard' : 'Back to Sign In';

  const activeType = POLICY_TYPES.some((p) => p.type === type) ? type : null;
  const heading = activeType ? POLICY_HEADINGS[activeType] : 'Store Policies';

  useEffect(() => {
    document.title = `${heading} · BigMol`;
  }, [heading]);

  return (
    <div
      className="relative overflow-hidden min-h-[100dvh] bg-[#FAFAF8] flex flex-col justify-between px-4 py-5 sm:py-9 font-sans text-slate-800"
      style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
    >
      <AbstractWaveBg variant={meta.waveVariant} />

      <div className="relative z-10 max-w-4xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
        <Link
          to={backTo}
          className={`inline-flex h-9 px-3.5 rounded-full items-center gap-1.5 text-xs font-semibold bg-white/90 backdrop-blur-sm border text-gray-700 hover:bg-white shadow-sm transition-colors ${meta.backPillClass}`}
        >
          <FiArrowLeft className="w-4 h-4" />
          <span>{backLabel}</span>
        </Link>

        <div className="flex items-center gap-2">
          <Link to="/home" className="inline-flex items-center gap-2">
            {appLogo?.src ? (
              <img src={appLogo.src} alt={appLogo.alt || 'BigMol'} className="h-7 w-auto object-contain" />
            ) : (
              <span className="text-lg font-bold tracking-tight text-gray-900">BigMol</span>
            )}
          </Link>
          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${meta.badgeClass}`}>
            <BadgeIcon className="w-3 h-3" />
            <span>{meta.badgeLabel}</span>
          </span>
        </div>
      </div>

      <main className="relative z-10 w-full max-w-4xl mx-auto my-5 sm:my-6">
        <div className={`bg-white/95 backdrop-blur-md rounded-3xl sm:rounded-2xl border p-5 sm:p-8 ${meta.cardClass}`}>
          <PoliciesView
            title={heading}
            subtitle={meta.subtitle}
            type={activeType}
            basePath={activeType ? `/${panel}` : null}
          />
        </div>
      </main>

      <div className="relative z-10 text-center">
        <div className="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-1.5 rounded-full bg-white/90 backdrop-blur-sm border border-gray-200/80 text-[11px] font-medium text-gray-600 shadow-sm">
          <span>{meta.footerLabel}</span>
          <span className="text-gray-300" aria-hidden="true">·</span>
          <Link to="/home" className="hover:text-gray-900 transition-colors">
            Visit Storefront
          </Link>
        </div>
      </div>
    </div>
  );
};

export default PublicPanelPolicyPage;
