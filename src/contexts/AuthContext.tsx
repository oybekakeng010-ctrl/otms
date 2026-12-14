import React, { createContext, useContext, useEffect, useState } from 'react';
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
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  adminProfile: AdminProfile | null;
  adminError: string | null;
  signInWithGoogle: () => Promise<void>;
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

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAdminError(null);
      if (!fbUser) {
        setIsAdmin(false);
        setAdminProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const token = await fbUser.getIdToken();
        const res = await fetch('/api/admin/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setIsAdmin(true);
          setAdminProfile(data.admin);
        } else {
          const errData = await res.json().catch(() => ({}));
          setIsAdmin(false);
          setAdminProfile(null);
          setAdminError(errData.error || 'Sizda administrator ruxsati mavjud emas.');
        }
      } catch {
        setIsAdmin(false);
        setAdminProfile(null);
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

  const signOut = async () => {
    await firebaseSignOut(auth);
    setIsAdmin(false);
    setAdminProfile(null);
    setAdminError(null);
  };

  const getToken = async () => {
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
