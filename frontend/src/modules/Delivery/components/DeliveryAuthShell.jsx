import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FiArrowLeft, FiTruck } from 'react-icons/fi';
import { appLogo } from '../../../data/logos';
import AbstractWaveBg from '../../../shared/components/Auth/AbstractWaveBg';

/**
 * Shared mobile-first onboarding/auth shell for Delivery Partner unauthenticated routes.
 */
const isStorefrontTarget = (target) => target === '/' || target === '/home';

const DeliveryAuthShell = ({
  backTo = '/delivery/login',
  backLabel = 'Back to Sign In',
  badgeLabel = 'Delivery Fleet',
  title,
  subtitle,
  maxWidthClass = 'max-w-md',
  children,
}) => (
  <div
    className="relative overflow-hidden min-h-[100dvh] bg-[#FAFAF8] flex flex-col justify-between px-4 py-4 sm:py-9"
    style={{
      paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))',
    }}
  >
    <AbstractWaveBg />

    <div className={`relative z-10 ${maxWidthClass} w-full mx-auto ${isStorefrontTarget(backTo) ? 'hidden sm:flex' : 'flex'} items-center justify-between gap-3`}>
      <Link
        to={backTo}
        className={`${isStorefrontTarget(backTo) ? 'hidden sm:inline-flex' : 'inline-flex'} h-9 px-3 rounded-full items-center gap-1.5 text-xs font-semibold bg-white/90 backdrop-blur-sm border border-primary-100/80 text-gray-700 hover:bg-white hover:text-primary-700 shadow-sm transition-colors`}
      >
        <FiArrowLeft className="w-4 h-4" />
        <span>{backLabel}</span>
      </Link>
      <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 backdrop-blur-sm border border-primary-100/80 text-[11px] font-semibold text-primary-800 shadow-sm">
        <FiTruck className="w-3.5 h-3.5 text-primary-600" />
        <span>{badgeLabel}</span>
      </span>
    </div>

    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative z-10 w-full ${maxWidthClass} mx-auto my-auto py-5 sm:py-6`}
    >
      {(title || subtitle) && (
        <div className="text-center mb-5 sm:mb-6">
          <Link to="/" className="inline-flex items-center justify-center gap-2 mb-3">
            {appLogo?.src ? (
              <img src={appLogo.src} alt={appLogo.alt || 'BigMol'} className="h-8 w-auto object-contain" />
            ) : (
              <span className="text-2xl font-bold tracking-tight text-gray-900">BigMol</span>
            )}
          </Link>
          {title && <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">{title}</h1>}
          {subtitle && <p className="text-xs sm:text-sm text-gray-600 mt-1">{subtitle}</p>}
        </div>
      )}

      <div className="bg-white/95 backdrop-blur-md rounded-3xl sm:rounded-2xl border border-primary-100/90 shadow-[0_14px_40px_-16px_rgba(28,41,98,0.14)] p-5 sm:p-7">
        {children}
      </div>
    </motion.div>

    <div className="relative z-10 text-center">
      <div className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 px-4 py-1.5 rounded-full bg-white/90 backdrop-blur-sm border border-primary-100/80 text-[11px] font-medium text-gray-600 shadow-sm">
        <span>BigMol Delivery Partner App</span>
        <span className="text-gray-300" aria-hidden="true">·</span>
        <Link to="/delivery/terms-conditions" className="hover:text-primary-700 hover:underline">
          Terms &amp; Conditions
        </Link>
        <span className="text-gray-300" aria-hidden="true">·</span>
        <Link to="/delivery/privacy-policy" className="hover:text-primary-700 hover:underline">
          Privacy Policy
        </Link>
      </div>
    </div>
  </div>
);

export default DeliveryAuthShell;
