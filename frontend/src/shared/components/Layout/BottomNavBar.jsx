import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';

/**
 * Material 3 navigation bar, shared by the customer app and the admin,
 * vendor and delivery panels on mobile.
 *
 * items: [{ path, icon, label, badge?, exact? }]
 * Height is 64px plus the device safe area; pages reserve >= 72px.
 */
const BottomNavBar = ({ items, className = '', onPrefetchItem }) => {
  const location = useLocation();

  const isActive = (item) => {
    if (item.exact) {
      if (item.path === '/' || item.path === '/home') return location.pathname === '/' || location.pathname === '/home';
      return location.pathname === item.path;
    }
    return location.pathname.startsWith(item.path);
  };

  const nav = (
    <nav
      aria-label="Primary"
      className={`fixed bottom-0 inset-x-0 z-[9999] bg-white border-t border-gray-200 ${className}`}
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <ul className="flex h-[62px] items-stretch px-1.5 max-w-full">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(item);
          return (
            <li key={item.label} className="flex-1 min-w-0">
              <Link
                to={item.path}
                aria-current={active ? 'page' : undefined}
                onTouchStart={() => onPrefetchItem?.(item.path)}
                onMouseEnter={() => onPrefetchItem?.(item.path)}
                className="relative flex h-full flex-col items-center justify-center gap-0.5 px-0.5 touch-manipulation active:scale-95 transition-transform duration-150"
              >
                {active && <span className="absolute top-0 w-7 h-[2.5px] rounded-full bg-primary-600" aria-hidden />}
                <span
                  className={`relative flex h-7 w-11 items-center justify-center rounded-full transition-colors duration-150 ${
                    active ? 'bg-primary-50 text-primary-700' : 'text-gray-600'
                  }`}
                >
                  <Icon className="text-[19px]" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                  {item.badge ? (
                    <span className="absolute -top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-discount-600 text-white text-[10px] leading-4 text-center font-semibold tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </span>
                <span
                  className={`text-[10.5px] leading-3.5 max-w-full truncate px-0.5 ${
                    active ? 'font-semibold text-primary-700' : 'font-medium text-gray-600'
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return createPortal(nav, document.body);
};

export default BottomNavBar;
