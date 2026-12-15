import { useEffect } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { FiArrowLeft } from 'react-icons/fi';
import { appLogo } from '../../data/logos';
import AbstractWaveBg from '../../shared/components/Auth/AbstractWaveBg';
import { IconButton } from '../ui';

const AuthLayout = () => {
  const navigate = useNavigate();
  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[#FAFAF8]">
      <AbstractWaveBg />

      <div className="relative z-10 flex flex-col min-h-[100dvh]">
        <header className="min-h-[56px] pt-2.5 pb-1 px-4 md:h-16 md:py-0 md:px-8 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <IconButton icon={FiArrowLeft} label="Back" className="md:hidden bg-white/90 border border-primary-100/80" onClick={() => navigate(-1)} />
            <Link to="/home" aria-label="BigMol home" className="inline-flex items-center">
              {appLogo?.src ? <img src={appLogo.src} alt="BigMol" className="h-7 sm:h-8 w-auto" /> : <span className="text-lg font-semibold">BigMol</span>}
            </Link>
          </div>
          <Link
            to="/home"
            className="text-xs sm:text-sm font-medium text-gray-700 hover:text-primary-700 px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-sm border border-primary-100/80 shadow-sm transition-colors"
          >
            Continue browsing
          </Link>
        </header>
        <main id="main-content" className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pt-2 md:pt-4 pb-12 min-w-0">
          <div className="w-full max-w-[420px] min-w-0 bg-white/95 backdrop-blur-md border border-primary-100/90 rounded-3xl p-6 sm:p-8 shadow-[0_14px_40px_-16px_rgba(28,41,98,0.14)]">
            <Outlet />
          </div>
          <p className="mt-5 text-center text-xs text-gray-600 px-4 py-1.5 rounded-full bg-white/90 border border-primary-100/80">
            <Link to="/terms-conditions" className="hover:text-gray-800 hover:underline">
              Terms &amp; Conditions
            </Link>
            <span className="mx-2 text-gray-300" aria-hidden="true">·</span>
            <Link to="/privacy-policy" className="hover:text-gray-800 hover:underline">
              Privacy Policy
            </Link>
          </p>
        </main>
      </div>
    </div>
  );
};

export const AuthHeading = ({ title, body }) => {
  useEffect(() => {
    if (title) document.title = `${title} · BigMol`;
  }, [title]);

  return (
    <div className="mb-8">
      <h1 className="text-[26px] leading-8 font-semibold text-gray-900">{title}</h1>
      {body && <p className="mt-2 text-[15px] text-gray-600">{body}</p>}
    </div>
  );
};

export default AuthLayout;
