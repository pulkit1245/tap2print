import type { DeviceResponse, Shop } from "@tap2print/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode
} from "react";
import { api } from "@/api/client";
import { useShopEvents, type LiveStatus } from "@/hooks/useShopEvents";
import { ensureDevice } from "@/lib/device";
import { useFcmWakeup } from "@/notifications/push";
import { ErrorView, Loading, Screen } from "@/components/ui";

export interface ShopContextValue {
  readonly shopId: string;
  readonly shop: Shop;
  readonly device: DeviceResponse | null;
  readonly deviceReady: boolean;
  readonly liveStatus: LiveStatus;
}

const ShopContext = createContext<ShopContextValue | null>(null);

export function useShopContext(): ShopContextValue {
  const value = useContext(ShopContext);
  if (!value) {
    throw new Error("useShopContext must be used inside a shop route");
  }
  return value;
}

export function ShopProvider({
  shopId,
  children
}: {
  shopId: string;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const shopQuery = useQuery({
    queryKey: ["shop", shopId],
    queryFn: () => api.shops.get(shopId),
    enabled: shopId.length > 0,
    staleTime: 30_000
  });
  const deviceQuery = useQuery({
    queryKey: ["device", shopId],
    queryFn: () => ensureDevice(api, shopId),
    enabled: shopId.length > 0 && shopQuery.isSuccess,
    staleTime: Infinity,
    retry: 1
  });

  const reconcile = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
    void queryClient.invalidateQueries({ queryKey: ["receipts", shopId] });
    void queryClient.invalidateQueries({ queryKey: ["devices", shopId] });
  }, [queryClient, shopId]);

  const liveStatus = useShopEvents(shopId, reconcile);
  useFcmWakeup(reconcile);

  const value = useMemo<ShopContextValue | null>(() => {
    if (!shopQuery.data) return null;
    return {
      shopId,
      shop: shopQuery.data,
      device: deviceQuery.data ?? null,
      deviceReady: deviceQuery.isSuccess,
      liveStatus
    };
  }, [shopId, shopQuery.data, deviceQuery.data, deviceQuery.isSuccess, liveStatus]);

  if (shopQuery.isPending) {
    return (
      <Screen>
        <Loading label="Opening shop…" />
      </Screen>
    );
  }
  if (shopQuery.isError || !value) {
    return (
      <Screen>
        <ErrorView
          message="You may not have access to this shop."
          onRetry={() => void shopQuery.refetch()}
        />
      </Screen>
    );
  }

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}
