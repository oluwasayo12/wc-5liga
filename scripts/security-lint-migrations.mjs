#!/usr/bin/env node
/**
 * Security lint for Supabase migrations.
 *
 * Catches the classes of issues we've already had to fix by hand, plus a wider
 * set of RLS misconfiguration patterns.
 *
 * SECURITY DEFINER:
 *   - definer-search-path        SECURITY DEFINER fn missing `SET search_path`
 *   - definer-execute-grant      SECURITY DEFINER fn not in allowlist + no REVOKE EXECUTE
 *
 * Tables / RLS:
 *   - table-missing-rls          New table without ENABLE ROW LEVEL SECURITY
 *   - rls-not-forced             New table missing FORCE ROW LEVEL SECURITY (warn)
 *   - rls-no-policies            New table with RLS enabled but zero policies (warn)
 *   - policy-incomplete-cmds     New table missing policies for some of {SELECT,
 *                                INSERT, UPDATE, DELETE} (warn)
 *
 * Policy bodies (CREATE POLICY):
 *   - policy-using-true-write    USING (true) on a non-SELECT action
 *   - policy-missing-with-check  INSERT/UPDATE/ALL policy without WITH CHECK
 *   - policy-update-no-using     UPDATE/ALL policy without USING
 *   - policy-targets-public-role Policy with no `TO <role>` clause (defaults to PUBLIC)
 *
 * ALTER POLICY:
 *   - alter-policy-using-true       ALTER ... USING (true) (broadens visibility)
 *   - alter-policy-with-check-true  ALTER ... WITH CHECK (true) (allows any write)
 *   - alter-policy-targets-public   ALTER ... TO PUBLIC (broadens role)
 *
 * publicReadTables hardening (errors, not exemptions):
 *   - public-read-table-write-policy  publicReadTables entry has a non-SELECT policy
 *   - public-read-table-with-check    publicReadTables entry has a policy with WITH CHECK
 *
 * Grants:
 *   - sensitive-column-grant     GRANT SELECT exposing sensitive cols to anon/authenticated
 *
 * Allowlists & exemptions:
 *   Driven by scripts/security-lint.config.json. Categorise tables to skip
 *   noise on intentional patterns:
 *     - publicReadTables         public catalogs (players, gameweeks, …): skip
 *                                policy-targets-public-role on SELECT-true policies
 *                                and policy-incomplete-cmds for the table.
 *     - serviceRoleOnlyTables    write-only-by-service-role tables (audit_logs,
 *                                pipeline_runs, …): skip rls-no-policies and
 *                                policy-incomplete-cmds for the table.
 *
 *   Per-file escape hatch:
 *     -- security-lint-disable: rule-id-1, rule-id-2
 *
 * Usage:
 *   node scripts/security-lint-migrations.mjs                       # all migrations
 *   node scripts/security-lint-migrations.mjs --since=<sha>         # changed files only
 *   node scripts/security-lint-migrations.mjs --fail-on=error       # default; warnings print but don't fail
 *   node scripts/security-lint-migrations.mjs --fail-on=warning     # strict: any finding fails
 *   node scripts/security-lint-migrations.mjs --fail-on=never       # report-only mode
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MIGRATIONS_DIR = "supabase/migrations";
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = resolve(SCRIPT_DIR, "security-lint.config.json");

const DEFAULT_CONFIG = {
  definerAllowlist: ["claim_agent_account", "agent_update_device", "has_role", "handle_new_user"],
  sensitiveColumns: ["session_token", "pin_hash", "pin_salt", "fingerprint_hash", "wallet_balance"],
  publicReadTables: [],
  serviceRoleOnlyTables: [],
};

function loadConfig() {
  if (!existsSync(CONFIG_PATH)) return DEFAULT_CONFIG;
  try {
    const raw = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    return {
      definerAllowlist: raw.definerAllowlist ?? DEFAULT_CONFIG.definerAllowlist,
      sensitiveColumns: raw.sensitiveColumns ?? DEFAULT_CONFIG.sensitiveColumns,
      publicReadTables: raw.publicReadTables ?? [],
      serviceRoleOnlyTables: raw.serviceRoleOnlyTables ?? [],
    };
  } catch (err) {
    console.error(`security-lint: failed to parse ${CONFIG_PATH}: ${err.message}`);
    process.exit(2);
  }
}

const CONFIG = loadConfig();
const DEFINER_ALLOWLIST = new Set(CONFIG.definerAllowlist.map((s) => s.toLowerCase()));
const SENSITIVE_COLUMNS = CONFIG.sensitiveColumns.map((s) => s.toLowerCase());
const PUBLIC_READ_TABLES = new Set(CONFIG.publicReadTables.map((s) => s.toLowerCase()));
const SERVICE_ROLE_ONLY_TABLES = new Set(CONFIG.serviceRoleOnlyTables.map((s) => s.toLowerCase()));

const sinceArg = process.argv.find((a) => a.startsWith("--since="));
const since = sinceArg?.split("=")[1];

// --fail-on=<error|warning|never> controls the exit code only. Findings are
// always printed regardless. Default: error (warnings print but don't fail).
const failOnArg = process.argv.find((a) => a.startsWith("--fail-on="));
const failOn = (failOnArg?.split("=")[1] ?? "error").toLowerCase();
if (!["error", "warning", "never"].includes(failOn)) {
  console.error(`security-lint: invalid --fail-on=${failOn} (expected error|warning|never)`);
  process.exit(2);
}

function listFiles() {
  if (since) {
    const out = execSync(
      `git diff --name-only --diff-filter=AM ${since} -- ${MIGRATIONS_DIR}`,
      { encoding: "utf8" },
    );
    return out.split("\n").filter((f) => f.endsWith(".sql"));
  }
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .map((f) => join(MIGRATIONS_DIR, f));
}

const findings = [];
// `currentLine` is mutated by lintFile() before each emit so the existing
// 4-arg report() calls below pick up file:line context for free.
let currentLine;
function makeReporter(disabledRules) {
  return (file, severity, rule, message) => {
    if (disabledRules.has(rule)) return;
    findings.push({ file, severity, rule, message, line: currentLine });
  };
}

// Preserve newlines so regex match offsets correspond to the original
// file's line numbers — replace block-comment bodies with a string of
// newlines, and `--` line comments with empty (the trailing \n is kept
// by the regex anyway).
function stripComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ""))
    .replace(/--[^\n]*/g, "");
}

function lineAt(text, idx) {
  if (idx == null || idx < 0) return undefined;
  let line = 1;
  for (let i = 0; i < idx && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function parseFileDirectives(raw) {
  const disabled = new Set();
  // `-- security-lint-disable: rule-a, rule-b` — bounded to one line.
  const re = /--[ \t]*security-lint-disable[ \t]*:[ \t]*([^\n\r]+)/gi;
  let m;
  while ((m = re.exec(raw)) !== null) {
    m[1]
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .forEach((r) => disabled.add(r));
  }
  return disabled;
}

function lintFile(file) {
  const raw = readFileSync(file, "utf8");
  const sql = stripComments(raw);
  const lower = sql.toLowerCase();
  const disabledRules = parseFileDirectives(raw);
  const report = makeReporter(disabledRules);
  currentLine = 1; // reset per file; loops below overwrite per emit

  // ── SECURITY DEFINER functions ─────────────────────────────────────────────
  const fnRegex =
    /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-z0-9_]+)\s*\(([^)]*)\)([\s\S]*?)(?=\$\$|\$body\$|\$function\$|as\s+\$)/gi;
  let m;
  while ((m = fnRegex.exec(sql)) !== null) {
    const name = m[1].toLowerCase();
    const header = m[0].toLowerCase();
    if (!header.includes("security definer")) continue;
    currentLine = lineAt(sql, m.index);

    const tail = sql.slice(m.index, m.index + 4000).toLowerCase();

    if (!/set\s+search_path\s*=/.test(tail)) {
      report(file, "error", "definer-search-path",
        `SECURITY DEFINER function "${name}" must SET search_path = public to prevent search-path hijacking.`);
    }

    if (!DEFINER_ALLOWLIST.has(name)) {
      const revokeRegex = new RegExp(
        `revoke\\s+(all\\s+)?(execute\\s+)?on\\s+function\\s+(public\\.)?${name}\\s*\\(`,
        "i",
      );
      if (!revokeRegex.test(lower)) {
        report(file, "error", "definer-execute-grant",
          `SECURITY DEFINER function "${name}" is not in the allowlist and the migration does not REVOKE EXECUTE from PUBLIC/anon/authenticated. ` +
          `Add: REVOKE EXECUTE ON FUNCTION public.${name}(...) FROM PUBLIC, anon, authenticated;`);
      }
    }
  }

  // ── Collect new tables & RLS state ─────────────────────────────────────────
  const newTables = new Set();
  const tableLines = new Map();
  const tableRegex = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-z0-9_]+)/gi;
  while ((m = tableRegex.exec(sql)) !== null) {
    const t = m[1].toLowerCase();
    newTables.add(t);
    if (!tableLines.has(t)) tableLines.set(t, lineAt(sql, m.index));
  }

  const enabledRls = new Set();
  const enableRegex = /alter\s+table\s+(?:public\.)?([a-z0-9_]+)\s+enable\s+row\s+level\s+security/gi;
  while ((m = enableRegex.exec(sql)) !== null) enabledRls.add(m[1].toLowerCase());

  const forcedRls = new Set();
  const forceRegex = /alter\s+table\s+(?:public\.)?([a-z0-9_]+)\s+force\s+row\s+level\s+security/gi;
  while ((m = forceRegex.exec(sql)) !== null) forcedRls.add(m[1].toLowerCase());

  // ── Per-table policy collection ────────────────────────────────────────────
  const policiesByTable = new Map();
  const policyRegex =
    /create\s+policy\s+"?([^"\n]+?)"?\s+on\s+(?:public\.)?([a-z0-9_]+)([\s\S]*?);\s*(?=\n|$|create\s+|alter\s+|grant\s+|revoke\s+)/gi;
  while ((m = policyRegex.exec(sql)) !== null) {
    currentLine = lineAt(sql, m.index);
    const policyName = m[1].trim();
    const table = m[2].toLowerCase();
    const body = m[3];
    const lowerBody = body.toLowerCase();

    let cmd = "all";
    const cmdMatch = lowerBody.match(/\bfor\s+(select|insert|update|delete|all)\b/);
    if (cmdMatch) cmd = cmdMatch[1];

    const hasUsing = /\busing\s*\(/.test(lowerBody);
    const hasWithCheck = /\bwith\s+check\s*\(/.test(lowerBody);
    const usingTrue = /\busing\s*\(\s*true\s*\)/.test(lowerBody);
    const toMatch = lowerBody.match(/\bto\s+([a-z0-9_,\s]+?)(?=\s+using|\s+with\s+check|\s*$|\n)/);
    const isServiceRoleGated = /auth\.role\(\)\s*=\s*'service_role'/.test(lowerBody);

    const entry = { policyName, cmd, hasUsing, hasWithCheck, usingTrue, isServiceRoleGated, body };
    if (!policiesByTable.has(table)) policiesByTable.set(table, []);
    policiesByTable.get(table).push(entry);

    const isPublicRead = PUBLIC_READ_TABLES.has(table);

    // ── publicReadTables hardening ──
    // The `publicReadTables` exemption only justifies a `FOR SELECT` policy.
    // A write-capable policy on the same table would silently undo the read-
    // only contract that the exemption assumes. Reject:
    //   • any non-SELECT command (INSERT/UPDATE/DELETE/ALL), and
    //   • any policy carrying a WITH CHECK clause (only meaningful on writes).
    if (isPublicRead && cmd !== "select") {
      report(file, "error", "public-read-table-write-policy",
        `Policy "${policyName}" on ${table} is FOR ${cmd.toUpperCase()}, but ${table} is listed in publicReadTables (read-only catalog). ` +
        `Either remove the policy, or remove ${table} from publicReadTables in security-lint.config.json and add a real RLS design.`);
    }
    if (isPublicRead && hasWithCheck) {
      report(file, "error", "public-read-table-with-check",
        `Policy "${policyName}" on ${table} has a WITH CHECK clause, but ${table} is listed in publicReadTables (read-only catalog). ` +
        `WITH CHECK only applies to writes — its presence implies this table accepts writes from non-service-role callers, which the publicReadTables exemption forbids.`);
    }

    // ── Policy-body checks ──
    if (usingTrue && cmd !== "select") {
      report(file, "error", "policy-using-true-write",
        `Policy "${policyName}" on ${table} uses USING (true) for ${cmd.toUpperCase()}. This grants unrestricted access.`);
    }
    if ((cmd === "insert" || cmd === "update" || cmd === "all") && !hasWithCheck && !isServiceRoleGated) {
      report(file, "error", "policy-missing-with-check",
        `Policy "${policyName}" on ${table} (FOR ${cmd.toUpperCase()}) has no WITH CHECK clause. Inserts/updates can write rows that violate the intended invariant.`);
    }
    if ((cmd === "update" || cmd === "all") && !hasUsing && !isServiceRoleGated) {
      report(file, "error", "policy-update-no-using",
        `Policy "${policyName}" on ${table} (FOR ${cmd.toUpperCase()}) has no USING clause, so it does not restrict which rows callers can target.`);
    }
    // Public-read tables explicitly publish a `FOR SELECT USING (true)` row to
    // anon/authenticated; those policies legitimately omit `TO <role>`.
    if (!toMatch && !isServiceRoleGated && !(isPublicRead && cmd === "select" && usingTrue)) {
      report(file, "warning", "policy-targets-public-role",
        `Policy "${policyName}" on ${table} has no \`TO <role>\` clause and therefore defaults to PUBLIC. Target \`authenticated\` or \`anon\` explicitly.`);
    }
  }

  // ── ALTER POLICY rules ─────────────────────────────────────────────────────
  // Postgres semantics: clauses omitted from ALTER POLICY retain their previous
  // value, so we cannot detect "removed USING/WITH CHECK". We CAN detect
  // dangerous *new* values introduced by the ALTER:
  //   - alter-policy-using-true       USING (true) (broadens row visibility)
  //   - alter-policy-with-check-true  WITH CHECK (true) (allows any write)
  //   - alter-policy-targets-public   TO PUBLIC (broadens role)
  // Command (FOR …) is fixed at CREATE time and not present in ALTER POLICY,
  // so the USING-true rule fires for every command (use security-lint-disable
  // on intentional public SELECT catalogs).
  const alterPolicyRegex =
    /alter\s+policy\s+"?([^"\n]+?)"?\s+on\s+(?:public\.)?([a-z0-9_]+)([\s\S]*?);/gi;
  while ((m = alterPolicyRegex.exec(sql)) !== null) {
    currentLine = lineAt(sql, m.index);
    const policyName = m[1].trim();
    const table = m[2].toLowerCase();
    const body = m[3].toLowerCase();

    const usingTrue = /\busing\s*\(\s*true\s*\)/.test(body);
    const withCheckTrue = /\bwith\s+check\s*\(\s*true\s*\)/.test(body);
    const toPublic = /\bto\s+public\b/.test(body);
    const isPublicRead = PUBLIC_READ_TABLES.has(table);

    if (usingTrue && !isPublicRead) {
      report(file, "error", "alter-policy-using-true",
        `ALTER POLICY "${policyName}" on ${table} sets USING (true), which removes row-level filtering. ` +
        `If this policy is FOR SELECT on a public catalog, add the table to publicReadTables in security-lint.config.json or use \`-- security-lint-disable: alter-policy-using-true\`.`);
    }
    if (withCheckTrue) {
      report(file, "error", "alter-policy-with-check-true",
        `ALTER POLICY "${policyName}" on ${table} sets WITH CHECK (true), which lets any authenticated/anon caller write any row.`);
    }
    if (toPublic) {
      report(file, "warning", "alter-policy-targets-public",
        `ALTER POLICY "${policyName}" on ${table} re-targets the policy to PUBLIC. Target \`authenticated\` or \`anon\` explicitly instead.`);
    }
    // publicReadTables hardening: ALTER must not introduce a WITH CHECK on a
    // read-only catalog table — that implies the policy now governs writes.
    if (isPublicRead && /\bwith\s+check\s*\(/.test(body)) {
      report(file, "error", "public-read-table-with-check",
        `ALTER POLICY "${policyName}" on ${table} adds a WITH CHECK clause, but ${table} is in publicReadTables (read-only catalog). Remove the WITH CHECK or remove ${table} from publicReadTables.`);
    }
  }


  for (const t of newTables) {
    currentLine = tableLines.get(t);
    if (!enabledRls.has(t)) {
      report(file, "error", "table-missing-rls",
        `Table "${t}" is created without ALTER TABLE ... ENABLE ROW LEVEL SECURITY in the same migration.`);
      continue;
    }
    if (!forcedRls.has(t)) {
      report(file, "warning", "rls-not-forced",
        `Table "${t}" has RLS enabled but not FORCED. Add: ALTER TABLE public.${t} FORCE ROW LEVEL SECURITY; (otherwise the table owner bypasses RLS).`);
    }
    const polices = policiesByTable.get(t) || [];
    const isServiceRoleOnly = SERVICE_ROLE_ONLY_TABLES.has(t);
    const isPublicRead = PUBLIC_READ_TABLES.has(t);

    if (polices.length === 0) {
      // Service-role-only tables intentionally have no policies — only the
      // service role (which bypasses RLS) writes/reads via edge functions.
      if (!isServiceRoleOnly) {
        report(file, "warning", "rls-no-policies",
          `Table "${t}" has RLS enabled but no policies are created in this migration. All non-service-role access will be denied — confirm this is intentional, or add it to serviceRoleOnlyTables in security-lint.config.json.`);
      }
      continue;
    }
    const cmds = new Set(polices.map((p) => p.cmd));
    if (!cmds.has("all") && !isServiceRoleOnly && !isPublicRead) {
      const missing = ["select", "insert", "update", "delete"].filter((c) => !cmds.has(c));
      if (missing.length && missing.length < 4) {
        report(file, "warning", "policy-incomplete-cmds",
          `Table "${t}" has policies for [${[...cmds].join(", ")}] but none for [${missing.join(", ")}]. Without a matching policy those operations are denied for all non-service-role callers — confirm this is intentional, or add it to publicReadTables/serviceRoleOnlyTables in security-lint.config.json.`);
      }
    }
  }

  // ── Sensitive-column GRANTs ────────────────────────────────────────────────
  const grantRegex =
    /grant\s+select\s*\(([^)]+)\)\s+on\s+(?:table\s+)?(?:public\.)?([a-z0-9_]+)\s+to\s+([^;]+);/gi;
  while ((m = grantRegex.exec(sql)) !== null) {
    currentLine = lineAt(sql, m.index);
    const cols = m[1].toLowerCase();
    const grantees = m[3].toLowerCase();
    const exposed = SENSITIVE_COLUMNS.filter((c) => cols.includes(c));
    const toUntrusted =
      grantees.includes("anon") ||
      grantees.includes("authenticated") ||
      grantees.includes("public");
    if (exposed.length && toUntrusted) {
      report(file, "error", "sensitive-column-grant",
        `GRANT exposes sensitive column(s) [${exposed.join(", ")}] to ${grantees.trim()}. These columns must remain service-role only.`);
    }
  }
}

const files = listFiles();
if (files.length === 0) {
  console.log("security-lint: no migration files to scan.");
  process.exit(0);
}

console.log(`security-lint: scanning ${files.length} migration file(s)...`);
for (const f of files) lintFile(f);

if (findings.length === 0) {
  console.log("✅ No security issues found in migrations.");
  process.exit(0);
}

const errors = findings.filter((f) => f.severity === "error");
const warnings = findings.filter((f) => f.severity === "warning");

const inGitHub = !!process.env.GITHUB_ACTIONS;
const SEVERITY_ORDER = { error: 0, warning: 1 };
const ICON = { error: "❌", warning: "⚠️ " };

// Group findings by rule so reviewers see "all the foo-bar violations"
// together instead of intermixed across rules.
const byRule = new Map();
for (const f of findings) {
  if (!byRule.has(f.rule)) byRule.set(f.rule, []);
  byRule.get(f.rule).push(f);
}
const rules = [...byRule.keys()].sort((a, b) => {
  const sevA = SEVERITY_ORDER[byRule.get(a)[0].severity];
  const sevB = SEVERITY_ORDER[byRule.get(b)[0].severity];
  if (sevA !== sevB) return sevA - sevB;
  return a.localeCompare(b);
});

for (const rule of rules) {
  const group = byRule.get(rule);
  const sev = group[0].severity;
  // GitHub Actions collapsible group + machine-readable annotation per finding
  // so they show inline on the PR's "Files changed" view.
  if (inGitHub) console.log(`::group::${ICON[sev]} ${rule} (${group.length})`);
  else console.log(`\n${ICON[sev]} ${rule}  (${group.length} ${sev}${group.length === 1 ? "" : "s"})`);

  for (const f of group) {
    const loc = f.line ? `${f.file}:${f.line}` : f.file;
    console.log(`   • ${loc}`);
    console.log(`       ${f.message}`);
    if (inGitHub) {
      // ::error file=path,line=N,title=rule::message  (escape \n,%,:,)
      const esc = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
      const cmd = sev === "error" ? "error" : "warning";
      const lineAttr = f.line ? `,line=${f.line}` : "";
      console.log(`::${cmd} file=${f.file}${lineAttr},title=${rule}::${esc(f.message)}`);
    }
  }
  if (inGitHub) console.log("::endgroup::");
}

console.log(
  `\nsecurity-lint: ${errors.length} error(s), ${warnings.length} warning(s) ` +
  `across ${rules.length} rule(s). (fail-on=${failOn})`,
);

let shouldFail = false;
if (failOn === "error") shouldFail = errors.length > 0;
else if (failOn === "warning") shouldFail = findings.length > 0;
// failOn === "never" → always exit 0
process.exit(shouldFail ? 1 : 0);
