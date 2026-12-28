# Agent notes

Before pushing or opening a pull request, run the check CI runs:

```sh
node scripts/test.mjs --coverage
```

A passing subset of tests is not enough. The job fails when a module drops under the minimums in `scripts/tests/coverage.json`. Do not lower a minimum to make a change pass; cover the new lines, or leave the change unpushed. Known `# bug:` todos are already allowed. A new failure is not.

After the push, run `gh pr checks` and do not call the work done while a check is failing.
