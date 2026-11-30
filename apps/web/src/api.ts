const hostname = window.location.hostname;
const codespacesApiUrl = hostname.includes("-5173.app.github.dev")
  ? `https://${hostname.replace("-5173.app.github.dev", "-5000.app.github.dev")}`
  : null;
const API_URL = import.meta.env.VITE_API_URL ?? codespacesApiUrl ?? "http://localhost:5000";

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("masterpoint_token");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? "Something went wrong");
  return data as T;
}
