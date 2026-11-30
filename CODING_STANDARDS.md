# Coding standards

Judgement calls for review. Linting, types, formatting and tests already cover what a tool can check; these rules cover what one can't.

## Tests

- **A fix's test goes red on the parent commit.** Each `fix:` commit carries a regression test that fails without the fix and passes with it. Check it: run the new or changed test against the commit's parent (`git stash`, or a worktree at `HEAD~1`). A test that passes on both proves nothing about the fix, often because its data makes the old and new behaviour agree. Report it with the data that would tell them apart.

## Accessibility

- **A labelled control's label carries its visible content.** An `aria-label` replaces a control's children for assistive tech, so every badge, tag or count shown inside the control appears in its label too, in the order they are shown (the Threat row's `rowLabel` in `apps/web/src/scripts/templates.ts` is the model). Report a hunk that adds visible content inside a labelled control without adding it to the label.
