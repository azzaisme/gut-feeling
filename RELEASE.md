# RELEASE — GUT FEELING (itch.io submission sheet)

Everything needed to publish the HTML build on itch.io. **Nothing is uploaded by the agent**: the
owner's GitHub Action (`.github/workflows/deploy.yml`) pushes `dist/` to itch.io with butler when a
milestone is merged to `main`; the manual alternative is uploading `Gut_Feeling_itch.zip` yourself.

## Title

**GUT FEELING**

## Short description (itch "short description or tagline", ≤ 100 characters)

> Regrow a devastated gut microbiome with living machines in a first-person biological factory game.

## Long description

A tiny repair engineer lands inside a human recovering from a nasty gut infection. The treatment
knocked back the invaders — and most of the friendly microbes with them. Grow living machines,
connect them with membranes, feed colonies, buffer meals, drinks, sleep and stress, call in white
blood cells against lingering pathogens, and teach valves to manage the ecosystem on their own.
Four handcrafted regions (Safe Niche, Villus Forest, Fermentation Basin, Distal Colon) plus the Waste
Outlet, six stages, a six-minute final resilience test with checkpoint retry, a real ending and an
endless sandbox afterwards. No guns, no grind: a first campaign takes roughly 45–70 minutes.

Runs in the browser (WebGL 2, keyboard and mouse). Everything — models, shaders, music and sound —
is generated in code; the whole game is a ~320 KB download.

## Controls

| Action | Default key |
|---|---|
| Move / look | WASD or arrow keys / mouse |
| Sprint / jump | Shift (toggle option in Settings) / Space |
| Grow (quick slots) | 1–8 or mouse wheel, left click to place, R rotates, right click cancels |
| Build catalogue | B |
| Link membranes | F, then click an output port and a matching input |
| Inspect / interact | E |
| Remove / undo | X / Z |
| Diagnostics overlay | Tab |
| Neural log / map / adaptations | J / M / N |
| Pause, release the mouse, Save / Load | Esc |

Every key except Esc and 1–8 can be remapped in Settings → Keys. Click the game once to start audio
and capture the mouse; press Esc to get the cursor back at any time.

## Content disclaimer

**A stylised fictional digestive ecosystem; not medical advice.** Meals, events and recovery numbers
are game balance, not health or nutrition guidance. The game depicts a stylised, non-graphic
digestive interior (no gore). If you are unwell, talk to a medical professional.

## Credits text

> GUT FEELING — an original first-person biological factory game.
> Design, code and procedural art and audio: the Gut Feeling team.
> Every model, texture, shader, icon, silhouette, sound and piece of music is original and generated
> in code; no third-party art, fonts or audio are bundled (see ASSETS.md).
> Built with three.js (MIT), Vite (MIT) and TypeScript (Apache-2.0).
> A stylised fictional digestive ecosystem; not medical advice.

## Saves — what players should know (put this in the page body too)

Progress is saved in **this browser only** (IndexedDB for this site; three manual slots, an autosave
every minute of play and at every stage, and a pre-final-test checkpoint). Clearing site data,
private/incognito windows or another browser/computer will not have the saves. Use **Esc → Save /
Load → Export** to download a save file and **Import…** to bring it back.

## itch.io page setup (owner)

1. **Kind of project:** HTML.
2. **Uploads:** `Gut_Feeling_itch.zip` (built by `npm run build && npm run zip`, or downloaded as the
   `Gut_Feeling_itch` artifact of a CI run), and tick **“This file will be played in the browser”**.
   When the deploy Action pushes with butler (`channel html5`), mark that upload as playable in the
   browser the first time.
3. **Embed options:** viewport **1280 × 720** (or larger, 16:9); tick **Fullscreen button**; leave
   **Mobile friendly** unticked (keyboard and mouse only); scrollbars off.
4. **SharedArrayBuffer support:** **off** (the game does not need cross-origin isolation).
5. **Frame options:** “Click to launch in fullscreen” is optional; the game already asks for a click
   before it captures the mouse and starts audio.
6. **Genre / tags (suggestions):** Simulation, Strategy; factory, biology, first-person, relaxing,
   procedural, 3D, tiny-worlds.
7. **Content:** no age-restricted content; add the disclaimer above to the description.
8. **Pricing:** your choice (no paid services or accounts are used by the game).
9. Save as **Draft**, open the page, play for a minute (mouse capture, Esc, Save, reload, Continue),
   then set the visibility to Public.

## Technical facts for the page

- Static HTML5 build: `index.html` at the ZIP root, relative asset URLs, 4 files (one JS bundle,
  one CSS file, an empty asset folder marker). No server, account, analytics or external request
  (verified by an automated test that blocks the network during play).
- Browser: a current desktop Chrome / Edge / Firefox with WebGL 2. Tested automatically on Chromium
  (Google Chrome for Testing 158) in a cross-origin sandboxed iframe like itch's player; Firefox and
  Safari are listed as untested/best-effort in README.md. Minimum usable window 1280 × 720.
- Performance: Low / Medium / High quality presets plus adaptive resolution; Low is the default
  recommendation for integrated graphics.
