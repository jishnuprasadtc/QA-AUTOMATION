import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

interface FirebaseRuntimeConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

const configModules = import.meta.glob('../../firebase-applet-config.json', {
  eager: true,
}) as Record<string, { default?: FirebaseRuntimeConfig } | FirebaseRuntimeConfig>;

const rawLoaded = Object.values(configModules)[0];
const localConfig: FirebaseRuntimeConfig =
  ((rawLoaded && 'default' in rawLoaded ? rawLoaded.default : rawLoaded) ||
    {}) as FirebaseRuntimeConfig;

function cleanEnvValue(value: unknown): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || /^#+$/.test(trimmed) || trimmed.startsWith('YOUR_')) {
    return '';
  }
  return trimmed;
}

const envApiKey = cleanEnvValue(import.meta.env.VITE_FIREBASE_API_KEY);
const envAppId = cleanEnvValue(import.meta.env.VITE_FIREBASE_APP_ID);

const firebaseConfig: FirebaseRuntimeConfig = {
  apiKey: envApiKey || localConfig.apiKey || '',
  authDomain:
    cleanEnvValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN) ||
    localConfig.authDomain ||
    'gen-lang-client-0713542187.firebaseapp.com',
  projectId:
    cleanEnvValue(import.meta.env.VITE_FIREBASE_PROJECT_ID) ||
    localConfig.projectId ||
    'gen-lang-client-0713542187',
  storageBucket:
    cleanEnvValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET) ||
    localConfig.storageBucket ||
    'gen-lang-client-0713542187.firebasestorage.app',
  messagingSenderId:
    cleanEnvValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID) ||
    localConfig.messagingSenderId ||
    '98941214961',
  appId:
    envAppId ||
    localConfig.appId ||
    '1:98941214961:web:0edfd9a94cdb77dd590950',
  measurementId: localConfig.measurementId || '',
  firestoreDatabaseId:
    cleanEnvValue(import.meta.env.VITE_FIREBASE_DATABASE_ID) ||
    localConfig.firestoreDatabaseId ||
    'ai-studio-qaaimentor-2bb091bc-9c81-4058-8698-c18b66327c49',
};

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
];

export const PREFERRED_LOGIN_HINT = 'jishnu@linways.com';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

// Validate Firestore connectivity on startup
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeFirebaseAuthState(
  onChange: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    onChange(user);
  });
}

function createGoogleProvider(
  useLoginHint = false,
  includeWorkspaceScopes = false,
  forceConsent = false
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  if (includeWorkspaceScopes) {
    for (const scope of SCOPES) {
      provider.addScope(scope);
    }
  }
  const params: Record<string, string> = {};
  if (includeWorkspaceScopes) {
    params.include_granted_scopes = 'true';
    const currentEmail = auth.currentUser?.email;
    if (forceConsent) {
      params.prompt = 'consent';
    } else if (!currentEmail) {
      params.prompt = 'select_account';
    }
    if (useLoginHint) {
      params.login_hint = PREFERRED_LOGIN_HINT;
    } else if (currentEmail) {
      params.login_hint = currentEmail;
    }
  } else {
    params.prompt = 'select_account';
    if (useLoginHint) {
      params.login_hint = PREFERRED_LOGIN_HINT;
    }
  }
  provider.setCustomParameters(params);
  return provider;
}

// Track active popup flow so onAuthStateChanged does not reset mid-login
let isSigningIn = false;
// Strictly in-memory cache for the OAuth access token (never localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (
  useLoginHint = false,
  includeWorkspaceScopes = false,
  forceConsent = false
): Promise<{ user: User; accessToken: string | null }> => {
  try {
    isSigningIn = true;
    const provider = createGoogleProvider(useLoginHint, includeWorkspaceScopes, forceConsent);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (includeWorkspaceScopes) {
      cachedAccessToken = credential?.accessToken || null;
    }
    return { user: result.user, accessToken: credential?.accessToken || null };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
};

export const logout = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};
