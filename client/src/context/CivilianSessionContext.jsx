/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { signInWithCustomToken } from "firebase/auth";
import { auth } from "../firebase";
import { API_BASE_URL } from "../utils/constants";

const CivilianSessionContext = createContext(null);

async function requestWithRetry(url, options) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      if (response.status !== 429 && response.status < 500) return response;
      if (attempt === 2) return response;
    } catch (error) {
      if (attempt === 2) throw new Error(error.name === "AbortError" ?
        "The account service timed out. Please try again." :
        "The account service is temporarily unreachable. Check your connection.", { cause: error });
    } finally { window.clearTimeout(timeout); }
    await new Promise((resolve) => window.setTimeout(resolve, (attempt + 1) * 850));
  }
  throw new Error("The account service is unavailable. Please try again.");
}

export function CivilianSessionProvider({ children }) {
  const { isAuthenticated, isLoading, user, getAccessTokenSilently } = useAuth0();
  const [session, setSession] = useState({ ready: false, loading: true, error: null });

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated || !user?.sub) {
      return;
    }
    let cancelled = false;
    async function connect() {
      setSession({ ready: false, loading: true, error: null });
      try {
        const audience = import.meta.env.VITE_AUTH0_AUDIENCE;
        if (!audience) throw new Error("Auth0 API audience is missing in your site configuration.");
        const accessToken = await getAccessTokenSilently({
          authorizationParams: { audience },
        });
        if (cancelled) return;
        const response = await requestWithRetry(API_BASE_URL + "/auth/firebase-token", {
          method: "POST",
          headers: { Authorization: "Bearer " + accessToken },
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.firebaseToken) {
          throw new Error(result.error || "Could not verify your account.");
        }
        if (cancelled) return;
        await signInWithCustomToken(auth, result.firebaseToken);
        const firebaseToken = await auth.currentUser.getIdToken();
        if (cancelled) return;
        const profileResponse = await requestWithRetry(API_BASE_URL + "/profile", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + firebaseToken,
          },
          body: JSON.stringify({ name: user.name || "", email: user.email || "" }),
        });
        if (!profileResponse.ok) {
          const profileError = await profileResponse.json().catch(() => ({}));
          throw new Error(profileError.error || "Your profile could not be loaded. Try again.");
        }
        if (!cancelled) setSession({ ready: true, loading: false, error: null });
      } catch (error) {
        if (!cancelled) setSession({ ready: false, loading: false, error: error.message });
      }
    }
    connect();
    return () => { cancelled = true; };
  }, [isAuthenticated, isLoading, user?.sub, user?.name, user?.email, getAccessTokenSilently]);

  return (
    <CivilianSessionContext.Provider value={{
      ...(!isAuthenticated ? { ready: false, loading: isLoading, error: null } :
        !user?.sub ? { ready: false, loading: isLoading, error: "Your Auth0 profile has no user identifier." } : session),
      isAuthenticated, isLoading, user,
    }}>
      {children}
    </CivilianSessionContext.Provider>
  );
}

export function useCivilianSession() {
  const context = useContext(CivilianSessionContext);
  if (!context) throw new Error("CivilianSessionProvider is required.");
  return context;
}
