import { useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { ShieldAlert } from "lucide-react";
import { rememberDestination, interruptedLoginDestination } from "../utils/authNavigation";

export default function AuthStatusNotice() {
  const { error, isAuthenticated, loginWithRedirect } = useAuth0();
  const [retryError, setRetryError] = useState("");
  const interrupted = !isAuthenticated && interruptedLoginDestination();
  if (((!error && !interrupted) || isAuthenticated) && !retryError) return null;

  const detail = retryError || error?.message ||
    "You returned before sign-in finished. No report or SOS was sent.";
  return (
    <div className="auth-notice content-width" role="alert">
      <ShieldAlert size={24} aria-hidden="true" />
      <div>
        <strong>Sign-in could not be completed</strong>
        <p>{detail}</p>
        {error && <p>If this keeps happening, check your Auth0 configuration or try a fresh browser session.</p>}
      </div>
      <button className="button button-primary" onClick={async () => {
        setRetryError("");
        try {
          const returnTo = rememberDestination(interrupted || "/report");
          await loginWithRedirect({ appState: { returnTo } });
        } catch (loginError) {
          setRetryError(loginError.message || "Login could not start. Please retry.");
        }
      }}>Try again</button>
    </div>
  );
}
