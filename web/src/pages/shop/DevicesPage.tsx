import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MonitorSmartphone } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/AuthProvider";
import { PageHeading } from "@/components/PageHeading";
import { EmptyState, ErrorState, InlineNotice, LoadingState } from "@/components/StateViews";
import { Modal } from "@/components/Modal";
import { api } from "@/lib/api";
import { forgetDeviceId } from "@/lib/device";
import { formatDateTime } from "@/lib/format";
import { useShopContext } from "@/shop/context";

export function DevicesPage() {
  const { t, i18n } = useTranslation();
  const { shopId, shop, device } = useShopContext();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const isOwner = shop.members.some(
    (member) => member.userId === user?.id && member.role === "OWNER" && member.status === "ACTIVE"
  );

  const devices = useQuery({
    queryKey: ["devices", shopId],
    queryFn: () => api.devices.list(shopId),
    refetchInterval: 60_000
  });

  const revoke = useMutation({
    mutationFn: (id: string) => api.devices.revoke(shopId, id),
    onSuccess: (_data, id) => {
      setRevokeId(null);
      if (id === device?.id) {
        forgetDeviceId(shopId);
        void queryClient.invalidateQueries({ queryKey: ["device", shopId] });
      }
      void queryClient.invalidateQueries({ queryKey: ["devices", shopId] });
    }
  });

  return (
    <section className="stack">
      <PageHeading
        icon={MonitorSmartphone}
        title={t("devices.title")}
        subtitle={t("devices.subtitle")}
      />
      {!isOwner ? <InlineNotice tone="info">{t("shop.settingsSubtitle")}</InlineNotice> : null}
      {revoke.isError ? <InlineNotice tone="error">{t("devices.revokeFailed")}</InlineNotice> : null}
      {devices.isPending ? <LoadingState /> : null}
      {devices.isError ? (
        <ErrorState error={devices.error} onRetry={() => void devices.refetch()} />
      ) : null}
      {devices.isSuccess && devices.data.content.length === 0 ? (
        <EmptyState title={t("devices.empty")} />
      ) : null}
      <div className="stack">
        {devices.data?.content.map((item) => (
          <article key={item.id} className="card device-card">
            <div className="row-between">
              <div>
                <h2>
                  {item.name}
                  {item.id === device?.id ? (
                    <span className="badge badge--success">{t("devices.current")}</span>
                  ) : null}
                </h2>
                <p className="muted">
                  {t("devices.platform")}: {item.platform}
                </p>
                <p className="muted">
                  {t("devices.lastSeen")}: {formatDateTime(item.lastSeenAt, i18n.language)}
                </p>
                {item.revokedAt ? (
                  <p className="badge badge--neutral">{t("devices.revoked")}</p>
                ) : null}
              </div>
              {isOwner && !item.revokedAt ? (
                <button
                  type="button"
                  className="btn btn--danger btn--small"
                  onClick={() => setRevokeId(item.id)}
                >
                  {t("devices.revoke")}
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>

      {revokeId ? (
        <Modal
          title={t("devices.revokeTitle")}
          onClose={() => setRevokeId(null)}
          footer={
            <>
              <button type="button" className="btn btn--secondary" onClick={() => setRevokeId(null)}>
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => revoke.mutate(revokeId)}
                disabled={revoke.isPending}
              >
                {revoke.isPending ? t("common.loading") : t("devices.revoke")}
              </button>
            </>
          }
        >
          <p>{t("devices.revokeBody")}</p>
        </Modal>
      ) : null}
    </section>
  );
}
