import { AlertTriangle, Inbox, RefreshCw, type LucideIcon } from "lucide-react";
import { CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "@tap2print/shared";

export function LoadingState({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div className="state state--loading" role="status" aria-live="polite">
      <span className="loader-orbit" aria-hidden="true">
        <span className="loader-orbit__ring" />
        <span className="loader-orbit__ring loader-orbit__ring--delayed" />
        <span className="loader-orbit__core" />
      </span>
      <p className="state__label">{label ?? t("common.loading")}</p>
      <span className="loader-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div className="state state--empty">
      <span className="state__icon" aria-hidden="true">
        <Inbox size={22} strokeWidth={1.9} />
      </span>
      <h3>{title}</h3>
      {body ? <p>{body}</p> : null}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="state state--error" role="alert">
      <span className="state__icon" aria-hidden="true">
        <AlertTriangle size={22} strokeWidth={1.9} />
      </span>
      <h3>{title ?? t("common.error")}</h3>
      <p>{errorMessage(error)}</p>
      {onRetry ? (
        <button type="button" className="btn btn--secondary" onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" />
          {t("common.retry")}
        </button>
      ) : null}
    </div>
  );
}

const NOTICE_ICONS: Record<"info" | "success" | "warning" | "error", LucideIcon> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle
};

export function InlineNotice({
  tone = "info",
  children,
  role
}: {
  tone?: "info" | "success" | "warning" | "error";
  children: ReactNode;
  role?: "status" | "alert";
}) {
  const Icon = NOTICE_ICONS[tone];
  return (
    <div className={`notice notice--${tone}`} role={role ?? (tone === "error" ? "alert" : "status")}>
      <span className="notice__icon" aria-hidden="true">
        <Icon size={17} />
      </span>
      <div className="notice__content">{children}</div>
    </div>
  );
}
