import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiClient, tokenStorage } from "../api/apiClient";
import type {
  AuthTokenResponse,
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
  UserSummary,
} from "../types/auth";

const USER_STORAGE_KEY = "procureshield_user";

export interface AuthContextValue {
  user: UserSummary | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (payload: LoginRequest) => Promise<UserSummary>;
  register: (payload: RegisterRequest) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function loadStoredUser(): UserSummary | null {
  try {
    const raw = sessionStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UserSummary;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(() => loadStoredUser());
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    tokenStorage.getAccessToken()
  );
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const unsubscribe = tokenStorage.subscribe((nextToken) => {
      setAccessToken(nextToken);
      if (!nextToken) {
        setUser(null);
      }
    });
    return unsubscribe;
  }, []);

  const login = useCallback(async (payload: LoginRequest): Promise<UserSummary> => {
    setIsLoading(true);
    try {
      const response = await apiClient.post<AuthTokenResponse>(
        "/auth/login",
        payload,
        { withCredentials: true }
      );
      const { accessToken: nextAccessToken, user: loggedInUser } = response.data;
      tokenStorage.setAccessToken(nextAccessToken);
      sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(loggedInUser));
      setAccessToken(nextAccessToken);
      setUser(loggedInUser);
      return loggedInUser;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(
    async (payload: RegisterRequest): Promise<RegisterResponse> => {
      setIsLoading(true);
      try {
        const response = await apiClient.post<RegisterResponse>(
          "/auth/register",
          payload
        );
        return response.data;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiClient.post("/auth/logout", undefined, {
        withCredentials: true,
        _skipAuthRefresh: true,
      } as Record<string, unknown>);
    } catch {
      // Proceed with local cleanup even if cookie/token was already expired or absent
    } finally {
      tokenStorage.clear();
      sessionStorage.removeItem(USER_STORAGE_KEY);
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user && accessToken),
      isLoading,
      login,
      register,
      logout,
    }),
    [user, accessToken, isLoading, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}