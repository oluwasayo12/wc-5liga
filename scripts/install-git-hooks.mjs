#!/usr/bin/env node
/**
 * Points git at the repo's `.githooks/` directory so the pre-commit hook
 * runs on every commit. Idempotent — safe to run on every `npm install`.
 *
 * Skipped silently when:
 *   - we're not inside a git checkout (e.g. CI install from a tarball)
 *   - the user has set LOVABLE_SKIP_GIT_HOOKS=1
 */
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

if (process.env.LOVABLE_SKIP_GIT_HOOKS === "1") process.exit(0);
if (!existsSync(".git")) process.exit(0);

try {
  const current = execSync("git config --get core.hooksPath", {
    stdio: ["ignore", "pipe", "ignore"],
  }).toString().trim();
  if (current === ".githooks") process.exit(0);
} catch {
  // not yet set
}

try {
  execSync("git config core.hooksPath .githooks", { stdio: "ignore" });
  console.log("🔒 Installed git pre-commit hook (.githooks/pre-commit)");
} catch (err) {
  console.warn("⚠️  Could not install git hooks:", err?.message || err);
}
