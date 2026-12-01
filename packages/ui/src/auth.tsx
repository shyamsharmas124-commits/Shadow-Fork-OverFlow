import { createContext, type ReactNode, useContext } from "react";

/**
 * API bearer token, held in React memory only (never persisted).
 * A single source of truth so every mutating call (approve, reject, fork) uses it.
 */
const AuthTokenContext = createContext<string>("");

export function AuthTokenProvider({ token, children }: { token: string; children: ReactNode }) {
  return <AuthTokenContext.Provider value={token}>{children}</AuthTokenContext.Provider>;
}

export function useApiToken(): string {
  return useContext(AuthTokenContext);
}
