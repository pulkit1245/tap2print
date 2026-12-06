import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        const status =
          typeof error === "object" && error !== null && "status" in error
            ? Number((error as { status?: unknown }).status)
            : 0;
        if (status === 401 || status === 403 || status === 404 || status === 410) {
          return false;
        }
        return failureCount < 2;
      }
    },
    mutations: {
      retry: false
    }
  }
});
