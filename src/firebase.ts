import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

export const ALLOWED_EMAIL = 'rubenmassuquetto1999@gmail.com';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

export function isAuthorizedGoogleUser(user: User | null): boolean {
  if (!user) return false;
  const isGoogleProvider = user.providerData.some(p => p.providerId === 'google.com');
  return isGoogleProvider && user.emailVerified === true && user.email === ALLOWED_EMAIL;
}

export async function signInWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}
