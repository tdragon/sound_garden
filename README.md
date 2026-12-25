# Sound Garden

A static, beginner-friendly listening game. The garden opens silently on every visit. You can play without an account or microphone access.

## Start locally

Use Node.js 24 with npm. From the project root, install the locked dependencies and start Vite in this order.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints (usually http://127.0.0.1:5173/). Press Ctrl+C to stop the server. Use `npm run build` to type-check and create the static site in `dist/`.

## Controls

Select **Listen** to hear a quiet chirp. On entry and after each unmute, **Listen** caps the volume at 10% and keeps any quieter setting. After two seconds of silence, adjust the level and select **Again** to hear it once more, or select **Wake the birds**. If you hear nothing, check the volume and mute controls in the garden, browser tab and device.

Listen to the visitor call twice, then the left and right birds reply. When the guide asks which bird sang it back, tap a nest or press 1 or 2 to hear it again. **Choose** confirms the last audition.

Touch down on the stump or press Space when it has focus. Tab and Shift+Tab move focus, Enter activates buttons and the arrow keys adjust the volume slider. R replays, S toggles slower playback, M mutes or unmutes, and Escape pauses or resumes. Count-in vibration is optional on supported devices.

During the four-beat **Play with me** count-in, S toggles half speed without adding a beat. Resuming a walk or an echo, or leaving **Timing** during one, puts focus on the stump, so Space taps right away. Elsewhere, resuming restores focus to the previous control when available.

## Pulse and rhythm

After the birds, walk with the beetle and echo the woodpecker on the stump. **Footsteps** plays eight steps alone before another try, and **Slower** at a result retries at half speed. After a round the stump keeps focus, so Space never presses Next by accident. Shift+Tab reaches Next.

Taps are scored only after **Timing** is calibrated for the current input and output. Without it you still hear both versions, and nothing counts as a pass or a miss. During a woodpecker lesson, **Timing > Untimed pattern** lets you enter one knock or rest per step at any pace. Stage 3 has eight unfamiliar bars. Once all eight are used, older ones return as new items.

## Concert and mix

After the echo, **Start** counts in the whistle, buzz and woodpecker for one bar. Mute the woodpecker, hear the birds alone, unmute it and press **Replay**. The garden waits at every step, and a wrong mute plays so you can hear it and undo it. **Play with me** performs whatever is left and marks the finish as guided.

**Mix** loops all three. Pick a creature, then **Try next pattern** plays its other pattern for one bar and **Swap** keeps it. Both start on the next bar, and so does **Restore**, which clears Solo, part mutes and swaps but keeps your volume. A press in the last 100 ms of a bar waits for the bar after it. The mix survives Pause, Timing and master mute. After unmuting, **Listen** offers a button back to where you were.

## Return visits and reviews

Answers, used examples, stage results, review dates, the latest activity, the mix and the vibration choice are stored in this browser. The garden still opens silently, at 10% volume. After **Listen** it offers a due review, or a button back to the latest activity. A sound that was already playing when you left is replaced and never counts as an answer. Clearing the site's data resets the garden. If the browser blocks storage, progress lasts until the page closes. Play in one tab at a time, because two tabs in the same stage overwrite each other's answers.

Each stage sets reviews for days 1, 3 and 7 after its first completed lesson. For Stage 1 that is the opening bird pair, for Stages 2 and 3 the first round in that stage that is not a miss. Guided rounds count, and so do rounds without calibrated timing if you tapped. The opening walk and echo set no dates.

A visit offers one round, the oldest one due, and a stage never repeats a round on the same day. Only the first answer counts. After a miss or **Play with me** the round returns the next day with a new example, and the later ones stay. An answer without calibrated timing finishes the round, because it cannot be judged. Reviews never count toward a stage's result.

## Focused checks

Install Chromium once with `npx playwright install chromium`. Playwright starts its own local server on port 4173 (override with `GARDEN_PORT`). The startup check installs a clean temporary copy and opens it in Chromium.

```sh
npm test -- tests/controls.test.ts
npm test -- tests/mixer.test.ts
npm test -- tests/progress.test.ts tests/review.test.ts
npm run e2e -- tests/e2e/garden.spec.ts
npm run e2e -- tests/e2e/rhythm.spec.ts
npm run e2e -- tests/e2e/opening.spec.ts
npm run e2e -- tests/e2e/concert.spec.ts
npm run e2e -- tests/e2e/return.spec.ts
npm run e2e -- tests/e2e/full-journey.spec.ts
npm run e2e -- tests/e2e/recovery.spec.ts
npm run e2e -- tests/e2e/review-journey.spec.ts
npm test -- tests/playtest-materials.test.ts
npm run test:count-in
node --test tests/startup.test.mjs
```

## Playtest

[The playtest guide](docs/playtest-guide.md) covers setup, prompts and the interruption and variable-delay rounds for six beginners. Write in [the observation sheet](docs/playtest-observations.md) and [the results template](docs/playtest-results.md). Both are blank, because no playtest has been run. The delay simulation is a console script in the guide, not a control in the game.

See [the game design](docs/sound-garden.md) for the release plan.
