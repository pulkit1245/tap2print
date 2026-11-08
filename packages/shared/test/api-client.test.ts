import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "../src/api/client";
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

describe("createApiClient", () => {
  it("on 401 refreshes once and retries the request with the new access token", async () => {
    const storage = new MemoryRefreshStorage();
    storage.write("r1");
    const refresh = vi.fn(async () => session("a2", "r2"));
    const tokens = new TokenManager({ storage, refresh });
    tokens.setSession(session("a1", "r1"));

    const calls: Request[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const request = input instanceof Request ? input : new Request(input);
      calls.push(request);
      if (request.headers.get("Authorization") === "Bearer a1") {
        return json({ code: "UNAUTHORIZED", message: "expired" }, 401);
      }
      return json({ id: "job-1", status: "QUEUED" });
    };

    const api = createApiClient({ baseUrl: "http://test.local", tokens, fetchImpl: fakeFetch });
    const job = await api.jobs.get("job-1");

    expect(job.id).toBe("job-1");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.headers.get("Authorization")).toBe("Bearer a1");
    expect(calls[1]?.headers.get("Authorization")).toBe("Bearer a2");
    expect(calls[1]?.headers.get("X-Retry")).toBe("1");
  });

  it("does not retry when the refresh is rejected", async () => {
    const storage = new MemoryRefreshStorage();
    storage.write("r1");
    const refresh = vi.fn(async () => {
      throw new Error("rejected");
    });
    const tokens = new TokenManager({ storage, refresh });
    tokens.setSession(session("a1", "r1"));

    const calls: Request[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const request = input instanceof Request ? input : new Request(input);
      calls.push(request);
      return json({ code: "UNAUTHORIZED", message: "expired" }, 401);
    };

    const api = createApiClient({ baseUrl: "http://test.local", tokens, fetchImpl: fakeFetch });
    await expect(api.jobs.get("job-1")).rejects.toMatchObject({ status: 401 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
    expect(tokens.getAccessToken()).toBeNull();
  });
});
