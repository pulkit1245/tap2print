import { isApiError } from "@tap2print/shared";
import { ArrowRight, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { AuthShell } from "@/components/AuthShell";
import { InlineNotice } from "@/components/StateViews";

export function RegisterPage() {
  const { t } = useTranslation();
  const { register } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError(t("auth.passwordHint"));
      return;
    }
    setSubmitting(true);
    try {
      await register({ email, displayName, password, role: "SHOPKEEPER" });
      navigate("/app/setup", { replace: true });
    } catch (caught) {
      if (isApiError(caught) && caught.status === 409) {
        setError(caught.message);
      } else {
        setError(t("auth.registerFailed"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell title={t("auth.registerTitle")} subtitle={t("shop.setupSubtitle")}>
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      <form className="form" onSubmit={(event) => void onSubmit(event)}>
        <div className="field">
          <label htmlFor="register-name">{t("common.displayName")}</label>
          <input
            id="register-name"
            type="text"
            autoComplete="name"
            required
            maxLength={100}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="register-email">{t("common.email")}</label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="register-password">{t("common.password")}</label>
          <input
            id="register-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            aria-describedby="register-password-hint"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <small id="register-password-hint" className="muted">
            {t("auth.passwordHint")}
          </small>
        </div>
        <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
          <UserPlus size={17} aria-hidden="true" />
          {submitting ? t("common.loading") : t("auth.registerAction")}
        </button>
      </form>
      <div className="auth-links">
        <p className="muted">
          <Link to="/login">
            {t("auth.haveAccount")}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
