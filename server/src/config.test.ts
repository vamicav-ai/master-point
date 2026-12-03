import assert from "node:assert/strict";
import test from "node:test";
import { getRuntimeConfig } from "./config.js";

const productionEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  PORT: "5000",
  MONGODB_URI: "mongodb+srv://database.example/master-point",
  JWT_ACCESS_SECRET: "a".repeat(32),
  JWT_REFRESH_SECRET: "b".repeat(32),
  CORS_ORIGIN: "https://master-point.example",
  APP_URL: "https://master-point.example",
};

test("production config accepts explicit secure deployment settings", () => {
  const config = getRuntimeConfig(productionEnv);

  assert.equal(config.isProduction, true);
  assert.equal(config.mongoUri, productionEnv.MONGODB_URI);
  assert.deepEqual(config.corsOrigins, ["https://master-point.example"]);
});

test("production config rejects missing persistent database configuration", () => {
  assert.throws(
    () => getRuntimeConfig({ ...productionEnv, MONGODB_URI: "" }),
    /MONGODB_URI is required in production/,
  );
});

test("production config rejects weak or reused signing secrets", () => {
  assert.throws(
    () => getRuntimeConfig({ ...productionEnv, JWT_ACCESS_SECRET: "short" }),
    /at least 32 characters/,
  );
  assert.throws(
    () => getRuntimeConfig({ ...productionEnv, JWT_REFRESH_SECRET: productionEnv.JWT_ACCESS_SECRET }),
    /must be different/,
  );
});

test("production config rejects insecure or non-origin website URLs", () => {
  assert.throws(
    () => getRuntimeConfig({ ...productionEnv, APP_URL: "http://master-point.example" }),
    /APP_URL must be an HTTPS origin/,
  );
  assert.throws(
    () => getRuntimeConfig({ ...productionEnv, CORS_ORIGIN: "https://master-point.example/path" }),
    /CORS_ORIGIN must be an HTTPS origin/,
  );
});
