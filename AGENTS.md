<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# Database changes

- Change the schema or stored data only through a new entry at the end of `MIGRATIONS` in `apps/frontend/src-tauri/src/db.rs`. Never edit or reorder existing entries, and never alter tables anywhere else.
- Never migrate an existing file without the user's confirmation. `db::open` must keep failing with `MigrationRequired`; only `db::open_and_migrate` migrates, after the user confirmed in `migration-dialog.tsx`.
- Always save a copy first (`backup::create_before_update`) and tell the user its name. Updating without one may only be offered after saving it failed. With each new migration, add the latest release to `LAST_APP_VERSIONS` in `db.rs`: it is the version in the name of the copy.
- Test each migration with a database from the version before it, and say in the release notes that the file will be updated.
