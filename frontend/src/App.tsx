import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Login } from './pages/Login';
import { Recipes } from './pages/Recipes';
import { ShoppingList } from './pages/ShoppingList';
import { Plan } from './pages/Plan';
import { AddFood } from './pages/AddFood';
import AddRecipe from './pages/AddRecipe';
import ImportRecipe from './pages/ImportRecipe';
import { RecipeDetails } from './pages/RecipeDetails';
import { Onboarding } from './pages/Onboarding';
import { HealthConsent } from './pages/HealthConsent';
import { HealthConsentRedirect } from './components/HealthConsentRedirect';
import { Profile } from './pages/Profile';
import { ProductDetails } from './pages/ProductDetails';
import { Privacy } from './pages/Privacy';
import { AppDataProvider } from './lib/AppDataContext';
import { useEffect, useEffectEvent, useState } from 'react';
import { AuthenticateWithRedirectCallback, useAuth } from '@clerk/react';
import { api, ApiError, clearSession, type AuthUser } from './lib/apiClient';
import { BackendLoader } from './components/BackendLoader';
import { DeletedRecipeSnackbar } from './components/DeletedRecipeSnackbar';
import { ClerkRoot } from './lib/ClerkRoot';
import { t } from './i18n';
import { ScrollMemory } from './lib/scrollMemory';
import { forgetSubscription } from './lib/pushNotifications';
import { ImportNotificationRedirect } from './components/ImportNotificationRedirect';
import { clearShares } from './lib/sharedRecipe';
import { SharedRecipeRedirect } from './components/SharedRecipeRedirect';
import { rememberSignedIn, signedOutPath } from './lib/authMemory';
import { AppLoading } from './components/AppLoading';

function AppRoutes() {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  const [session, setSession] = useState<{ clerkUserId: string; user: AuthUser | null; failed?: boolean } | null>(null);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const readToken = useEffectEvent(() => getToken());
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) {
      clearSession();
      if (isLoaded && !isSignedIn) forgetSubscription().catch(() => undefined);
      return;
    }
    let active = true;
    api.auth.signIn(() => readToken()).then(
      user => {
        if (!active) return;
        setSignInError(null);
        rememberSignedIn();
        setSession({ clerkUserId: userId, user });
      },
      (error: unknown) => {
        if (!active) return;
        const rejected = error instanceof ApiError && error.status === 401;
        if (rejected) setSignInError(t('auth.accountRejected'));
        setSession({ clerkUserId: userId, user: null, failed: !rejected });
      },
    );
    return () => { active = false; };
  }, [isLoaded, isSignedIn, userId, attempt]);

  const endSession = useEffectEvent(() => {
    if (api.auth.getUser()) return;
    forgetSubscription().catch(() => undefined);
    if (userId) setSession({ clerkUserId: userId, user: null });
    signOut().catch(() => undefined);
  });

  useEffect(() => {
    const handleAuthChange = () => endSession();
    window.addEventListener('auth-change', handleAuthChange);
    return () => window.removeEventListener('auth-change', handleAuthChange);
  }, []);

  const handleLogout = () => {
    clearSession();
    forgetSubscription().catch(() => undefined);
    clearShares().catch(() => undefined);
    setSession(null);
    signOut().catch(() => undefined);
  };

  const sessionReady = isLoaded && (!isSignedIn || session?.clerkUserId === userId);
  const user = isSignedIn && session?.clerkUserId === userId ? session.user : null;

  if (!sessionReady) {
    return <AppLoading message={t('auth.loading')} />;
  }

  if (isSignedIn && session?.failed) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-4 p-6 text-center font-headline text-on-surface">
        <p>{t('auth.connectionFailed')}</p>
        <button
          type="button"
          onClick={() => { setSession(null); setAttempt(current => current + 1); }}
          className="bg-primary-gradient text-on-primary font-semibold py-3 px-6 rounded-xl"
        >
          {t('auth.retry')}
        </button>
      </div>
    );
  }

  const isLoggedIn = !!user;
  const signedOut = signedOutPath();

  return (
    <AppDataProvider user={user} onLogout={handleLogout}>
      <ScrollMemory />
      <BackendLoader />
      {isLoggedIn && <DeletedRecipeSnackbar />}
      {isLoggedIn && <ImportNotificationRedirect />}
      {isLoggedIn && <SharedRecipeRedirect />}
      {isLoggedIn && <HealthConsentRedirect />}
      <Routes>
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/login/*" element={!isLoggedIn ? <Login key="sign-in" error={signInError} /> : <Navigate to="/" />} />
        <Route path="/sign-up/*" element={!isLoggedIn ? <Login key="sign-up" mode="sign-up" error={signInError} /> : <Navigate to="/onboarding" />} />
        <Route
          path="/sso-callback"
          element={
            <>
              <AppLoading message={t('auth.ssoCallback')} />
              <AuthenticateWithRedirectCallback signInFallbackRedirectUrl="/" signUpFallbackRedirectUrl="/onboarding" />
            </>
          }
        />
        <Route path="/" element={isLoggedIn ? <Plan /> : <Navigate to={signedOut} />} />
        <Route path="/add-food" element={isLoggedIn ? <AddFood /> : <Navigate to={signedOut} />} />
        <Route path="/add-recipe" element={isLoggedIn ? <AddRecipe /> : <Navigate to={signedOut} />} />
        <Route path="/import-recipe" element={isLoggedIn ? <ImportRecipe /> : <Navigate to={signedOut} />} />
        <Route path="/edit-recipe/:id" element={isLoggedIn ? <AddRecipe /> : <Navigate to={signedOut} />} />
        <Route path="/recipe/:id" element={isLoggedIn ? <RecipeDetails /> : <Navigate to={signedOut} />} />
        <Route path="/product/:id" element={isLoggedIn ? <ProductDetails /> : <Navigate to={signedOut} />} />
        <Route path="/recipes" element={isLoggedIn ? <Recipes /> : <Navigate to={signedOut} />} />
        <Route path="/cart" element={isLoggedIn ? <ShoppingList /> : <Navigate to={signedOut} />} />
        <Route path="/onboarding" element={isLoggedIn ? <Onboarding /> : <Navigate to={signedOut} />} />
        <Route path="/health-consent" element={isLoggedIn ? <HealthConsent /> : <Navigate to={signedOut} />} />
        <Route path="/profile" element={isLoggedIn ? <Profile /> : <Navigate to={signedOut} />} />
      </Routes>
    </AppDataProvider>
  );
}

function App() {
  return (
    <Router>
      <ClerkRoot>
        <AppRoutes />
      </ClerkRoot>
    </Router>
  );
}

export default App;
