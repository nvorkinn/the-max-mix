# Notes for coding agents

## Tests

Before adding or changing a test, read the test map in `e2e/README.md`.

- Pick the layer by what the test checks:
  - logic, timers, cooldown waits, polling, saves, request counts: a unit test (vitest, fake timers);
  - how one screen or component looks, fits or is laid out: a visual test beside the component (`*.visual.test.tsx`);
  - a user journey across the app that needs the built app or a real browser API: e2e.
- Extend the feature's existing spec and journey before adding a test. A new e2e test needs a sentence in the pull
  request description saying why neither a unit nor a visual test can check it.
- E2E runs at 1280x800 only, with one feature tag per spec, no tests built in loops, and no page clock to check a
  timer's value.
- Moving a test to another layer: add the new test first, delete the old one after it, and list each pair in the pull
  request description.
- Update the test map in the same pull request as the tests. `scripts/e2e-areas.test.ts` fails if a spec file is
  missing from it.
- Don't run the full suites locally before opening a pull request; CI runs them.
