import { ShieldCheck, UploadCloud, ScanLine, QrCode, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BrandMark } from "@/components/BrandMark";
import { GlassCard } from "@/components/GlassCard";

const BENEFITS: ReadonlyArray<{ icon: LucideIcon; titleKey: string; bodyKey: string }> = [
  { icon: UploadCloud, titleKey: "upload.choosePdf", bodyKey: "qr.verifySubtitle" },
  { icon: ScanLine, titleKey: "track.title", bodyKey: "track.refreshHint" },
  { icon: QrCode, titleKey: "track.pickupTitle", bodyKey: "track.pickupSession" }
];

export function AuthShell({
  title,
  subtitle,
  children
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <main className="page auth-page">
      <div className="auth-shell">
        <aside className="auth-showcase" aria-label={t("common.appName")}>
          <div className="auth-showcase__brand">
            <BrandMark size="md" />
            <span>{t("common.appName")}</span>
          </div>
          <div className="auth-showcase__copy">
            <p className="eyebrow">{t("landing.title")}</p>
            <p className="auth-showcase__headline">{t("landing.title")}</p>
            <p className="muted">{t("landing.subtitle")}</p>
          </div>
          <ul className="auth-showcase__list">
            {BENEFITS.map(({ icon: Icon, titleKey, bodyKey }) => (
              <li key={titleKey}>
                <span className="auth-showcase__icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <div>
                  <strong>{t(titleKey)}</strong>
                  <p className="muted">{t(bodyKey)}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="auth-showcase__note">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>{t("landing.hint")}</span>
          </p>
        </aside>

        <GlassCard className="auth-card" padding="lg">
          <div className="auth-card__mark">
            <BrandMark size="md" />
          </div>
          <h1>{title}</h1>
          {subtitle ? <p className="muted auth-card__subtitle">{subtitle}</p> : null}
          {children}
        </GlassCard>
      </div>
    </main>
  );
}
