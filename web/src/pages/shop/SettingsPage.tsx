import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Settings } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/AuthProvider";
import { PageHeading } from "@/components/PageHeading";
import { InlineNotice } from "@/components/StateViews";
import { api } from "@/lib/api";
import { useShopContext } from "@/shop/context";

export function SettingsPage() {
  const { t } = useTranslation();
  const { shop, shopId } = useShopContext();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const settings = shop.settings;
  const isOwner = shop.members.some(
    (member) => member.userId === user?.id && member.role === "OWNER" && member.status === "ACTIVE"
  );

  const [paperSizes, setPaperSizes] = useState(settings.supportedPaperSizes.join(", "));
  const [bwRate, setBwRate] = useState(String(settings.pricePerPageBwMinor));
  const [colorRate, setColorRate] = useState(String(settings.pricePerPageColorMinor));
  const [duplexDiscount, setDuplexDiscount] = useState(String(settings.duplexDiscountPercent));
  const [maxFileSize, setMaxFileSize] = useState(String(settings.maxFileSizeMb));
  const [maxPages, setMaxPages] = useState(String(settings.maxPagesPerJob));
  const [upiId, setUpiId] = useState(settings.upiId ?? "");
  const [upiPayeeName, setUpiPayeeName] = useState(settings.upiPayeeName ?? "");
  const [acceptsCash, setAcceptsCash] = useState(settings.acceptsCash ?? true);
  const [acceptsUpi, setAcceptsUpi] = useState(settings.acceptsUpi ?? true);
  const [deleteLocal, setDeleteLocal] = useState(settings.deleteLocalAfterPrint);

  const update = useMutation({
    mutationFn: () =>
      api.shops.updateSettings(shopId, {
        supportedPaperSizes: paperSizes
          .split(",")
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
        pricePerPageBwMinor: Number(bwRate),
        pricePerPageColorMinor: Number(colorRate),
        duplexDiscountPercent: Number(duplexDiscount),
        maxFileSizeMb: Number(maxFileSize),
        maxPagesPerJob: Number(maxPages),
        upiId: upiId.trim(),
        upiPayeeName: upiPayeeName.trim(),
        acceptsCash,
        acceptsUpi,
        deleteLocalAfterPrint: deleteLocal
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["shop", shopId] });
    }
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update.mutate();
  }

  return (
    <section className="stack">
      <PageHeading
        icon={Settings}
        title={t("shop.settingsTitle")}
        subtitle={t("shop.settingsSubtitle")}
      />
      {!isOwner ? <InlineNotice tone="warning">{t("errors.forbidden")}</InlineNotice> : null}
      {update.isSuccess ? <InlineNotice tone="success">{t("shop.saved")}</InlineNotice> : null}
      {update.isError ? <InlineNotice tone="error">{t("shop.saveFailed")}</InlineNotice> : null}
      <form className="form form--grid" onSubmit={onSubmit}>
        <fieldset className="fieldset" disabled={!isOwner}>
          <legend>{t("shop.rates")}</legend>
          <div className="field">
            <label htmlFor="settings-bw">{t("shop.bwRate")}</label>
            <input
              id="settings-bw"
              type="number"
              min={0}
              step={1}
              required
              value={bwRate}
              onChange={(event) => setBwRate(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="settings-color">{t("shop.colorRate")}</label>
            <input
              id="settings-color"
              type="number"
              min={0}
              step={1}
              required
              value={colorRate}
              onChange={(event) => setColorRate(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="settings-duplex">{t("shop.duplexDiscount")}</label>
            <input
              id="settings-duplex"
              type="number"
              min={0}
              max={50}
              step={1}
              required
              value={duplexDiscount}
              onChange={(event) => setDuplexDiscount(event.target.value)}
            />
          </div>
        </fieldset>

        <fieldset className="fieldset" disabled={!isOwner}>
          <legend>{t("shop.limits")}</legend>
          <div className="field">
            <label htmlFor="settings-max-file">{t("shop.maxFileSize")}</label>
            <input
              id="settings-max-file"
              type="number"
              min={1}
              max={50}
              step={1}
              required
              value={maxFileSize}
              onChange={(event) => setMaxFileSize(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="settings-max-pages">{t("shop.maxPages")}</label>
            <input
              id="settings-max-pages"
              type="number"
              min={1}
              step={1}
              required
              value={maxPages}
              onChange={(event) => setMaxPages(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="settings-paper">{t("shop.supportedPaperSizes")}</label>
            <input
              id="settings-paper"
              required
              value={paperSizes}
              onChange={(event) => setPaperSizes(event.target.value)}
              aria-describedby="settings-paper-hint"
            />
            <small id="settings-paper-hint" className="muted">
              {t("shop.paperSizesHint")}
            </small>
          </div>
        </fieldset>

        <fieldset className="fieldset" disabled={!isOwner}>
          <legend>{t("shop.paymentSettings")}</legend>
          <div className="field">
            <label htmlFor="settings-upi">{t("shop.upiId")}</label>
            <input
              id="settings-upi"
              maxLength={100}
              value={upiId}
              onChange={(event) => setUpiId(event.target.value)}
              aria-describedby="settings-upi-hint"
              autoCapitalize="none"
            />
            <small id="settings-upi-hint" className="muted">
              {t("shop.upiHint")}
            </small>
          </div>
          <div className="field">
            <label htmlFor="settings-upi-payee">{t("shop.upiPayeeName")}</label>
            <input
              id="settings-upi-payee"
              maxLength={120}
              value={upiPayeeName}
              onChange={(event) => setUpiPayeeName(event.target.value)}
              aria-describedby="settings-upi-payee-hint"
            />
            <small id="settings-upi-payee-hint" className="muted">
              {t("shop.upiPayeeNameHint")}
            </small>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={acceptsCash}
              onChange={(event) => setAcceptsCash(event.target.checked)}
            />
            <span>{t("shop.acceptsCash")}</span>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={acceptsUpi}
              onChange={(event) => setAcceptsUpi(event.target.checked)}
            />
            <span>{t("shop.acceptsUpi")}</span>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={deleteLocal}
              onChange={(event) => setDeleteLocal(event.target.checked)}
            />
            <span>{t("shop.deleteLocalAfterPrint")}</span>
          </label>
        </fieldset>

        <button className="btn btn--primary" type="submit" disabled={!isOwner || update.isPending}>
          {update.isPending ? t("common.loading") : t("shop.saveSettings")}
        </button>
      </form>
    </section>
  );
}
