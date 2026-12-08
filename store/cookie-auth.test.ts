import { beforeEach, expect, it, vi } from "vitest";
import { createAuthStore } from "./auth-store";

vi.mock("@/lib/auth-mode", () => ({ COOKIE_AUTH: true }));

const user = { _id: "reader", name: "Reader", email: "reader@example.invalid", role: "reader" as const };

beforeEach(() => localStorage.clear());

it("uses user metadata without persisting a token or account details", () => {
  const store = createAuthStore(() => localStorage);
  store.getState().login(user);
  expect(store.getState()).toMatchObject({ user, isAuthenticated: true, token: null, refreshToken: null });
  expect(JSON.parse(localStorage.getItem("auth-storage") || "{}").state).toEqual({});
  expect(createAuthStore(() => localStorage).getState().user).toBeNull();
});

it("ignores stored bearer credentials when the cookie pilot is enabled", () => {
  localStorage.setItem("auth-storage", JSON.stringify({ version: 0, state: { user, token: "old", refreshToken: "old-refresh", isAuthenticated: true } }));
  expect(createAuthStore(() => localStorage).getState()).toMatchObject({ user: null, token: null, isAuthenticated: false });
});
