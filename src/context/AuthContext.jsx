import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, formatFirebaseError } from '../lib/firebase';
import {
  createPendingUserProfile,
  fetchUserProfile,
  markUserEmailVerified,
  startFirestoreSync,
  stopFirestoreSync,
} from '../lib/firestoreSync';
import { useStore } from '../lib/store';
import { recordLogin, recordLogout } from '../lib/services';

const AuthContext = createContext(null);

function evaluateAccountAccess(profile) {
  if (!profile) {
    return {
      allowed: false,
      code: 'profile-missing',
      message:
        'Your account profile was not found in Firestore. Please contact your team administrator to set up your profile.',
    };
  }
  if (profile.approvalStatus === 'pending_verification') {
    return {
      allowed: false,
      code: 'email-not-verified',
      message:
        'Please verify your email address first using the link we sent to your inbox. After email verification, your account will be sent for administrator approval.',
    };
  }
  if (profile.approvalStatus === 'pending') {
    return {
      allowed: false,
      code: 'pending-approval',
      message:
        'Your email is verified and your account is awaiting administrator approval. Once an admin approves and activates your account, you will be able to sign in.',
    };
  }
  if (profile.approvalStatus === 'rejected') {
    const reason = profile.rejectionReason ? ` Reason: ${profile.rejectionReason}` : '';
    return {
      allowed: false,
      code: 'rejected',
      message: `Your registration request was declined by the administrator.${reason} Contact your team admin if you believe this is a mistake.`,
    };
  }
  if (!profile.active) {
    return {
      allowed: false,
      code: 'deactivated',
      message: 'This account has been deactivated. Contact your team administrator to restore access.',
    };
  }
  return { allowed: true };
}

function makeAuthError(message, code, extra = {}) {
  const err = new Error(message);
  if (code) err.authCode = code;
  Object.assign(err, extra);
  return err;
}

export function AuthProvider({ children }) {
  const store = useStore();
  const [authUser, setAuthUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // Prevent onAuthStateChanged from interfering mid-signup / verification / login checks.
  const suppressAuthObserverRef = useRef(false);
  const activeUserRef = useRef(null);

  useEffect(() => {
    activeUserRef.current = authUser;
  }, [authUser]);

  // Listen for Firebase Auth session restoration / changes.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (suppressAuthObserverRef.current) return;

      if (!fbUser) {
        stopFirestoreSync();
        setAuthUser(null);
        setLoading(false);
        return;
      }

      try {
        await reload(fbUser).catch(() => {});
        const profile = await fetchUserProfile(fbUser.uid);

        // If a returning user just verified their email via link, promote them to admin approval queue.
        if (profile?.approvalStatus === 'pending_verification' && fbUser.emailVerified) {
          await fbUser.getIdToken(true);
          await markUserEmailVerified(fbUser.uid);
          stopFirestoreSync();
          setAuthUser(null);
          await signOut(auth);
          setLoading(false);
          return;
        }

        const access = evaluateAccountAccess(profile);
        if (!access.allowed) {
          stopFirestoreSync();
          setAuthUser(null);
          await signOut(auth);
          setLoading(false);
          return;
        }
        setAuthUser(profile);
        startFirestoreSync(profile, () => setLoading(false));
      } catch (err) {
        console.warn('[RoboVault Auth] Failed to restore profile:', err);
        stopFirestoreSync();
        setAuthUser(null);
        setLoading(false);
      }
    });

    return () => {
      unsub();
      stopFirestoreSync();
    };
  }, []);

  // Keep current user synced with live Firestore profile updates.
  const liveProfile = useMemo(() => {
    if (!authUser) return null;
    return store.users.find((u) => u.id === authUser.id) || authUser;
  }, [store.users, authUser]);

  // If an admin deactivates or revokes a signed-in participant in real time, sign them out.
  useEffect(() => {
    if (!authUser || !liveProfile) return;
    if (store.version !== 'firestore') return;
    const access = evaluateAccountAccess(liveProfile);
    if (!access.allowed) {
      stopFirestoreSync();
      setAuthUser(null);
      signOut(auth).catch(() => {});
    }
  }, [authUser, liveProfile, store.version]);

  // When the main admin gives or removes delegated admin access, restart the
  // live sync so the participant sees the new sections (and loses removed ones)
  // without signing out.
  const permissionsKey = liveProfile ? JSON.stringify(liveProfile.permissions || {}) : '';
  const lastPermissionsKeyRef = useRef(null);
  useEffect(() => {
    if (!authUser || !liveProfile || store.version !== 'firestore') return;
    if (lastPermissionsKeyRef.current === null || lastPermissionsKeyRef.current === permissionsKey) {
      lastPermissionsKeyRef.current = permissionsKey;
      return;
    }
    lastPermissionsKeyRef.current = permissionsKey;
    startFirestoreSync(liveProfile);
  }, [authUser, liveProfile, permissionsKey, store.version]);

  const login = useCallback(async (email, password) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    suppressAuthObserverRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      await reload(cred.user).catch(() => {});
      const profile = await fetchUserProfile(cred.user.uid);

      // Handle participant awaiting email verification
      if (profile?.approvalStatus === 'pending_verification') {
        if (cred.user.emailVerified) {
          // User clicked the link in their email and returned directly to Sign in.
          await cred.user.getIdToken(true);
          await markUserEmailVerified(cred.user.uid);
          await signOut(auth);
          throw makeAuthError(
            'Your email is verified! Your account is now waiting for administrator approval. Once approved, you can sign in.',
            'pending-approval',
          );
        }
        // Keep fbUser temporarily signed in ONLY for resending / checking verification.
        // authUser stays null so protected routes remain blocked.
        throw makeAuthError(
          'Please verify your email address first using the link sent to your inbox.',
          'email-not-verified',
          { email: cleanEmail },
        );
      }

      const access = evaluateAccountAccess(profile);
      if (!access.allowed) {
        await signOut(auth);
        throw makeAuthError(access.message, access.code);
      }

      setAuthUser(profile);
      await new Promise((resolve) => {
        startFirestoreSync(profile, resolve);
      });
      recordLogin(profile);
      return profile;
    } catch (err) {
      if (err?.authCode) throw err;
      throw makeAuthError(formatFirebaseError(err), err?.code);
    } finally {
      suppressAuthObserverRef.current = false;
    }
  }, []);

  const registerParticipant = useCallback(async (input) => {
    const name = String(input.name || '').trim();
    const cleanEmail = String(input.email || '').trim().toLowerCase();
    const password = String(input.password || '');

    suppressAuthObserverRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      if (name) {
        await updateProfile(cred.user, { displayName: name }).catch(() => {});
      }

      // 1. Create Firestore profile marked as awaiting email verification.
      const profile = await createPendingUserProfile(cred.user.uid, {
        ...input,
        name,
        email: cleanEmail,
      });

      // 2. Send Firebase email verification link.
      let verificationSent = true;
      try {
        await sendEmailVerification(cred.user);
      } catch (verifyErr) {
        verificationSent = false;
        console.warn('[RoboVault Auth] Could not send verification email:', verifyErr);
      }

      // Keep authUser null (blocked from app routes) while keeping auth.currentUser
      // only so the UI can check/resend verification before signing out.
      stopFirestoreSync();
      setAuthUser(null);

      return { profile, email: cleanEmail, verificationSent };
    } catch (err) {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      throw makeAuthError(formatFirebaseError(err), err?.code);
    } finally {
      suppressAuthObserverRef.current = false;
    }
  }, []);

  const checkEmailVerification = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      throw makeAuthError(
        'Your verification session expired. Please sign in with your email and password to continue.',
        'session-expired',
      );
    }
    suppressAuthObserverRef.current = true;
    try {
      await reload(fbUser);
      if (!fbUser.emailVerified) {
        return { verified: false, email: fbUser.email };
      }
      // Refresh ID token so Firestore rules see request.auth.token.email_verified == true.
      await fbUser.getIdToken(true);
      await markUserEmailVerified(fbUser.uid);
      const email = fbUser.email;
      // Sign out cleanly — user now needs administrator approval before signing in.
      await signOut(auth);
      stopFirestoreSync();
      setAuthUser(null);
      return { verified: true, email };
    } catch (err) {
      throw makeAuthError(formatFirebaseError(err), err?.code);
    } finally {
      suppressAuthObserverRef.current = false;
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      throw makeAuthError(
        'Your verification session expired. Sign in again to request a new verification email.',
        'session-expired',
      );
    }
    suppressAuthObserverRef.current = true;
    try {
      await reload(fbUser);
      if (fbUser.emailVerified) {
        await fbUser.getIdToken(true);
        await markUserEmailVerified(fbUser.uid);
        const email = fbUser.email;
        await signOut(auth);
        stopFirestoreSync();
        setAuthUser(null);
        return { alreadyVerified: true, email };
      }
      await sendEmailVerification(fbUser);
      return { alreadyVerified: false, sent: true, email: fbUser.email };
    } catch (err) {
      throw makeAuthError(formatFirebaseError(err), err?.code);
    } finally {
      suppressAuthObserverRef.current = false;
    }
  }, []);

  const cancelPendingVerification = useCallback(async () => {
    if (auth.currentUser && !activeUserRef.current) {
      suppressAuthObserverRef.current = true;
      try {
        await signOut(auth);
      } catch {
        /* ignore */
      } finally {
        suppressAuthObserverRef.current = false;
      }
    }
  }, []);

  const resetPassword = useCallback(async (email) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) throw makeAuthError('Enter your email address.', 'auth/missing-email');
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err) {
      throw makeAuthError(formatFirebaseError(err), err?.code);
    }
  }, []);

  const logout = useCallback(async () => {
    const current = activeUserRef.current;
    if (current) {
      recordLogout(current);
    }
    stopFirestoreSync();
    setAuthUser(null);
    await signOut(auth).catch(() => {});
  }, []);

  const user = liveProfile;

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      registerParticipant,
      checkEmailVerification,
      resendVerificationEmail,
      cancelPendingVerification,
      resetPassword,
      logout,
      isAdmin: user?.role === 'admin',
      isParticipant: user?.role === 'participant',
    }),
    [
      user,
      loading,
      login,
      registerParticipant,
      checkEmailVerification,
      resendVerificationEmail,
      cancelPendingVerification,
      resetPassword,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function homeFor(user) {
  if (!user) return '/login';
  return user.role === 'admin' ? '/admin' : '/app';
}
