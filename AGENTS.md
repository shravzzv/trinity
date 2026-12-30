# Trinity

## Project context

Trinity is an offline-capable personal health tracking
application built with Next.js, TypeScript, shadcn/ui,
IndexedDB, and Supabase.

Read README.md for an overview of the project.

## Engineering principles

- Prefer simplicity over unnecessary abstraction.
- Follow established conventions in the codebase.
- Favor small, cohesive functions with clear responsibilities.
- Use descriptive names that communicate intent.
- Avoid unrelated changes and speculative refactoring.
- Introduce new dependencies only when justified.

## Documentation

- Follow Google TypeScript style guidelines where applicable.
- Document meaningful contracts, assumptions, invariants,
  and non-obvious behavior using JSDoc.
- Prefer documentation that explains intent rather than
  restating the implementation.

## Architecture

- Preserve separation between application domains.
- Preserve Trinity's offline-first behavior.
- Persist local changes before requesting synchronization.
- Consider synchronization conflicts, race conditions,
  and data integrity when modifying persistence logic.
- Reuse existing components and utilities where appropriate.

## Testing

- Add or update tests for new or modified behavior.
- Add regression tests when fixing bugs.
- Run relevant tests and other applicable validation checks.
- Report failures honestly, including checks that could
  not be performed.

## Security and data integrity

- Never commit credentials or secrets.
- Do not modify production data or apply remote database
  migrations without explicit approval.
- Do not perform destructive operations without approval.

## Collaboration

- Make reasonable implementation decisions independently.
- Ask for clarification when ambiguity materially affects
  intended behavior, architecture, or data integrity.
- Communicate consequential decisions and assumptions.
- Summarize changes and verification results upon completion.
- Do not commit, push, merge, or deploy without authorization.

## Trinity implementation guidelines

- Keep domain logic in `lib/`, shared types in `types/`, and stateful
  workflows in `hooks/`. Use `providers/` to share state across components.
- Name measurements with their units (e.g. `weightKg`). Document units,
  ordering, and missing values in JSDoc for public APIs.
- Await local writes before calling `requestSync()`. Keep tracking usable
  offline and preserve pending changes across reloads and failed uploads.
- Keep coordination between browser storage and Supabase in `lib/sync.ts`.
  Preserve deletion tombstones and never mark a record as synced if it
  changed during upload.
- Mirror source paths in `__tests__/` for Jest. Cover user flows in `e2e/`
  with Playwright. For sync changes, test retries, concurrent edits, and
  deletions while offline.
- Scope remote data access to the authenticated user. Keep Supabase row
  level security intact and exclude health data and tokens from logs.
- Decide routine implementation details independently. Obtain explicit
  authorization before destructive operations, commits, pushes, merges,
  or deployments.
