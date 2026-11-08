import { describe, expect, it, vi } from "vitest";
import { MemoryRefreshStorage, TokenManager } from "../src/api/tokens";
import type { AuthResponse } from "../src/api/models";

function session(access: string, refresh: string): AuthResponse {
  return {
    accessToken: access,
    refreshToken: refresh,
    tokenType: "Bearer",
    expiresInSeconds: 900,
    user: { id: "u1", email: "a@b.com", displayName: "A", role: "SHOPKEEPER" }
  };
}

describe("TokenManager", () => {
  it("keeps the access token in memory and the refresh token in storage", () => {
    const storage = new MemoryRefreshStorage();
    const manager = new TokenManager({
      storage,
      refresh: async () => session("a2", "r2")
    });
    manager.setSession(session("a1", "r1"));
    expect(manager.getAccessToken()).toBe("a1");
    expect(storage.read()).toBe("r1");
  });

  it("refreshes once for concurrent callers and rotates both tokens", async () => {
    const storage = new MemoryRefreshStorage();
    let resolveRefresh: (value: AuthResponse) => void = () => undefined;
    const refresh = vi.fn(
      () =>
        new Promise<AuthResponse>((resolve) => {
          resolveRefresh = resolve;
        })
    );
    const manager = new TokenManager({ storage, refresh });
    manager.setSession(session("a1", "r1"));

    const first = manager.refresh();
    const second = manager.refresh();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith("r1");

    resolveRefresh(session("a2", "r2"));
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(manager.getAccessToken()).toBe("a2");
    expect(storage.read()).toBe("r2");
  });

  it("allows a new refresh after the in-flight one settles", async () => {
    const storage = new MemoryRefreshStorage();
    let count = 0;
    const manager = new TokenManager({
      storage,
      refresh: async () => {
        count += 1;
        return session(`a${count}`, `r${count}`);
      }
    });
    manager.setSession(session("a0", "r0"));
    await manager.refresh();
    await manager.refresh();
    expect(count).toBe(2);
  });

  it("clears the session when a refresh is rejected", async () => {
    const storage = new MemoryRefreshStorage();
    const manager = new TokenManager({
      storage,
      refresh: async () => {
        throw new Error("rejected");
      }
    });
    manager.setSession(session("a1", "r1"));
    await expect(manager.refresh()).resolves.toBe(false);
    expect(manager.getAccessToken()).toBeNull();
    expect(storage.read()).toBeNull();
  });
});
