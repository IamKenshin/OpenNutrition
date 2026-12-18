# DEPRECATED

Frozen reference code. Nothing here is maintained, built, linted, tested or deployed.

## `backend/node/`

The original NestJS 12 + TypeORM backend, replaced by the FastAPI service in `backend/`. It is
kept only so the old behavior can be read and compared while the Python port settles.

- **Not runnable as-is.** It relied on dependencies hoisted into the root `node_modules` by npm
  workspaces (the root no longer lists it as a workspace), and its `tsconfig.json` extends
  `../tsconfig.base.json`, a path that no longer resolves from here. Do not try to make it run.
- **Nothing may import from it.** No code, test, script or config outside `DEPRECATED/` should
  reference these files. ESLint and Prettier ignore this folder.
- **Last working state:** the git tag `node-final` marks the last commit where the Node backend
  lived at `backend/` and ran. To run it, check that tag out in a separate worktree:

  ```sh
  git worktree add ../opennutrition-node node-final
  ```

History follows the files (`git log --follow DEPRECATED/backend/node/src/main.ts`).
