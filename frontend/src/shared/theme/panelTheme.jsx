import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { FiMoon, FiSun } from 'react-icons/fi';

/**
 * Light/dark preference for the admin and seller panels.
 * `system` follows the OS until the person picks one explicitly.
 */
export const usePanelThemeStore = create(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
    }),
    { name: 'panel-theme' },
  ),
);

const prefersDark = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;

/** Resolved scheme ('light' | 'dark'), tracking OS changes while on `system`. */
export const useResolvedPanelTheme = () => {
  const theme = usePanelThemeStore((s) => s.theme);
  const [systemDark, setSystemDark] = useState(prefersDark);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return undefined;
    const onChange = (e) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
};

/**
 * Call once in a panel layout. Puts `theme-dark` on <html> while the panel is
 * mounted so portals (modals, menus, bottom nav) are themed too, and removes
 * it on the way out so the storefront is never affected.
 */
export const useApplyPanelTheme = () => {
  const resolved = useResolvedPanelTheme();
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('theme-dark', resolved === 'dark');
    return () => root.classList.remove('theme-dark');
  }, [resolved]);
  return resolved;
};

export const ThemeToggle = ({ className = '' }) => {
  const resolved = useResolvedPanelTheme();
  const setTheme = usePanelThemeStore((s) => s.setTheme);
  const dark = resolved === 'dark';
  const Icon = dark ? FiSun : FiMoon;
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={dark ? 'Light theme' : 'Dark theme'}
      className={`w-10 h-10 inline-flex items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-colors ${className}`}
    >
      <Icon className="text-lg" strokeWidth={1.75} aria-hidden />
    </button>
  );
};
