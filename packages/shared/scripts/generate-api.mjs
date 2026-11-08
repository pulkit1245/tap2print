#!/usr/bin/env node
/**
 * Downloads the backend OpenAPI document and regenerates the typed schema.
 *
 * Usage:
 *   OPENAPI_URL=http://localhost:8080/v3/api-docs npm run generate:api
 *
 * The generated files are committed so builds and tests never need a running
 * backend. The backend exposes the document only when springdoc is enabled:
 *   SPRINGDOC_API_DOCS_ENABLED=true ./mvnw spring-boot:run
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.OPENAPI_URL ?? "http://localhost:8080/v3/api-docs";
const specPath = resolve(root, "openapi/tap2print.openapi.json");
const schemaPath = resolve(root, "src/api/schema.ts");

const response = await fetch(url);
if (!response.ok) {
  throw new Error(`Failed to download OpenAPI from ${url}: ${response.status}`);
}
const spec = await response.json();
mkdirSync(dirname(specPath), { recursive: true });
writeFileSync(specPath, `${JSON.stringify(spec, null, 2)}\n`);

execFileSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["openapi-typescript", specPath, "-o", schemaPath],
  { cwd: root, stdio: "inherit" }
);

console.log(`Wrote ${specPath}`);
console.log(`Wrote ${schemaPath}`);
