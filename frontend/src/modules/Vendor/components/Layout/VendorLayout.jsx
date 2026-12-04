import { Suspense, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useApplyPanelTheme } from '../../../../shared/theme/panelTheme';
import AbstractWaveBg from '../../../../shared/components/Auth/AbstractWaveBg';
import { RouteContentSkeleton, RoutePageFrame } from '../../../../shared/components/SmoothOutlet';
import VendorSidebar from './VendorSidebar';
import VendorHeader from './VendorHeader';
import VendorBottomNav from './VendorBottomNav';
import useAdminHeaderHeight from '../../../Admin/hooks/useAdminHeaderHeight';

const VendorLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const resolvedTheme = useApplyPanelTheme();
  const headerHeight = useAdminHeaderHeight();

  // Bottom nav height is 64px (h-16)
  const bottomNavHeight = 64;

  // Add small buffer to prevent content overlap (8px)
  const topPadding = headerHeight + 8;
  const bottomPadding = bottomNavHeight + 8;

  return (
    <div className="relative min-h-screen bg-transparent flex text-gray-900">
      <AbstractWaveBg
        variant={resolvedTheme === 'dark' ? 'primaryDark' : 'primary'}
        subtle
        className="lg:left-64"
      />

      {/* Sidebar */}
      <VendorSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content */}
      <div className="flex-1 flex flex-col lg:ml-64 min-w-0 max-w-full overflow-x-hidden">
        {/* Header */}
        <VendorHeader onMenuClick={() => setSidebarOpen(true)} />

        {/* Page Content - responsive top/bottom spacing for header and mobile bottom nav */}
        <main
          data-scroll-container
          className="relative flex-1 px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-[var(--panel-top)] pb-[calc(80px+env(safe-area-inset-bottom,0px))] lg:pb-8 overflow-y-auto overflow-x-hidden scrollbar-admin w-full min-w-0"
          style={{
            '--panel-top': `${Math.max(topPadding + 16, 80)}px`,
          }}
        >
          <div className="w-full max-w-[1440px] mx-auto overflow-x-hidden min-w-0">
            <Suspense fallback={<RouteContentSkeleton compact />}>
              <RoutePageFrame>
                <Outlet />
              </RoutePageFrame>
            </Suspense>
          </div>
        </main>
      </div>

      {/* Bottom Navigation - Mobile Only */}
      <VendorBottomNav />
    </div>
  );
};

export default VendorLayout;

