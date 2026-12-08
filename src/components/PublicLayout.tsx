import React, { useState } from 'react';
import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react';
import { Link, useRouter } from '../lib/router';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { BrandLogo } from './BrandLogo';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile } = useAuth();
  const { pathname, navigate } = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { label: 'Home', to: '/' },
    { label: 'How It Works', to: '/#how-it-works' },
    { label: 'Try Demo', to: '/sim/preview' },
    { label: 'Certificates', to: '/verify' },
    { label: 'Safety', to: '/privacy' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract: Stacked animated logo — 5 clean links — 1 primary CTA */}
      <header className="no-print sticky top-0 z-30 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[74px] flex items-center justify-between gap-8">
          <Link
            to="/"
            aria-label="PhishShield home"
            className="inline-flex items-center shrink-0 py-1 focus-visible:rounded-md"
          >
            <BrandLogo size="md" align="center" />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            {navItems.map((item) => {
              const active =
                item.to === '/'
                  ? pathname === '/'
                  : !item.to.includes('#') &&
                    (pathname === item.to || pathname.startsWith(`${item.to}/`));
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0F4C81] dark:hover:text-sky-400 ${
                    active
                      ? 'text-[#0F4C81] dark:text-sky-400 underline underline-offset-8 decoration-2 font-semibold'
                      : ''
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate(firebaseUser ? '/learn' : '/auth/sign-in')}
              className="ps-btn-primary group inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{firebaseUser ? 'Open Portal' : 'Sign In'}</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="md:hidden p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 flex flex-col gap-1"
          >
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 text-sm font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {item.label}
              </Link>
            ))}
            {profile?.isPlatformAdmin && (
              <Link
                to="/platform"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 text-sm font-semibold rounded-md text-[#0F4C81] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Owner Admin
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                toggleTheme();
                setMobileOpen(false);
              }}
              className="mt-1 px-3 py-2.5 text-sm font-medium rounded-md text-left text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              <span>{theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}</span>
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="no-print border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-slate-800 dark:text-slate-200">PhishShield</span>
            <span aria-hidden="true">·</span>
            <span>Simple phishing awareness & safe practice</span>
            <span aria-hidden="true">·</span>
            <span>Never asks for real passwords</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/sim/preview" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Try Demo
            </Link>
            <Link to="/verify" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Check Certificate
            </Link>
            <Link to="/privacy" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Safety & Privacy
            </Link>
            {profile?.isPlatformAdmin && (
              <Link
                to="/platform"
                className="font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
              >
                Owner Admin
              </Link>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="ps-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#0F4C81] dark:hover:border-sky-400 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
