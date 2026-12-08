import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  ClipboardCheck,
  Inbox,
  LayoutDashboard,
  LogOut,
  MailCheck,
  MailPlus,
  Menu,
  MessageSquare,
  Moon,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { Link, useRouter } from '../lib/router';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { BrandLogo } from './BrandLogo';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function AppShell({
  breadcrumb,
  action,
  children,
}: {
  breadcrumb: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { profile, memberships, activeOrg, setActiveOrgId, logout, apiFetch } = useAuth();
  const { pathname, navigate } = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isOwnerAdmin = Boolean(profile?.isPlatformAdmin);
  const canManageOrg = isOwnerAdmin && Boolean(activeOrg);

  const learnerNav: NavItem[] = [
    { label: 'Dashboard', to: '/learn', icon: LayoutDashboard },
    { label: 'Practice Inbox', to: '/learn/inbox', icon: Inbox },
    { label: 'Study Plans', to: '/learn/programmes', icon: ShieldCheck },
    { label: 'Short Lessons', to: '/learn/lessons', icon: BookOpen },
    { label: 'Quizzes', to: '/learn/assessments', icon: ClipboardCheck },
    { label: 'Certificates', to: '/learn/certificates', icon: Award },
    { label: 'My Feedback', to: '/learn/feedback', icon: MessageSquare },
    { label: 'Settings & Privacy', to: '/learn/settings', icon: Settings },
  ];

  const ownerNav: NavItem[] = isOwnerAdmin
    ? [
        { label: 'Owner Overview', to: '/platform', icon: ShieldCheck },
        { label: 'Staff Emails', to: '/ceo/staff', icon: MailPlus },
        ...(canManageOrg
          ? [
              { label: 'Team Overview', to: '/admin', icon: Building2 },
              { label: 'Campaigns', to: '/admin/campaigns', icon: Send },
              { label: 'Practice Emails', to: '/admin/templates', icon: MailCheck },
              { label: 'People & Invites', to: '/admin/members', icon: Users },
              { label: 'Lessons & Plans', to: '/admin/curriculum', icon: BookOpen },
              { label: 'Progress Reports', to: '/admin/analytics', icon: BarChart3 },
              { label: 'Smart Helper', to: '/admin/ai', icon: Sparkles },
              { label: 'Email Sending', to: '/admin/delivery', icon: Inbox },
              { label: 'Safety & Rules', to: '/admin/compliance', icon: ShieldCheck },
            ]
          : [{ label: 'Set Up Team Workspace', to: '/admin/setup', icon: Building2 }]),
      ]
    : [];

  const ceoNav: NavItem[] = isOwnerAdmin
    ? []
    : [{ label: 'CEO Staff Emails', to: '/ceo/staff', icon: MailPlus }];

  const handleToggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    toggleTheme();
    apiFetch('/api/v1/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ themePref: next }),
    }).catch(() => {});
  };

  const renderNavSection = (title: string, items: NavItem[]) => (
    <div className="mb-6">
      <p className="px-3 mb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
        {title}
      </p>
      <div className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active =
            item.to === '/learn' || item.to === '/admin'
              ? pathname === item.to
              : pathname === item.to || pathname.startsWith(`${item.to}/`);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setDrawerOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0F4C81]/10 text-[#0F4C81] dark:bg-sky-400/15 dark:text-sky-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 font-normal'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800">
      <div className="h-[72px] px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <Link
          to="/learn"
          aria-label="PhishShield dashboard"
          onClick={() => setDrawerOpen(false)}
          className="inline-flex items-center shrink-0"
        >
          <BrandLogo size="sm" align="center" />
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {memberships.length > 0 && (
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <label
            htmlFor="org-switcher"
            className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
          >
            Organisation workspace
          </label>
          <select
            id="org-switcher"
            value={activeOrg?.organisationId ?? ''}
            onChange={(e) => setActiveOrgId(Number(e.target.value))}
            className="w-full text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            {memberships.map((m) => (
              <option key={m.organisationId} value={m.organisationId}>
                {m.organisationName} ({m.role})
              </option>
            ))}
          </select>
        </div>
      )}

      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-4">
        {ownerNav.length > 0 && renderNavSection('Owner Admin (Only You)', ownerNav)}
        {renderNavSection('Learning Portal', learnerNav)}
        {ceoNav.length > 0 && renderNavSection('Company', ceoNav)}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-2">
        <div className="px-2 py-1">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {profile?.displayName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{profile?.email}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop persistent sidebar (256px) */}
      <aside className="no-print hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-20 h-14 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
              {breadcrumb}
            </p>
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
