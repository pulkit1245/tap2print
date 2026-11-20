import { isApiError } from "@tap2print/shared";
import { ArrowRight, LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { AuthShell } from "@/components/AuthShell";
import { InlineNotice } from "@/components/StateViews";

export function LoginPage() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromState = location.state;
  const from =
    fromState && typeof fromState === "object" && "from" in fromState
      ? String((fromState as { from?: unknown }).from ?? "/app")
      : "/app";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login({ email, password });
      navigate(from, { replace: true });
    } catch (caught) {
      if (isApiError(caught) && caught.status === 401) {
        setError(t("auth.invalid"));
      } else {
        setError(t("errors.generic"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell title={t("auth.loginTitle")} subtitle={t("auth.customerHint")}>
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      <form className="form" onSubmit={(event) => void onSubmit(event)}>
        <div className="field">
          <label htmlFor="login-email">{t("common.email")}</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="login-password">{t("common.password")}</label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
          <LogIn size={17} aria-hidden="true" />
          {submitting ? t("common.loading") : t("auth.loginAction")}
        </button>
      </form>
      <div className="auth-links">
        <p className="muted">
          <Link to="/register">
            {t("auth.noAccount")}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </p>
        <p className="muted">
          <Link to="/">{t("common.back")}</Link>
        </p>
      </div>
    </AuthShell>
  );
}
