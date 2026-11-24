import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkles, Store } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { InlineNotice } from "@/components/StateViews";
import { api } from "@/lib/api";

export function ShopSetupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");

  const createShop = useMutation({
    mutationFn: () =>
      api.shops.create({
        name: name.trim(),
        ...(address.trim() ? { address: address.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(timezone.trim() ? { timezone: timezone.trim() } : {})
      }),
    onSuccess: (shop) => {
      void queryClient.invalidateQueries({ queryKey: ["shops", "mine"] });
      navigate(`/app/shops/${shop.id}/settings`, { replace: true });
    }
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      return;
    }
    createShop.mutate();
  }

  return (
    <main className="page page--narrow">
      <header className="page-heading">
        <div className="page-heading__main">
          <span className="page-heading__icon" aria-hidden="true">
            <Store size={21} strokeWidth={1.9} />
          </span>
          <div>
            <p className="eyebrow">{t("shop.setupTitle")}</p>
            <h1>{t("shop.createTitle")}</h1>
            <p className="muted">{t("shop.setupSubtitle")}</p>
          </div>
        </div>
      </header>
      {createShop.isError ? (
        <InlineNotice tone="error">{t("shop.createFailed")}</InlineNotice>
      ) : null}
      <form className="form card card--form" onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="shop-name">{t("shop.name")}</label>
          <input
            id="shop-name"
            required
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-describedby={name.trim() ? undefined : "shop-name-error"}
          />
          {name.trim() ? null : (
            <small id="shop-name-error" className="muted">
              {t("shop.nameInvalid")}
            </small>
          )}
        </div>
        <div className="field">
          <label htmlFor="shop-address">
            {t("shop.address")} <span className="muted">({t("common.optional")})</span>
          </label>
          <input
            id="shop-address"
            maxLength={250}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="shop-phone">
            {t("shop.phone")} <span className="muted">({t("common.optional")})</span>
          </label>
          <input
            id="shop-phone"
            type="tel"
            maxLength={30}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="shop-timezone">{t("shop.timezone")}</label>
          <input
            id="shop-timezone"
            maxLength={60}
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
          />
        </div>
        <button className="btn btn--primary btn--block" type="submit" disabled={createShop.isPending || !name.trim()}>
          <Sparkles size={16} aria-hidden="true" />
          {createShop.isPending ? t("shop.creating") : t("shop.create")}
        </button>
      </form>
    </main>
  );
}
