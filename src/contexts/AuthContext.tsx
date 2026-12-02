import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  deleteUser,
  updateProfile as updateFirebaseAuthProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  onSnapshot,
  collection,
  addDoc,
} from 'firebase/firestore';
import { auth, db, googleAuthProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { getLevelForXp } from '../lib/levels';
import { playLearningSound } from '../lib/sound';
import type { ThemeId, UserPrivateInfo, UserProfile } from '../types/belajarkuy';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'error';
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  loading: boolean;
  needsEmailVerification: boolean;
  theme: ThemeId;
  setTheme: (theme: ThemeId) => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (title: string, description?: string, tone?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  updateProfileData: (patch: Partial<UserProfile>, privatePatch?: Partial<UserPrivateInfo>) => Promise<void>;
  awardLearningActivity: (opts: {
    xpDelta: number;
    studyMinutesDelta?: number;
    documentsDelta?: number;
    quizzesDelta?: number;
    badgeId?: string;
    reason?: string;
  }) => Promise<void>;
  authorizedFetch: (url: string, init?: RequestInit) => Promise<Response>;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function generateStudentId(uid: string): string {
  const hash = uid.slice(0, 6).toUpperCase();
  const year = new Date().getFullYear().toString().slice(-2);
  return `BKUY-${year}-${hash}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setThemeState] = useState<ThemeId>('dark-blue');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (title: string, description?: string, tone: 'info' | 'success' | 'error' = 'info') => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  }, [theme]);

  const ensureUserRecords = useCallback(async (user: User) => {
    if (!user.emailVerified) return;
    const userPath = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    const privPath = `users/${user.uid}/private/info`;
    const privRef = doc(db, 'users', user.uid, 'private', 'info');
    const lbRef = doc(db, 'leaderboardEntries', user.uid);

    try {
      const snap = await getDoc(userRef);
      const displayName = user.displayName?.trim() || user.email?.split('@')[0] || 'Pelajar BelajarKuy';
      const baseUsername = displayName
        .toLowerCase()
        .replace(/[^a-z0-9_.-]/g, '')
        .slice(0, 20) || `pelajar${user.uid.slice(0, 5)}`;

      if (!snap.exists()) {
        const studentId = generateStudentId(user.uid);
        const newProfile: Record<string, unknown> = {
          uid: user.uid,
          displayName,
          username: baseUsername,
          studentId,
          educationLevel: 'SMA',
          gradeOrSemester: '',
          city: 'Jakarta Selatan',
          regency: 'Jakarta Selatan',
          province: 'DKI Jakarta',
          bio: 'Semangat bertumbuh setiap hari di BelajarKuy.',
          avatarUrl: user.photoURL || '',
          theme: 'dark-blue',
          role: 'user',
          xp: 50,
          level: 'Beginner',
          streakDays: 1,
          longestStreak: 1,
          lastActiveDate: new Date().toISOString().slice(0, 10),
          totalStudyMinutes: 0,
          totalDocuments: 0,
          totalQuizzes: 0,
          onboardingCompleted: false,
          soundEnabled: true,
          hidePublicIdentity: false,
          badges: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, newProfile);

        await setDoc(privRef, {
          uid: user.uid,
          email: user.email || '',
          birthDayMonth: '',
          institution: '',
          emailNotifications: true,
          marketingOptIn: false,
          studyReminderTime: '19:00',
          updatedAt: serverTimestamp(),
        });

        await setDoc(lbRef, {
          uid: user.uid,
          username: baseUsername,
          avatarUrl: user.photoURL || '',
          city: 'Jakarta Selatan',
          regency: 'Jakarta Selatan',
          province: 'DKI Jakarta',
          xp: 50,
          weeklyXp: 50,
          monthlyXp: 50,
          level: 'Beginner',
          badgesCount: 0,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });

        await addDoc(collection(db, 'users', user.uid, 'notifications'), {
          uid: user.uid,
          title: 'Selamat Datang di BelajarKuy!',
          body: 'Akunmu siap digunakan. Selesaikan diagnostik belajar singkat untuk mempersonalisasi Bu Elina & Kak Handi.',
          category: 'system',
          read: false,
          createdAt: serverTimestamp(),
        });
      } else {
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            uid: user.uid,
            email: user.email || '',
            emailNotifications: true,
            marketingOptIn: false,
            studyReminderTime: '19:00',
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${userPath} / ${privPath}`);
    }
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubPriv: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubPriv) {
        unsubPriv();
        unsubPriv = null;
      }

      setFirebaseUser(user);

      if (!user) {
        setProfile(null);
        setPrivateInfo(null);
        setLoading(false);
        return;
      }

      if (!user.emailVerified) {
        setProfile(null);
        setPrivateInfo(null);
        setLoading(false);
        return;
      }

      try {
        await ensureUserRecords(user);
      } catch {
        setLoading(false);
        return;
      }

      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data() as UserProfile;
            setProfile(data);
            if (data.theme) {
              setThemeState(data.theme);
            }
          }
          setLoading(false);
        },
        (error) => handleFirestoreError(error, OperationType.GET, `users/${user.uid}`)
      );

      unsubPriv = onSnapshot(
        doc(db, 'users', user.uid, 'private', 'info'),
        (snapshot) => {
          if (snapshot.exists()) {
            setPrivateInfo(snapshot.data() as UserPrivateInfo);
          }
        },
        (error) => handleFirestoreError(error, OperationType.GET, `users/${user.uid}/private/info`)
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubPriv) unsubPriv();
    };
  }, [ensureUserRecords]);

  const setTheme = useCallback(
    async (nextTheme: ThemeId) => {
      setThemeState(nextTheme);
      if (firebaseUser && firebaseUser.emailVerified) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), {
            theme: nextTheme,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
        }
      }
    },
    [firebaseUser]
  );

  const loginWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleAuthProvider);
      pushToast('Berhasil masuk!', 'Selamat datang kembali di BelajarKuy.', 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal masuk dengan Google.';
      pushToast('Gagal Masuk', msg, 'error');
      throw error;
    }
  }, [pushToast]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        await signInWithEmailAndPassword(auth, email, password);
        pushToast('Berhasil masuk!', 'Memuat ruang belajar Anda.', 'success');
      } catch (error) {
        const code = (error as { code?: string }).code;
        let message = error instanceof Error ? error.message : 'Gagal masuk.';
        if (code === 'auth/operation-not-allowed') {
          message = 'Provider Email/Password belum diaktifkan di Firebase Console → Authentication → Sign-in method. Gunakan Masuk dengan Google atau aktifkan di console.';
        } else if (code === 'auth/invalid-credential') {
          message = 'Email atau kata sandi tidak cocok.';
        }
        pushToast('Gagal Masuk', message, 'error');
        throw new Error(message);
      }
    },
    [pushToast]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateFirebaseAuthProfile(cred.user, { displayName: name });
        await sendEmailVerification(cred.user);
        pushToast('Akun dibuat!', 'Tautan verifikasi telah dikirim ke email Anda.', 'success');
      } catch (error) {
        const code = (error as { code?: string }).code;
        let message = error instanceof Error ? error.message : 'Gagal mendaftar.';
        if (code === 'auth/operation-not-allowed') {
          message = 'Provider Email/Password belum diaktifkan di Firebase Console → Authentication → Sign-in method. Anda dapat langsung menggunakan Daftar/Masuk dengan Google.';
        } else if (code === 'auth/email-already-in-use') {
          message = 'Email sudah terdaftar. Silakan masuk.';
        }
        pushToast('Pendaftaran Gagal', message, 'error');
        throw new Error(message);
      }
    },
    [pushToast]
  );

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
    pushToast('Email Verifikasi Terkirim', 'Periksa kotak masuk atau folder spam email Anda.', 'success');
  }, [pushToast]);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const verified = auth.currentUser.emailVerified;
    if (verified) {
      setFirebaseUser({ ...auth.currentUser });
      await ensureUserRecords(auth.currentUser);
      pushToast('Email Terverifikasi!', 'Akun Anda kini aktif sepenuhnya.', 'success');
    } else {
      pushToast('Belum Terverifikasi', 'Silakan klik tautan verifikasi di email Anda lalu coba lagi.', 'info');
    }
    return verified;
  }, [ensureUserRecords, pushToast]);

  const requestPasswordReset = useCallback(
    async (email: string) => {
      await sendPasswordResetEmail(auth, email);
      pushToast('Tautan Reset Terkirim', 'Cek email Anda untuk mengatur ulang kata sandi.', 'success');
    },
    [pushToast]
  );

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setPrivateInfo(null);
    pushToast('Berhasil Keluar', 'Sampai jumpa pada sesi belajar berikutnya.', 'info');
  }, [pushToast]);

  const deleteAccount = useCallback(async () => {
    if (!auth.currentUser) return;
    const uid = auth.currentUser.uid;
    try {
      await deleteDoc(doc(db, 'leaderboardEntries', uid));
      await deleteDoc(doc(db, 'users', uid, 'private', 'info'));
      await deleteDoc(doc(db, 'users', uid));
      await deleteUser(auth.currentUser);
      pushToast('Akun Dihapus', 'Seluruh data profil Anda telah dihapus.', 'info');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menghapus akun. Silakan login ulang lalu coba lagi.';
      pushToast('Gagal Menghapus Akun', msg, 'error');
      throw error;
    }
  }, [pushToast]);

  const updateProfileData = useCallback(
    async (patch: Partial<UserProfile>, privatePatch?: Partial<UserPrivateInfo>) => {
      if (!firebaseUser || !profile) return;
      const uid = firebaseUser.uid;

      try {
        const safePatch: Record<string, unknown> = { ...patch, updatedAt: serverTimestamp() };
        delete safePatch.uid;
        delete safePatch.role;
        delete safePatch.createdAt;

        await updateDoc(doc(db, 'users', uid), safePatch);

        if (privatePatch) {
          await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
            ...privatePatch,
            updatedAt: serverTimestamp(),
          });
        }

        const nextUsername = patch.username ?? profile.username;
        const nextCity = patch.city ?? profile.city ?? '';
        const nextRegency = patch.regency ?? profile.regency ?? nextCity;
        const nextProvince = patch.province ?? profile.province ?? '';
        const nextHide = patch.hidePublicIdentity ?? profile.hidePublicIdentity ?? false;

        await updateDoc(doc(db, 'leaderboardEntries', uid), {
          username: nextHide ? `Pelajar-${profile.studentId.slice(-4)}` : nextUsername,
          avatarUrl: patch.avatarUrl ?? profile.avatarUrl ?? '',
          city: nextCity,
          regency: nextRegency,
          province: nextProvince,
          isPublic: !nextHide,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [firebaseUser, profile]
  );

  const awardLearningActivity = useCallback(
    async (opts: {
      xpDelta: number;
      studyMinutesDelta?: number;
      documentsDelta?: number;
      quizzesDelta?: number;
      badgeId?: string;
      reason?: string;
    }) => {
      if (!firebaseUser || !profile) return;
      const uid = firebaseUser.uid;
      const today = new Date().toISOString().slice(0, 10);
      const prevXp = profile.xp || 0;
      const newXp = Math.max(0, prevXp + Math.round(opts.xpDelta));
      const oldLevel = getLevelForXp(prevXp).name;
      const newLevel = getLevelForXp(newXp).name;

      let nextStreak = profile.streakDays || 1;
      if (profile.lastActiveDate && profile.lastActiveDate !== today) {
        const prevDate = new Date(profile.lastActiveDate);
        const curDate = new Date(today);
        const diffDays = Math.round((curDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          nextStreak += 1;
        } else if (diffDays > 1) {
          nextStreak = 1; // Gentle reset without punishment
        }
      }

      const existingBadges = Array.isArray(profile.badges) ? profile.badges : [];
      const nextBadges = [...existingBadges];
      if (opts.badgeId && !nextBadges.includes(opts.badgeId)) {
        nextBadges.push(opts.badgeId);
      }
      if (nextStreak >= 3 && !nextBadges.includes('consistent_learner')) {
        nextBadges.push('consistent_learner');
      }
      if (newXp >= 1500 && !nextBadges.includes('monthly_achiever')) {
        nextBadges.push('monthly_achiever');
      }

      try {
        await updateDoc(doc(db, 'users', uid), {
          xp: newXp,
          level: newLevel,
          streakDays: nextStreak,
          longestStreak: Math.max(profile.longestStreak || 1, nextStreak),
          lastActiveDate: today,
          totalStudyMinutes: (profile.totalStudyMinutes || 0) + (opts.studyMinutesDelta || 0),
          totalDocuments: (profile.totalDocuments || 0) + (opts.documentsDelta || 0),
          totalQuizzes: (profile.totalQuizzes || 0) + (opts.quizzesDelta || 0),
          badges: nextBadges,
          updatedAt: serverTimestamp(),
        });

        await updateDoc(doc(db, 'leaderboardEntries', uid), {
          xp: newXp,
          weeklyXp: newXp,
          monthlyXp: newXp,
          level: newLevel,
          badgesCount: nextBadges.length,
          updatedAt: serverTimestamp(),
        });

        const soundOn = profile.soundEnabled !== false;
        if (newLevel !== oldLevel) {
          playLearningSound('level_up', soundOn);
          pushToast(`Naik Level: ${newLevel}!`, `Selamat, kamu mencapai ${newXp} XP.`, 'success');
        } else if (opts.badgeId && !existingBadges.includes(opts.badgeId)) {
          playLearningSound('achievement', soundOn);
          pushToast('Penghargaan Baru Terbuka!', `+${opts.xpDelta} XP · ${opts.reason || 'Aktivitas belajar'}`, 'success');
        } else if (opts.xpDelta > 0) {
          playLearningSound('xp', soundOn);
          if (opts.reason) {
            pushToast(`+${opts.xpDelta} XP`, opts.reason, 'success');
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [firebaseUser, profile, pushToast]
  );

  const authorizedFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Silakan masuk terlebih dahulu.');
    }
    const token = await currentUser.getIdToken();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    return fetch(url, { ...init, headers });
  }, []);

  const needsEmailVerification = Boolean(firebaseUser && !firebaseUser.emailVerified);
  const isAdmin = Boolean(
    firebaseUser?.email?.toLowerCase() === 'tbs.takut.bgt.loh@gmail.com' ||
      profile?.role === 'admin' ||
      profile?.role === 'super_admin'
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        privateInfo,
        loading,
        needsEmailVerification,
        theme,
        setTheme,
        toasts,
        pushToast,
        dismissToast,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        resendVerification,
        refreshVerificationStatus,
        requestPasswordReset,
        logout,
        deleteAccount,
        updateProfileData,
        awardLearningActivity,
        authorizedFetch,
        isAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
