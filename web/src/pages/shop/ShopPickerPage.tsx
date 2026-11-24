import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Plus, Store } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { EmptyState, ErrorState, LoadingState } from "@/components/StateViews";
import { api } from "@/lib/api";

export function ShopPickerPage() {
  const { t } = useTranslation();
  const shops = useQuery({
    queryKey: ["shops", "mine"],
    queryFn: () => api.shops.mine()
  });

  if (shops.isPending) {
    return (
      <main className="page page--centered">
        <LoadingState />
      </main>
    );
  }
  if (shops.isError) {
    return (
      <main className="page page--centered">
        <ErrorState error={shops.error} onRetry={() => void shops.refetch()} />
      </main>
    );
  }

  return (
    <main className="page page--narrow">
      <header className="page-heading">
        <div className="page-heading__main">
          <span className="page-heading__icon" aria-hidden="true">
            <Store size={21} strokeWidth={1.9} />
          </span>
          <div>
            <h1>{t("nav.dashboard")}</h1>
            <p className="muted">{t("shop.setupSubtitle")}</p>
          </div>
        </div>
      </header>
      {shops.data.content.length === 0 ? (
        <div className="stack">
          <EmptyState title={t("shop.noShopTitle")} body={t("shop.noShopBody")} />
          <Link className="btn btn--primary" to="/app/setup">
            <Plus size={16} aria-hidden="true" />
            {t("shop.create")}
          </Link>
        </div>
      ) : (
        <div className="stack">
          {shops.data.content.map((shop) => (
            <Link key={shop.id} className="card card--link shop-picker-card" to={`/app/shops/${shop.id}/queue`}>
              <div className="shop-picker-card__main">
                <span className="shop-heading__avatar" aria-hidden="true">
                  {shop.name.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <h2>{shop.name}</h2>
                  <p className="muted">{shop.address ?? shop.timezone}</p>
                  <p className="muted">{shop.settings.supportedPaperSizes.join(", ")}</p>
                </div>
              </div>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          ))}
          <Link className="btn btn--secondary" to="/app/setup">
            <Plus size={16} aria-hidden="true" />
            {t("shop.create")}
          </Link>
        </div>
      )}
    </main>
  );
}
