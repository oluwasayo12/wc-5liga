# Welcome to your Lovable project

TODO: Document your project here

## Security lint for Supabase migrations

Every commit that touches `supabase/migrations/**` is checked by
`scripts/security-lint-migrations.mjs` — locally via the pre-commit hook
(`.githooks/pre-commit`, installed by `npm install`) and again in CI
(`.github/workflows/security-lint.yml`).

### Required CI check (branch protection)

The `Security Lint` workflow runs on **every** pull request and on every
push to `main`. It does its own diff so it exits 0 quickly when no
migrations changed, which means the check name `Lint Supabase migrations`
is reported on every PR — making it safe to mark as a **required status
check** in branch protection.

To enforce that no migration can be merged without passing the lint:

1. GitHub → repo **Settings** → **Branches** → **Branch protection rules**
2. Add or edit the rule for `main` (and any release branches)
3. Enable **Require status checks to pass before merging**
4. Search for and add: **`Lint Supabase migrations`**
5. (Recommended) Also enable **Require branches to be up to date before
   merging** so the check runs against the merged state
6. (Recommended) Enable **Do not allow bypassing the above settings** so
   even repo admins can't merge around it

The workflow is intentionally not path-filtered — a path-skipped workflow
reports no status, which can let PRs merge around a "required" check.
Always-running with an internal diff is the pattern that closes that gap.


### Running locally

The hook is wired up automatically on `npm install` (the `prepare` script
runs `node scripts/install-git-hooks.mjs`, which sets
`git config core.hooksPath .githooks`). If hooks aren't firing, re-run:

```bash
npm install                        # or:
node scripts/install-git-hooks.mjs
```

Manual invocations:

```bash
# Scan every migration under supabase/migrations/
npm run security:lint

# Scan only migrations changed vs a base ref (what CI does on PRs)
node scripts/security-lint-migrations.mjs --since=origin/main
node scripts/security-lint-migrations.mjs --since=HEAD~1

# Strict mode: fail on warnings too (useful before opening a PR)
node scripts/security-lint-migrations.mjs --fail-on=warning

# Report-only mode: print findings, always exit 0
node scripts/security-lint-migrations.mjs --fail-on=never
```

Default is `--fail-on=error`: error-level findings exit 1, warnings print
but don't fail. CI runs `--since=<base> --fail-on=error` so warnings show
up in the workflow log without blocking merge.

### Bypassing the check

The hook is a guardrail, not a gate of last resort — CI will re-run with
the same rules and block the PR if you skip it locally.

```bash
# Skip the pre-commit hook for one commit (CI will still run)
git commit --no-verify -m "..."

# Silence a specific rule for a single migration file by adding a comment
# at the top of the .sql file:
-- security-lint-disable: rls-not-forced, policy-incomplete-cmds
```

The disable directive only suppresses the rules it names. Critical rules
(`table-missing-rls`, `definer-search-path`, `sensitive-column-grant`,
`alter-policy-with-check-true`, etc.) still fire — those should be fixed,
not muted. If a finding is a true false-positive for a recurring pattern,
update `scripts/security-lint.config.json` instead (see below).


All allowlists live in **`scripts/security-lint.config.json`**. They are
security-critical — review changes carefully and never relax them just to
make a red build go green.

```jsonc
{
  "definerAllowlist":      [...],   // SECURITY DEFINER fns callable from frontend
  "sensitiveColumns":      [...],   // never GRANT SELECT to anon/authenticated
  "publicReadTables":      [...],   // public catalogs (skip TO-PUBLIC + incomplete-cmds)
  "serviceRoleOnlyTables": [...]    // write-via-service-role-only (skip no-policies + incomplete-cmds)
}
```

### Updating the SECURITY DEFINER allowlist

`definerAllowlist` names the tiny set of `SECURITY DEFINER` functions
that are intentionally callable from the frontend (anon/authenticated). Any
function NOT in this set must come with an accompanying
`REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated` in the same migration.

Add a function to the allowlist **only if all of these are true**:

1. The function performs its own authorization checks internally
   (`auth.uid()` + a role/ownership lookup, or a server-issued token) before
   any data mutation. Audit the body line by line.
2. It already `SET search_path = public` (the linter enforces this — do not
   suppress the rule).
3. It cannot be called with attacker-controlled arguments to escalate
   privileges, leak data, or mutate rows the caller doesn't own.
4. There is no safe way to gate it with `REVOKE EXECUTE` + an edge function
   wrapper instead. Prefer the wrapper.

To add an entry:

1. Open `scripts/security-lint-migrations.mjs`.
2. Add the function name (lowercase, no schema prefix, no parens) to
   `definerAllowlist` in `scripts/security-lint.config.json`.
3. In the PR description, link the function definition and explain why each
   of the four conditions above holds.
4. Get a second reviewer to sign off — allowlist changes are
   security-sensitive and should never be merged solo.

To remove an entry: just delete the line. The next migration touching that
function will fail CI until you add a `REVOKE EXECUTE` statement, which is
exactly what we want.

### Updating the sensitive-column denylist

`sensitiveColumns` lists column names that must NEVER be exposed to
`anon` / `authenticated` / `PUBLIC` via a `GRANT SELECT (...)`. The current
list covers session tokens, PIN hashes/salts, device fingerprints, and
wallet balances.

When to **add** a column:

- It is a secret, credential, hash, salt, or token.
- It is a money/balance field that may only be mutated by the service role.
- It is PII whose exposure isn't already gated by an RLS policy on the row.

How to add safely:

1. Add the column name (lowercase, no table prefix) to `sensitiveColumns`
   in `scripts/security-lint.config.json`.
2. In the same PR, add the corresponding column-level `REVOKE` (and, where
   needed, an explicit `GRANT SELECT (col1, col2, ...)` listing only the
   safe columns) in a migration. Example pattern:
   ```sql
   REVOKE SELECT ON public.my_table FROM anon, authenticated;
   GRANT  SELECT (id, public_field_a, public_field_b)
     ON public.my_table TO anon, authenticated;
   ```
3. Verify Realtime: `postgres_changes` subscriptions honour column-level
   grants, so subscribers will silently stop receiving the redacted columns.
   Update any admin UI that depended on them to use a service-role edge
   function instead.

When to **remove** a column: only if the column itself is dropped from the
schema, or if a documented policy/architectural change makes the value
genuinely public (rare). Removing a name silently re-permits the column —
require the same two-reviewer sign-off as the DEFINER allowlist.

### Categorising tables (publicReadTables / serviceRoleOnlyTables)

Two more lists in `security-lint.config.json` mark tables that legitimately
deviate from the strict default rules so the linter doesn't shout about
intentional design.

**`publicReadTables`** — public catalogs (e.g. `players`, `gameweeks`,
`matches`). For these the linter:

- accepts `CREATE POLICY ... FOR SELECT USING (true)` without a `TO <role>`
  clause (skips `policy-targets-public-role` for that one policy)
- skips `policy-incomplete-cmds` (read-only-by-design — writes go through
  staff/admin policies which the linter still validates normally)

Add a table here only if every row is genuinely safe for unauthenticated
users to read. A column-level `REVOKE`/`GRANT` is still required for any
sensitive column on the same table.

**`serviceRoleOnlyTables`** — write-via-service-role-only tables (e.g.
`audit_logs`, `pipeline_runs`, `raw_player_stats`, the email queue tables).
For these the linter skips `rls-no-policies` and `policy-incomplete-cmds`
because all access is intentionally gated through edge functions running
with the service role (which bypasses RLS).

`rls-not-forced`, `table-missing-rls`, and the SECURITY DEFINER / sensitive-
column rules are **always** enforced, regardless of category.

### Per-file escape hatch

If a single migration legitimately needs to suppress one or more rules, add
a directive comment anywhere in the file:

```sql
-- security-lint-disable: rls-not-forced, policy-incomplete-cmds
```

Use sparingly and explain why in the same comment. The directive cannot
suppress `table-missing-rls`, `definer-search-path`, `definer-execute-grant`,
`policy-using-true-write`, or `sensitive-column-grant` safely — those are
hard errors and should be fixed, not muted.

> Technically the directive *can* name any rule ID, but reviewers should
> reject PRs that disable the hard-error rules above.

### Bypassing the hook

`git commit --no-verify` skips the pre-commit hook. Reserve it for
emergencies (e.g. fixing the linter itself); CI will still block the merge.

### Bypassing the hook

`git commit --no-verify` skips the pre-commit hook. Reserve it for
emergencies (e.g. fixing the linter itself); CI will still block the merge.
