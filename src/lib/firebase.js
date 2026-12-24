import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';

// RoboVault Firebase configuration
const firebaseConfig = {
  apiKey: 'AIzaSyBFkK3ZNnamtu_hkv3DdkqWJy5srvAi2x8',
  authDomain: 'robovault-3096a.firebaseapp.com',
  projectId: 'robovault-3096a',
  storageBucket: 'robovault-3096a.firebasestorage.app',
  messagingSenderId: '1038165615045',
  appId: '1:1038165615045:web:24bcd4dd25a9924cc46bac',
  measurementId: 'G-BF5P2XJM2J',
};

// Reuse existing app instance during Vite HMR reloads.
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Analytics only runs in supported browser environments.
export let analytics = null;
if (typeof window !== 'undefined') {
  isAnalyticsSupported()
    .then((supported) => {
      if (supported) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {
      /* Analytics is optional — ignore blocked/unsupported environments */
    });
}

/**
 * Translate Firebase Auth / Firestore error codes into clear user-facing copy.
 */
export function formatFirebaseError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/missing-email':
      return 'Enter your email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your team administrator.';
    case 'auth/user-not-found':
      return 'No account found with that email address.';
    case 'auth/wrong-password':
      return 'Incorrect password. Please try again.';
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'Email/Password sign-in is not enabled in Firebase Authentication yet. Enable it in Firebase Console → Authentication → Sign-in method.';
    case 'permission-denied':
      return 'Access denied by Firestore security rules. Contact your team administrator.';
    case 'unavailable':
      return 'Firestore is temporarily unreachable. Please check your connection and try again.';
    default:
      return err?.message || 'Something went wrong. Please try again.';
  }
}

export { firebaseConfig };

