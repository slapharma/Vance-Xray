# Gastro X-Ray

> **This is not a medical tool.**
>
> Gastro X-Ray does not diagnose or treat any condition. It takes no health data from you. It gives you no result about your body.
>
> All health text in this tool is a draft. A clinician must review it before the tool goes on the VANCE Health Hub.
>
> VANCE regulatory staff must confirm that this tool is outside the medical device rules.

## What it is

Gastro X-Ray is an educational picture of the digestive system, from the mouth to the anus. It also shows the skeleton. It is made for the VANCE Health Hub (vancehealthhub.co.uk).

You can use the page in two ways:

- **X-Ray.** Your camera picture is shown. The digestive system and the skeleton are drawn on your body. The model follows your body. It also tilts the head and opens the jaw. If your shoulders leave the picture, it follows your hips. Each arm has its own hand piece.
- **No camera.** A 3D model of one adult is shown. You turn the model with your mouse or finger.

You can select an organ to read what it does. You can select one of the seven Health Hub conditions to see how it can change the gut. You can select both. The picture then shows the condition, and the organ stays in focus.

The app has had three names: Gut Explorer, then Gut X-Ray, and now Gastro X-Ray. The page, the title and the buttons say Gastro X-Ray. The rename keeps these names:

- The folder and the package name: `gut-explorer` (`package.json`).
- The repository: `slapharma/Vance-Xray`.
- The live address: `vance-xray.vercel.app`.
- The display settings key: `gut-xray/display-v1`. Settings saved under Gut X-Ray are kept.

## Status

- The page is built and unit-tested. Open it with `?demo` to see it without a camera. See "Run it".
- The new compact layout was checked in the browser in demo mode at seven window sizes. See "What the layout checks covered". No phone and no camera was used for those checks.
- One real camera log exists. It is dated 2026-12-01. It covers 66 seconds. The person was seated with hands up, then standing close. This log is the only real-camera evidence. See "What the 2026-12-01 log showed".
- Nothing after that log is checked with a camera. The fixes made from the log are not checked on a camera either. See "Known limits and open items".
- No test covers the tracking log or the boot-up screen. The unit tests check the rules, not the camera.
- All health text is a draft. No clinician has reviewed it.
- The tool is not on the VANCE Health Hub yet.

## Run it

### Requirements

- Node.js 18 or later. The repo does not pin a Node version. The tests use `node:test`, which needs Node 18 or later.
- Python with numpy. You need this only to rebuild the mesh data. The repo does not state a Python version.
- A web browser with WebGL.
- No `npm install` is needed. `package.json` lists no dependencies.

### Start the server

Run this command in PowerShell. Keep the window open while you use the page.

```powershell
node "G:\My Drive\CLAUDE\Ai-projects-BRIAN\FableBuild\gut-explorer\serve.mjs"
```

The server prints this line:

```text
Gastro X-Ray: http://localhost:8124/  (demo: http://localhost:8124/?demo)
```

The server listens on 127.0.0.1 only. Other computers and phones on your network cannot reach it. To use another port, pass it as the first argument, for example `node serve.mjs 9000`. The `PORT` environment variable also works. The first argument wins over `PORT`.

`package.json` also defines `npm start`, which runs the same server.

### Open the page

| Address | What it shows |
|---|---|
| `http://localhost:8124/` | The page. Choose X-Ray or No camera. |
| `http://localhost:8124/?demo` | A simulated person, with no camera. The head tilts, the jaw moves and the hands are drawn 1.5 times the forearm size. The shoulders leave the picture from 9 s to 14 s of every 20 s. The status line says "Demo scene. No camera is in use." |
| `http://localhost:8124/?debug` | The page with the tracker points in the picture. In X-Ray mode, the status line also shows the fit numbers. A button saves the tracking log. Use it for camera tests. |

`?demo` and `?debug` can be used together. In demo mode the page draws the simulated person, so the fit is known exactly. In demo mode the status line does not change after the start, so the fit numbers and the hip fit message do not show there. The tracking log button does not show in demo mode.

Open the page through the server. Do not open `index.html` from the disk. The page loads modules and data with `fetch`, and that needs the server.

The server serves only these file types from the project folder: `.html`, `.css`, `.js`, `.mjs`, `.json`, `.bin`, `.wasm` and `.task`. Any other path gives a 404 response. Hidden files and folders are refused.

### Run the tests

Run this command in PowerShell:

```powershell
node --test "G:\My Drive\CLAUDE\Ai-projects-BRIAN\FableBuild\gut-explorer\tests\*.test.js"
```

The pattern uses a wildcard. If Node does not find the tests with it, list the files in `tests\` one by one.

`npm test` runs the same files. `package.json` defines it as `node --test tests/*.test.js`.

### Rebuild the mesh data

Run this command in PowerShell. It reads the BodyParts3D archives and writes `data\meshes.bin` and `data\meta.json`.

```powershell
python -I "G:\My Drive\CLAUDE\Ai-projects-BRIAN\FableBuild\gut-explorer\tools\build_meshes.py" "C:\dev\gut-explorer-src\archive" "G:\My Drive\CLAUDE\Ai-projects-BRIAN\FableBuild\gut-explorer\data"
```

The first argument is the archive folder. It must hold these files:

- `partof_BP3D_4.0_obj_99.zip`
- `isa_BP3D_4.0_obj_99.zip`
- `partof_element_parts.txt`
- `isa_element_parts.txt`

The script stops with a `FileNotFoundError` when either text file is missing. It opens both without a check. The upper and lower teeth need `isa_element_parts.txt`. When a zip file is missing, the script skips it and prints `MISSING` for each part that it cannot find. Keep both zip files and both text files.

The second argument is the output folder. The script overwrites `meshes.bin` and `meta.json` in that folder without a backup.

To print the shoulder and hip centres, the origin and the bounds of each mesh without writing files, add `--inspect` at the end of the command. The script does not print the elbow, wrist, knee, ankle, jaw or neck positions in this mode.

The archives are not in the project folder. At the time of writing they are in `C:\dev\gut-explorer-src\archive`.

## What the 2026-12-01 log showed

The project owner made a tracking log with `?debug` on 2026-12-01. The log is not in the repository. It covers 66 seconds, one person, seated with hands up, then standing close to the camera. The owner reported these results. The changes below answer them. None of the changes is checked on a camera yet.

| What the log showed | What changed in the code | Checked on a camera? |
|---|---|---|
| The tracker locked on to a small false "person" near the bottom of the picture while the user stood close. The old code drew a tiny jumping model. | A pose is not used when the hips are above the shoulders, or when the shoulders are closer than 6% of the picture width. See "Frames that give no fit". | No |
| A trunk proportion of 0.79, measured while standing, stayed after the user sat down. It squashed the skull. | The proportion is limited to 0.8 to 1.25. It goes back to 1 when no hips are in use. The skull keeps its own shape. See "The trunk proportion" and "The head". | No |
| A closed mouth gave a `jawOpen` score of 0.13 to 0.27. | The closed level of the mouth is learned for each person. See "The jaw". | No |
| The hand points (17 to 20) were measured. The wrist to the middle of the hand points was 7.6 cm in the log, against 8.2 cm in the model. The hand-to-forearm ratio was 0.38 in the log, against 0.35 in the model. | No code change. The fingertip question is closed for this log. See "Open code issues". | Yes, for this log only |
| The mouth and the ears were within about 1 cm of the model when the proportion was 1. The "too low" look came from the 0.79 proportion. | No code change. The "Up / down" fit slider is still there for a manual offset. | Yes, for this log only |

## Use the page

### The screen

The page fits one screen. The page itself does not scroll. Four parts make the screen:

- **Header (52 pixels high).** The title, the camera drop-down and the two buttons, X-Ray and No camera. Each button has an icon. On phones the labels are hidden and the icons stay. The camera drop-down has a camera icon. It shows only when the browser lists two or more video cameras.
- **Stage.** The picture. In X-Ray mode it shows your camera picture with the body drawn on it. In No camera mode it shows the 3D model. Three items sit on the picture:
  - **Status pill.** A pill at the top left, with a dot. The dot is green when the page runs normally, red when there is a problem, and grey for a loading step. The pill is hidden on the welcome screen and during the boot-up screen. A red message still shows there, so a failed start says why. Select the X on the pill to close it. A closed pill is out of view, but a screen reader still reads its text. The pill opens again when you change the view, and when a problem (red) shows.
  - **Full screen button.** A button at the top right of the picture, in both views. It is hidden on the welcome screen and during the boot-up screen. See "Full screen".
  - **Stage caption.** "Example diagram. This is not your body." It shows at the bottom of the picture for 3 seconds when you select a condition, or when you move its slider. Then it fades out. It does not show when you select an organ alone.
- **Side panel.** Three tabs: Explore, Display and About. The Explore tab holds the Selected bar, the information card, the conditions and the organs. The Display tab holds the picture settings. The About tab holds the safety text, the model note and the licence. The panel scrolls inside itself when its content is longer than the panel.
- **Bottom bar.** The safety notice, the draft mark and the credit for the anatomy data. See "The safety notice and the bottom bar".

On a window 901 pixels wide or more, the side panel is 360 pixels wide. On a window 900 pixels wide or less, the layout changes to one column. See "Phones and touch screens".

### Full screen

The button at the top right of the picture fills the screen. It works in X-Ray mode and in No camera mode. Select it to start full screen. Select it again to leave.

- The picture fills the screen on a black background. It keeps its shape. In X-Ray mode that is the shape of the camera picture. In No camera mode it is square.
- Where the browser allows it, the page also enters the browser's own full screen. This hides the browser bar. If the browser refuses, the picture still fills the screen.
- On an iPhone, the browser does not let a page enter its own full screen. The page fills the screen, but the browser bar can stay.
- Leave full screen in one of three ways: select the button again, press Esc, or leave the browser's full screen in another way. The button then reads "Show the picture in full screen" again.

### Phones and touch screens

The layout depends on the window width, the window height and the type of pointer. The rules are in `styles.css`.

- **Window 900 pixels wide or less.** One column. The picture is on top. It takes up to 45% of the screen height. The side panel is below it, and it scrolls inside itself. The header buttons show icons only. The credit in the footer is hidden. The Selected label is hidden on screen, but a screen reader still reads it.
- **Phone held sideways.** A window 900 pixels wide or less, and 560 pixels high or less. The picture and the side panel sit side by side. The panel is at least 260 pixels wide, and up to 42% of the width.
- **Short window.** A window more than 900 pixels wide, and 560 pixels high or less. The header is 44 pixels high.
- **Text size, window 900 pixels wide or less.** The tabs, the organ list, the switches and the card body use 16 pixels. The condition chips and the Selected chips use 15 pixels. The safety notice uses 14 pixels, and the status pill uses 13 pixels. See "Open code issues".
- **Touch screen (pointer is coarse).** These are at least 44 pixels high: the tabs, the mode buttons, the condition chips, the organ entries, the switches, the Selected chips, the heading of the information card, the heading of "Fit to my body", and the text buttons. The Selected chip X is 32 pixels. The close button of the safety notice is 44 pixels high. The full screen button is 44 pixels. The X on the status pill is 36 pixels. The More control of the step text is at least 44 pixels high.
- **Welcome text on a short picture.** The welcome text and the two start buttons scroll inside the picture when the picture is too short for them. When the picture is tall enough, the text is centred.
- **Corners.** Buttons and chips have 9 pixel corners. See "Open code issues" for the buttons that differ.
- **Safe areas.** The padding of the page uses the safe-area insets of the screen, so the page keeps clear of a phone notch.

### X-Ray mode

Select **X-Ray**, or select **Start the X-ray** on the first screen. Allow camera access when the browser asks. The boot-up screen shows until the picture is ready. See "The boot-up screen".

Stand back. The camera must see both shoulders, or both hips. Both shoulders give the best fit. For the head and the jaw, the camera must also see your face. The page asks for the front camera at 1280 by 720 pixels, when the camera allows it. Your video stays on this device. The code does not record it and does not send it anywhere.

The first start loads the body tracker. The page says that the first time takes some seconds. After the body tracker loads, the page loads the face tracker in the background. The picture does not wait for it. Until the face tracker is ready, the jaw stays closed.

If the camera is blocked or a step fails, the page shows the No camera view.

### The boot-up screen

After you start the X-ray, the page shows a boot-up screen over the picture. The screen shows:

- An animated glyph of a skull and ribs, with a scan line that moves over it.
- The label "X-ray is booting up". The label is shown in capitals.
- The current step. The step text is the same as the status line. Examples are "Loading the model…", "Waiting for camera permission…" and "Loading the body tracker. The first time takes some seconds…".
- A progress bar.

The screen stays for at least 0.9 seconds. It hides when the picture is ready. It also hides when the start fails. After a failure, the welcome screen comes back when no view was shown yet. Otherwise, the No camera view shows.

If your system asks for reduced motion, the animations stop. The scan line stays 40% down the glyph, and the progress bar is full width.

### The body follower

In X-Ray mode, the page finds your body in each camera picture and moves the model to match it. The rules are these:

- **Shoulders** (tracker points 11 and 12) fix the position, the rotation and the width of the model. Both shoulders must be at least 30% sure. A shoulder can be up to 5% outside the picture edge. The shoulders must be at least 6% of the picture width apart. They must not be reversed, and the line between them must not tilt more than 60 degrees. When the shoulders are in view but break one of these rules, the frame gives no fit. The page does not switch to the hips for that frame. When the shoulders are not in view, the hips give the fit. See "The hip fit".
- **Hips** (tracker points 23 and 24). With the shoulders in view, the hips set only the height. The height is measured as a proportion of the width. The hips do not change the width or the position. The proportion moves to a new measurement over 250 ms. A measurement outside the limits is not used. See "The trunk proportion". With the shoulders out of view, the hips give the whole fit. See "The hip fit".
- **Hip visibility.** The hips must be at least 50% sure, and inside the picture by 3%, to start. They can stay in use at 30% sure, and up to 5% outside the picture.
- **Turn.** The turn of the body comes from the depth of the shoulders in the tracker's 3D result. With the hip fit, it comes from the depth of the hips. Turns smaller than about 9 degrees are made smaller still. Larger turns are used as they are. The turn is smoothed over 260 ms. The turn cannot change faster than 4 rad/s (about 230 degrees a second). A sudden jump in the tracker's depth is cut to that rate, so a guessed point cannot flip the model. The first picture of a person is not limited.
- **Arms.** Each arm has three pieces. The upper arm goes from the shoulder to the elbow. The forearm goes from the elbow to the wrist. The hand goes from the end of the forearm to the middle of two finger points. It has its own size and direction. See "The hand". With the hip fit, the shoulder is the one that the hips give. If the wrist is not seen, the forearm continues the line of the upper arm, and the hand follows the forearm. A very short piece, which points at the camera, keeps its last direction.
- **Legs.** Each leg has two pieces. The upper leg goes from the hip to the knee. The lower leg and foot go from the knee to the ankle. The leg needs a visible hip. The knee and ankle use the same visibility rules as the elbow and wrist.
- **Lost limbs.** A limb that the tracker loses keeps its last pose for 350 ms. Then it returns to its place on the trunk. A hand is lost with its arm, and it follows the same 350 ms rule.
- **Lost body.** When the body is lost, the page keeps the last fit for 400 ms. After that the body is hidden, and the status line says that no person is found. A frame that gives no fit counts as a lost frame.

### Frames that give no fit

A frame is not used when the body breaks one of these rules. The page then keeps the last fit, as for a lost body. It hides the body after 400 ms.

1. **The hips are above the shoulders.** All four points (both shoulders and both hips) must be at least 50% sure. Each point must lie inside the picture from top to bottom. The rule checks the vertical position only. The rule is `upsideDown` in `src/body.js`.
2. **The shoulders are too close.** The shoulders must be at least 6% of the picture width apart (`MIN_SHOULDER_SPAN` in `src/body.js`).
3. **The hips are too close.** With the hip fit, the hips must be at least 3% of the picture width apart (`MIN_HIP_SPAN` in `src/body.js`).

The first rule and the second rule stop a small false person near the bottom of the picture from drawing a model. The 2026-12-01 log showed that case.

### The trunk proportion

The trunk proportion is the height scale divided by the width scale. It is measured from the hips when the hips are in use. It is kept for this person.

- **Limits.** A measurement must be from 0.8 to 1.25 (`RATIO_LIMITS` in `src/body.js`). A measurement outside these limits is not used. The proportion then goes back to 1, as it does when no hips are in use.
- **New measurement.** The proportion moves 63% of the way to a new measurement in 250 ms.
- **No hips in use.** The proportion moves 63% of the way back to 1 in 4 s (`RATIO_RELAX_TIME`). It is about 95% of the way back after 12 s.
- **Why.** A proportion of 0.79 that was measured while the person stood stayed after the person sat down. It squashed the skull (see "What the 2026-12-01 log showed").

The return to 1 has a cost. A seated person whose hips stay out of view loses a measured proportion after a few seconds. The page then draws the model with the proportion of 1. The limits and the return are a choice. They are not checked on a camera.

### The hip fit

The shoulders can be out of the picture. This happens, for example, when you stand close to the camera. When the shoulders are not usable, but both hips are, the hips give the fit. The rules are these:

- **The hips give the position, the rotation and the width.** The middle of the two hips sets the position. The line between the hips sets the rotation. The distance between the hips sets the width.
- **The shoulders are placed from the hips.** The page computes the two shoulder positions from the hips, using the model's own shoulder places. The arms are rooted at these shoulder positions.
- **The height scale keeps the learned proportion.** The height scale is the width scale times the proportion that is learned for this person.
- **The width proportion is learned.** The hips are narrower or wider than the shoulders by a proportion that differs for each person. The page learns this proportion (`hipScale`) when both shoulders and both hips are in view. The value stays between 0.6 and 2.2. It moves to a new measurement over 600 ms. When the shoulders leave the picture after they were in view, the page uses the last shoulder width to set the value. When the hips were seen first, the value stays close to 1 until both shoulders and hips are in view.
- **Starting the hip fit.** The hips must be at least 50% sure, and inside the picture by 3%. The left hip must be on the right of the picture. The line between the hips can tilt up to 60 degrees. The hips must be at least 3% of the picture width apart.
- **Hips of a person at a desk.** The tracker guesses hips for a person who sits at a desk. When the nose is in view (at least 50% sure), the hips must be at least 15% of the picture height below the nose, or they are not used. If the very first picture of a person has no shoulders, the hip width is not taken as a measure of the shoulders: the proportion stays at 1 until the shoulders and the hips are seen together.
- **Keeping the hip fit.** The hips can stay in use at 30% sure, and up to 5% outside the picture.
- **Going back to the shoulder fit.** The page returns to the shoulder fit only when both shoulders are at least 50% sure and inside the picture by 2%. This stops the fit from flickering when the shoulders are at the top edge.
- **No fit.** When the shoulders and the hips are both not usable, there is no fit. The page keeps the last fit for 400 ms, as for a lost body.

The hip fit has not been tested with a real camera. See "Known limits and open items".

The status line shows one of these messages:

- "Tracking your body." The shoulders and the hips are used.
- "Tracking your shoulders. Stand back to show your hips for a better fit." Only the shoulders are used.
- "Tracking your hips. Your shoulders are out of the picture. Stand back to show the whole body." The hips give the fit.
- "No person found. Stand back so that the camera can see your shoulders and your hips." Neither the shoulders nor the hips are usable.

With `?debug`, the status line also shows the width scale, the height scale, the proportion, the turn in degrees, the number of limb pieces that are tracked, and whether the hip fit is on or off. The count reads "limb pieces tracked N of 10". The total is `ARM_PIECES.length` in `src/config.js`. It counts the three pieces of each arm and the two pieces of each leg, so N runs from 0 to 10. The numbers follow the status text in X-Ray mode with a camera. They are not shown when no person is found. The status line does not show the head tilt or the jaw.

### The hand

Each hand is a separate piece. It is not part of the forearm piece. It has its own size and direction, so a hand that is close to the camera can look larger than the forearm.

None of this hand behaviour is verified with a real camera. The 2026-12-01 log measured the hand points only for their position (see "What the 2026-12-01 log showed").

The hand follows two tracker points, and the wrist:

- **Left hand:** the little-finger point (17) and the index-finger point (19).
- **Right hand:** the little-finger point (18) and the index-finger point (20).

The hand goes from the end of the forearm piece to the middle of those two points. The forearm piece ends at the tracked wrist, so the two pieces meet. A short forearm can be held in place. Then its end is not at the tracked wrist, and the hand starts from that end. The model's matching point is the anchor `knuckleL` or `knuckleR` in `data/meta.json`. It is the middle of the far ends of metacarpals II and V. It lies about 8.5 cm from the wrist, measured in 3D from the values in `data/meta.json`. In the picture plane (x and y only) the distance is about 8.2 cm.

The rules are these:

- **Points in use.** To start, both hand points need a visibility of at least 0.4, and they must be inside the picture. To keep them, the visibility must be at least 0.2. A point can be up to 5% outside the picture to keep it.
- **Size.** The hand size is kept between 0.7 and 2.2 times the forearm size (`HAND_SCALE_LIMITS` in `src/config.js`).
- **Root.** The hand starts where the forearm piece ends, not at the tracked wrist.
- **Turn.** The hand does not turn farther than 1.4 rad (80 degrees) from the forearm direction. The limit is `HAND_TURN_LIMIT` in `src/body.js`.
- **Start and keep length.** The hand length is the distance from the root of the hand (the end of the forearm piece) to the middle of the two points, in cm of the person. A hand starts to follow its points when this length is at least 2.5 cm. The limit is `HAND_MIN_CM` in `src/body.js`. A hand that follows its points keeps following them down to 1.5 cm. The limit is `HAND_KEEP_CM` in `src/body.js`. The lower keep limit stops the hand from switching between two sizes at the limit.
- **Short hand.** A hand that followed its points on the frame before, and that is now shorter than 1.5 cm, keeps its last size and direction. It stays on the wrist. A short hand points at the camera, so its direction is noise.
- **Fallback to the forearm.** The hand follows the forearm when the hand points are not usable, when the wrist is not seen, or when a hand that never started is shorter than 2.5 cm. The forearm uses the trunk smoothing here.
- **Smoothing.** While a hand follows its own points, it moves toward them over 200 ms. The limit is `HAND_TIME` in `src/body.js`. While it follows the forearm, it uses the trunk smoothing.
- **No smoothing at a change.** The hand is not smoothed when it changes between its own points and the forearm. It is also not smoothed when the wrist appears or disappears.

The hand has no finger tracking. The fingers do not bend.

The demo draws the simulated hand at 1.5 times the forearm size (`DEMO_HAND_SCALE` in `src/demo.js`). The demo tests check that the follower reaches this size after a settle.

### The head

The skull tilts about the top of the spine. The pivot is the `neck` anchor in `data/meta.json`. The upper teeth stay with the skull.

The tilt is the angle of the ear line in the picture, minus the angle of the shoulder line. With the hip fit, the shoulder line is the line that the hips give. The page uses the ears when both are at least 50% sure and no more than 2% outside the picture. If the ears are not usable, the page uses the mouth corners. The mouth corners need at least 30% sure and no more than 5% outside the picture.

The rules for the ears and the mouth corners are these:

- The person's left ear must be on the right of the picture. The same rule applies to the mouth corners. If the two points are in the wrong order, the head goes level.
- A tilt larger than 0.6 rad (about 34 degrees) is held at 0.6 rad.
- When neither pair is usable, the head goes level.

The tilt is smoothed over 110 ms. A positive tilt turns the left ear up, in the picture.

The skull keeps its own shape. The head is scaled by the width scale divided by the height scale, about the top of the spine (`headMatrix` in `src/stage.js`). So a trunk proportion away from 1 does not squash or stretch the skull.

The head moves only in the picture plane. The code does not read a nod or a turn of the head.

### The jaw

The jaw, the lower teeth (`teethLower`) and the tongue open about the jaw joint. The jaw joint is the `jawPivot` anchor in `data/meta.json`. At full opening the jaw turns 0.5 rad (about 29 degrees).

The jaw opening comes from the face tracker. The jaw covers 63% of the change in 45 ms when it opens. It covers 63% of the change in 90 ms when it closes. The jaw opens faster than it closes.

The face tracker is MediaPipe's face landmarker, in `vendor/mediapipe/face_landmarker.task`. The page reads its `jawOpen` score on a square crop of the camera picture:

- The square is centred on your nose. The nose must be at least 50% sure.
- The side of the square is 0.95 of the distance between the two shoulder points from the tracker. When a shoulder is out of the picture, its point is the tracker's guess, and the guess is still used. The side is never less than 112 camera pixels, and never larger than the picture.
- The crop is drawn to 256 by 256 pixels before the tracker reads it.
- The tracker runs on every second new camera picture. The jaw keeps its value between the runs.
- The tracker tries the GPU first, and then the CPU.

**The closed level of the mouth is learned for each person.** A closed mouth does not give a score of 0. The score differs for each person. In the 2026-12-01 log, a closed mouth gave 0.13 to 0.27. The page keeps a closed level (`base` in `src/face.js`):

- It starts at 0.2.
- It drops at once to any lower score.
- It rises by at most 0.02 for each second between two face runs. So a mouth that stays open does not become the closed level.
- The mouth starts to open at the larger of 0.25 and the closed level plus 0.1.
- The jaw is fully open at 0.35 above the start. Values between the start and the full opening are a straight line. The jaw value stays between 0 and 1.

The closed level resets to 0.2 when the X-ray starts (also after a camera change) and when the page enters the No camera view. The time between two face readings counts for at most 250 ms, so the closed level cannot jump after a pause (no face, no person, or the hip fit). The closed level is kept when the person only leaves the picture for a moment.

With the hip fit on, the page does not run the face tracker. The shoulder points are then the tracker's guesses. The jaw closes.

The jaw closes when the crop cannot be made. That happens when the nose is less than 50% sure, or a shoulder point has no coordinates. The jaw also closes when the face tracker finds no face.

If the face tracker fails to load, the jaw stays closed. The page stops waiting for the load after 30 seconds. The rest of X-Ray mode works. The page shows no message for this. The page tries to load the face tracker again the next time you start X-Ray mode. After five failed runs in a row, the face tracker is switched off until the next start.

### Smoothness

The model moves in four steps:

- The model is drawn at every screen refresh.
- The trackers run only when the camera has a new picture.
- Between pictures, the fit moves toward the last tracked pose. The motion stays smooth.
- Each part has its own smoothing time. The time is the time to cover 63% of the change.

The trunk fit depends on how far it has to move. The time is 150 ms when the fit is 0.4 cm or less from the tracked place. It is 40 ms when the fit is 3 cm or more from the tracked place. Between these values, the time changes in a straight line. A still person gets the long time. A person who moves gets the short time.

The other times are these:

- The turn: 260 ms. The turn also has the rate limit of 4 rad/s. See "The body follower".
- The width proportion between hips and shoulders: 600 ms, after its first value. See "The hip fit".
- The height proportion: 250 ms for a new measurement. Without hips, it goes back to 1 over 4 s. See "The trunk proportion".
- The head tilt: 110 ms.
- The arms and the legs: the same time as the trunk.
- The hands: 200 ms while a hand follows its own points. The trunk time while it follows the forearm. See "The hand".

### Camera choice

The camera drop-down is in the header. It is shown only when the browser lists two or more video cameras. Each camera has its name from the browser. When the browser hides the names, the page shows `Camera 1`, `Camera 2` and so on. The names appear after you allow camera access.

When you choose a camera, the page starts X-Ray mode with that camera.

The choice is saved in the display settings in this browser, under the setting `camera`. It is not health data. The saved value is a camera identifier of up to 512 characters.

If the saved camera is no longer there, the page uses the default front camera and clears the saved choice. The same happens when the camera is busy or cannot be read.

### Tracking log (for camera tests)

The tracking log is a file of numbers. It is for a camera problem. It is only made when you open the page with `?debug`.

In X-Ray mode with a camera, a button that follows the status reads **Save the tracking log (numbers only)**. Press it to save the file. The browser downloads it as `gastro-xray-tracking-log.json`. The folder depends on your browser's download settings. The page makes the file in the browser. Nothing is sent.

The file holds these parts:

- `points`: the tracker point numbers, in the order used by each row. They are 0 (nose), 7 and 8 (ears), 9 and 10 (mouth corners), 11 and 12 (shoulders), 13 and 14 (elbows), 15 and 16 (wrists), 17 to 22 (hand points: 17 and 19 for the left hand, 18 and 20 for the right, and 21 and 22, which the follower does not use), 23 and 24 (hips), 25 and 26 (knees) and 27 and 28 (ankles).
- `stage`: the size of the picture in pixels, as `width` and `height`.
- `rows`: one row for each camera picture that the trackers read. The page keeps up to 4000 rows. Each row has:
  - `t`: the milliseconds since the page loaded.
  - `points`: for each point in `points`, the list `[x, y, visibility]`, or `null` when the tracker gave no points. The values x and y are from 0 to 1, with y down. The values are rounded to three decimal places.
  - `fit`: `found`, `fromHips`, `usedHips`, `sx` and `sy` (picture pixels for one cm), `ratio`, `yaw` and `roll` (radians), `jaw` (0 to 1), `hipScale` and `limbs` (the number of limb pieces tracked, 0 to 10).

The file holds no picture. The positions describe where your body is in the picture, so treat the file as personal. You decide whether to share it.

The rows stay in the page's memory until you reload or close the page. The page adds no rows in demo mode. After 4000 rows, the page adds no more rows. The button still saves the rows that it has.

### No camera mode

Select **No camera**, or select **Use it with no camera** on the first screen. No camera is used.

Drag the model to turn it. Use the mouse wheel to zoom. On a touch screen, pinch to zoom. Select an organ or a condition to move the camera toward it.

### The Explore tab

The Selected bar is at the top of the tab. It stays at the top while the list scrolls. It shows one chip for the condition and one chip for the organ. The condition chip shows the short name of the condition. The organ chip shows the organ name. Select a chip to remove that selection only. The **Clear** button removes both selections. It shows only when something is selected. With nothing selected, the bar reads "A condition, an organ, or one of each".

The Explore tab holds two lists. The first list has the seven conditions of the Health Hub. Under the conditions, the range slider of the selected condition shows (see below). The second list, headed "Affected organs", has the 13 organs. **The range slider.** A condition with steps ("Example of the range, from healthy to severe") shows its slider directly under the condition chips, not in the card. The slider moves the picture from healthy to severe. The name of the step always shows under the slider. Its text is closed. Select **More** under the step name to open the text. The diagram notice always shows below the step text. The text stays open while you move the slider. Selecting or clearing an organ keeps the step text open. Selecting or clearing a condition closes it again, and the slider goes back to the first step. A condition with no steps (for example IBD) has no slider, and the slider box is hidden. With no condition selected, the box is hidden too. Each step change shows the stage caption again for 3 seconds. The organ list keeps all 13 organs; the organs of the selected condition are marked.

The organs are in order, from the mouth to the anus:

1. Mouth and salivary glands
2. Oesophagus (food pipe)
3. Stomach
4. Liver
5. Gallbladder
6. Pancreas
7. Small bowel: duodenum
8. Small bowel: jejunum
9. Small bowel: ileum
10. Caecum and appendix
11. Large bowel (colon)
12. Rectum
13. Anus

The seven conditions are:

1. Crohn's disease
2. Ulcerative colitis
3. Diverticular disease and diverticulitis
4. Inflammatory bowel disease (IBD)
5. Microscopic colitis
6. Irritable bowel syndrome (IBS)
7. Colorectal (bowel) cancer

The condition chips show short names: Crohn's, UC, IBD, Diverticular, Microscopic colitis, IBS and Bowel cancer. The full name is in the tooltip, and a screen reader reads it. The short names are in `CONDITION_SHORT` in `src/config.js`.

**Selecting.**

- Select an entry to show it. Select the same entry again to clear it.
- A condition and an organ can be selected at the same time. The picture then shows the condition. The organ stays in focus.
- The organs that the selected condition involves are marked. The list heading shows "Purple: in the condition". Each marked organ has a purple bar on its left. On phones it also shows the text "IN CONDITION". A marked organ has the tooltip and the screen reader text "Part of the selected condition". An organ is marked when one of its parts is in the condition's picture (`organsInCondition` in `src/content.js`). For example, Crohn's disease marks the ileum, the caecum, the colon and the rectum.
- Inflammatory bowel disease marks no organs. It is a group name, and it has no picture of its own.
- **Clear** clears both the condition and the organ. It shows only when something is selected.
- Touch or click an organ in the picture to select it. The selected condition stays. A touch selects an organ when the pointer moves less than 6 pixels in total. In No camera mode, a larger movement turns the model. In X-Ray mode, dragging does not turn the model.
- Only the digestive organs and the three accessory organs (liver, gallbladder and pancreas) respond to a touch. The bones and the body outline do not.

**The information card.** The card starts closed. Its summary line always shows what is selected:

- Nothing selected: "Start here", with the line "Follow your food from the mouth to the anus".
- An organ: "Organ", with the organ name.
- A condition: "Condition", with the condition name.
- Both: "Condition and organ", with a line like "Crohn's disease: Small bowel: ileum".

Select **More** to open the card. When the card is open, the button reads **Close**. Open, the card shows the condition first, then the organ. The organ card shows the organ text and its sources. The summary line scrolls with the panel. The Selected bar does not. A hidden line tells a screen reader what is selected, because the text in a closed card is not read. An organ that is part of the condition also has the text "Part of the selected condition" for a screen reader and as a tooltip.

The condition card shows what changes, the typical symptoms, when to get help, a link to the full guide on the Health Hub, and the sources. It shows the linked conditions as buttons. The IBD card links to Crohn's disease, ulcerative colitis and microscopic colitis.

Four conditions have a slider: Crohn's disease, Ulcerative colitis, Diverticular disease and diverticulitis, and Colorectal (bowel) cancer. The slider shows an example of the range, from healthy to severe. It does not show a stage of your condition. Each step changes the picture.

Microscopic colitis and IBS have no slider. Their pictures do not change. The page highlights the part of the gut that the condition involves. Inflammatory bowel disease has no picture and no slider.

When you select a condition, or move its slider, the stage caption "Example diagram. This is not your body." shows for 3 seconds and then fades. See "The screen".

### Display settings

Open the **Display** tab to change the picture. The settings are saved in this browser each time they change. The page stores display values only.

| Control | Setting | What it does | Default |
|---|---|---|---|
| Organ names | `labels` | Shows organ names with lines to the organs. In X-Ray mode, the names show only when the body is found. | On |
| Liver, gallbladder and pancreas | `accessory` | Shows the three accessory organs. A selected organ shows even when this is off. | On |
| Skeleton | `skeleton` | Shows the bones. | On |
| Body outline | `outline` | Shows the outline of the body. | On |
| Look: X-ray, Solid | `look` | X-ray draws glowing edges. Solid draws lit surfaces. | X-ray |
| Brightness | `brightness` | Sets the strength of the picture. Range 0.3 to 2.2. | 1 |
| Real picture | `real` | Sets how much of the camera picture shows through the dark cover. X-Ray mode only. | 35% |
| Fit: Size | `size` | Scales the model. Range 70% to 140%. X-Ray mode only. | 100% |
| Fit: Width | `width` | Stretches the model sideways. Range 80% to 125%. X-Ray mode only. | 100% |
| Fit: Height | `height` | Stretches the model up and down. Range 80% to 125%. X-Ray mode only. | 100% |
| Fit: Left / right | `shiftX` | Moves the model sideways. Range -6 cm to 6 cm. X-Ray mode only. | 0 cm |
| Fit: Up / down | `shiftY` | Moves the model up and down. Range -8 cm to 8 cm. X-Ray mode only. | 0 cm |
| Reset the fit | none | Sets the five fit settings to their defaults. | None |

The "Fit to my body" box and the "Real picture" row show only in X-Ray mode.

The fit settings move the model. They do not scale the arms, the hands and the legs.

### The safety notice and the bottom bar

The bottom bar shows the safety notice. The text comes from `content/gut.json`:

> This is an educational picture. It cannot diagnose or treat any condition. In an emergency call 999. For urgent advice that is not an emergency, call NHS 111. For anything else, speak to your GP or specialist team.

The notice has an X button. The X hides the notice for this visit only. The page keeps the choice in sessionStorage, under the key `gastro-xray/notice-closed`. Browsers keep sessionStorage for one tab. A reload in the same tab keeps the notice hidden. A new tab shows it again. The **Safety** button in the footer shows the notice again at once. The About tab always holds the full safety text.

On a window 900 pixels wide or less, the notice shows a short line instead: "Emergency: call 999. Urgent advice: NHS 111. More in the About tab."

The bottom bar also shows the draft mark, and the credit for BodyParts3D. On a window 900 pixels wide or less, the credit is hidden.

The draft mark reads "Draft text, not yet checked by a clinician." It shows while the `reviewStatus` text in `content/gut.json` starts with DRAFT. The page no longer shows a red banner. The draft mark is the only draft notice on screen.

The test `marks the content as DRAFT, so that nobody ships it unreviewed without changing this field` in `tests\content-safety.test.js` checks that `reviewStatus` starts with DRAFT.

## Configuration

| Name | Where it is read | What it does | Required | Default |
|---|---|---|---|---|
| First argument to `serve.mjs` | `serve.mjs` | The port that the server listens on. For example `node serve.mjs 9000`. | No | 8124 |
| `PORT` environment variable | `serve.mjs` | The port, when no first argument is given. | No | 8124 |
| `?demo` in the address | `src/main.js` | Starts the demo with a simulated person and no camera. The simulated head tilts, the simulated jaw moves, the simulated hands are 1.5 times the forearm size, and the simulated shoulders leave the picture from 9 s to 14 s of every 20 s. | No | Off |
| `?debug` in the address | `src/main.js` | Shows the tracker points. In X-Ray mode with a camera, it also shows the fit numbers in the status line. It adds the button that saves the tracking log. | No | Off |
| Display settings | Browser local storage, key `gut-xray/display-v1` (`src/settings.js`) | Saves the display settings and the camera choice in this browser. | No | See "Display settings" |
| `content/gut.json` | Project folder | All organ and condition text, sources, the notice and the DRAFT status. | Yes. The page stops without it. | None |
| `data/meta.json` and `data/meshes.bin` | Project folder | Model data: meshes, label points, body anchor points and the condition sites. | Yes. The page stops without them. | None |
| `vendor/mediapipe/` | Project folder | The pose tracker, the face tracker and the MediaPipe runtime. The paths are `POSE_MODEL` and `FACE_MODEL` in `src/config.js`. | Yes for X-Ray mode. Without the face tracker the jaw stays closed. | None |

The page loads `content/gut.json`, `data/meta.json` and `data/meshes.bin` from the project folder. Keep those paths.

`src/config.js` holds fixed values: the mesh table, the limb pieces, the hand size limits, the colours, the tracker point numbers and the vendor file paths. These values are not settings. Change them in the code only.

The rules that tune the body follower (the limits, the times and the closed level of the mouth) are constants in `src/body.js` and `src/face.js`. They are not settings. The browser storage key is `gut-xray/display-v1`. Settings saved under the old key `gut-explorer/display-v1` are not read.

## Safety rules

These rules are part of the design. Do not break them when you change the content or the code.

1. **No diagnosis and no treatment.** The page says so on the first screen, in the bottom bar and in each card.
2. **No health data from the user.** The page asks no symptom question. It gives no result about the user. The display settings hold display values only (`src/settings.js`).
3. **The camera picture stays on the device.** The video is not recorded and not sent. The tracking log holds body point positions and fit numbers, not the picture. It is saved only when you press its button.
4. **No product names and no product claims.** The page names no product.
5. **Each health statement has a source.** Each organ and condition cites at least one source key in `content/gut.json`. `validateContent` in `src/content.js` stops the page when a rule is broken. The page then shows the first three problems.
6. **Sources use https.** Each source key needs an https address. Each condition's hub link must start with `https://vancehealthhub.co.uk/`.
7. **Text is not run as HTML.** `src/cards.js` builds all text with `textContent`.
8. **No request to another server.** The page loads its files from the project folder. The only `fetch` calls use local paths. The face model and the pose model load from `vendor/mediapipe/`. The page does not load fonts or scripts from the internet. The source and hub links open in a new tab, and only when you click them.
9. **No en dash and no em dash in VANCE text.** The content checker tests every string in `content/gut.json` for these characters. Write hyphens or commas instead.
10. **A behavioural or medical claim with no source does not go into the page.** Mark it as an open question for the clinician. Use the `reviewNote` field.

## How to change the health text

1. Open `content/gut.json` in a text editor. Keep the file valid JSON.
2. Edit the text fields. Each organ has `name`, `text`, `parts` and `sources`. Each condition has `name`, `where`, `change`, `steps`, `symptoms`, `urgent`, `sources`, `hubUrl`, `pattern`, and optionally `highlight` and `linked`.
3. To add a source, add a key and an entry to the top-level `sources` object. The entry needs a `name` and an https `url`. Then use the key in the `sources` list of the organ or condition.
4. Do not type an en dash or an em dash. The check fails on them.
5. Run the tests. Use the command in "Run the tests".
6. Read the `reviewNote` fields. A `reviewNote` records an open question for the clinician. No code reads it, and the page does not show it.
7. When a clinician signs off, change the `reviewStatus` text at the top of `content/gut.json`. While the text starts with DRAFT, the page shows the draft mark in the bottom bar. After you change the text, the test `marks the content as DRAFT` fails. This is intended. Update that test on purpose, and record the sign-off with the change.

The text that is not in `content/gut.json` is in `index.html` (the welcome text, the boot-up screen text, the "Start here" text, the tab names and the footer notes) and in `src/cards.js` (the card labels and the empty-card text). The tests do not check that text. A clinician must review it too.

## How it works

- **`serve.mjs`**: a static file server. It listens on 127.0.0.1.
- **`index.html`**: the page layout, the header, the stage (with the status pill, its X, the full screen button and the stage caption), the boot-up screen, the side panel with three tabs (Explore, Display and About), the Selected bar, the information card and the bottom bar. The information card is a closed `details` element. It loads `src/main.js` as a module. The import map sends `three` to `vendor/three.module.js`.
- **`styles.css`**: the layout, the header, the status pill, the full screen button, the welcome text, the stage caption, the Selected bar, the information card, the phone rules, the touch rules and the boot-up screen. It loads no other file. Buttons and chips use the radius `--button-radius`, which is 9 pixels.
- **`src/main.js`**: start-up, the controls, the camera start and its fallback, the Explore selection, touch and wheel handling, the boot-up screen, the tracking log and the frame loop. `select` changes the organ and the condition together. `renderSelected` draws the Selected bar, with one chip for the condition and one for the organ. `showCaption` shows the stage caption, and `hideCaption` hides it. The caption shows for `CAPTION_MS` (3 seconds). `setStatus` sets the text of the status and its dot: `ok` is green, `bad` is red, and no tone is grey. `setStatus` also removes the class `closed` from the pill when the tone is `bad`. `showMode` removes it when the view changes. The `status-close` click adds the class `closed`, which hides the pill but keeps its text for a screen reader. `bindFullScreen` handles the full screen button. It adds the class `full` to `.stage-wrap`, and it asks the browser for its own full screen where that is allowed. `bindNotice` handles the X and the Safety button, and it uses the key `gastro-xray/notice-closed`. `saveLog` makes the tracking log file, `gastro-xray-tracking-log.json`. `currentPicture` combines the two pictures. `detectFace` runs the face tracker on every second new camera picture, and closes the jaw when the hip fit is on. The frame loop runs the pose tracker on each new camera picture. It starts the face tracker in the background, after the pose tracker loads.
- **`src/config.js`**: fixed values. `MESHES` lists every mesh that is drawn, with the flags `head` and `jaw`. `POSE` holds the tracker point numbers, including the ears, the mouth corners and the hand points (17 to 20). `LIMBS` holds the pieces of each arm (upper, lower and hand) and each leg (upper and lower). Each arm has its hand points and its knuckle anchor. `ARM_PIECES` lists the ten limb pieces. `HAND_SCALE_LIMITS` holds the hand size limits, 0.7 and 2.2. `HIP_VISIBILITY` is 0.3. `POSE_MODEL` and `FACE_MODEL` are the model paths. `CONDITION_SHORT` holds the short names of the condition chips. `shortName` returns the short name of a condition, or its full name when the id is not in the table.
- **`src/body.js`**: the body follower. It finds the trunk, the turn, the head tilt, the arms, the hands and the legs in each camera picture. It rejects the frames that break the rules in "Frames that give no fit". It sets the trunk proportion and its limits. When the shoulders are not usable, it gives the fit from the hips. It also holds the jaw value and moves it toward the value from the face tracker.
- **`src/face.js`**: the face tracker. It loads the face model, makes the square crop around the face, reads the `jawOpen` score, and learns the closed level of the mouth (`createJawCalibration`).
- **`src/geometry.js`**: pure math for the fit, the turn, the head tilt and the smoothing. `solveTrunkFit` rejects a hip measurement outside its limits.
- **`src/stage.js`**: the three.js scene. In X-Ray mode, a flat camera works in picture pixels. The skull and the mouth meshes sit in a head group. The head group tilts about the `neck` anchor and keeps its own shape (`headMatrix`). The jaw meshes sit in a jaw group inside the head group. The jaw group turns about the `jawPivot` anchor. `placeArms` gives each of the ten limb pieces its own matrix. Each piece moves by the difference between the tracked root and the trunk's root, so it stays on the trunk's shoulder or hip. The hand uses the shift of its arm. In No camera mode, a perspective camera orbits the model.
- **`src/content.js`**: `validateContent` checks the content file. `conditionPicture` turns a condition step into mesh levels. `organPicture` gives the organ's meshes in focus. `combinePictures` joins the condition picture and the organ picture: the condition's picture is kept, and the organ's meshes are added to the focus. `organsInCondition` lists the organs that the condition's picture involves.
- **`src/cards.js`**: the lists and the cards. `renderList` builds the organ list. `renderChips` builds the condition chips with their short names. `renderRange` builds the range slider under the chips. It shows the step name, and it closes the step text behind "More". The full name is the tooltip and the aria-label. `markSelected` marks the selected entry. `markRelated` marks the organs that the selected condition involves. `cardSummary` gives the summary line of the card. `renderOrganCard`, `renderConditionCard` and `renderEmptyCard` build the card bodies.
- **`src/overlay.js`** and **`src/labels.js`**: the organ names and their lines.
- **`src/cameras.js`**: the camera list, the saved choice and the camera request. Pure functions.
- **`src/settings.js`**: the display settings schema, the checks and the storage.
- **`src/trackers.js`**: loads the pose (body) tracker from `vendor/mediapipe` and reads its result.
- **`src/demo.js`**: the simulated person for `?demo`. The simulated person has a tilting head, a moving jaw, shoulders that leave the picture from 9 s to 14 s of every 20 s, and hands at `DEMO_HAND_SCALE` (1.5) times the forearm size. That phase shows the hip fit.
- **`src/meshdata.js`**: reads one mesh from `data/meshes.bin`.

## The data

### Meshes

`data/meta.json` lists 43 meshes. Each mesh is drawn by at least one entry in `MESHES` (`src/config.js`). The skin and the six arm pieces have two entries each: a veil and an outline. The meshes are:

- **Mouth:** tongue, jaw (the lower jaw bone), teeth (the upper teeth, which stay with the skull), teethLower (the lower teeth, which move with the jaw) and glands (the salivary glands).
- **Digestive tract:** oesophagus, stomach, duodenum, jejunum, ileum, caecum, appendix, ascending, transverse and descending colon, sigmoid colon, rectum and sphincter.
- **Accessory organs:** liver, gallbladder and pancreas.
- **Body outline:** the skin mesh. It holds the head, the neck and the trunk. It has no arms and no legs. The six arm pieces are separate meshes: armUpperL, armLowerL, armHandL, armUpperR, armLowerR and armHandR. The follower moves them with the tracked arms and hands.
- **Skeleton:** ribs, spine, pelvis, girdle (both clavicles, both shoulder blades and the sternum), and the skull without the lower jaw.
- **Limb bones:** for each arm, one upper piece, one lower piece and one hand piece (boneArmUpperL, boneArmLowerL, boneHandL, boneArmUpperR, boneArmLowerR and boneHandR). For each leg, one upper piece and one lower piece (boneLegUpperL, boneLegLowerL, boneLegUpperR and boneLegLowerR). The upper arm is the humerus. The lower arm is the radius and the ulna. The hand is its own piece: the carpal bones, the metacarpal bones and the finger bones. The upper leg is the femur. The lower leg is the tibia, the fibula, the patella and the foot bones.

The legs show as bones only. With the skeleton setting off, the legs are not drawn.

The model is one adult from the dataset. The dataset does not record the sex of the model in the data files. The plan for the project describes it as male.

### Binary layout

Each mesh has `nv` vertices and `ni` indices. Both are in `data/meta.json`.

- **Positions**: `nv` times 3 unsigned 16-bit values. Each vertex takes 6 bytes. The block starts at byte `offV`. For each axis, the position is `min + value / 65535 * size`, where `min` and `size` are the mesh's values in `data/meta.json`.
- **Indices**: `ni` unsigned 16-bit values, 2 bytes each. The block starts at byte `offI`. Each index points to a vertex. `ni` is a multiple of 3.

All values are little-endian. `src/meshdata.js` checks the counts, the offsets, the multiple of 3 and each index. A failed check throws a `RangeError`.

The last block in `data/meta.json` ends at byte 3,325,050. That is the expected size of `data/meshes.bin`. The value comes from the last entry, `sigmoid`: its `offI` is 3,306,936, and it has 9,057 indices of 2 bytes. The size of the file on disk was not checked.

### Keys of `data/meta.json`

- `source`: the credit text for BodyParts3D.
- `units`: the coordinate text.
- `meshes`: the list of meshes. Each entry has `name`, `nv`, `ni`, `min` (3 values), `size` (3 values), `offV` and `offI`.
- `labels`: one label point for each of the 43 meshes, and one for the anus. Each value is an x, y, z point in cm.
- `anchors`: body points in cm.
  - `shoulderL`, `shoulderR`, `elbowL`, `elbowR`, `wristL`, `wristR`, `hipL`, `hipR`, `kneeL`, `kneeR`, `ankleL` and `ankleR` are the joint centres. The follower uses them to place the body in X-Ray mode. The hip fit uses the shoulder centres to place the shoulders from the hips.
  - `knuckleL` and `knuckleR` are the middle of the far ends of metacarpals II and V. The hand piece uses them as its far point. Each lies about 8.5 cm in 3D from its wrist.
  - `mouth` is a point at the mouth, from the tongue mesh. The demo uses it.
  - `neck` is the top of the spine: the top 1.5% of the spine mesh, by height. It is the pivot of the head tilt.
  - `jawPivot` is the jaw joint: the middle of the two jaw joints (condyles) of the lower jaw. It is the pivot of the jaw.
- `sites`: `pouches`, a list of 14 points, and `growth`, one point. They sit on the sigmoid colon. They show the examples in the condition pictures.

### Coordinates and units

- Units are centimetres.
- The y axis points up.
- The +x axis points to the left of the body.
- The +z axis points to the front of the body.
- The origin is the centre of the torso. It is the average of four joint centres: both shoulders and both hips.

### How `tools/build_meshes.py` makes the data

The script reads the BodyParts3D 4.0 OBJ files from the archive folder. It does this in these steps:

1. It reads `partof_element_parts.txt` for the group names, and `isa_element_parts.txt` for the tooth names. It loads the element files from the two zip files.
2. It merges the element files of each part into one mesh. It converts the source coordinates from millimetres to centimetres. It changes z-up to y-up.
3. It measures the shoulder, elbow, wrist, hip, knee and ankle joint centres from the bone files. It finds the knuckle point of each hand. That is the middle of the far ends of the second and fifth metacarpal bones. It finds the jaw joint and the neck. It sets the origin to the average of the shoulder and hip centres, and moves every mesh to it.
4. For the skin mesh, it keeps the head, the neck and the trunk. It cuts out the arm pieces, and it removes the legs below 9 cm under the lower hip. Each arm gets three pieces: the upper arm, the forearm and the hand. The split uses the lines from the shoulder through the elbow to the wrist, and on to a point 22 cm past the wrist. Skin within 7.5 cm of these lines belongs to the arm. The hand is the part of the arm skin that is past the wrist, along the elbow-wrist line. The skin mesh keeps no arm triangles. Each arm piece is smoothed.
5. It cuts each limb bone into pieces. The arm bone is cut into an upper piece (the humerus) and a lower piece (the radius and the ulna). The hand bones are a separate piece. They are the carpal bones, the metacarpal bones and the finger bones. The leg bones are cut the same way, and the lower leg holds the foot bones.
6. It splits the teeth in two meshes. The upper teeth stay with the skull. The lower teeth move with the jaw. It removes the lower jaw from the skull mesh.
7. It reduces each mesh with vertex clustering. Vertices in one grid cell become one vertex at their mean. The script searches for the cell size that gives no more vertices than the target. The target is capped at 60000 vertices.
8. It smooths the skin, the arm pieces (including the hands) and the liver with Laplacian smoothing.
9. It splits the sigmoid colon from the descending colon. See below.
10. It writes each mesh as 16-bit positions and 16-bit indices. It writes `meshes.bin` and `meta.json` to the output folder.

### The sigmoid colon

The dataset has no separate sigmoid colon. The script cuts the descending colon mesh at a height of -14 cm (`SIGMOID_TOP` in `tools/build_meshes.py`). The part below that height becomes the sigmoid colon. The value is a judgement, set after a look at the picture. It is not a measured boundary. To change it, edit `SIGMOID_TOP` and run the build again.

### Parts with no mesh

- Parotid glands: no mesh and no entry in `content/gut.json`.
- Pharynx: no mesh and no entry in `content/gut.json`.
- Anal canal: no separate mesh. The "anus" part uses the sphincter mesh.

## Tests

The suite has 692 tests in 16 files in `tests\`. The count comes from the project owner. A static count of the `it(` and `test(` calls in the files also gives 692. This README did not run the suite.

- `content-safety.test.js`: the rules for the real content file. See "Safety rules".
- `content.test.js`: the content checks, one case at a time, and the picture functions. The tests for `combinePictures` check the join of a condition picture and an organ picture. The tests for `organsInCondition` check which organs a condition marks. For example, Crohn's disease marks the ileum, the caecum, the colon and the rectum.
- `serve.test.js`: which paths the server maps to files, and which it refuses.
- `settings.test.js`: defaults, value checks, loading from storage and saving.
- `cameras.test.js`: the camera list, the saved choice and the camera request.
- `config.test.js`: the fixed values in `src/config.js`. It checks the ten pieces in `ARM_PIECES`, and the `head` and `jaw` flags of the meshes. It checks the hand entries in `LIMBS`: the hand points (17 and 19 for the left, 18 and 20 for the right), the knuckle anchors, and that each knuckle lies 6 to 12 cm from its wrist. It also checks the hand meshes and the hand bones in `data/meta.json`, and the jaw anchors. It checks the short names of the condition chips, `CONDITION_SHORT` and `shortName`. Each condition id in `content/gut.json` has a short name. No short name is longer than its full name, or empty. No short name has an en dash or an em dash. `shortName` returns the full name for an unknown id, and for the id `constructor`. It returns an empty string for null and for undefined.
- `meshdata.test.js`: the decoder. It also checks that `data/meshes.bin` matches `data/meta.json`, and that every mesh the page draws exists.
- `body.test.js`: the body fit on the simulated pose, the hip rules, the hip fit when the shoulders are out of view, the hip scale, the smoothing, the limit on the turn speed, the head tilt, the jaw, the arms and the legs. The guard tests check these rules: a frame with the hips above the shoulders gives no fit and does not change the state, the shoulders must be at least 0.06 of the width apart, and the hips must be at least 0.03 of the width apart for the hip fit. The proportion tests check the limits of 0.8 to 1.25, the rule that a measurement outside the limits is not used, and the return to 1 over 4000 ms when no hips are in view. The hand tests check these rules: the size limits (0.7 and 2.2 times the forearm), the 2.5 cm rule, the start and keep visibility, the wrist kept on the tracked wrist, no smoothing when the hand changes source, the 350 ms hold with the arm, and the left and right points.
- `hipguard.test.js`: the hip fit for a person at a desk. Guessed hips that are not clearly below the nose are not used. A control test shows that hips clearly below the nose are used. Another test shows that the rule needs a nose that is at least 50% sure.
- `face.test.js`: the face crop, the reading of the face tracker result, and the jaw calibration (`createJawCalibration`). The calibration tests check the start at 0.2, the reset, the closed mouth values from the 2026-12-01 log (0.13 and 0.27), the rise limit of 0.02 per second, the start margin of 0.1 above the closed level, the drop to a lower score at once, and the handling of null scores. The tests do not load the model.
- `demo.test.js`: the simulated pose, the head tilt and the jaw of the demo. It also checks that the follower reads the demo head tilt. The hand tests check that each hand reaches `DEMO_HAND_SCALE` times the forearm within 1% after it settles, and that the hand points land on the demo's knuckle points on the first frame at 4 s.
- `cards.test.js`: `cardSummary` only. It checks the summary line with nothing selected, with one selection and with both. It checks that the function does not change its inputs. The `cardSummary` tests do not need a DOM.
- `cards-dom.test.js`: `renderList`, `renderChips`, `markSelected` and `markRelated` in `src/cards.js`, with a small fake DOM written in the test file. The fake DOM supports class selectors only, and it throws on any other selector. The tests check the chip text, the class `cond`, the data id, the tooltip, the aria-label, the click callbacks, the `on` class and `aria-pressed`, the `related` class, the IN CONDITION tag and its aria-hidden, the aria-description and the title. They do not test `renderOrganCard`, `renderConditionCard` or `renderEmptyCard`.
- `geometry.test.js`: the math helpers.
- `labels.test.js`: the label columns and spacing.
- `trackers.test.js`: reading the tracker result.

### What the tests do not cover

- The build script `tools/build_meshes.py`. No test runs it.
- The page itself: the layout, the controls, the cards and the labels. The layout in `styles.css` was checked by hand in demo mode only. See "What the layout checks covered".
- The boot-up screen and the tracking log.
- The 3D rendering and the shaders.
- The camera and the body tracker with a real person, including the hip fit, the hands, the trunk proportion and the jaw.
- The face tracker with a real face. `loadFaceTracker` in `src/face.js` is not run by any test.
- `renderConditionCard`, `renderOrganCard` and `renderEmptyCard` in `src/cards.js`. Their DOM is not tested.

### Checks in the browser

Open `?demo`. Check the picture, the labels, the sliders, the head tilt, the jaw, the hands and the touch selection. The demo shows a simulated person, so the fit is known. The shoulders leave the picture from 9 s to 14 s of every 20 s. Check the picture in that phase for the hip fit. The status line does not change in demo mode, so it does not show the hip fit message. The browser console shows `window.__gut`, which exists only in demo mode.

On the Explore tab, select a condition, then an organ. Check that the picture shows the condition, that the organ stays in focus, and that the organ is marked in the list. Check that the card summary reads "Condition and organ", and that the Selected bar shows two chips.

### What the layout checks covered

The project owner ran these checks in the browser. They used demo mode (`?demo`), with no camera. The window sizes were 1366 by 768, 1024 by 768, 768 by 1024, 932 by 430, 390 by 844, 375 by 812 and 360 by 740 pixels. At each size, the checks looked for:

- no page scroll,
- no horizontal overflow,
- the footer in view,
- no errors in the browser console.

At the touch sizes, the checks also looked for 44 pixel targets.

These checks did not use a real phone or a real camera. The 44 pixel check covers the controls listed under "Phones and touch screens". Two controls are smaller. See "Open code issues".

## Known limits and open items

The 2026-12-01 log is the only real-camera evidence. Nothing after that log is checked with a camera. The changes made from the log are not checked on a camera either. The hip fit, the trunk proportion, the head tilt, the jaw, the hands, the arms, the legs and the boot-up screen have not been run with a real person on a real camera since these changes.

**Not verified with a real camera**

- The new frame rules. It is not known whether they stop the false person in every case, or whether they reject a real person who stands close.
- The trunk proportion limits and the return to 1 over 4 s. It is not known how a real person moves under these rules.
- The skull shape with the new scaling. The log showed the 0.79 proportion, but the scaling has not been seen on a camera.
- The jaw. The closed level, the start and the full opening are set from the log values. The speed of the jaw, and the values for a real open mouth, are not checked. The jaw closes with the hip fit. This has not been seen on a camera.
- The fit, the arms, the hands and the legs. No one has run X-Ray mode with a real camera on this version after the log.
- The hands. The 2026-12-01 log measured the hand points for their position only. The start length (2.5 cm), the keep length (1.5 cm), the size limits (0.7 and 2.2 times the forearm) and the turn limit (80 degrees) are not tested on a real hand.
- The hip fit. No one has run it with a real camera. The standing-close case was seen in the log. The hip fit values in the log were not used for a check of the rules.
- The head tilt. The direction, the size and the stability of the tilt are not checked on a real person.
- The face crop at a distance. A small face gives a small crop. The crop is at least 112 camera pixels, and the page scales it up to 256 pixels. That may not be enough for the face tracker.
- The frame rate on a real laptop, with the pose tracker and the face tracker both running.
- The direction of the body turn. The demo and the follower use the same convention, so the tests cannot find a wrong sign. If the model turns the wrong way, change the sign in both `src/body.js` and `src/demo.js`.
- Stability after a person stands up. The 0.79 proportion case is fixed in the code. It is not checked on a camera.
- Leg tracking is weaker than shoulder tracking. The legs can shake.
- Camera tests on a laptop and on a phone.

**Open code issues**

These issues come from the code. They are not documented as correct behaviour. Fix them in the code, not in this README.

- **Closed: the tracker points 17 to 20 are at the knuckles.** The 2026-12-01 log showed that the wrist to the middle of the hand points is 7.6 cm, against 8.2 cm in the model. The hand-to-forearm ratio is 0.38, against 0.35 in the model. This is one person and one camera. The 80 degree turn limit and the 0.7 to 2.2 size limit still apply.
- **A shoulder fault gives no fit, even when the hips are usable.** When the shoulders are in view but reversed, tilted more than 60 degrees or closer than 6% of the width, `follow` returns before it checks the hips. The hip fit is not tried for that frame. A person whose shoulders fail this rule loses the model after 400 ms, even with the hips in view.

- **Some text on phones is under 16 pixels.** The condition chips and the Selected chips are 15 pixels. The safety notice and the Selected empty line are 14 pixels. The linked-condition buttons are 14 pixels. The status pill is 13 pixels. The eyebrow labels are 12 pixels. Check these on a real phone before you rely on the 16 pixel rule.

**Accepted limits**

- A strip of skin behind each shoulder stays on the trunk when the arm moves. The cut at the shoulder is straight.
- With the shoulders in view, the hips set only the height. The lean of the trunk is not followed. The hip fit uses the hip line for the rotation. It does not measure the lean of the trunk separately.
- The head moves only in the picture plane. The page does not follow a nod or a turn of the head.
- The head tilt divides the width of the ear line and of the shoulder line by the cosine of the body turn (at most 2x), so a turn does not look like a tilt. This is not checked with a real camera.
- The jaw has one opening value. It does not move sideways. The teeth do not move apart one by one.
- The trunk proportion returns to 1 when no hips are in use. A seated person with the hips out of view loses a measured proportion after a few seconds.
- The fit settings move the arms, the hands and legs but do not scale them.
- There is no keyboard control to turn the 3D model. The lists select organs with the keyboard.
- Not drawn: the parotid glands, the pharynx and the anal canal. The anus card points at the sphincter mesh.
- The sigmoid colon is a cut of the descending colon at -14 cm. It is a judgement, not a measured structure.
- Some pouch markers can sit a little inside the bowel wall.
- The model is one adult from the dataset. The dataset release notes say that it can contain errors.
- The hand has no finger tracking. The fingers do not bend. The hand is one rigid piece from the end of the forearm to the knuckle point. A hand held close to the camera is drawn as a larger rigid hand, not as a hand with bent fingers.
- The skull does not turn with your head. It only tilts. See "The head".
- The head size can differ from your real head by about 10 to 15 percent. This is an estimate. It was not measured.

**Health content**

- All health text is a draft. No clinician has reviewed it. `reviewStatus` in `content/gut.json` says so.
- Eight entries have an open `reviewNote`. They are the organs caecum and colon, and the conditions Crohn's disease, ulcerative colitis, diverticular disease, microscopic colitis, IBS and colorectal cancer. Each note names the point to check.
- Some text is not in `content/gut.json`. It is in `index.html` and `src/cards.js`. The tests do not check it.

**Before the page goes on the VANCE Health Hub**

1. Camera tests pass on a laptop and on a phone. The tests include the frame rules, the trunk proportion, the head tilt, the jaw, the hip fit, the hands, the boot-up screen and the frame rate.
2. A clinician reviews the content and the pictures.
3. VANCE regulatory staff confirm that the tool is outside the medical device rules.
4. The licence of the MediaPipe files in `vendor/mediapipe/` is confirmed. This covers the pose model and the face model.
5. The hub integration is a separate task. It is in the VANCE-HealthHub-WP repository.

**The project has no licence.** `package.json` has no licence field, and the folder has no licence file. The project licence is not set.

## Licence and credits

Anatomy meshes: BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.

Licence text: https://creativecommons.org/licenses/by/4.0/

The meshes were joined, simplified and converted for this tool. The conversion code is in `tools/build_meshes.py`.

Source archive: https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/

A dated copy of the BodyParts3D licence page is in the project at `records\bodyparts3d_licence_page_2026-11-30.html`. Keep this file. Older copies of the dataset still show an older licence.

three.js r160 (`vendor/three.module.js`) is licensed under MIT. The file header says so.

MediaPipe (`vendor/mediapipe/`): the folder holds the runtime (`vision_bundle.mjs` and `wasm/`), the pose model (`pose_landmarker_lite.task`) and the face model (`face_landmarker.task`). The licence of these files is not confirmed. The vendored files do not show the licence or a version number. Google publishes MediaPipe models under the Apache 2.0 licence. That is a general statement. It does not confirm the licence of these files. Confirm it for each file before a public release.

The project owner's record says that the face model came from Google's MediaPipe model storage on 2026-12-01, in the same download as the pose model. The record gives the size as about 3.7 MB. The repository does not show the download date or the size.

## Common problems

These messages come from the code. The text in brackets is the cause that the code adds.

- **"Could not load the model: ..."**: a data file did not load, or the content file has a problem. The message gives the cause. Check that the server is running, and that the project folder is complete.
- **"The content file has problems: ..."**: `content/gut.json` fails a check. The message lists the first three problems. Fix the named field, and reload.
- **"content/gut.json gave HTTP 404"** (or another data file): the server cannot find the file. Check the file path, and start the server again from the project folder.
- **"The camera is blocked, so this is the view with no camera. Drag to turn the model."**: the browser blocked the camera. Allow camera access for this page in the browser settings. Then select **X-Ray** again.
- **"Could not start the camera (...). This is the view with no camera."**: the camera failed. The text "this browser does not give a camera to this page" means that the browser has no camera API for this page.
- **"Could not start the body tracker (...). This is the view with no camera."**: the MediaPipe pose files did not load. Check that `vendor/mediapipe/` is complete.
- **"The camera stopped. This is the view with no camera."**: the camera was unplugged, or its permission was removed, during X-Ray mode.
- **"No person found. Stand back so that the camera can see your shoulders and your hips."**: the tracker does not see both shoulders, and does not see both hips, with enough confidence. Either pair is enough. Stand back, and check the light.
- **The model hides, and the status line says no person is found, when you stand close.** The frame broke a body rule (see "Frames that give no fit"). Stand back until both shoulders are at least 6% of the picture width apart, and both shoulders are above both hips.
- **"Tracking your shoulders. Stand back to show your hips for a better fit."**: the hips are not visible. The fit uses the shoulders only. It is less exact.
- **"Tracking your hips. Your shoulders are out of the picture. Stand back to show the whole body."**: this is not an error. The shoulders are out of the picture, and the hips give the fit. The hip fit is not tested with a real camera.
- **No message, and the jaw stays closed.** This happens when the face tracker fails to load, when the camera does not see a nose with at least 50% certainty, when a shoulder point is missing, or when the hip fit is on. The rest of X-Ray mode works. Check that `vendor/mediapipe/face_landmarker.task` is in place and complete. Check that the camera sees your face, with your shoulders in the picture. The page tries to load the face tracker again the next time you start X-Ray mode.
- **The mouth opens too little or too much.** The closed level is learned for each person. It starts at 0.2 and it can take several seconds to rise. Switch to No camera and back to X-Ray to reset it (see "The jaw").
- **A hand that is drawn too large or too small.** This is not an error message. The hand follows its two finger points, and those points may be inaccurate. See "The hand" and "Open code issues".
- **"The picture stopped with an error: ..."**: a run-time error. The message gives the cause.
- **`Mesh "<name>": data is outside the buffer`**, **`... index count is not a multiple of 3`** or **`... index N has no vertex`**: `data/meshes.bin` does not match `data/meta.json`. Restore both files, or run the build again.
- **`MISSING <name> [...]`** (build output): the archive does not have these element files. The script builds the mesh without them. Check that both zip files are in the archive folder.
- **`FileNotFoundError` for `partof_element_parts.txt` or `isa_element_parts.txt`** (build output): a text file is missing from the archive folder. Both text files are required.
- **`too many vertices in <name>`** (build output): the mesh has more than 65535 vertices. The build stops.
- **The port is already in use**: Node reports the error. Start the server with another port, for example `node serve.mjs 9000`.
- **A failing test named `marks the content as DRAFT` after a sign-off**: this is intended. See "How to change the health text".
