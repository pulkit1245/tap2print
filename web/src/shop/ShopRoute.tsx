import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useParams } from "react-router-dom";
import { ErrorState, LoadingState } from "@/components/StateViews";
import { api } from "@/lib/api";
import { browserDeviceName, ensureDevice } from "@/lib/device";
import { useShopEvents } from "@/lib/useShopEvents";
import { ShopContext, type ShopContextValue } from "./context";
import { ShopLayout } from "./ShopLayout";

export function ShopRoute() {
  const { shopId = "" } = useParams();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const shopQuery = useQuery({
    queryKey: ["shop", shopId],
    queryFn: () => api.shops.get(shopId),
    enabled: shopId.length > 0,
    staleTime: 30_000
  });
  const deviceQuery = useQuery({
    queryKey: ["device", shopId],
    queryFn: () => ensureDevice(api, shopId, browserDeviceName()),
    enabled: shopId.length > 0 && shopQuery.isSuccess,
    staleTime: Infinity,
    retry: 1
  });

  const reconcile = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
    void queryClient.invalidateQueries({ queryKey: ["receipts", shopId] });
  }, [queryClient, shopId]);

  const liveStatus = useShopEvents(shopId, reconcile);

  const value = useMemo<ShopContextValue | null>(() => {
    if (!shopQuery.data) {
      return null;
    }
    return {
      shopId,
      shop: shopQuery.data,
      device: deviceQuery.data ?? null,
      deviceReady: deviceQuery.isSuccess,
      deviceError: deviceQuery.error,
      liveStatus
    };
  }, [
    shopId,
    shopQuery.data,
    deviceQuery.data,
    deviceQuery.isSuccess,
    deviceQuery.error,
    liveStatus
  ]);

  if (shopQuery.isPending) {
    return (
      <main className="page page--centered">
        <LoadingState />
      </main>
    );
  }
  if (shopQuery.isError) {
    return (
      <main className="page page--centered">
        <ErrorState
          error={shopQuery.error}
          onRetry={() => void shopQuery.refetch()}
          title={t("errors.forbidden")}
        />
      </main>
    );
  }
  if (!value) {
    return (
      <main className="page page--centered">
        <LoadingState />
      </main>
    );
  }
  return (
    <ShopContext.Provider value={value}>
      <ShopLayout>
        <Outlet />
      </ShopLayout>
    </ShopContext.Provider>
  );
}
