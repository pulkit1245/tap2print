import { motion } from "framer-motion";
import {
  ArrowRight,
  FileUp,
  KeyRound,
  QrCode,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Store,
  UploadCloud,
  type LucideIcon
} from "lucide-react";
import {
  memo,
  useCallback,
  useRef,
  useState,
  type FormEvent,
  type ReactNode
} from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { GlassCard } from "@/components/GlassCard";
import { Modal } from "@/components/Modal";
import { usePrefersReducedMotion } from "@/lib/motion";
import { resolveCustomerQrTarget } from "@/lib/qr";

interface Step {
  readonly icon: LucideIcon;
  readonly titleKey: string;
  readonly bodyKey: string;
}

const STEPS: ReadonlyArray<Step> = [
  { icon: UploadCloud, titleKey: "upload.choosePdf", bodyKey: "qr.verifySubtitle" },
  { icon: ScanLine, titleKey: "track.title", bodyKey: "track.refreshHint" },
  { icon: QrCode, titleKey: "track.pickupTitle", bodyKey: "track.pickupHint" }
];

const EASE = [0.22, 1, 0.36, 1] as const;

function Reveal({
  children,
  className,
  delay = 0,
  duration = 0.6,
  y = 22,
  scale
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  y?: number;
  scale?: number;
}) {
  const reduced = usePrefersReducedMotion();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      className={className}
      initial={scale === undefined ? { opacity: 0, y } : { opacity: 0, y, scale }}
      animate={{ opacity: 1, y: 0, ...(scale === undefined ? {} : { scale: 1 }) }}
      transition={{ duration, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

function Floating({ children }: { children: ReactNode }) {
  const reduced = usePrefersReducedMotion();
  if (reduced) {
    return <div className="hero-ticket__drop">{children}</div>;
  }
  return (
    <motion.div
      className="hero-ticket__drop"
      animate={{ y: [0, -5, 0] }}
      transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
    >
      {children}
    </motion.div>
  );
}

const LandingHero = memo(function LandingHero({
  onOpenQr
}: {
  onOpenQr: () => void;
}) {
  const { t } = useTranslation();
  const { status } = useAuth();

  return (
    <section className="hero hero--split">
      <Reveal className="hero__copy">
        <span className="hero__badge">
          <Sparkles size={14} aria-hidden="true" />
          {t("landing.eyebrow")}
        </span>
        <h1 className="hero__title">{t("landing.title")}</h1>
        <p className="hero__subtitle">{t("landing.subtitle")}</p>
        <div className="hero__actions">
          <Link
            className="btn btn--primary btn--large"
            to={status === "authenticated" ? "/app" : "/login"}
          >
            <Store size={18} aria-hidden="true" />
            {t("landing.shopCta")}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="btn btn--secondary btn--large"
            onClick={onOpenQr}
          >
            <QrCode size={18} aria-hidden="true" />
            {t("landing.customerCta")}
          </button>
        </div>
        <ul className="feature-chips">
          <li>
            <ShieldCheck size={15} aria-hidden="true" />
            {t("landing.featureNoAccount")}
          </li>
          <li>
            <KeyRound size={15} aria-hidden="true" />
            {t("landing.featurePickup")}
          </li>
          <li>
            <ScanLine size={15} aria-hidden="true" />
            {t("landing.featureRealtime")}
          </li>
        </ul>
        <p className="hero__hint muted">{t("landing.hint")}</p>
      </Reveal>

      <Reveal
        className="hero__visual"
        delay={0.12}
        duration={0.7}
        y={26}
        scale={0.94}
      >
        <div aria-hidden="true">
          <GlassCard className="hero-ticket" padding="lg">
            <div className="hero-ticket__head">
              <span className="hero-ticket__logo">
                <ScanLine size={16} />
              </span>
              <div>
                <strong>Tap2Print</strong>
                <span>{t("qr.sessionExpires")} 04:58</span>
              </div>
              <span className="hero-ticket__live">
                <i />
                {t("queue.connected")}
              </span>
            </div>

            <Floating>
              <span className="hero-ticket__icon">
                <FileUp size={22} />
              </span>
              <div>
                <strong>{t("landing.metricUpload")}</strong>
                <span>{t("upload.pdfHint", { size: 20, pages: 50 })}</span>
              </div>
            </Floating>

            <div className="hero-ticket__flow">
              <div className="hero-ticket__node">
                <QrCode size={17} />
                <span>{t("landing.metricTrack")}</span>
              </div>
              <span className="hero-ticket__line" />
              <div className="hero-ticket__node">
                <KeyRound size={17} />
                <span>{t("landing.metricPickup")}</span>
              </div>
            </div>

            <div className="hero-ticket__code">
              <span>{t("upload.batchCode")}</span>
              <strong>4 8 2 9 1 6</strong>
            </div>
          </GlassCard>
        </div>
      </Reveal>
    </section>
  );
});

const LandingSteps = memo(function LandingSteps() {
  const { t } = useTranslation();

  return (
    <section id="customer" className="steps-section">
      <div className="section-heading">
        <p className="eyebrow">{t("landing.howItWorks")}</p>
      </div>
      <div className="cards cards--steps">
        {STEPS.map(({ icon: Icon, titleKey, bodyKey }, index) => (
          <Reveal
            key={titleKey}
            delay={0.1 * index + 0.15}
            duration={0.5}
            y={24}
          >
            <GlassCard className="step-glass" padding="lg">
              <article className="step-card">
                <div className="step-card__top">
                  <span className="step-card__icon">
                    <Icon size={21} strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <span className="step-card__number">0{index + 1}</span>
                </div>
                <h2>{t(titleKey)}</h2>
                <p className="muted">{t(bodyKey)}</p>
              </article>
            </GlassCard>
          </Reveal>
        ))}
      </div>
    </section>
  );
});

export function LandingPage() {
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const openQrModal = useCallback(() => setQrModalOpen(true), []);
  const closeQrModal = useCallback(() => setQrModalOpen(false), []);

  return (
    <main className="page landing">
      <LandingHero onOpenQr={openQrModal} />
      <LandingSteps />
      {qrModalOpen ? <QrLookupModal onClose={closeQrModal} /> : null}
    </main>
  );
}

function QrLookupModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [qrError, setQrError] = useState(false);

  function handleQrSubmit(event: FormEvent) {
    event.preventDefault();
    const target = resolveCustomerQrTarget(inputRef.current?.value ?? "");
    if (!target) {
      setQrError(true);
      return;
    }
    setQrError(false);
    onClose();
    navigate(target);
  }

  return (
    <Modal title={t("landing.qrModalTitle")} onClose={onClose}>
      <div className="modal-intro">
        <span className="modal-intro__icon" aria-hidden="true">
          <QrCode size={20} />
        </span>
        <p className="muted">{t("landing.qrModalHint")}</p>
      </div>
      <form className="form" onSubmit={handleQrSubmit} noValidate>
        <div className="field">
          <label htmlFor="landing-qr-input">{t("landing.qrInputLabel")}</label>
          <input
            ref={inputRef}
            id="landing-qr-input"
            type="text"
            defaultValue=""
            onChange={() => {
              if (qrError) {
                setQrError(false);
              }
            }}
            placeholder={t("landing.qrInputPlaceholder")}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        {qrError ? (
          <p className="notice notice--error" role="alert">
            {t("landing.qrInputError")}
          </p>
        ) : null}
        <div className="modal__footer modal__footer--flush">
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn btn--primary">
            <ArrowRight size={15} aria-hidden="true" />
            {t("landing.qrSubmit")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
