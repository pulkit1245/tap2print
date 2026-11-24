import type { DeviceResponse, Shop } from "@tap2print/shared";
import { createContext, useContext } from "react";
import type { LiveStatus } from "@/lib/useShopEvents";

export interface ShopContextValue {
  readonly shopId: string;
  readonly shop: Shop;
  readonly device: DeviceResponse | null;
  readonly deviceReady: boolean;
  readonly deviceError: unknown;
  readonly liveStatus: LiveStatus;
}

export const ShopContext = createContext<ShopContextValue | null>(null);

export function useShopContext(): ShopContextValue {
  const value = useContext(ShopContext);
  if (!value) {
    throw new Error("useShopContext must be used inside a shop route");
  }
  return value;
}
