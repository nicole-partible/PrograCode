# How we work

## Branches

| Branch | What it holds | Who merges into it |
| --- | --- | --- |
| `main` | The version people use. Always works. | `develop` (a release) or `hotfix/*` |
| `develop` | Finished work waiting for the next release. | `feature/*`, `fix/*`, `docs/*`, `chore/*` |
| `feature/<name>` | One new thing a learner can do. | |
| `fix/<name>` | One bug. | |
| `docs/<name>` | Writing only. | |
| `chore/<name>` | Tools, settings, dependencies. | |
| `hotfix/<name>` | An urgent repair to `main`. Merge it back into `develop` too. | |

```
main     ●─────────────────────────●  release
          \                       /
develop    ●────●────●────●──────●
            \  / \  / \  /
feature/*    ●●   ●●   ●●
```

## Making a change

1. Start from an up-to-date `develop`:

   ```bash
   git switch develop
   git pull
   git switch -c feature/short-name
   ```

2. Commit in small steps. Start each message with its type:

   ```
   feat: show loop rounds in the runner
   fix: keep the guide open while typing a string
   docs: explain the hint levels
   chore: update vite
   test: cover nested loops
   ```

3. Check it before you push:

   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```

4. Push, then open a pull request into `develop`. GitHub runs the same four checks.

5. Merge once the checks pass, then delete the branch.

## Adding a language

1. Add its id to `LanguageId` in `src/languages/types.ts`.
2. Make a folder in `src/languages` with an `index.ts` that exports a `Language`. The comments in `types.ts` say what each part is for.
3. Add it to the list in `src/languages/index.ts`. The picker shows it from there.
4. Add it to `src/languages/languages.test.ts`, which checks every guide and example, and to the programs in `src/drawings/program.test.ts`, which checks that every line gets a good drawing.
5. If it has a syntax no other language has, draw it in `src/drawings`. The tests there fail until every syntax has a drawing.

A language with `{ }` and `;` can reuse `src/languages/clike`: describe how it differs in `dialects.ts` and `library.ts`. Save the output of its real compiler in `clike/programs`, so the tests can compare.

## Releasing

Open a pull request from `develop` into `main`. After it merges, tag it:

```bash
git switch main
git pull
git tag v0.1.0
git push origin v0.1.0
```
