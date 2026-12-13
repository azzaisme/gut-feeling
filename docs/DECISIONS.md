# Project decisions (from the owner, 2026-12-12)

These override defaults where the spec is silent. The spec is `docs/SPEC.md` (sections 0–20).

- **Deploy:** GitHub Action deploys to itch.io with butler on push to `main` (plus manual dispatch).
  Secrets: `ITCH_KEY` (butler API key) and `ITCH_URL` (already `user/game` form). Channel: `html5`.
- **Release cadence:** merge to `main` (and therefore deploy) at the end of each milestone M0–M8 that passes its acceptance tests.
- **OpenGame:** quality gate only — use the `opengame-performance` skill and `opengame check` against platform limits. Do **not** deploy to opengame.io.
- **Performance:** hard floor 30 fps on average laptops (integrated GPU, Low/Medium). Performance beats visual fidelity whenever they conflict. Spec §15.4 targets otherwise apply.
- **Assets:** original/procedural by default; CC0 assets allowed if reachable, each logged in `ASSETS.md`.
- **Workflow:** work proceeds in sequential sub-sessions, one per work package; each is reviewed and merged into `claude/laughing-euler-5dhwwo`, then to `main` at milestone end.

## Update 2026-12-13 — art fidelity first (M10)
- Owner: "We can lower visuals later. Right now, make it perfect." For M10 the goal is matching `docs/reference/art-target.png` as closely as possible.
- The draw-call/triangle budgets from M7/M9 are suspended for the **High** tier (default for M10 screenshots). Keep the quality tiers working so visuals can be lowered later: Low must still exist and stay reasonably cheap; Medium may grow.
- Still required: no new shader compilation during play, no external assets at runtime, all gameplay/state readability preserved, no player health bar.
