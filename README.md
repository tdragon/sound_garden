# Sound Garden

A static, beginner-friendly listening game. This first ticket provides the silent garden interface and input events. Sound playback, lessons and saved progress follow in separate tickets. The garden needs no account or microphone.

## Start locally

Use Node.js 24 with npm. From the project root, install the locked dependencies and start Vite in this order.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints (usually http://127.0.0.1:5173/). Press Ctrl+C to stop the server. Use `npm run build` to type-check and create the static site in `dist/`.

## Controls

Select **Listen**, then **Wake the birds**. Tap a nest or press 1 or 2 to audition its current position. **Choose** confirms the last audition. Touch down on the stump or press Space when it has focus. Tab and Shift+Tab move focus, Enter activates buttons and the arrow keys adjust the volume slider. R replays, S toggles slower playback, M mutes or unmutes, and Escape pauses or resumes. Count-in vibration is optional on supported devices.

During the four-beat **Play with me** count-in, S toggles half speed without adding a beat. Resuming restores focus to the previous control when available, so you can press Space immediately if you paused on the stump.

## Focused checks

Install Chromium once with `npx playwright install chromium`. Playwright starts its own local server on port 4173 (override with `GARDEN_PORT`). The startup check installs a clean temporary copy and opens it in Chromium.

```sh
npm test -- tests/controls.test.ts
npm run e2e -- tests/e2e/garden.spec.ts
npm run test:count-in
node --test tests/startup.test.mjs
```

See [the game design](docs/sound-garden.md) for the release plan.
