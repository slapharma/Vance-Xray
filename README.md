# Gut X-Ray

> **This is not a medical tool.**
>
> Gut X-Ray does not diagnose or treat any condition. It takes no health data from you. It gives you no result about your body.
>
> All health text in this tool is a draft. A clinician must review it before the tool goes on the VANCE Health Hub.
>
> VANCE regulatory staff must confirm that this tool is outside the medical device rules.

## What it is

Gut X-Ray is an educational picture of the digestive system, from the mouth to the anus. It also shows the skeleton. It is made for the VANCE Health Hub (vancehealthhub.co.uk).

You can use the page in two ways:

- **X-Ray.** Your camera picture is shown. The digestive system and the skeleton are drawn on your body.
- **No camera.** A 3D model of one adult is shown. You turn the model with your mouse or finger.

You can select an organ to read what it does. You can select one of the seven Health Hub conditions to see how it can change the gut.

The folder and the project name are still `gut-explorer`. The page, the title and the buttons say Gut X-Ray.

## Status

- The page is built and tested in demo mode. Open it with `?demo`. See "Run it".
- The camera path has not been verified with a real camera. The fit, the arms and the legs are not proven on a real person. See "Known limits and open items".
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
Gut X-Ray: http://localhost:8124/  (demo: http://localhost:8124/?demo)
```

The server listens on 127.0.0.1 only. Other computers and phones on your network cannot reach it. To use another port, pass it as the first argument, for example `node serve.mjs 9000`. The `PORT` environment variable also works. The first argument wins over `PORT`.

`package.json` also defines `npm start`, which runs the same server.

### Open the page

| Address | What it shows |
|---|---|
| `http://localhost:8124/` | The page. Choose X-Ray or No camera. |
| `http://localhost:8124/?demo` | A simulated person, with no camera. The status line says "Demo scene. No camera is in use." |
| `http://localhost:8124/?debug` | The page with the tracker points and the fit numbers in the status line. Use it for camera tests. |

`?demo` and `?debug` can be used together. In demo mode the page draws the simulated person, so the fit is known exactly.

Open the page through the server. Do not open `index.html` from the disk. The page loads modules and data with `fetch`, and that needs the server.

The server serves only these file types from the project folder: `.html`, `.css`, `.js`, `.mjs`, `.json`, `.bin`, `.wasm` and `.task`. Any other path gives a 404 response. Hidden files and folders are refused.

### Run the tests

Run this command in PowerShell:

```powershell
node --test "G:\My Drive\CLAUDE\Ai-projects-BRIAN\FableBuild\gut-explorer\tests\*.test.js"
```

The pattern uses a wildcard. If Node does not find the tests with it, list the files in `tests\` one by one.

### Rebuild the mesh data

Run this command in PowerShell. It reads the BodyParts3D archives and writes `data\meshes.bin` and `data\meta.json`.

```powershell
python -I "G:\My Drive\CLAUDE\Ai-projects-BRIAN\FableBuild\gut-explorer\tools\build_meshes.py" "C:\dev\gut-explorer-src\archive" "G:\My Drive\CLAUDE\Ai-projects-BRIAN\FableBuild\gut-explorer\data"
```

The first argument is the archive folder. It must hold these files:

- `partof_BP3D_4.0_obj_99.zip`
- `isa_BP3D_4.0_obj_99.zip`
- `partof_element_parts.txt`

The script stops when `partof_element_parts.txt` is missing. When a zip file is missing, the script skips it and prints `MISSING` for each part that it cannot find. Keep both zip files.

The second argument is the output folder. The script overwrites `meshes.bin` and `meta.json` in that folder without a backup.

To read the shoulder, hip, elbow, wrist, knee and ankle positions and the mesh bounds without writing files, add `--inspect` at the end of the command.

The archives are not in the project folder. At the time of writing they are in `C:\dev\gut-explorer-src\archive`.

## Use the page

### One screen

The page fits one screen. Four parts make the screen:

- **Header.** The title, the camera drop-down (only when it is shown) and the two buttons, X-Ray and No camera.
- **Stage.** The picture. In X-Ray mode it shows your camera picture with the body drawn on it. In No camera mode it shows the 3D model.
- **Side panel.** Four tabs: Organs, Conditions, Display and About. The panel scrolls inside itself when its content is longer than the panel.
- **Bottom bar.** The safety notice, the draft mark and the credit for the anatomy data.

The page itself does not scroll. On a window 920 pixels wide or less, the layout changes to one column, and the side panel scrolls. This README does not record a browser check at 1366 by 768 pixels.

### X-Ray mode

Select **X-Ray**, or select **Start the X-ray** on the first screen. Allow camera access when the browser asks.

Stand back. The camera must see your shoulders and your hips. The page asks for the front camera at 1280 by 720 pixels, when the camera allows it. Your video stays on this device. The code does not record it and does not send it anywhere.

The first start loads the body tracker. The page says that the first time takes some seconds.

If the camera is blocked or a step fails, the page shows the No camera view.

### The body follower

In X-Ray mode, the page finds your body in each camera frame and moves the model to match it. The rules are these:

- **Shoulders** (tracker points 11 and 12) fix the position, the rotation and the width of the model. Both shoulders must be seen. A shoulder can be up to 5% outside the picture edge. Shoulders that are reversed, or tilted more than 60 degrees, give no fit for that frame.
- **Hips** (tracker points 23 and 24) set only the height. The height is measured as a proportion of the width. The hips do not change the width or the position. The proportion moves slowly, over 250 ms. It stays when the hips leave the picture, so the model does not jump when the hips appear or disappear.
- **Hip visibility.** The hips must be at least 50% sure, and inside the picture by 3%, to start. They can stay in use at 30% sure, and up to 5% outside the picture.
- **Turn.** The turn of the body comes from the depth of the shoulders in the tracker's 3D result. Turns smaller than about 9 degrees are made smaller still. Larger turns are used as they are. The turn is smoothed over 260 ms.
- **Mouth.** The mouth meshes (tongue, jaw and teeth) follow your mouth. They move at most 9 cm from their place on the trunk.
- **Arms.** Each arm has two pieces. The upper arm goes from the shoulder to the elbow. The forearm and hand go from the elbow to the wrist. If the wrist is not seen, the forearm continues the line of the upper arm. A very short piece, which points at the camera, keeps its last direction.
- **Legs.** Each leg has two pieces. The upper leg goes from the hip to the knee. The lower leg and foot go from the knee to the ankle. The leg needs a visible hip. The knee and ankle use the same visibility rules as the elbow and wrist.
- **Lost limbs.** A limb that the tracker loses keeps its last pose for 350 ms. Then it returns to its place on the trunk.
- **Lost body.** When the body is lost, the page keeps the last fit for 400 ms. After that the body is hidden, and the status line says that no person is found.

The status line shows one of these messages:

- "Tracking your body." The shoulders and the hips are used.
- "Tracking your shoulders. Stand back to show your hips for a better fit." Only the shoulders are used.
- "No person found. Stand back so that the camera can see your shoulders and your hips."

With `?debug`, the status line also shows the width scale, the height scale, the proportion, the turn in degrees and the number of limb pieces that are tracked, out of 8.

### Camera choice

The camera drop-down is in the header. It is shown only when the browser lists two or more video cameras. Each camera has its name from the browser. When the browser hides the names, the page shows `Camera 1`, `Camera 2` and so on. The names appear after you allow camera access.

When you choose a camera, the page starts X-Ray mode with that camera.

The choice is saved in the display settings in this browser, under the setting `camera`. It is not health data. The saved value is a camera identifier of up to 512 characters.

If the saved camera is no longer there, the page uses the default front camera and clears the saved choice. The same happens when the camera is busy or cannot be read.

### No camera mode

Select **No camera**, or select **Use it with no camera** on the first screen. No camera is used.

Drag the model to turn it. Use the mouse wheel to zoom. On a touch screen, pinch to zoom. Select an organ to move the camera toward it.

### Organs

The Organs tab lists 13 organs in order, from the mouth to the anus:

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

Select an organ to read its card. In both modes, you can also touch or click an organ in the picture. A touch selects an organ when the pointer moves less than 6 pixels in total. A larger movement turns the model in No camera mode. In X-Ray mode, dragging does not turn the model.

Only the digestive organs and the three accessory organs (liver, gallbladder and pancreas) respond to a touch. The bones and the body outline do not.

The organ card shows the organ text and its sources.

### Conditions

The Conditions tab lists the seven conditions of the Health Hub:

1. Crohn's disease
2. Ulcerative colitis
3. Diverticular disease and diverticulitis
4. Inflammatory bowel disease (IBD)
5. Microscopic colitis
6. Irritable bowel syndrome (IBS)
7. Colorectal (bowel) cancer

IBD is a group name. Its card links to Crohn's disease, ulcerative colitis and microscopic colitis.

The condition card shows what changes, the typical symptoms, when to get help, a link to the full guide on the Health Hub, and the sources.

Four conditions have a slider: Crohn's disease, Ulcerative colitis, Diverticular disease and diverticulitis, and Colorectal (bowel) cancer. The slider shows an example of the range, from healthy to severe. It does not show a stage of your condition. Each step changes the picture.

Microscopic colitis, IBD and IBS have no slider. Their pictures do not change. The page highlights the part of the gut that the condition involves.

When a condition is selected, the picture has the caption "Example diagram. This is not your body."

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
| Real picture visible | `real` | Sets how much of the camera picture shows through the dark cover. X-Ray mode only. | 35% |
| Fit: Size | `size` | Scales the model. Range 70% to 140%. X-Ray mode only. | 100% |
| Fit: Width | `width` | Stretches the model sideways. Range 80% to 125%. X-Ray mode only. | 100% |
| Fit: Height | `height` | Stretches the model up and down. Range 80% to 125%. X-Ray mode only. | 100% |
| Fit: Left / right | `shiftX` | Moves the model sideways. Range -6 cm to 6 cm. X-Ray mode only. | 0 cm |
| Fit: Up / down | `shiftY` | Moves the model up and down. Range -8 cm to 8 cm. X-Ray mode only. | 0 cm |
| Reset the fit | none | Sets the five fit settings to their defaults. | None |

The "Fit to my body" box and the "Real picture visible" row show only in X-Ray mode.

The fit settings move the model. They do not scale the arms and legs.

### The bottom bar and the draft mark

The bottom bar shows the safety notice from `content/gut.json`:

> This is an educational picture. It cannot diagnose or treat any condition. In an emergency call 999. For urgent advice that is not an emergency, call NHS 111. For anything else, speak to your GP or specialist team.

The bottom bar also shows the draft mark, and the credit for BodyParts3D.

The draft mark reads "Draft text, not yet checked by a clinician." It shows while the `reviewStatus` text in `content/gut.json` starts with DRAFT. The page no longer shows a red banner. The draft mark is the only draft notice on screen.

The test `marks the content as DRAFT, so that nobody ships it unreviewed without changing this field` in `tests\content-safety.test.js` checks that `reviewStatus` starts with DRAFT.

## Configuration

| Name | Where it is read | What it does | Required | Default |
|---|---|---|---|---|
| First argument to `serve.mjs` | `serve.mjs` | The port that the server listens on. For example `node serve.mjs 9000`. | No | 8124 |
| `PORT` environment variable | `serve.mjs` | The port, when no first argument is given. | No | 8124 |
| `?demo` in the address | `src/main.js` | Starts the demo with a simulated person and no camera. | No | Off |
| `?debug` in the address | `src/main.js` | Shows the tracker points and the fit numbers. Used in X-Ray mode. | No | Off |
| Display settings | Browser local storage, key `gut-xray/display-v1` (`src/settings.js`) | Saves the display settings and the camera choice in this browser. | No | See "Display settings" |
| `content/gut.json` | Project folder | All organ and condition text, sources, the notice and the DRAFT status. | Yes. The page stops without it. | None |
| `data/meta.json` and `data/meshes.bin` | Project folder | Model data: meshes, label points, body anchor points and the condition sites. | Yes. The page stops without them. | None |

The page loads `content/gut.json`, `data/meta.json` and `data/meshes.bin` from the project folder. Keep those paths.

`src/config.js` holds fixed values: the mesh table, the colours, the tracker point numbers and the vendor file paths. These values are not settings. Change them in the code only.

The browser storage key is `gut-xray/display-v1`. Settings saved under the old key `gut-explorer/display-v1` are not read.

## Safety rules

These rules are part of the design. Do not break them when you change the content or the code.

1. **No diagnosis and no treatment.** The page says so on the first screen, in the bottom bar and in each card.
2. **No health data from the user.** The page asks no symptom question. It gives no result about the user. The display settings hold display values only (`src/settings.js`).
3. **The camera picture stays on the device.** The video is not recorded and not sent.
4. **No product names and no product claims.** The page names no product.
5. **Each health statement has a source.** Each organ and condition cites at least one source key in `content/gut.json`. `validateContent` in `src/content.js` stops the page when a rule is broken. The page then shows the first three problems.
6. **Sources use https.** Each source key needs an https address. Each condition's hub link must start with `https://vancehealthhub.co.uk/`.
7. **Text is not run as HTML.** `src/cards.js` builds all text with `textContent`.
8. **No request to another server.** The page loads its files from the project folder. The only `fetch` calls use local paths. The page does not load fonts or scripts from the internet. The source and hub links open in a new tab, and only when you click them.
9. **No en dash and no em dash in VANCE text.** The content checker tests every string in `content/gut.json` for these characters. Write hyphens or commas instead.
10. **A behavioural or medical claim with no source does not go into the page.** Mark it as an open question for the clinician. Use the `reviewNote` field.

## How to change the health text

1. Open `content/gut.json` in a text editor. Keep the file valid JSON.
2. Edit the text fields. Each organ has `name`, `text`, `parts` and `sources`. Each condition has `name`, `where`, `change`, `steps`, `symptoms`, `urgent`, `sources`, `hubUrl` and `pattern`.
3. To add a source, add a key and an entry to the top-level `sources` object. The entry needs a `name` and an https `url`. Then use the key in the `sources` list of the organ or condition.
4. Do not type an en dash or an em dash. The check fails on them.
5. Run the tests. Use the command in "Run the tests".
6. Read the `reviewNote` fields. A `reviewNote` records an open question for the clinician. No code reads it, and the page does not show it.
7. When a clinician signs off, change the `reviewStatus` text at the top of `content/gut.json`. While the text starts with DRAFT, the page shows the draft mark in the bottom bar. After you change the text, the test `marks the content as DRAFT` fails. This is intended. Update that test on purpose, and record the sign-off with the change.

The text that is not in `content/gut.json` is in `index.html` (the welcome text, the "Start here" text and the footer notes) and in `src/cards.js` (the card labels and the empty-card text). The tests do not check that text. A clinician must review it too.

## How it works

- **`serve.mjs`**: a static file server. It listens on 127.0.0.1.
- **`index.html`**: the page layout, the header, the stage, the side panel and the bottom bar. It loads `src/main.js` as a module. The import map sends `three` to `vendor/three.module.js`.
- **`styles.css`**: the layout. It loads no other file.
- **`src/main.js`**: start-up, the controls, the camera start and its fallback, organ and condition selection, touch and wheel handling, and the frame loop.
- **`src/config.js`**: fixed values. `MESHES` lists every mesh that is drawn. `POSE` holds the tracker point numbers. `LIMBS` holds the two pieces of each arm and each leg.
- **`src/body.js`**: the body follower. It finds the trunk, the turn, the mouth, the arms and the legs in each camera frame.
- **`src/geometry.js`**: pure math for the fit, the turn and the smoothing.
- **`src/stage.js`**: the three.js scene. In X-Ray mode, a flat camera works in picture pixels. In No camera mode, a perspective camera orbits the model.
- **`src/content.js`**: `validateContent` checks the content file. The picture functions turn a condition step into mesh levels.
- **`src/cards.js`**: the lists and the cards.
- **`src/overlay.js`** and **`src/labels.js`**: the organ names and their lines.
- **`src/cameras.js`**: the camera list, the saved choice and the camera request. Pure functions.
- **`src/settings.js`**: the display settings schema, the checks and the storage.
- **`src/trackers.js`**: loads the body tracker from `vendor/mediapipe`.
- **`src/demo.js`**: the simulated person for `?demo`.
- **`src/meshdata.js`**: reads one mesh from `data/meshes.bin`.

## The data

### Meshes

`data/meta.json` lists 38 meshes. Each one is drawn by one entry in `MESHES` (`src/config.js`). The meshes are:

- **Digestive tract:** tongue, jaw, teeth, salivary glands, oesophagus, stomach, duodenum, jejunum, ileum, caecum, appendix, ascending, transverse and descending colon, sigmoid colon, rectum and sphincter.
- **Accessory organs:** liver, gallbladder and pancreas.
- **Body outline:** the skin mesh. It holds the head, the neck, the trunk and the four arm pieces. It has no legs.
- **Skeleton:** ribs, spine, pelvis, girdle (both clavicles, both shoulder blades and the sternum), and the skull without the lower jaw.
- **Limb bones:** for each arm and each leg, one upper piece and one lower piece. The upper arm is the humerus. The lower arm is the radius, the ulna and the hand bones. The upper leg is the femur. The lower leg is the tibia, the fibula, the patella and the foot bones.

The legs show as bones only. With the skeleton setting off, the legs are not drawn.

The model is one adult from the dataset. The dataset does not record the sex of the model in the data files. The plan for the project describes it as male.

### Binary layout

Each mesh has `nv` vertices and `ni` indices. Both are in `data/meta.json`.

- **Positions**: `nv` times 3 unsigned 16-bit values. Each vertex takes 6 bytes. The block starts at byte `offV`. For each axis, the position is `min + value / 65535 * size`, where `min` and `size` are the mesh's values in `data/meta.json`.
- **Indices**: `ni` unsigned 16-bit values, 2 bytes each. The block starts at byte `offI`. Each index points to a vertex. `ni` is a multiple of 3.

All values are little-endian. `src/meshdata.js` checks the counts, the offsets, the multiple of 3 and each index. A failed check throws a `RangeError`.

### Keys of `data/meta.json`

- `source`: the credit text for BodyParts3D.
- `units`: the coordinate text.
- `meshes`: the list of meshes. Each entry has `name`, `nv`, `ni`, `min` (3 values), `size` (3 values), `offV` and `offI`.
- `labels`: one label point for each mesh, and one for the anus. Each value is an x, y, z point in cm.
- `anchors`: body points in cm. They are the shoulders, elbows, wrists, hips, knees, ankles and the mouth. The follower uses them to place the body in X-Ray mode.
- `sites`: `pouches`, a list of 14 points, and `growth`, one point. They sit on the sigmoid colon. They show the examples in the condition pictures.

### Coordinates and units

- Units are centimetres.
- The y axis points up.
- The +x axis points to the left of the body.
- The +z axis points to the front of the body.
- The origin is the centre of the torso. It is the average of four joint centres: both shoulders and both hips.

### How `tools/build_meshes.py` makes the data

The script reads the BodyParts3D 4.0 OBJ files from the archive folder. It does this in these steps:

1. It reads `partof_element_parts.txt` for the group names. It loads the element files from the two zip files.
2. It merges the element files of each part into one mesh. It converts the source coordinates from millimetres to centimetres. It changes z-up to y-up.
3. It measures the shoulder, elbow, wrist, hip, knee and ankle joint centres from the bone files. It sets the origin and moves every mesh to it.
4. For the skin mesh, it keeps the head, the neck and the trunk. It takes out the four arm pieces, and it removes the legs below 9 cm under the lower hip.
5. It reduces each mesh with vertex clustering. Vertices in one grid cell become one vertex at their mean. The script searches for the cell size that gives no more vertices than the target. The limit is 60000 vertices.
6. It smooths the skin, the arm pieces and the liver with Laplacian smoothing.
7. It splits the sigmoid colon from the descending colon. See below.
8. It writes each mesh as 16-bit positions and 16-bit indices. It writes `meshes.bin` and `meta.json` to the output folder.

### The sigmoid colon

The dataset has no separate sigmoid colon. The script cuts the descending colon mesh at a height of -14 cm (`SIGMOID_TOP` in `tools/build_meshes.py`). The part below that height becomes the sigmoid colon. The value is a judgement, set after a look at the picture. It is not a measured boundary. To change it, edit `SIGMOID_TOP` and run the build again.

### Parts with no mesh

- Parotid glands: no mesh and no entry in `content/gut.json`.
- Pharynx: no mesh and no entry in `content/gut.json`.
- Anal canal: no separate mesh. The "anus" part uses the sphincter mesh.

## Tests

`tests\` holds the unit tests. They cover:

- `content-safety.test.js`: the rules for the real content file. See "Safety rules".
- `content.test.js`: the content checks, one case at a time, and the picture functions.
- `serve.test.js`: which paths the server maps to files, and which it refuses.
- `settings.test.js`: defaults, value checks, loading from storage and saving.
- `cameras.test.js`: the camera list, the saved choice and the camera request.
- `config.test.js`: the fixed values in `src/config.js`.
- `meshdata.test.js`: the decoder. It also checks that `data/meshes.bin` matches `data/meta.json`, and that every mesh the page draws exists.
- `body.test.js`: the body fit on the simulated pose, the hip rules, the smoothing and the mouth limit.
- `demo.test.js`: the simulated pose.
- `geometry.test.js`: the math helpers.
- `labels.test.js`: the label columns and spacing.
- `trackers.test.js`: reading the tracker result.

### What the tests do not cover

- The build script `tools/build_meshes.py`. No test runs it.
- The page itself: the layout, the controls, the cards and the labels.
- The 3D rendering and the shaders.
- The camera and the body tracker with a real person.

### Checks in the browser

Open `?demo`. Check the picture, the labels, the sliders and the touch selection. The demo shows a simulated person, so the fit is known. The browser console shows `window.__gut`, which exists only in demo mode.

## Known limits and open items

**Not verified with a real camera**

- The fit, the arms and the legs. No one has run X-Ray mode with a real camera on this version.
- The direction of the body turn. The demo and the follower use the same convention, so the tests cannot find a wrong sign. If the model turns the wrong way, change the sign in both `src/body.js` and `src/demo.js`.
- Stability after a person stands up. Possible causes, from a code review: shoulders at the top edge of the picture, hips at the bottom edge, noise in the turn, and a small amplification of noise in turns between 5 and 9 degrees.
- Leg tracking is weaker than shoulder tracking. The legs can shake.
- Camera tests on a laptop and on a phone.

**Accepted limits**

- A strip of skin behind each shoulder stays on the trunk when the arm moves. The cut at the shoulder is straight.
- The hips set only the height. A lean to one side is not followed.
- The fit settings move the arms and legs but do not scale them.
- There is no keyboard control to turn the 3D model. The lists select organs with the keyboard.
- Not drawn: the parotid glands, the pharynx and the anal canal. The anus card points at the sphincter mesh.
- The sigmoid colon is a cut of the descending colon at -14 cm. It is a judgement, not a measured structure.
- Some pouch markers can sit a little inside the bowel wall.
- The model is one adult from the dataset. The dataset release notes say that it can contain errors.

**Health content**

- All health text is a draft. No clinician has reviewed it. `reviewStatus` in `content/gut.json` says so.
- Eight entries have an open `reviewNote`. They are the organs caecum and colon, and the conditions Crohn's disease, ulcerative colitis, diverticular disease, microscopic colitis, IBS and colorectal cancer. Each note names the point to check.
- Some text is not in `content/gut.json`. It is in `index.html` and `src/cards.js`. The tests do not check it.

**Before the page goes on the VANCE Health Hub**

1. Camera tests pass on a laptop and on a phone.
2. A clinician reviews the content and the pictures.
3. VANCE regulatory staff confirm that the tool is outside the medical device rules.
4. The licence of the MediaPipe files in `vendor/mediapipe/` is confirmed.
5. The hub integration is a separate task. It is in the VANCE-HealthHub-WP repository.

**The project has no licence.** `package.json` has no licence field, and the folder has no licence file. The project licence is not set.

## Licence and credits

Anatomy meshes: BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.

Licence text: https://creativecommons.org/licenses/by/4.0/

The meshes were joined, simplified and converted for this tool. The conversion code is in `tools/build_meshes.py`.

Source archive: https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/

A dated copy of the BodyParts3D licence page is in the project at `records\bodyparts3d_licence_page_2026-11-30.html`. Keep this file. Older copies of the dataset still show an older licence.

three.js r160 (`vendor/three.module.js`) is licensed under MIT. The file header says so.

MediaPipe (`vendor/mediapipe/`): the licence is not confirmed. The vendored files do not show the licence or a version number. Confirm both before a public release.

## Common problems

These messages come from the code. The text in brackets is the cause that the code adds.

- **"Could not load the model: ..."**: a data file did not load, or the content file has a problem. The message gives the cause. Check that the server is running, and that the project folder is complete.
- **"The content file has problems: ..."**: `content/gut.json` fails a check. The message lists the first three problems. Fix the named field, and reload.
- **"content/gut.json gave HTTP 404"** (or another data file): the server cannot find the file. Check the file path, and start the server again from the project folder.
- **"The camera is blocked, so this is the view with no camera. Drag to turn the model."**: the browser blocked the camera. Allow camera access for this page in the browser settings. Then select **X-Ray** again.
- **"Could not start the camera (...). This is the view with no camera."**: the camera failed. The text "this browser does not give a camera to this page" means that the browser has no camera API for this page.
- **"Could not start the body tracker (...). This is the view with no camera."**: the MediaPipe files did not load. Check that `vendor/mediapipe/` is complete.
- **"The camera stopped. This is the view with no camera."**: the camera was unplugged, or its permission was removed, during X-Ray mode.
- **"No person found. Stand back so that the camera can see your shoulders and your hips."**: the tracker does not see both shoulders with enough confidence. Stand back, and check the light.
- **"Tracking your shoulders. Stand back to show your hips for a better fit."**: the hips are not visible. The fit uses the shoulders only. It is less exact.
- **"The picture stopped with an error: ..."**: a run-time error. The message gives the cause.
- **`Mesh "<name>": data is outside the buffer`**, **`... index count is not a multiple of 3`** or **`... index N has no vertex`**: `data/meshes.bin` does not match `data/meta.json`. Restore both files, or run the build again.
- **`MISSING <name> [...]`** (build output): the archive does not have these element files. The script builds the mesh without them. Check that both zip files are in the archive folder.
- **`too many vertices in <name>`** (build output): the mesh has more than 65535 vertices. The build stops.
- **The port is already in use**: Node reports the error. Start the server with another port, for example `node serve.mjs 9000`.
- **A failing test named `marks the content as DRAFT` after a sign-off**: this is intended. See "How to change the health text".
