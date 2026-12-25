# Sound Garden

A static, beginner-friendly listening game. The garden opens silently on every visit. You can play without an account or microphone access.

The game opens in Russian. **ENG** and **RUS** in the header switch the language at any moment, also during a round, and the choice is saved. This README and the documents quote the English texts.

Play it at <https://tdragon.github.io/sound_garden/>. Each push to `main` on GitHub builds the game and publishes `dist/` to GitHub Pages (`.github/workflows/pages.yml`, also runnable by hand).

## Start locally

Use Node.js 24 with npm. From the project root, install the locked dependencies and start Vite in this order.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints (usually http://127.0.0.1:5173/). Press Ctrl+C to stop the server. Use `npm run build` to type-check and create the static site in `dist/`.

## Controls

Select **Listen** to hear a quiet chirp. On entry and after each unmute, **Listen** caps the volume at 10% and keeps any quieter setting. After two seconds of silence, adjust the level and select **Again** to hear it once more, or select **Wake the birds**. If you hear nothing, check the volume and mute controls in the garden, browser tab and device.

**Map** lists every activity with what it trains and your progress. Nothing is locked, and a mastered level can still be played. Opening the map stops the sound and drops an unfinished take. Closing it without a choice starts the round again. Before the first **Listen** a choice plays the quiet chirp first. While the garden is muted the map opens but starts nothing.

| Activity | Trains | Progress |
| --- | --- | --- |
| Meet the birds | Hearing two different voices | Played / Not played yet |
| Walk with the beetle | Feeling a steady beat | Played / Not played yet |
| Echo the woodpecker | Copying a beat with a gap | Played / Not played yet |
| Concert | Hearing parts in a mix | Played / Not played yet |
| Find the bird | Telling voices apart (timbre) | Right answers in this set, 5 of 6 needed |
| Keep the beat | Keeping a pulse | Right answers in this set, 3 of 4 needed |
| Echo the rhythm | Rhythm and rests | Right answers in this set, 4 of 5 needed |
| Higher or lower | Hearing which note is higher | Right answers in this set, 5 of 6 needed |
| Order the notes | Sorting notes by pitch | Right answers in this set, 5 of 6 needed |
| Follow the tune | Hearing a tune rise, fall or stay | Right answers in this set, 5 of 6 needed |
| Named notes | Naming notes on keys and staff | Right notes in this set, 8 of 10 needed |
| Intervals | Hearing the size of a leap | Part 1: 5 of 6 needed. Part 2: 7 of 8 needed |
| Blend or clash | Hearing if two notes fit together | Right answers in this set, 5 of 6 needed |
| Slide two tones | Hearing two tones move apart | Experiment, no score |
| Hidden notes | Hearing the quiet notes in a note | Experiment, no score |
| Settle the clash | Leading a clash to a calm sound | Right answers in this set, 5 of 6 needed |
| Scales | Hearing and playing major and minor scales | Right answers in this set, 3 of 4 needed |
| Major or minor | Hearing if a chord is major or minor | Right answers in this set, 5 of 6 needed |
| Build the chord | Finding the notes of a chord by ear | Right answers in this set, 5 of 6 needed |
| Chord changes | Hearing chords leave home and return | Right answers in this set, 5 of 6 needed |
| Tune by ear | Playing a short phrase you heard | Right takes in this set, 2 of 3 needed |
| Songbook | Learning whole tunes | Tunes learned, out of 5 |
| Add the chords | Choosing chords that fit a tune | Tunes with chords, out of 5 |
| Lead the band | Playing a tune with the band | Tunes played with the band, out of 5 |
| Mix | Arranging the parts | Free play |
| Play the keys | Playing any note you like | Free play |

A **Review** card joins them while a review is due.

**Your results** in the header of the map opens a page over it. **Train next** names up to three weak areas in plain words, each with a **Start** button that opens the instruction of its game. Below stand seven skills with their 18 games: the right answers among the latest 20 without help, the 20 before them when both groups have at least 8, the day of the latest answer, and answers with help on a line of their own. While the garden is muted the page opens, but its Start buttons are disabled.

Only the latest 20 answers of a game without help decide what is weak. A slip is weak when it was possible in at least 8 of them and happened in at least 3 and in 30% or more of those. A game without such a slip is weak when it has at least 8 of these answers and fewer than 70% are right. With fewer than 8, the page says “Not enough rounds yet”.

Every activity opens with an instruction: what you will hear, what to do, the control and why. It is silent until you press **Start**. It shows on each entry, not between rounds of the same activity.

Listen to the visitor call twice, then the left and right birds reply. When the guide asks which bird sang it back, tap a nest or press 1 or 2 to hear it again. **Choose** confirms the last audition.

In Higher or lower, tap a nest or press 1 or 2, then **Choose**. In Order the notes, tap a bird or press 1 to 4 to hear and select the bird at that place, then use **Move left** and **Move right** and press **Confirm**. In Follow the tune, pick **Up**, **Same** or **Down** for each move, then **Confirm**. Tab and Enter reach all of these buttons, and nothing needs dragging.

On the piano, touch or click a key, or press A W S E D F T G Y H U J K for the keys from left to right. The letters follow the place on the keyboard, not the language. A key sounds until you let go, and several can sound together. Left and Right move along the keys, and Space holds the one in focus. While the piano is on screen S plays a note, so Slower is Shift+S there.

In Blend or clash, tap **Blend** or **Clash** or press 1 or 2, then **Choose**. In Settle the clash, try keys and press **Choose**. In Slide two tones, move the slider, tap **−** or **+**, or use the arrow keys. In Hidden notes every sound has its own button.

In Scales and Major or minor, tap **Major** or **Minor** or press 1 or 2, then **Choose**. In Scales and Build the chord the keyboard starts at the marked first key, and the letters still play its 13 keys from left to right. Each key you press joins your answer. In Chord changes, tap **1 Home**, **4** or **5** or press 1, 4 or 5. **Take back** removes the last note or chord, **Clear** removes all of them and **Hear it** plays them. Only **Choose** sends the answer.

In Tune by ear, Songbook and Lead the band the keyboard goes from C4 to D5. There O and L play its two highest keys, C sharp and D. **Play it now** starts a take, and **Done** ends it where no beat runs. In Add the chords, tap a box, then **1 Home**, **4** or **5**, or press 1, 4 or 5, and send the boxes with **Check**. **Replay** plays your performance in Lead the band and **Stop** ends it. **All tunes** goes back to the list.

## Answers and the count

A result says **Right** or **Not quite** first, then what differed. In the fifteen counted levels (Find the bird, Keep the beat, Echo the rhythm, Higher or lower, Order the notes, Follow the tune, Named notes, Intervals, Blend or clash, Settle the clash, Scales, Major or minor, Build the chord, Chord changes, Tune by ear) it also says how many answers are right in this set, how many are still needed and how many rounds are left. If too few rounds are left, it says that a new set starts after them. Named notes counts notes instead of rounds. The map shows the same count. **Again**, **Slower**, **Play with me**, **Try again**, the easier retries, the first walk of Keep the beat and the first pattern of Echo the rhythm are practice and do not count. Songbook, Add the chords and Lead the band count tunes instead, and there Again is free.

Find the bird has three steps. Step 1 is a flute against a trumpet or a violin, step 2 a violin against a trumpet, and step 3 a flute against a clarinet. Either bird can be right. The result names both instruments. After a miss, the easier retry plays the instrument of the missed call against a maraca. Two counted right answers in a row move up one step. A counted miss makes the next new round one step easier. The step follows from the saved answers, so it survives a reload.

Touch down on the stump or press Space when it has focus. Tab and Shift+Tab move focus, Enter activates buttons and the arrow keys adjust the volume slider. R replays and S toggles slower playback. After an answer in a beat activity R is **Hear it again** and S is **Try slower** or **Try at normal speed**. M mutes or unmutes, and Escape pauses or resumes. Count-in vibration is optional on supported devices.

During the four-beat **Play with me** count-in, S toggles half speed without adding a beat. Resuming a walk or an echo, or leaving **Timing** during one, puts focus on the stump, so Space taps right away. Elsewhere, resuming restores focus to the previous control when available.

## Pitch games

After an answer in these games the notes play again, and a drawing shows each note at its height with its name beside your answer. Hear it again only plays the notes. After a miss, Try again repeats the same round and Easier retry brings an easier one. Again, Slower, Play with me and both retries are practice. Tapping one bird to hear it is free.

**Higher or lower:** two birds sing one note each. Pick the one that sang higher, or lower when the question says so. Step 1 is an octave or a fifth apart, step 2 a third, and step 3 neighbouring notes. The easier retry asks the same with a wider gap.

**Order the notes:** the birds sing from left to right. Arrange them from lowest to highest. Step 1 is three birds with wide gaps, step 2 three birds on neighbouring notes, and step 3 four birds on neighbouring notes. The easier retry has fewer birds or wider gaps.

**Follow the tune:** three notes play in a row. Say for both moves whether the tune went up, stayed the same or went down. It has no steps. The easier retry has bigger moves.

In the first two games two counted right answers in a row move up one step, and a counted miss moves the next new round one step down.

## Piano keys

In both levels trying keys is free. The last key you play is your answer, and **Confirm** sends it. Before the answer the keys have no letters. After it the notes you heard play again, then yours, and both are marked with their names. The first rounds of each level, Again, Slower, Play with me and the easier retry are practice.

**Named notes:** hear middle C and two more notes from C to G. Find the key, the name and the staff place of each. A note is right when all three are right. You need 8 right notes in a set of 10, two in each round. The easier retry has one note, C or D.

**Intervals:** two notes go up, and the first key is marked. Find the second key and name the leap. Part 1 has the major second and the perfect fifth and needs 5 of 6. Part 2 opens after that, adds the minor third and the major third and needs 7 of 8. The easier retry plays two leaps from C and asks which one was the leap you missed.

**Play the keys:** play anything you like. Choose flute, clarinet, violin or trumpet, switch between the two octaves from C4 to C6, and turn the note names on or off. Nothing is asked or counted.

## Blend, clash and rest

In both games the pair plays again after the answer, together and then one note at a time, and is shown on the keys with its names. Again, Slower, Play with me and the easier retry are practice.

**Blend or clash:** two notes sound together, twice. Say if they blend or clash. You need 5 right answers in a set of 6 rounds. Step 1 is an octave or a fifth against a minor second, step 2 a major third or a major sixth against a major second or a major seventh, and step 3 a minor third or a minor sixth against a major second or a tritone. Two counted right answers in a row move up one step, and a counted miss moves the next new round one step down. After each finished set one listening round has no score. The easier retry plays a fifth and a minor second and asks which one clashes.

**Settle the clash:** two notes clash, and their keys are marked Stays and Moves. Try other keys in place of the moving note until the pair sounds calm. Trying is free, and the last key you play is your answer. You need 5 right answers in a set of 6 rounds. Some keys are open, neither right nor wrong, and you choose again. The easier retry has three keys.

**Slide two tones:** an experiment without a score. Move the second of two steady tones from 440 to 600 Hz, listen, and watch the wave of both. A short text appears after about two seconds in each range.

**Hidden notes:** an experiment without a score. Find the five quiet notes inside a low note. Then play two pairs of notes and tap the marks to hear which hidden notes match and which rub.

## Scales and chords

In these four games one instrument plays every note of a round, equally long and equally loud. The first or lowest note is marked on the keys before the answer. After it the right version plays, then yours, and both are shown on the keys with their names. Again, Slower, Play with me and the easier retry are practice, and pressing keys to listen is free.

**Scales:** a scale goes up. Say if it is major or minor, then play the same notes in order. Both must be right. Scales of three and five notes are a warm-up without a score, and one right answer without help opens the next length. You need 3 right answers in a set of 4 rounds of eight notes. The easier retry builds the same scale in parts.

**Major or minor:** hear three notes and say if the chord is major or minor. Step 1 plays one note at a time, then all together, from C, F or G. Step 2 plays them only together, from the other nine notes. The easier retry names both chords first.

**Build the chord:** the lowest note is there. Add the middle and the top note by ear, in either order. It has the same two steps. After the answer **Change the middle note** turns major into minor and back, without a score. In the easier retry only the middle note is missing.

**Chord changes:** hear the chord called Home, then two, three or four chords on steps 1, 4 and 5 of the same key. Put them in order. The easier retry has one chord fewer, or the first of two is already there.

The three chord games each need 5 right answers in a set of 6 rounds. Two counted right answers in a row move up one step, and a counted miss moves the next new round one step down.

## Tunes

In these four games the melody is on the keys from C4 to D5. Hear it, try the keys as long as you like, then press **Play it now**. A take has four count-in steps at 80 beats per minute, and the beetle keeps stepping. Only the starting key is marked. The result names the first difference, and a picture shows the notes of the tune as boxes with your notes over them: On time, Wrong note, Early, Late, Missed and Extra. Slower, Play with me and the easier retry are practice.

**Tune by ear:** play a phrase of two bars after you heard it once. Every note must be right and in time, and the last one ends in time. You need 2 right takes in a set of 3 rounds. The first visit has two practice rounds with a phrase you may know. The easier retry goes two notes at a time, then one bar, then both.

**Songbook:** learn five tunes: Twinkle, Twinkle, Little Star, Mary Had a Little Lamb, Au clair de la lune, Ode to Joy and Frère Jacques. Learn each phrase with one right take without help, then play the whole tune with at least 9 of 10 notes right and at most 1 extra note for each 10. The easier retry has the first half of a phrase, or the phrase with the first slip.

**Add the chords:** pick a tune you learned and choose the chord on step 1, 4 or 5 for each box, while the tune plays with your choices. A repeated phrase takes the same chords, only the last box has its own. Every box must fit. The easier retry fills all boxes but four.

**Lead the band:** play the melody of any of the five tunes with the beetle, the woodpecker and the cello. The cello follows your chords from Add the chords, or the tune's own ones. **Replay** plays your performance until you leave the game. A tune needs one right take without help, by the rule of the Songbook. The easier retry has one phrase.

Without **Timing** only the order and the pitch of the notes are judged. In a short phrase you then play at your own speed and press **Done**. Such a take counts, and the map says “notes only” until a right take with timing.

## Pulse and rhythm

A large sign says **Listen**, counts **4, 3, 2, 1** and then says **Your turn**. While the guide plays it says **The guide plays**. It never shows where the knocks or rests are.

After the birds, walk with the beetle and echo the woodpecker on the stump. **Footsteps** plays eight steps alone before another try.

A band under each expected step is the **On-time zone**. It reaches 15% of a step to each side, and a thin line shows the exact place of each tap. It shows with and without a timing setup. In Echo the woodpecker and Echo the rhythm it shows only after the answer, in **Play with me** and in **Two steps at a time**.

In a walk, tap inside the band at each step. One step may be missed, early or late. An extra tap makes the round not right. The same rule holds for the easier walk and the reviews of Keep the beat. Keep the beat starts with one practice walk that keeps its sound for all eight steps and does not count. After it the last four steps of each walk fade.

When an answer is **Not quite** or **Not scored**, **Try again** starts a new attempt at the same example at once, also during the replay. **Hear it again** only plays the comparison. **Try slower** starts an attempt at half speed, and **Try at normal speed** goes back. The result also offers a second choice, such as **Easier walk**, **Two steps at a time** or **Next rhythm**. A second attempt at the same example is practice.

After a round the stump keeps focus, so Space never presses a button by accident. Shift+Tab reaches the main button.

Taps are scored only after **Timing** is calibrated for the current input and output. The garden remembers one result for each pair of input and output, also on the next visit. A device change, a changed delay or an audio stall asks for a new check. Without it you still hear both versions, the result says **Not scored** and offers **Set up timing**, and nothing counts as right or wrong. During a woodpecker lesson, **Timing > Untimed pattern** lets you enter one knock or rest per step at any pace. Echo the rhythm has eight unfamiliar bars. Once all eight are used, older ones return as new items.

## Concert and mix

**Start** in the Concert instruction counts in the flute, cello and woodpecker for one bar. The flute plays C5 and the cello G3. Mute the woodpecker, hear the birds alone, unmute it and press **Replay**. The garden waits at every step, and a wrong mute plays so you can hear it and undo it. **Play with me** performs whatever is left and marks the finish as guided.

**Mix** loops all three. Pick a creature, then **Try next pattern** plays its other pattern for one bar and **Swap** keeps it. Both start on the next bar, and so does **Restore**, which clears Solo, part mutes and swaps but keeps your volume. A press in the last 100 ms of a bar waits for the bar after it. The mix survives Pause, Timing and master mute. After unmuting, **Listen** offers a button back to where you were.

## Return visits and reviews

Answers, used examples, level results, the opening activities played, review dates, the latest activity, the mix, the timing setup, the vibration choice and the answers for Your results are stored in this browser. The garden still opens silently, at 10% volume. After **Listen** it offers a due review, or a button back to the latest activity. A sound that was already playing when you left is replaced and never counts as an answer. Clearing the site's data resets the garden. If the browser blocks storage, progress lasts until the page closes. Play in one tab at a time, because two tabs in the same level overwrite each other's answers.

For **Your results** each answer keeps its game, the day, right or not, with help or not, review or not, what was asked and what went wrong. Each game keeps its latest 100 answers without help and its latest 50 with help in full, and only the number of right and of all older ones. Rounds without a score and rounds that Play with me finished are not saved. An easier retry saves only right or not. Answers from before this page are taken over once, without a day and without what went wrong. The results never change a goal, a count, a step or a review date, and nothing leaves the browser.

Each level sets reviews for days 1, 3 and 7 after its first completed lesson. For Find the bird that is the opening bird pair, for the other levels the first round in that level that is not a miss. Guided rounds count, and so do rounds without calibrated timing if you tapped. The opening walk and echo set no dates.

A visit offers one round, the oldest one due, and a level never repeats a round on the same day. After it the Review card leaves the map until the next visit. Only the first answer counts. After a miss or **Play with me** the round returns the next day with a new example, and the later ones stay. An answer without calibrated timing finishes the round, because it cannot be judged. Tune by ear is judged on its notes then, so only a right take finishes its review. Reviews never count toward a level's result.

**Again**, **Slower** and **Footsteps** before a review answer also bring the round back the next day, even when the answer is right. If you clear the site's data while the garden is open, it keeps its progress in memory and saves nothing more until you reload the page, which then opens as a first visit.

## Focused checks

Install Chromium once with `npx playwright install chromium`. Playwright starts its own local server on port 4173 (override with `GARDEN_PORT`). The startup check installs a clean temporary copy and opens it in Chromium.

```sh
npm test -- tests/controls.test.ts
npm test -- tests/mixer.test.ts
npm test -- tests/progress.test.ts tests/review.test.ts
npm test -- tests/stats.test.ts
npm run e2e -- tests/e2e/stats.spec.ts
npm run e2e -- tests/e2e/garden.spec.ts
npm run e2e -- tests/e2e/map.spec.ts
npm run e2e -- tests/e2e/birds.spec.ts
npm run e2e -- tests/e2e/rhythm.spec.ts
npm test -- tests/pitch.test.ts
npm run e2e -- tests/e2e/pitch.spec.ts
npm test -- tests/keys.test.ts tests/sounds.test.ts
npm test -- tests/notes.test.ts tests/intervals.test.ts
npm run e2e -- tests/e2e/keys.spec.ts
npm test -- tests/blend.test.ts
npm run e2e -- tests/e2e/blend.spec.ts
npm test -- tests/scales.test.ts tests/chords.test.ts
npm run e2e -- tests/e2e/chords.spec.ts
npm test -- tests/tunes.test.ts tests/songbook.test.ts tests/band.test.ts
npm run e2e -- tests/e2e/tunes.spec.ts
npm run e2e -- tests/e2e/try-again.spec.ts
npm run e2e -- tests/e2e/opening.spec.ts
npm run e2e -- tests/e2e/concert.spec.ts
npm run e2e -- tests/e2e/return.spec.ts
npm run e2e -- tests/e2e/full-journey.spec.ts
npm run e2e -- tests/e2e/recovery.spec.ts
npm run e2e -- tests/e2e/review-journey.spec.ts
npm test -- tests/playtest-materials.test.ts
npm run test:count-in
node --test tests/startup.test.mjs
node --test tests/pages.test.mjs
```

## Playtest

[The playtest guide](docs/playtest-guide.md) covers setup, prompts and the interruption and variable-delay rounds for six beginners. Write in [the observation sheet](docs/playtest-observations.md) and [the results template](docs/playtest-results.md). Both are blank, because no playtest has been run. The delay simulation is a console script in the guide, not a control in the game.

See [the game design](docs/sound-garden.md) for the release plan. [Sound sources](public/audio/SOURCES.md) lists the source, licence and edits of every sound file. [Tune sources](docs/tune-sources.md) lists the origin of the five tunes.
