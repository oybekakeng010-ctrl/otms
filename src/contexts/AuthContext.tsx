import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';

interface AdminProfile {
  uid: string;
  email: string;
  name?: string;
  username?: string;
  authType?: 'password' | 'google';
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  adminProfile: AdminProfile | null;
  adminError: string | null;
  signInWithGoogle: () => Promise<void>;
  loginWithCredentials: (username: string, password: string) => Promise<void>;
  setupAdminCredentials: (username: string, password: string, confirmPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  getToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  // Keep custom Bearer token strictly in React memory (never localStorage/sessionStorage)
  const customTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (!fbUser) {
        if (!customTokenRef.current) {
          setIsAdmin(false);
          setAdminProfile(null);
        }
        setAuthReady(true);
        return;
      }

      setAdminError(null);
      try {
        const token = await fbUser.getIdToken();
        const res = await fetch('/api/admin/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          customTokenRef.current = null;
          setIsAdmin(true);
          setAdminProfile(data.admin);
        } else {
          const errData = await res.json().catch(() => ({}));
          if (!customTokenRef.current) {
            setIsAdmin(false);
            setAdminProfile(null);
          }
          setAdminError(errData.error || 'Sizda administrator ruxsati mavjud emas.');
        }
      } catch {
        if (!customTokenRef.current) {
          setIsAdmin(false);
          setAdminProfile(null);
        }
        setAdminError('Server bilan aloqa o‘rnatishda xatolik.');
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    setAdminError(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  };

  const loginWithCredentials = async (username: string, password: string) => {
    setAdminError(null);
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'Login yoki parol noto‘g‘ri.');
    }
    customTokenRef.current = data.token;
    setIsAdmin(true);
    setAdminProfile(data.admin);
  };

  const setupAdminCredentials = async (
    username: string,
    password: string,
    confirmPassword: string
  ) => {
    setAdminError(null);
    const res = await fetch('/api/admin/setup-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, confirmPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'Administrator login va parolini saqlashda xatolik.');
    }
    customTokenRef.current = data.token;
    setIsAdmin(true);
    setAdminProfile(data.admin);
  };

  const signOut = async () => {
    customTokenRef.current = null;
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
    setIsAdmin(false);
    setAdminProfile(null);
    setAdminError(null);
  };

  const getToken = async () => {
    if (customTokenRef.current) return customTokenRef.current;
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isAdmin,
        adminProfile,
        adminError,
        signInWithGoogle,
        loginWithCredentials,
        setupAdminCredentials,
        signOut,
        getToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth AuthProvider ichida ishlatilishi kerak');
  return ctx;
}
