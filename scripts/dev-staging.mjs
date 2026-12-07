import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(projectRoot, ".env.staging.local");
const expectedUrl = "https://ubvslclyghpydnaxbrkz.supabase.co";

if (!existsSync(envFile)) {
  console.error("Missing .env.staging.local in project root.");
  process.exit(1);
}

process.loadEnvFile(envFile);

if (process.env.NEXT_PUBLIC_SUPABASE_URL !== expectedUrl) {
  console.error("Staging Supabase URL mismatch or missing.");
  process.exit(1);
}

const child = spawn(
  process.execPath,
  [path.join(projectRoot, "node_modules", "next", "dist", "bin", "next"), "dev", "--webpack"],
  {
    cwd: projectRoot,
    stdio: "inherit",
    env: process.env,
  }
);

const forward = (signal) => {
  if (!child.killed) child.kill(signal);
};

process.on("SIGINT", () => forward("SIGINT"));
process.on("SIGTERM", () => forward("SIGTERM"));

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
