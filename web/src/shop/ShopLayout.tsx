import {
  ClipboardList,
  History,
  IndianRupee,
  MonitorSmartphone,
  PackageCheck,
  QrCode,
  CalendarClock,
  Settings,
  TriangleAlert,
  type LucideIcon
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";
import { useShopContext } from "./context";

const NAV: ReadonlyArray<readonly [string, string, LucideIcon]> = [
  ["queue", "nav.queue", ClipboardList],
  ["scheduled", "nav.scheduled", CalendarClock],
  ["printed", "nav.printed", History],
  ["failed", "nav.failed", TriangleAlert],
  ["receipts", "nav.receipts", IndianRupee],
  ["devices", "nav.devices", MonitorSmartphone],
  ["pickup", "nav.pickup", PackageCheck],
  ["qr", "nav.qr", QrCode],
  ["settings", "nav.settings", Settings]
];

export function ShopLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { shopId, shop, liveStatus } = useShopContext();
  const liveLabel =
    liveStatus === "open"
      ? t("queue.connected")
      : liveStatus === "offline"
        ? t("queue.offline")
        : t("queue.reconnecting");

  return (
    <main className="page shop-page">
      <header className="shop-heading">
        <div className="shop-heading__identity">
          <span className="shop-heading__avatar" aria-hidden="true">
            {shop.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <p className="eyebrow">{t("nav.dashboard")}</p>
            <h1>{shop.name}</h1>
          </div>
        </div>
        <span className={`live-dot live-dot--${liveStatus}`} role="status" aria-live="polite">
          <span aria-hidden="true" />
          {liveLabel}
        </span>
      </header>
      <nav className="tab-nav" aria-label={t("nav.dashboard")}>
        {NAV.map(([to, key, Icon]) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => `tab-nav__link${isActive ? " is-active" : ""}`}
          >
            <Icon size={15} aria-hidden="true" />
            {t(key)}
          </NavLink>
        ))}
      </nav>
      {children}
      <p className="visually-hidden">Shop {shopId}</p>
    </main>
  );
}
