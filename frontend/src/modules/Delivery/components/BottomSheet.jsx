import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { FiX } from 'react-icons/fi';

/**
 * Mobile-first bottom sheet (renders above BottomNavBar at z-[10000])
 * that transforms into a centered dialog on sm+ screens.
 */
const BottomSheet = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'sm:max-w-md',
}) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} bg-white rounded-t-3xl sm:rounded-2xl border-t sm:border border-gray-200 shadow-2xl overflow-hidden max-h-[88dvh] flex flex-col`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {/* Mobile drag handle */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden" aria-hidden>
          <span className="w-10 h-1 rounded-full bg-gray-300" />
        </div>

        {(title || subtitle) && (
          <div className="px-5 pt-2 sm:pt-4 pb-3 border-b border-gray-100 flex items-start justify-between gap-3">
            <div className="min-w-0">
              {title && <h3 className="text-base sm:text-lg font-bold text-gray-900 truncate">{title}</h3>}
              {subtitle && <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{subtitle}</p>}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-9 h-9 -mr-1.5 rounded-xl text-gray-500 hover:bg-gray-100 hover:text-gray-900 flex items-center justify-center flex-shrink-0"
              >
                <FiX className="text-lg" />
              </button>
            )}
          </div>
        )}

        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body
  );
};

export default BottomSheet;
