# Playtest guide

How to run the six-beginner playtest from [the game design](sound-garden.md#six-beginner-playtest). Write in [the observation sheet](playtest-observations.md) during each visit and fill in [the results template](playtest-results.md) after the last one. Text inside “quotes” is said word for word.

## Participants

Six people who have never trained by ear and cannot yet read music. Each visit is individual. Use only the IDs P1 to P6. Write no names, contact details or recordings of voices.

| ID | First setup | Second setup |
| --- | --- | --- |
| P1 | touch / speakers | keyboard / Bluetooth |
| P2 | touch / speakers | keyboard / Bluetooth |
| P3 | touch / Bluetooth | keyboard / speakers |
| P4 | keyboard / speakers | touch / Bluetooth |
| P5 | keyboard / Bluetooth | touch / speakers |
| P6 | keyboard / Bluetooth | touch / speakers |

## Before each visit

Use one device per participant that has both a touchscreen and a keyboard, such as a touchscreen laptop. Progress stays in that browser, so the switch of setup and the day-3 visit need the same device, browser and address.

1. Start the garden from the project root and leave it running for the whole visit. Write down the version that `git rev-parse --short HEAD` prints, and use the same one on day 3.

   ```sh
   npm ci
   npm run dev -- --port 5173 --strictPort
   ```

   On the same computer open http://127.0.0.1:5173/. For a tablet, add `--host` to the second command and open the Network address that Vite prints. Everyone on that network can then open the garden, so use a private one. Keep the same address for day 3.
2. Before visit 1 only, clear the site data for this address, then reload the page. Without the reload the garden saves nothing in this visit. On day 3 leave the data as it is.
3. Connect the first output, set the device volume to a comfortable level and play any other sound to check it. Put the unused input out of reach.
4. Open the garden and press **ENG** in the header. The game opens in Russian, and this guide quotes its English texts. The garden keeps the choice for day 3.
5. Paste the recorder below. Close the console and hand over the device. The garden must be silent and show “Want to hear who's here?”.

### Record diagnostics

Open the browser console with F12, or Option+Command+J in Chrome on a Mac. For an Android tablet connect it by USB and open `chrome://inspect/#devices` on the computer. Chrome may ask you to type `allow pasting` first. The recorder only listens to what the garden already reports. It sends nothing and ends at a reload.

```js
{
  const began = performance.now()
  window.playtest = []
  for (const name of ['action', 'calibration', 'walk', 'practice', 'birds', 'pulse', 'rhythm', 'concert', 'mix']) {
    document.addEventListener('garden-' + name, event => window.playtest.push({
      seconds: Math.round((performance.now() - began) / 100) / 10, name, detail: structuredClone(event.detail),
    }))
  }
}
```

Before any reload, run `copy(JSON.stringify(playtest, null, 2))` and save the text under the participant's ID.

| Sheet field | Where it is in a `calibration` record |
| --- | --- |
| Offset | `median`, in ms. A positive number is late. |
| Spread | `tight` of the number of `raw` taps are within 55 ms of the median |
| Validation hits | `validated` of 8 |
| Timing available | `correction` is there. Without it the garden gives no timing verdict. |

## Silent observation

- Say the first prompt, then observe silently through the concert. Do not nod, hint or answer with a face.
- If the participant is stuck, ask “What would you try next?” Log it as an intervention, with anything else you say or do.
- Never point to the matching nest or tap the answer.
- **Play with me** is the garden's own help. Log it as help and count that finish as guided, separately from independent finishes.
- Write down first attempts before any help. Record actions and short quotes, not your reading of them.
- Every activity opens with a written instruction and waits for **Start**. Do not read it aloud or explain it. If the participant asks, log it as help.
- Active seconds run from Listen to “That's your garden!”. Stop the watch during help, replay, retries and Timing, and while an instruction or the **Map** is open.

## Visit 1

### First setup

1. Name the input and output of the first setup. Then say “Set the sound where you like it. Show me how you'd wake the garden.”
2. Observe through the opening and the concert. Note whether volume and mute were found before the first bird question, both bird choices, and the steps tapped in each woodpecker echo.
3. After the concert, let the participant open **Mix**, press **Start** and ask these one at a time:
   - “What did you hear in the gap?”
   - “Can you hear one bird alone and bring everyone back?”
   - “How would you try a different beat?”
4. Ask the participant to open **Timing**, pick this setup and press **Calibrate**. If it stays uncertain after two more passes, go on without scores and mark timing unavailable.
5. Open **Map**, start **Find the bird** and play one round. Then start **Keep the beat** for the pulse walk and **Echo the rhythm** for the echo lesson, both from **Map**. Each waits for **Start** on its instruction. Play each until a round is not a miss, so that all three stages have review dates. Record the first attempt of each. After a miss in a beat activity, **Try again** repeats the same example, so do not count that round as a first attempt.
6. Ask “How fair did the rhythm feedback feel, from 1 (very unfair) to 5 (very fair)? What made you choose that?”

### Second setup

1. Switch both the input and the output to the second setup in the table. Do not reload the page.
2. If the garden pauses by itself after the switch, the caption reads Garden paused and **Timing** is hidden. Press **Resume**, and **Timing** opens by itself. Otherwise open **Timing**. Pick the new input and output there and press **Calibrate**.
3. Press **Next rhythm** for a short new echo. Record the first attempt.
4. Ask the fairness question again: “How fair did the rhythm feedback feel, from 1 (very unfair) to 5 (very fair)? What made you choose that?”
5. If the result says Right, press **Mix**. Otherwise open **Map** and start **Mix**. Then press **Start**. Observe whether the participant solos, restores and swaps without help.

### Separate practice round

Do this after both fairness answers, so the disturbances do not change them. Keep the second setup. Its rounds never count as first attempts.

#### Tab interruption

1. Open **Map**, start **Echo the rhythm** and press **Start** on its instruction.
2. When the caption says “Your turn.” and the first tap has sounded, open a new browser tab.
3. Wait five seconds and return. Expect silence and “Garden paused”.
4. Ask the participant to press **Resume**. Expect four count-in steps, then a different pattern from the start. Let the round finish.

#### Unstable delay

1. Open **Timing**, read its message and press **Back to garden**. Timing is unavailable if the message starts with “The timing varied.” or “One more consistent check”. Otherwise follow the steps for available timing.
2. Paste the block below into the console. It makes the browser report a delay that jumps by 150 ms every two seconds. The sound itself does not move.
3. Enter `AudioContext.prototype.outputLatency` in the console a few times over several seconds. The simulation is active when both 0.03 and 0.18 appear. Without it the console shows an error. Close the console.

When timing is available:

1. Press **Next rhythm**, or **Two steps at a time** after a miss. Expect “Garden paused” within a few seconds.
   - If no “Garden paused” appears and the round ends with “Not scored”, timing was unavailable. Do not repeat the round. Skip the steps below and go on with steps 2 and 3 of the list for unavailable timing.
2. Press **Resume**. **Timing** opens and asks for a new check. Press **Back to garden**.
3. Expect a count-in and a fresh start. Let the round finish. The result must say “Not scored” and must not call it right or wrong.

When timing is unavailable:

1. Press **Next rhythm**. Expect no pause and no new count-in after a jump. The round plays on and must end with “Not scored”, without a pass or a miss.
2. Open **Timing** again. The message now ends with “Two consistent checks are needed.”, because the garden noticed the changing delay. If it already ended that way before the round, rely on the console check.
3. In the interruption and variable delay table of the observation sheet, write “none, timing unavailable” as the verdict.

In both cases, save the recorder text, then reload the page to end the simulation.

### Variable delay

```js
{
  const began = performance.now()
  Object.defineProperty(AudioContext.prototype, 'outputLatency', {
    configurable: true,
    get: () => Math.floor((performance.now() - began) / 2000) % 2 ? .18 : .03,
  })
}
```

### Close the visit

1. Ask once, before any invitation: “Would you want to play again in a few days? Why or why not?” Record yes, unsure or no. If there is no answer, write missing.
2. Then invite the participant back around day 3, whatever they answered. Ask them to keep the site data if the device is theirs.

## Day-3 visit

Invite all six. Use the original device, browser and address, with local progress intact, and the first setup. Paste the recorder before handing over the device.

1. After the participant has pressed **Listen**, ask “What does the garden want you to revisit?” Observe silently whether they find **Review** without help, on its button or on the **Map**. Record this first.
2. Let them press **Start** and finish the review round. The visit offers the oldest open review, so this can be the shorter question about two windows.
3. Open **Map** and start **Find the bird** for a fresh bird pair: two rounds, each with a new recording. Record both first attempts and the two voices that the result names. They get closer after two right answers in a row, so they can be harder than on visit 1. After a miss, **Easier retry** repeats the same recording. Let the participant finish it, with **Play with me** if needed, and do not count it. Start the second round once **Next pair** appears.
4. Open **Timing** and pick the first setup. If the message says that remembered timing is in use, press **Back to garden**. Otherwise calibrate. Then open **Map** and start **Echo the rhythm**.
5. Play two rounds in **Echo the rhythm**, each with a new four-beat echo with rests. Record both first attempts before offering help. After a miss, **Try again** and **Two steps at a time** repeat the same echo. Let the participant finish it, with **Play with me** if needed, and do not count it. Start the second round once **Next rhythm** appears. In either level, **Mastered · Play again** also brings a new example.
6. The garden's own result needs both the 80 and the 100 bpm echo. After a miss, the result names the normal or the faster take. A miss in the faster take means the 80 bpm echo was clean.

If someone does not come, write absent. An absence is not a failed review, and unavailable timing is not a rhythm error. Record the two separately.

## Decide on changes

| Target | Change if missed |
| --- | --- |
| 6/6 find volume and mute before the first challenge | Put both beside Listen and repeat the comfort check. |
| At least 5/6 reach the concert within 150 active seconds without facilitator help and 6/6 can finish with guidance | Shorten the first prompts and move Play with me next to Again. |
| At least 5/6 match both birds within two tries per bird and 4/6 leave beat three empty while hitting the other three beats by the second echo | Increase timbre contrast for bird errors. For rest errors, separate the step and knock sounds more clearly. |
| At least 5/6 solo, restore and swap unaided on the second setup | Give each action a persistent text button beside the selected creature. |
| All 6 interruptions resume with a count-in and all 6 unstable trials avoid a timing verdict | Block release until cancellation and scoring guards pass the same scenarios again. |
| At least 5/6 rate rhythm feedback 4 or 5 on both setups | Replay the disputed beat slowly against the pulse and explain early, late or extra taps before inviting a retry. |
| At least 5/6 say yes to wanting to play again | Use their reasons to revise the ending and let each player choose a creature to hear next visit. |
| At least 5/6 return and find review unaided and at least 4/6 match both birds and echo one new bar correctly on the first attempt | Follow up on missed visits, surface due review on entry and add a short recall round for the weaker skill. |

Break down errors by setup before changing lesson difficulty. If two or more people lose timing on Bluetooth alone, retest route calibration and fallback first. Repeat affected tasks with fresh examples after changes. These are decision thresholds for a small pilot, not measured outcomes.

A fresh example is a recording or pattern that the participant's browser has not used. **Next pair** always picks one. **Next walk** and **Next rhythm** pick one while any are left. **Again**, **Try again**, **Try slower** and **Try at normal speed** do not.

Patterns can run out in repeat rounds, because **Echo the rhythm** has only eight. The garden then brings back an old one with an ending on its id, such as `rhythm-0110/2`. To check a round, find the latest `rhythm` record in the recorder text: the last id in `detail.used` belongs to that round. An ending such as `/2` marks a reused pattern. Do not record that round as a fresh first attempt. Walks work the same way in the `pulse` records.
