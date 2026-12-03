export type RuntimeConfig = {
  isProduction: boolean;
  port: number;
  mongoUri: string;
  accessSecret: string;
  corsOrigins: string[];
  appUrl: string;
};

function required(value: string | undefined, name: string): string {
  if (!value?.trim()) throw new Error(`${name} is required in production`);
  return value.trim();
}

function productionUrl(value: string, name: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid HTTPS URL`);
  }
  if (url.protocol !== "https:" || url.origin !== value.replace(/\/$/, "")) {
    throw new Error(`${name} must be an HTTPS origin without a path`);
  }
  return url.origin;
}

export function getRuntimeConfig(env: NodeJS.ProcessEnv): RuntimeConfig {
  const isProduction = env.NODE_ENV === "production";
  const port = Number(env.PORT ?? 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }

  if (!isProduction) {
    return {
      isProduction,
      port,
      mongoUri: env.MONGODB_URI?.trim() ?? "",
      accessSecret: env.JWT_ACCESS_SECRET?.trim() || "development-only-change-me",
      corsOrigins: (env.CORS_ORIGIN ?? "http://localhost:5173").split(",").map((origin) => origin.trim()).filter(Boolean),
      appUrl: env.APP_URL?.trim() ?? "",
    };
  }

  const mongoUri = required(env.MONGODB_URI, "MONGODB_URI");
  if (!mongoUri.startsWith("mongodb://") && !mongoUri.startsWith("mongodb+srv://")) {
    throw new Error("MONGODB_URI must use mongodb:// or mongodb+srv://");
  }

  const accessSecret = required(env.JWT_ACCESS_SECRET, "JWT_ACCESS_SECRET");
  const refreshSecret = required(env.JWT_REFRESH_SECRET, "JWT_REFRESH_SECRET");
  if (accessSecret.length < 32 || refreshSecret.length < 32) {
    throw new Error("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must each be at least 32 characters");
  }
  if (accessSecret === refreshSecret) {
    throw new Error("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different");
  }

  const appUrl = productionUrl(required(env.APP_URL, "APP_URL"), "APP_URL");
  const corsOrigins = required(env.CORS_ORIGIN, "CORS_ORIGIN")
    .split(",")
    .map((origin) => productionUrl(origin.trim(), "CORS_ORIGIN"));
  if (corsOrigins.includes("*")) {
    throw new Error("CORS_ORIGIN must list explicit website origins");
  }

  return { isProduction, port, mongoUri, accessSecret, corsOrigins, appUrl };
}
