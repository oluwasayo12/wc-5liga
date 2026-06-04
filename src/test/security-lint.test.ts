import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/**
 * Black-box tests for scripts/security-lint-migrations.mjs.
 *
 * Each test writes a synthetic migration into a fresh tmp dir laid out as
 * `supabase/migrations/*.sql`, then spawns the linter with that dir as cwd.
 * We assert on exit code + which rule IDs appear in stdout.
 */

const SCRIPT = resolve(__dirname, "../../scripts/security-lint-migrations.mjs");

let workspace: string;

function runLint(sql: string): { code: number; out: string } {
  const dir = mkdtempSync(join(workspace, "case-"));
  mkdirSync(join(dir, "supabase/migrations"), { recursive: true });
  writeFileSync(join(dir, "supabase/migrations/20260101000000_test.sql"), sql);
  const r = spawnSync("node", [SCRIPT], { cwd: dir, encoding: "utf8" });
  return { code: r.status ?? -1, out: (r.stdout || "") + (r.stderr || "") };
}

beforeAll(() => {
  workspace = mkdtempSync(join(tmpdir(), "seclint-"));
});
afterAll(() => {
  rmSync(workspace, { recursive: true, force: true });
});

// `players` and `audit_logs` are listed in security-lint.config.json under
// publicReadTables and serviceRoleOnlyTables respectively, so the linter
// applies the exemptions documented below.
describe("security-lint: allowlist & exemptions", () => {
  it("does not flag policy-targets-public-role for public-read SELECT-true policies", () => {
    const sql = `
      CREATE TABLE public.players (id uuid primary key, name text);
      ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.players FORCE ROW LEVEL SECURITY;
      CREATE POLICY "anyone read" ON public.players FOR SELECT USING (true);
    `;
    const { code, out } = runLint(sql);
    expect(out).not.toContain("policy-targets-public-role");
    expect(out).not.toContain("policy-incomplete-cmds");
    expect(code).toBe(0);
  });

  it("does not flag rls-no-policies for service-role-only tables", () => {
    const sql = `
      CREATE TABLE public.audit_logs (id uuid primary key, payload jsonb);
      ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
    `;
    const { out } = runLint(sql);
    expect(out).not.toContain("rls-no-policies");
    expect(out).not.toContain("policy-incomplete-cmds");
  });

  it("still flags policy-incomplete-cmds for an uncategorised table", () => {
    const sql = `
      CREATE TABLE public.uncategorised (id uuid primary key, owner uuid not null);
      ALTER TABLE public.uncategorised ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.uncategorised FORCE ROW LEVEL SECURITY;
      CREATE POLICY "s" ON public.uncategorised FOR SELECT TO authenticated USING (owner = auth.uid());
    `;
    const { out } = runLint(sql);
    expect(out).toContain("policy-incomplete-cmds");
  });

  it("respects per-file `-- security-lint-disable` directive", () => {
    const sql = `
      -- security-lint-disable: rls-not-forced, policy-incomplete-cmds
      CREATE TABLE public.thing (id uuid primary key, owner uuid not null);
      ALTER TABLE public.thing ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "s" ON public.thing FOR SELECT TO authenticated USING (owner = auth.uid());
    `;
    const { out } = runLint(sql);
    expect(out).not.toContain("rls-not-forced");
    expect(out).not.toContain("policy-incomplete-cmds");
  });

  it("does NOT let the disable directive suppress critical errors it doesn't name", () => {
    const sql = `
      -- security-lint-disable: rls-not-forced
      CREATE TABLE public.bad (id uuid primary key);
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("table-missing-rls");
    expect(code).toBe(1);
  });
});

describe("security-lint: clean migration", () => {
  it("passes when nothing risky is present", () => {
    const sql = `
      CREATE TABLE public.widgets (id uuid primary key, owner uuid not null);
      ALTER TABLE public.widgets ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.widgets FORCE ROW LEVEL SECURITY;
      CREATE POLICY "view own" ON public.widgets FOR SELECT TO authenticated USING (owner = auth.uid());
      CREATE POLICY "insert own" ON public.widgets FOR INSERT TO authenticated WITH CHECK (owner = auth.uid());
      CREATE POLICY "update own" ON public.widgets FOR UPDATE TO authenticated USING (owner = auth.uid()) WITH CHECK (owner = auth.uid());
      CREATE POLICY "delete own" ON public.widgets FOR DELETE TO authenticated USING (owner = auth.uid());
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("No security issues");
    expect(code).toBe(0);
  });
});

describe("security-lint: SECURITY DEFINER rules", () => {
  it("flags definer-search-path when SET search_path is missing", () => {
    const sql = `
      CREATE OR REPLACE FUNCTION public.no_path(_x int)
      RETURNS int LANGUAGE sql SECURITY DEFINER
      AS $$ SELECT _x $$;
      REVOKE EXECUTE ON FUNCTION public.no_path(int) FROM PUBLIC, anon, authenticated;
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("definer-search-path");
    expect(code).toBe(1);
  });

  it("flags definer-execute-grant when REVOKE is missing", () => {
    const sql = `
      CREATE OR REPLACE FUNCTION public.no_revoke(_x int)
      RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = public
      AS $$ SELECT _x $$;
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("definer-execute-grant");
    expect(code).toBe(1);
  });

  it("does not flag allowlisted functions (has_role)", () => {
    const sql = `
      CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role text)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
      AS $$ SELECT true $$;
    `;
    const { code, out } = runLint(sql);
    expect(out).not.toContain("definer-execute-grant");
    expect(code).toBe(0);
  });
});

describe("security-lint: table & RLS rules", () => {
  it("flags table-missing-rls", () => {
    const sql = `CREATE TABLE public.no_rls (id uuid primary key);`;
    const { code, out } = runLint(sql);
    expect(out).toContain("table-missing-rls");
    expect(code).toBe(1);
  });

  it("warns rls-not-forced when FORCE is missing", () => {
    const sql = `
      CREATE TABLE public.t (id uuid primary key);
      ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "p" ON public.t FOR SELECT TO authenticated USING (true);
    `;
    const { out } = runLint(sql);
    expect(out).toContain("rls-not-forced");
  });

  it("warns rls-no-policies when RLS is enabled but no policies exist", () => {
    const sql = `
      CREATE TABLE public.t (id uuid primary key);
      ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.t FORCE ROW LEVEL SECURITY;
    `;
    const { out } = runLint(sql);
    expect(out).toContain("rls-no-policies");
  });

  it("warns policy-incomplete-cmds when some commands are uncovered", () => {
    const sql = `
      CREATE TABLE public.t (id uuid primary key, owner uuid not null);
      ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.t FORCE ROW LEVEL SECURITY;
      CREATE POLICY "s" ON public.t FOR SELECT TO authenticated USING (owner = auth.uid());
      CREATE POLICY "i" ON public.t FOR INSERT TO authenticated WITH CHECK (owner = auth.uid());
    `;
    const { out } = runLint(sql);
    expect(out).toContain("policy-incomplete-cmds");
  });
});

describe("security-lint: policy-body rules", () => {
  it("flags policy-using-true-write for non-SELECT USING (true)", () => {
    const sql = `
      CREATE TABLE public.t (id uuid primary key);
      ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.t FORCE ROW LEVEL SECURITY;
      CREATE POLICY "open" ON public.t FOR ALL TO authenticated USING (true) WITH CHECK (true);
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("policy-using-true-write");
    expect(code).toBe(1);
  });

  it("flags policy-missing-with-check on INSERT", () => {
    const sql = `
      CREATE TABLE public.t (id uuid primary key, owner uuid not null);
      ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.t FORCE ROW LEVEL SECURITY;
      CREATE POLICY "i" ON public.t FOR INSERT TO authenticated;
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("policy-missing-with-check");
    expect(code).toBe(1);
  });

  it("flags policy-update-no-using on UPDATE without USING", () => {
    const sql = `
      CREATE TABLE public.t (id uuid primary key, owner uuid not null);
      ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.t FORCE ROW LEVEL SECURITY;
      CREATE POLICY "u" ON public.t FOR UPDATE TO authenticated WITH CHECK (owner = auth.uid());
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("policy-update-no-using");
    expect(code).toBe(1);
  });

  it("warns policy-targets-public-role when TO clause is missing", () => {
    const sql = `
      CREATE TABLE public.t (id uuid primary key);
      ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.t FORCE ROW LEVEL SECURITY;
      CREATE POLICY "p" ON public.t FOR SELECT USING (true);
    `;
    const { out } = runLint(sql);
    expect(out).toContain("policy-targets-public-role");
  });

  it("does not flag service-role-gated policies", () => {
    const sql = `
      CREATE TABLE public.t (id uuid primary key);
      ALTER TABLE public.t ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.t FORCE ROW LEVEL SECURITY;
      CREATE POLICY "svc" ON public.t FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
    `;
    const { out } = runLint(sql);
    expect(out).not.toContain("policy-missing-with-check");
    expect(out).not.toContain("policy-update-no-using");
    expect(out).not.toContain("policy-targets-public-role");
  });
});

describe("security-lint: sensitive-column GRANTs", () => {
  it("flags GRANT SELECT exposing session_token to authenticated", () => {
    const sql = `
      CREATE TABLE public.sessions (id uuid primary key, session_token text);
      ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.sessions FORCE ROW LEVEL SECURITY;
      CREATE POLICY "p" ON public.sessions FOR SELECT TO authenticated USING (true);
      GRANT SELECT (id, session_token) ON public.sessions TO authenticated;
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("sensitive-column-grant");
    expect(code).toBe(1);
  });

  it("does not flag GRANT SELECT of safe columns only", () => {
    const sql = `
      CREATE TABLE public.sessions (id uuid primary key, session_token text);
      ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.sessions FORCE ROW LEVEL SECURITY;
      CREATE POLICY "p" ON public.sessions FOR SELECT TO authenticated USING (true);
      GRANT SELECT (id) ON public.sessions TO authenticated;
    `;
    const { out } = runLint(sql);
    expect(out).not.toContain("sensitive-column-grant");
  });
});

describe("security-lint: ALTER POLICY", () => {
  it("flags ALTER POLICY ... USING (true)", () => {
    const sql = `ALTER POLICY "user reads own" ON public.entries TO authenticated USING (true);`;
    const { code, out } = runLint(sql);
    expect(out).toContain("alter-policy-using-true");
    expect(code).toBe(1);
  });

  it("flags ALTER POLICY ... WITH CHECK (true)", () => {
    const sql = `ALTER POLICY "user writes own" ON public.entries TO authenticated WITH CHECK (true);`;
    const { code, out } = runLint(sql);
    expect(out).toContain("alter-policy-with-check-true");
    expect(code).toBe(1);
  });

  it("flags ALTER POLICY ... TO PUBLIC (warning, does not fail)", () => {
    const sql = `ALTER POLICY "p" ON public.entries TO PUBLIC USING (user_id = auth.uid());`;
    const { code, out } = runLint(sql);
    expect(out).toContain("alter-policy-targets-public");
    expect(code).toBe(0);
  });

  it("does not flag ALTER POLICY USING (true) on a publicReadTables entry", () => {
    const sql = `ALTER POLICY "anyone read" ON public.players TO authenticated USING (true);`;
    const { out } = runLint(sql);
    expect(out).not.toContain("alter-policy-using-true");
  });

  it("does not flag a benign ALTER POLICY (rescoping role target)", () => {
    const sql = `ALTER POLICY "user reads own" ON public.entries TO authenticated USING (user_id = auth.uid());`;
    const { code, out } = runLint(sql);
    expect(out).not.toContain("alter-policy-using-true");
    expect(out).not.toContain("alter-policy-with-check-true");
    expect(out).not.toContain("alter-policy-targets-public");
    expect(code).toBe(0);
  });

  it("respects the per-file disable directive for ALTER POLICY rules", () => {
    const sql = `
      -- security-lint-disable: alter-policy-using-true
      ALTER POLICY "p" ON public.entries TO authenticated USING (true);
    `;
    const { code, out } = runLint(sql);
    expect(out).not.toContain("alter-policy-using-true");
    expect(code).toBe(0);
  });
});

describe("security-lint: publicReadTables hardening", () => {
  it("flags a non-SELECT CREATE POLICY on a publicReadTables entry", () => {
    // `players` is in publicReadTables (read-only catalog).
    const sql = `
      CREATE POLICY "anyone insert" ON public.players
        FOR INSERT TO authenticated WITH CHECK (true);
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("public-read-table-write-policy");
    expect(code).toBe(1);
  });

  it("flags a SELECT policy on a publicReadTables entry that carries WITH CHECK", () => {
    const sql = `
      CREATE POLICY "weird" ON public.players
        FOR ALL TO authenticated USING (true) WITH CHECK (true);
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("public-read-table-with-check");
    expect(out).toContain("public-read-table-write-policy");
    expect(code).toBe(1);
  });

  it("flags ALTER POLICY adding WITH CHECK on a publicReadTables entry", () => {
    const sql = `
      ALTER POLICY "anyone read" ON public.players
        TO authenticated USING (true) WITH CHECK (true);
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("public-read-table-with-check");
    expect(code).toBe(1);
  });

  it("does not flag a plain SELECT-only policy on a publicReadTables entry", () => {
    const sql = `
      CREATE TABLE public.players (id uuid primary key, name text);
      ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.players FORCE ROW LEVEL SECURITY;
      CREATE POLICY "anyone read" ON public.players FOR SELECT USING (true);
    `;
    const { code, out } = runLint(sql);
    expect(out).not.toContain("public-read-table-write-policy");
    expect(out).not.toContain("public-read-table-with-check");
    expect(code).toBe(0);
  });
});

describe("security-lint: public-read-table-write-policy regression matrix", () => {
  // `players` is configured in publicReadTables — every non-SELECT command
  // on it must trip public-read-table-write-policy and fail the build.
  const cases: Array<{ cmd: string; sql: string }> = [
    {
      cmd: "INSERT",
      sql: `CREATE POLICY "p_ins" ON public.players
              FOR INSERT TO authenticated WITH CHECK (true);`,
    },
    {
      cmd: "UPDATE",
      sql: `CREATE POLICY "p_upd" ON public.players
              FOR UPDATE TO authenticated USING (true) WITH CHECK (true);`,
    },
    {
      cmd: "DELETE",
      sql: `CREATE POLICY "p_del" ON public.players
              FOR DELETE TO authenticated USING (true);`,
    },
    {
      cmd: "ALL",
      sql: `CREATE POLICY "p_all" ON public.players
              FOR ALL TO authenticated USING (true) WITH CHECK (true);`,
    },
  ];

  for (const { cmd, sql } of cases) {
    it(`fails build for FOR ${cmd} policy on a publicReadTables entry`, () => {
      const { code, out } = runLint(sql);
      expect(out).toContain("public-read-table-write-policy");
      expect(out).toContain("players");
      // Sanity: the rule message names the offending command.
      expect(out).toContain(`FOR ${cmd}`);
      expect(code).toBe(1);
    });
  }

  it("does not flag public-read-table-write-policy for FOR SELECT (control)", () => {
    const sql = `CREATE POLICY "p_sel" ON public.players FOR SELECT USING (true);`;
    const { code, out } = runLint(sql);
    expect(out).not.toContain("public-read-table-write-policy");
    expect(code).toBe(0);
  });

  it("still flags public-read-table-write-policy even with the disable directive for an unrelated rule", () => {
    // Disabling something else must NOT silence this rule.
    const sql = `
      -- security-lint-disable: rls-not-forced
      CREATE POLICY "p_ins" ON public.players
        FOR INSERT TO authenticated WITH CHECK (true);
    `;
    const { code, out } = runLint(sql);
    expect(out).toContain("public-read-table-write-policy");
    expect(code).toBe(1);
  });
});
