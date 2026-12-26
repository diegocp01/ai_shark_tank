# Run AI Shark Tank from the G-Drive

Use the checkout on the mounted drive. Confirm the physical folder with `pwd -P`, then check `git status --short --branch` and `git remote -v`. The project is [diegocp01/ai_shark_tank](https://github.com/diegocp01/ai_shark_tank). The migration from Documents is complete and [PR #18](https://github.com/diegocp01/ai_shark_tank/pull/18) has merged.

## Start the studio

Use Node 20 or newer. On a fresh checkout or after a lockfile change, run `npm ci`. For a scripted screening, run the following from the repository root.

```sh
AI_SHARK_TANK_MODE=mock PORT=5050 npm start
```

Open [Barklight Labs, seed 1](http://127.0.0.1:5050/?mode=test&pitch=barklight&seed=1&quality=high) and choose **Watch episode**. To check which checkout is serving the page on macOS, use `lsof -nP -iTCP:5050 -sTCP:LISTEN` followed by `lsof -a -p <PID> -d cwd`.

## Keep local files safe

- The ignored `.env.local` can contain OpenAI and Anthropic credentials. A clone will omit it. Preserve the local copy and keep its values out of Git, screenshots and logs. A normal `npm start` can enable paid generation when keys are configured.
- Review local changes to the episode archive in `data/all-time-stats.json` before pulling or publishing. Keep a backup when moving the checkout. The development launcher uses its own ignored archive under `.claude/`.
- Use `npm run check`, `npm run test:node` and `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` for offline checks. The browser suite starts a separate mock server with a temporary archive. Provider calls are unnecessary for development and visual review.

See the [README](README.md) for the episode controls, cast viewer and asset workflow.
