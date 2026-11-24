import type { QrSessionCreatedResponse } from "@tap2print/shared";
import { QrCode } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useTranslation } from "react-i18next";
import { PageHeading } from "@/components/PageHeading";
import { InlineNotice, LoadingState } from "@/components/StateViews";
import { LiveCountdown } from "@/components/LiveCountdown";
import { api } from "@/lib/api";
import { useShopContext } from "@/shop/context";

const REFRESH_BEFORE_MS = 60_000;

export function ShopQrDisplayPage() {
  const { t } = useTranslation();
  const { shopId, shop } = useShopContext();
  const [session, setSession] = useState<QrSessionCreatedResponse | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [fullscreen, setFullscreen] = useState(false);
  const sessionRef = useRef<QrSessionCreatedResponse | null>(null);
  const creatingRef = useRef(false);
  const startedRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const createSession = useCallback(async () => {
    if (creatingRef.current) {
      return;
    }
    creatingRef.current = true;
    setCreating(true);
    setError(false);
    try {
      const next = await api.qr.create(shopId);
      const previous = sessionRef.current;
      sessionRef.current = next;
      setSession(next);
      if (previous) {
        void api.qr.revoke(shopId, previous.sessionId).catch(() => undefined);
      }
    } catch {
      setError(true);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }, [shopId]);

  useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;
    queueMicrotask(() => void createSession());
  }, [createSession]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!session) {
      return;
    }
    const expiry = Date.parse(session.expiresAt);
    if (!Number.isNaN(expiry) && expiry - now <= REFRESH_BEFORE_MS) {
      queueMicrotask(() => void createSession());
    }
  }, [now, session, createSession]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await containerRef.current?.requestFullscreen();
  }

  if (!session && creating) {
    return (
      <section className="stack">
        <LoadingState label={t("qrPage.loading")} />
      </section>
    );
  }

  return (
    <section className="stack">
      <PageHeading icon={QrCode} title={t("qrPage.title")} subtitle={t("qrPage.subtitle")} />
      {error ? (
        <InlineNotice tone="error">
          {t("qrPage.error")}{" "}
          <button type="button" className="btn btn--secondary btn--small" onClick={() => void createSession()}>
            {t("common.retry")}
          </button>
        </InlineNotice>
      ) : null}

      {session ? (
        <div className={`qr-stage${fullscreen ? " qr-stage--fullscreen" : ""}`} ref={containerRef}>
          <div className="qr-stage__inner">
            <p className="eyebrow">{shop.name}</p>
            <div
              className="qr-frame"
              role="img"
              aria-label={`${t("qrPage.scanHint")} — ${shop.name}`}
            >
              <QRCodeSVG value={session.url} size={fullscreen ? 420 : 260} level="M" />
            </div>
            <p className="qr-stage__hint">{t("qrPage.scanHint")}</p>
            <p className="muted">
              {t("qrPage.expiresIn")}: <LiveCountdown target={session.expiresAt} nowMs={now} />
            </p>
            <p className="muted">{t("qrPage.shopOnly")}</p>
          </div>
          <div className="qr-stage__actions">
            <button type="button" className="btn btn--secondary" onClick={() => void toggleFullscreen()}>
              {fullscreen ? t("qrPage.exitFullscreen") : t("qrPage.fullscreen")}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void createSession()}
              disabled={creating}
            >
              {creating ? t("common.loading") : t("qrPage.regenerate")}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
