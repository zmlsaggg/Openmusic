/**
 * Minimal, backend-agnostic account layer.
 *
 * OpenMusic stays usable without any account — the profile name lives locally.
 * When a backend is configured (`Настройки → Аккаунт`), this module talks to a
 * tiny email/password API and keeps the bearer token in local storage:
 *
 *   POST {backend}/auth/sign-in   {"email", "password"} -> {"token", "name"?}
 *   POST {backend}/auth/sign-up   {"email", "password"} -> {"token", "name"?}
 *
 * Neither Supabase nor any other vendor is hard-coded: the base URL is whatever
 * the listener fills in, so any small service (Supabase-compatible REST, a
 * Cloudflare Worker, a PocketBase instance) works with the same two endpoints.
 */

export type Account = {
  backend: string;
  email: string;
  name: string;
  token: string;
  at: number;
};

const STORAGE_KEY = "openmusic:account";
const BACKEND_KEY = "openmusic:account-backend";
const PRIMARY_PATH = "auth/sign-in";
const ALT_PATH = "api/auth/sign-in";

type AuthResponse = { token?: string; name?: string; email?: string; error?: string };

function normalizeBackend(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (!/^https?:\/\//i.test(trimmed)) return "https://" + trimmed;
  return trimmed;
}

export function readAccount(): Account | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Account;
    if (!parsed?.token || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeAccount(account: Account | null): void {
  try {
    if (!account) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(account));
  } catch {
    // Storage is optional in restricted WebViews.
  }
}

export function readBackend(): string {
  try {
    return window.localStorage.getItem(BACKEND_KEY) ?? "";
  } catch {
    return "";
  }
}

export function writeBackend(value: string): void {
  try {
    window.localStorage.setItem(BACKEND_KEY, value.trim());
  } catch {
    // Ignore quota errors.
  }
}

async function post(path: string, backend: string, email: string, password: string): Promise<AuthResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(backend + "/" + path, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const text = await response.text();
    let payload: AuthResponse = {};
    try {
      payload = text ? JSON.parse(text) as AuthResponse : {};
    } catch {
      payload = { error: text.slice(0, 140) };
    }
    if (!response.ok) {
      throw new Error(payload.error || "Сервер ответил HTTP " + response.status);
    }
    return payload;
  } finally {
    window.clearTimeout(timer);
  }
}

export type SignInResult =
  | { ok: true; account: Account }
  | { ok: false; error: string };

async function run(
  mode: "sign-in" | "sign-up",
  backendInput: string,
  emailInput: string,
  password: string,
): Promise<SignInResult> {
  const backend = normalizeBackend(backendInput);
  const email = emailInput.trim();
  if (!backend) return { ok: false, error: "Укажи адрес бэкенда" };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Проверь почту" };
  if (password.length < 6) return { ok: false, error: "Пароль короче 6 символов" };

  const path = PRIMARY_PATH.replace("sign-in", mode);
  const altPath = ALT_PATH.replace("sign-in", mode);

  let payload: AuthResponse;
  try {
    payload = await post(path, backend, email, password);
  } catch (firstError) {
    try {
      payload = await post(altPath, backend, email, password);
    } catch (secondError) {
      const reason = secondError instanceof Error ? secondError.message : "Сеть недоступна";
      if (firstError instanceof Error && firstError.name === "AbortError") {
        return { ok: false, error: "Бэкенд не ответил вовремя" };
      }
      return { ok: false, error: reason };
    }
  }

  if (!payload.token) return { ok: false, error: "Сервер не вернул токен" };

  const account: Account = {
    backend,
    email: payload.email?.trim() || email,
    name: payload.name?.trim() || email.split("@")[0],
    token: payload.token,
    at: Date.now(),
  };
  writeAccount(account);
  writeBackend(backend);
  return { ok: true, account };
}

export function signIn(backend: string, email: string, password: string): Promise<SignInResult> {
  return run("sign-in", backend, email, password);
}

export function signUp(backend: string, email: string, password: string): Promise<SignInResult> {
  return run("sign-up", backend, email, password);
}

export function signOut(): void {
  writeAccount(null);
}
