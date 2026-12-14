# Gut Feeling — local Codex handoff

Read this first. This is Aaron's high-end PC Three.js first-person factory restoration game for Tiny Worlds. The host is recovering after antibiotics. Keep the game about exploration, living production chains, tradeoffs and restoration. Keep the three save slots compatible. The intended look is wet, organic and playful with translucent tissue and dripping mucus.

## Start here

The immediate task is to onboard ElevenLabs locally and audition a warm, slightly weary Australian man as the autonomic nervous system. Imagine an experienced night nurse speaking quietly to a colleague, relieved someone finally turned up. Let him care about this family. Avoid announcer delivery, exaggerated accents and constant punchlines.

1. Work on this local branch. Use Node 24, npm ci and npm test. Read the recording section in README.md and scripts/record.mjs. The SDK is a dev dependency only.
2. Run npx -y @elevenlabs/cli@latest onboard init on this computer. Follow secure local browser approval. The cloud session could not receive a callback. No credential was carried across. Never request a key in chat, read or print .env, commit secrets or put them into browser code. Verify using the CLI onboarding check.
3. Run node scripts/record.mjs plan. With permission, identify a suitable saved voice. Ask Aaron before spending credits. Record only the three-line audition first, then play the local MP3s for review. The audition totals 340 characters. Let Aaron approve the voice and performance before the full run. The 126 lines total 11,099 characters including the audition. Local cached takes are reused. No ElevenLabs audio has been generated yet. The game uses local English speech synthesis or captions until matching recordings are installed.
4. Keep all takes private. Do not publish recordings, push to a public branch, or trigger the main branch itch.io deployment without explicit approval for the finished recordings. Check usage rights first. The public GitHub repo is azzaisme/gut-feeling.

## Current game and remaining work

The new snapshot adds eight factory districts beyond the original four, forty relic projects, forty story memories, optional caches, local supply and environmental differences, persistent rewards, a map, sonar, starter networks, and new dialogue. Press Y for expeditions, M for the core atlas and J for narrator replay. A cave can be left and resumed. The factory keeps running in the cave.

All 49 Node tests, the 12-district Three.js scene checks and the existing shader checks passed in the build workspace. The recording tests use mock audio. All cave routes were traversed programmatically. The first two supply objectives ran in 60 and 240 simulated seconds with starter networks. The later test fixtures inject stock and work time to isolate completion rules. No one has verified a 15–20 hour playthrough. Measure it rather than relying on mission count.

After recording, playtest the new UI and pointer lock on a real desktop GPU. Check the hollow materials, first visit and return, inventory delivery, a save/reload underground, three-slot export/import, host progression, and late-game economy under bloom. Prioritise meaningful differences between hollows, traversal tools and decisions that affect later districts. The current layout is a procedural maze with a common signal mechanic, and the factories reuse four base panoramas. Avoid padding the playtime with timers. Check README.md for build instructions. Older status and release notes describe previous milestones.
