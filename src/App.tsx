/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect } from 'react';
import { Lock } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Link, RouterProvider, useRouter } from './lib/router';
import { PublicLayout } from './components/PublicLayout';
import { AppShell } from './components/AppShell';
import { SkeletonRows } from './components/UiPrimitives';
import { isSafeInternalRedirect } from './domain/access';

import { LandingPage } from './pages/LandingPage';
import { SimulationEducationPage } from './pages/SimulationEducationPage';
import {
  InviteAcceptPage,
  OptOutPage,
  PrivacyCharterPage,
  SignInPage,
  VerifyCertificatePage,
} from './pages/PublicExtraPages';
import { CeoStaffEmailsPage } from './pages/CeoStaffEmailsPage';

import { OnboardingPage } from './pages/OnboardingPage';
import { LearnerDashboardPage } from './pages/LearnerDashboardPage';
import { InboxSimulatorPage } from './pages/InboxSimulatorPage';
import {
  LessonDetailPage,
  LessonsLibraryPage,
  ProgrammesPage,
} from './pages/LearnerCurriculumPages';
import {
  AssessmentsPage,
  CertificatesPage,
  FeedbackHistoryPage,
  SettingsPrivacyPage,
} from './pages/LearnerAssessmentsCertsPages';

import {
  AdminMembersPage,
  AdminOverviewPage,
  OrgSetupPage,
} from './pages/AdminOverviewMembersPages';
import {
  AdminCampaignsPage,
  AdminTemplatesPage,
} from './pages/AdminCampaignsTemplatesPages';
import {
  AdminAiPage,
  AdminAnalyticsPage,
  AdminCurriculumPage,
} from './pages/AdminAnalyticsCurriculumPages';
import {
  AdminCompliancePage,
  AdminDeliveryQueuePage,
  PlatformAdminPage,
} from './pages/AdminComplianceDeliveryPages';

function AuthGate({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, loading } = useAuth();
  const { pathname, navigate } = useRouter();

  useEffect(() => {
    if (!loading && !firebaseUser) {
      const next = isSafeInternalRedirect(pathname)
        ? `?next=${encodeURIComponent(pathname)}`
        : '';
      navigate(`/auth/sign-in${next}`, true);
    }
  }, [loading, firebaseUser, pathname, navigate]);

  if (loading || (firebaseUser && !profile)) {
    return (
      <PublicLayout>
        <div className="max-w-3xl mx-auto px-4 py-16">
          <SkeletonRows count={5} />
        </div>
      </PublicLayout>
    );
  }

  if (!firebaseUser || !profile) {
    return null;
  }

  if (!profile.onboardingCompleted) {
    return <OnboardingPage />;
  }

  return <>{children}</>;
}

function AdminGate({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();

  return (
    <AuthGate>
      {profile?.isPlatformAdmin ? (
        children
      ) : (
        <AppShell breadcrumb="Restricted">
          <div className="max-w-md mx-auto py-16 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300">
              <Lock className="w-5 h-5" />
            </div>
            <h1
              className="text-2xl font-bold text-slate-900 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Admin access only
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              This page is private and locked strictly to the PhishShield site owner. Your learning
              account does not have admin permission.
            </p>
            <div className="pt-2">
              <Link
                to="/learn"
                className="ps-btn-primary inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950"
              >
                Go to my Learning Portal
              </Link>
            </div>
          </div>
        </AppShell>
      )}
    </AuthGate>
  );
}

function NotFoundPage() {
  return (
    <PublicLayout>
      <div className="max-w-lg mx-auto px-4 py-24 text-center space-y-4">
        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">404</p>
        <h1
          className="text-2xl font-bold text-slate-900 dark:text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Page not found
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          The page you requested does not exist or may have moved.
        </p>
        <div className="pt-2">
          <Link
            to="/"
            className="ps-btn-primary inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950"
          >
            Back to PhishShield home
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

function AppRoutes() {
  const { pathname } = useRouter();
  const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  // Public routes
  if (clean === '/') return <LandingPage />;
  if (clean === '/auth/sign-in' || clean === '/auth/register') return <SignInPage />;
  if (clean === '/privacy') return <PrivacyCharterPage />;
  if (clean === '/verify') return <VerifyCertificatePage />;
  if (clean.startsWith('/verify/')) {
    const code = decodeURIComponent(clean.slice('/verify/'.length));
    return <VerifyCertificatePage initialCode={code} />;
  }
  if (clean === '/sim/preview') {
    return <SimulationEducationPage mode="preview" tokenOrSlug="shared-q3-budget-folder" />;
  }
  if (clean.startsWith('/sim/preview/')) {
    const slug = decodeURIComponent(clean.slice('/sim/preview/'.length));
    return <SimulationEducationPage mode="preview" tokenOrSlug={slug} />;
  }
  if (clean.startsWith('/sim/')) {
    const token = decodeURIComponent(clean.slice('/sim/'.length));
    return <SimulationEducationPage mode="token" tokenOrSlug={token} />;
  }
  if (clean.startsWith('/invite/')) {
    const token = decodeURIComponent(clean.slice('/invite/'.length));
    return <InviteAcceptPage token={token} />;
  }
  if (clean.startsWith('/opt-out/')) {
    const token = decodeURIComponent(clean.slice('/opt-out/'.length));
    return <OptOutPage token={token} />;
  }

  // Protected Learner Portal routes
  if (clean === '/learn') {
    return (
      <AuthGate>
        <LearnerDashboardPage />
      </AuthGate>
    );
  }
  if (clean === '/learn/inbox') {
    return (
      <AuthGate>
        <InboxSimulatorPage />
      </AuthGate>
    );
  }
  if (clean === '/learn/programmes') {
    return (
      <AuthGate>
        <ProgrammesPage />
      </AuthGate>
    );
  }
  if (clean === '/learn/lessons') {
    return (
      <AuthGate>
        <LessonsLibraryPage />
      </AuthGate>
    );
  }
  if (clean.startsWith('/learn/lessons/')) {
    const id = Number(clean.slice('/learn/lessons/'.length));
    if (Number.isInteger(id) && id > 0) {
      return (
        <AuthGate>
          <LessonDetailPage lessonId={id} />
        </AuthGate>
      );
    }
  }
  if (clean === '/learn/assessments') {
    return (
      <AuthGate>
        <AssessmentsPage />
      </AuthGate>
    );
  }
  if (clean === '/learn/certificates') {
    return (
      <AuthGate>
        <CertificatesPage />
      </AuthGate>
    );
  }
  if (clean === '/learn/feedback') {
    return (
      <AuthGate>
        <FeedbackHistoryPage />
      </AuthGate>
    );
  }
  if (clean === '/learn/settings') {
    return (
      <AuthGate>
        <SettingsPrivacyPage />
      </AuthGate>
    );
  }

  // CEO Staff Emails directory (payment-first Subscribe -> Code or $10/mo; Owner unlocked)
  if (clean === '/ceo' || clean === '/ceo/staff') {
    return (
      <AuthGate>
        <CeoStaffEmailsPage />
      </AuthGate>
    );
  }

  // Owner-Only Admin routes (strictly locked to sole platform admin)
  if (clean === '/admin/setup') {
    return (
      <AdminGate>
        <OrgSetupPage />
      </AdminGate>
    );
  }
  if (clean === '/admin') {
    return (
      <AdminGate>
        <AdminOverviewPage />
      </AdminGate>
    );
  }
  if (clean === '/admin/members') {
    return (
      <AdminGate>
        <AdminMembersPage />
      </AdminGate>
    );
  }
  if (clean === '/admin/campaigns') {
    return (
      <AdminGate>
        <AdminCampaignsPage />
      </AdminGate>
    );
  }
  if (clean === '/admin/templates') {
    return (
      <AdminGate>
        <AdminTemplatesPage />
      </AdminGate>
    );
  }
  if (clean === '/admin/curriculum') {
    return (
      <AdminGate>
        <AdminCurriculumPage />
      </AdminGate>
    );
  }
  if (clean === '/admin/analytics') {
    return (
      <AdminGate>
        <AdminAnalyticsPage />
      </AdminGate>
    );
  }
  if (clean === '/admin/ai') {
    return (
      <AdminGate>
        <AdminAiPage />
      </AdminGate>
    );
  }
  if (clean === '/admin/delivery') {
    return (
      <AdminGate>
        <AdminDeliveryQueuePage />
      </AdminGate>
    );
  }
  if (clean === '/admin/compliance') {
    return (
      <AdminGate>
        <AdminCompliancePage />
      </AdminGate>
    );
  }
  if (clean === '/platform') {
    return (
      <AdminGate>
        <PlatformAdminPage />
      </AdminGate>
    );
  }

  return <NotFoundPage />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RouterProvider>
          <AppRoutes />
        </RouterProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
