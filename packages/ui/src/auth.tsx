import { createContext, type ReactNode, useContext } from "react";

/**
 * API bearer token, held in React memory only (never persisted).
 * A single source of truth so every mutating call (approve, reject, fork) uses it.
 */
const AuthTokenContext = createContext<string>("");
const AuthTokenVersionContext = createContext<number>(0);

export function AuthTokenProvider({
  token,
  version,
  children,
}: {
  token: string;
  version: number;
  children: ReactNode;
}) {
  return (
    <AuthTokenContext.Provider value={token}>
      <AuthTokenVersionContext.Provider value={version}>
        {children}
      </AuthTokenVersionContext.Provider>
    </AuthTokenContext.Provider>
  );
}

export function useApiToken(): string {
  return useContext(AuthTokenContext);
}

export function useApiTokenVersion(): number {
  return useContext(AuthTokenVersionContext);
}
