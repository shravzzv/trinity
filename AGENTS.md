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
