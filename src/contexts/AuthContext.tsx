import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  collection,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { NexoraLang } from '../lib/i18n';
import { sanitizeSlugUsername, UserPrivateInfo, UserPublicProfile } from '../types/nexora';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserPublicProfile | null;
  privateInfo: UserPrivateInfo | null;
  idToken: string | null;
  authReady: boolean;
  isAdmin: boolean;
  language: NexoraLang;
  setLanguage: (lang: NexoraLang) => Promise<void>;
  refreshToken: () => Promise<string | null>;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (email: string, password: string, displayName: string, phone: string) => Promise<void>;
  sendRecoveryEmail: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  reloadProfile: () => Promise<void>;
  sendNotification: (
    recipientId: string,
    type: 'follow' | 'like' | 'comment' | 'message' | 'order' | 'system',
    message: string
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [language, setLanguageState] = useState<NexoraLang>('pt');
  const pendingPhoneRef = useRef<string>('');

  const syncUserDocuments = useCallback(async (user: User) => {
    if (!user.emailVerified) {
      setProfile(null);
      setPrivateInfo(null);
      setIsAdmin(false);
      return;
    }

    const userRef = doc(db, 'users', user.uid);
    const privRef = doc(db, 'users', user.uid, 'private', 'info');
    const walletRef = doc(db, 'wallets', user.uid);

    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        const displayName = (user.displayName || user.email?.split('@')[0] || 'Nexora User').slice(0, 80);
        const username = sanitizeSlugUsername(user.email?.split('@')[0] || displayName, user.uid);
        const newPublic: UserPublicProfile = {
          uid: user.uid,
          username,
          displayName,
          avatarUrl: (user.photoURL || '').slice(0, 500),
          coverUrl: '',
          bio: '',
          accountType: 'personal',
          language: 'pt',
          isVerified: false,
          isSuspended: false,
        };
        await setDoc(userRef, {
          ...newPublic,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setProfile(newPublic);
      } else {
        const data = snap.data() as UserPublicProfile;
        setProfile(data);
        if (data.language) setLanguageState(data.language);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }

    try {
      const privSnap = await getDoc(privRef);
      const initialPhone = (user.phoneNumber || pendingPhoneRef.current || '').slice(0, 40);
      if (!privSnap.exists()) {
        const newPriv: UserPrivateInfo = {
          uid: user.uid,
          email: (user.email || '').slice(0, 200),
          phone: initialPhone,
          privacyProfile: 'public',
          privacyMessages: 'everyone',
          showOnlineStatus: true,
        };
        await setDoc(privRef, {
          ...newPriv,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pendingPhoneRef.current = '';
        setPrivateInfo(newPriv);
      } else {
        setPrivateInfo(privSnap.data() as UserPrivateInfo);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/private/info`);
    }

    try {
      const walletSnap = await getDoc(walletRef);
      if (!walletSnap.exists()) {
        await setDoc(walletRef, {
          ownerId: user.uid,
          currency: 'EUR',
          availableCents: 0,
          pendingCents: 0,
          payoutMethodLabel: '',
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `wallets/${user.uid}`);
    }

    let adminFlag = user.email === 'isaaceditsmusic@gmail.com' && user.emailVerified;
    if (!adminFlag) {
      try {
        const adminDoc = await getDoc(doc(db, 'admins', user.uid));
        adminFlag = adminDoc.exists();
      } catch {
        adminFlag = false;
      }
    }
    setIsAdmin(adminFlag);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const token = await user.getIdToken();
        setIdToken(token);
        await syncUserDocuments(user);
      } else {
        setIdToken(null);
        setProfile(null);
        setPrivateInfo(null);
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [syncUserDocuments]);

  const refreshToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    const token = await auth.currentUser.getIdToken(true);
    setIdToken(token);
    return token;
  }, []);

  const signInGoogle = async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    const token = await cred.user.getIdToken();
    setIdToken(token);
    await syncUserDocuments(cred.user);
  };

  const signInEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const token = await cred.user.getIdToken();
    setIdToken(token);
    await syncUserDocuments(cred.user);
  };

  const registerEmail = async (email: string, password: string, displayName: string, phone: string) => {
    pendingPhoneRef.current = phone.trim().slice(0, 40);
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 80) });
    await sendEmailVerification(cred.user);
    const token = await cred.user.getIdToken();
    setIdToken(token);
  };

  const sendRecoveryEmail = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  const setLanguage = async (lang: NexoraLang) => {
    setLanguageState(lang);
    if (firebaseUser && firebaseUser.emailVerified && profile) {
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          language: lang,
          updatedAt: serverTimestamp(),
        });
        setProfile({ ...profile, language: lang });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
  };

  const reloadProfile = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      await syncUserDocuments(auth.currentUser);
    }
  };

  const sendNotification = useCallback(
    async (
      recipientId: string,
      type: 'follow' | 'like' | 'comment' | 'message' | 'order' | 'system',
      message: string
    ) => {
      if (!firebaseUser || !profile || !recipientId || recipientId === firebaseUser.uid) return;
      try {
        await addDoc(collection(db, 'notifications'), {
          recipientId,
          actorId: firebaseUser.uid,
          actorName: profile.displayName.slice(0, 80),
          type,
          message: message.slice(0, 240),
          isRead: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking notification dispatch
      }
    },
    [firebaseUser, profile]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        privateInfo,
        idToken,
        authReady,
        isAdmin,
        language,
        setLanguage,
        refreshToken,
        signInGoogle,
        signInEmail,
        registerEmail,
        sendRecoveryEmail,
        resendVerification,
        logout,
        reloadProfile,
        sendNotification,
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
