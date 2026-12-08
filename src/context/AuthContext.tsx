import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { useTheme } from './ThemeContext';

export interface UserProfile {
  id: number;
  authUid: string;
  email: string;
  displayName: string;
  accountType: 'individual' | 'organisation' | string;
  isPlatformAdmin: boolean;
  onboardingCompleted: boolean;
  themePref: 'light' | 'dark' | string;
  status: string;
}

export interface UserMembership {
  membershipId: number;
  organisationId: number;
  organisationName: string;
  organisationSlug: string;
  primaryDomain: string;
  role: 'owner' | 'admin' | 'trainer' | 'learner';
  department: string;
  status: string;
}

export interface NotificationPrefs {
  lessonReminders: boolean;
  refresherEmails: boolean;
  weeklyDigest: boolean;
  timezone: string;
}

export interface ConsentRecord {
  id: number;
  policyVersion: string;
  lawfulBasis: string;
  acknowledgedAt: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  memberships: UserMembership[];
  activeOrg: UserMembership | null;
  setActiveOrgId: (id: number) => void;
  preferences: NotificationPrefs | null;
  consents: ConsentRecord[];
  optedOutOfEmailSimulations: boolean;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  apiFetch: <T = unknown>(path: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setTheme } = useTheme();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<number | null>(null);
  const [preferences, setPreferences] = useState<NotificationPrefs | null>(null);
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [optedOut, setOptedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Store ID token strictly in memory — never in localStorage
  const tokenRef = useRef<string | null>(null);
  const userRef = useRef<User | null>(null);

  const getFreshToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const u = userRef.current;
    if (!u) return null;
    const t = await u.getIdToken(forceRefresh);
    tokenRef.current = t;
    return t;
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(path: string, init: RequestInit = {}): Promise<T> => {
      const token = await getFreshToken(false);
      const headers = new Headers(init.headers);
      if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      let res = await fetch(path, { ...init, headers });
      if (res.status === 401 && userRef.current) {
        const refreshed = await getFreshToken(true);
        if (refreshed) {
          headers.set('Authorization', `Bearer ${refreshed}`);
          res = await fetch(path, { ...init, headers });
        }
      }

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        let message = `Request failed (${res.status})`;
        if (contentType.includes('application/json')) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          if (errJson.error) message = errJson.error;
        }
        throw new Error(message);
      }

      if (contentType.includes('text/csv')) {
        return (await res.text()) as unknown as T;
      }
      return (await res.json()) as T;
    },
    [getFreshToken]
  );

  const refreshMe = useCallback(async () => {
    if (!userRef.current) {
      setProfile(null);
      setMemberships([]);
      setActiveOrgIdState(null);
      return;
    }
    try {
      const data = await apiFetch<{
        profile: UserProfile;
        memberships: UserMembership[];
        preferences: NotificationPrefs | null;
        consents: ConsentRecord[];
        optedOutOfEmailSimulations: boolean;
      }>('/api/v1/me');
      setProfile(data.profile);
      setMemberships(data.memberships);
      setPreferences(data.preferences);
      setConsents(data.consents);
      setOptedOut(data.optedOutOfEmailSimulations);
      setActiveOrgIdState((prev) => {
        if (prev && data.memberships.some((m) => m.organisationId === prev)) return prev;
        return data.memberships[0]?.organisationId ?? null;
      });
      if (data.profile.themePref === 'dark' || data.profile.themePref === 'light') {
        setTheme(data.profile.themePref);
      }
      setAuthError(null);
    } catch (error) {
      console.error('Failed to sync profile:', error);
      setAuthError(error instanceof Error ? error.message : 'Unable to load your profile.');
    }
  }, [apiFetch, setTheme]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      userRef.current = u;
      setFirebaseUser(u);
      if (u) {
        try {
          tokenRef.current = await u.getIdToken();
          await refreshMe();
        } catch (err) {
          console.error('Auth state init error:', err);
          setAuthError('Unable to verify sign-in session. Please try again.');
        }
      } else {
        tokenRef.current = null;
        setProfile(null);
        setMemberships([]);
        setActiveOrgIdState(null);
        setPreferences(null);
        setConsents([]);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshMe]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      userRef.current = cred.user;
      tokenRef.current = await cred.user.getIdToken();
      await refreshMe();
      return true;
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in popup was closed before finishing.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Browser blocked the sign-in popup. Please allow popups for this site and retry.');
      } else {
        setAuthError('Google sign-in could not be completed. Please try again.');
      }
      return false;
    }
  }, [refreshMe]);

  const logout = useCallback(async () => {
    tokenRef.current = null;
    userRef.current = null;
    await signOut(auth);
    setProfile(null);
    setMemberships([]);
    setActiveOrgIdState(null);
  }, []);

  const activeOrg = memberships.find((m) => m.organisationId === activeOrgId) ?? memberships[0] ?? null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        memberships,
        activeOrg,
        setActiveOrgId: setActiveOrgIdState,
        preferences,
        consents,
        optedOutOfEmailSimulations: optedOut,
        loading,
        authError,
        signInWithGoogle,
        logout,
        refreshMe,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
