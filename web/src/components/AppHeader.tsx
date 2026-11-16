import { APP_NAME } from "@/config";
import { useAuth } from "@/auth/AuthProvider";
import { BrandMark } from "@/components/BrandMark";
import { currentLanguage, setLanguage } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { motion } from "framer-motion";
import { Globe, LogIn, LogOut, Moon, Sun } from "lucide-react";
import { usePrefersReducedMotion } from "@/lib/motion";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

export function AppHeader() {
  const { t } = useTranslation();
  const { mode, toggle } = useTheme();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const language = currentLanguage();
  const shouldReduceMotion = usePrefersReducedMotion();

  async function signOut() {
    await logout();
    navigate("/login", { replace: true });
  }

  const initials = user?.displayName
    ? user.displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("")
    : "";

  const themeLabel = mode === "dark" ? t("common.light") : t("common.dark");

  const content = (
    <div className="app-header__inner">
      <Link to="/" className="brand" aria-label={`${APP_NAME} home`}>
        <BrandMark size="sm" />
        <span className="brand__text">{APP_NAME}</span>
      </Link>

      <div className="app-header__actions">
        <span className="select-wrap">
          <Globe className="select-wrap__icon" size={14} aria-hidden="true" />
          <label className="visually-hidden" htmlFor="language-select">
            {t("common.language")}
          </label>
          <select
            id="language-select"
            className="select select--compact"
            value={language}
            onChange={(event) => setLanguage(event.target.value === "hi" ? "hi" : "en")}
          >
            <option value="en">EN</option>
            <option value="hi">हिन्दी</option>
          </select>
        </span>

        {shouldReduceMotion ? (
          <button
            type="button"
            className="icon-btn icon-btn--glass"
            onClick={toggle}
            aria-label={themeLabel}
            title={themeLabel}
          >
            {mode === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </button>
        ) : (
          <motion.button
            type="button"
            className="icon-btn icon-btn--glass"
            onClick={toggle}
            aria-label={themeLabel}
            title={themeLabel}
            whileTap={{ scale: 0.9, rotate: -12 }}
            transition={{ type: "spring", stiffness: 420, damping: 20 }}
          >
            {mode === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </motion.button>
        )}

        {user ? (
          <>
            <span className="app-header__user" title={user.email}>
              <span className="app-header__avatar" aria-hidden="true">
                {initials || "T"}
              </span>
              <span className="app-header__user-name">{user.displayName}</span>
            </span>
            <button
              type="button"
              className="btn btn--ghost btn--small app-header__action"
              onClick={() => void signOut()}
              aria-label={t("common.logout")}
              title={t("common.logout")}
            >
              <LogOut size={15} aria-hidden="true" />
              <span className="app-header__action-label">{t("common.logout")}</span>
            </button>
          </>
        ) : (
          <Link
            className="btn btn--primary btn--small app-header__action"
            to="/login"
            aria-label={t("landing.shopLogin")}
            title={t("landing.shopLogin")}
          >
            <LogIn size={15} aria-hidden="true" />
            <span className="app-header__action-label">{t("landing.shopLogin")}</span>
          </Link>
        )}
      </div>
    </div>
  );

  if (shouldReduceMotion) {
    return <header className="app-header">{content}</header>;
  }

  return (
    <motion.header
      className="app-header"
      initial={{ y: -22, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
    >
      {content}
    </motion.header>
  );
}
