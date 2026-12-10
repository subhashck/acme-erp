import { pathToFileURL } from "node:url";
import { pool } from "./client.ts";

export const APP_SCHEMAS = [
  "public",
  "inventory",
  "capital",
  "skill_assessment",
  "doctor_cbt",
  "acon",
  "acr",
] as const;

/**
 * Ensure all PostgreSQL schemas used by ACME ERP exist before any DDL,
 * Drizzle push, or module setup script executes against them.
 */
export async function ensureAppSchemas(): Promise<void> {
  console.log(`Ensuring PostgreSQL schemas exist: ${APP_SCHEMAS.join(", ")}...`);
  for (const schemaName of APP_SCHEMAS) {
    await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}";`);
  }
  console.log("All PostgreSQL schemas verified.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  ensureAppSchemas()
    .then(() => pool.end())
    .catch((err) => {
      console.error("Failed to create PostgreSQL schemas:", err);
      process.exitCode = 1;
      void pool.end();
    });
}
