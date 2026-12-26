# AI Shark Tank

<p align="center">
  <img src="static/studio-lobby.jpg" alt="Barklight Labs selected in the studio with the five animated investors" width="960" />
</p>

Choose **Watch episode** for a complete scripted pitch in the browser. The founder walks through the aquarium, demonstrates a product and negotiates with five investors. You can go back to a question, inspect the offers on the table and replay any line from the final transcript. The scripted show runs locally without keys.

Live mode uses **OpenAI + Anthropic**: GPT-6.2 Astra invents the startup idea. GPT-6.2 Sol Ultrafast develops the business, creates the HTML deck and plays the founder. Five named AI shark portrayals use GPT or Claude for their questions, offers and negotiation decisions. GPT-4o mini TTS supplies seven distinct synthetic voices. Businesses, numbers and portrayals are simulated, not real statements or endorsements. Tests and mock mode are fully scripted and offline.

## Demo

[Demo](https://x.com/diegocabezas01/status/2036499979934572573?s=20)

## Quick start

```bash
npm install
npm start
```

Open [http://127.0.0.1:5050](http://127.0.0.1:5050). The server loads ignored `.env.local` and `.env` files; a configured `OPENAI_API_KEY` selects live mode automatically. Live episodes require both `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` in the server environment. Missing Anthropic configuration is reported before any episode-generation spending. Credentials stay server-side. `AI_SHARK_TANK_MODE=mock npm start` runs the complete offline demo; `AI_SHARK_TANK_MODE=live` enables both providers (`openai` remains a compatibility alias). The server binds to loopback only.

**Budget test** asks GPT-6.2 Sol to invent a fresh pitch. It uses GPT-6 Luna for the founder, Mark, Kevin and Barbara, and Claude Haiku 5.5 for Lori and Daymond. It uses low reasoning effort, standard OpenAI processing, a local deck and device voices. Both keys are required. **Watch episode** is the free, scripted Test mode. The paid buttons are in the separate **Generate a new episode** section.

After Astra invents the idea, full API mode’s OpenAI cast and deck requests use exactly `model: "gpt-6.2-sol"`, `reasoning: { effort: "medium" }`, and `service_tier: "ultrafast"`. Returned metadata records the actual served tier. Errors are displayed rather than silently switching models or falling back to mock generation. See [live model documentation](https://developers.openai.com/api/docs/guides/latest-model) and [Ultrafast mode](https://developers.openai.com/api/docs/guides/ultrafast-mode).

### The cast

[Meet the cast](http://127.0.0.1:5050/cast.html) shows the same five 3D performers as the episode. Drag to orbit, scroll or pinch to zoom, and select a name to isolate one person. Try [seated poses](http://127.0.0.1:5050/cast.html?frame=seated), [hand gestures](http://127.0.0.1:5050/cast.html?frame=hands) or [Mark making an offer](http://127.0.0.1:5050/cast.html?frame=hands&gesture=offer#mark). The viewer loads local assets without starting an episode.

Compare the [speaking portraits at 45°](http://127.0.0.1:5050/cast.html?angle=45&expression=talk) and [side profiles](http://127.0.0.1:5050/cast.html?angle=90). Select **Rest**, **Smile** or **Speak** to see how each jaw, lip line and eyelid moves.

<p align="center">
  <img src="static/studio-profiles.jpg" alt="Barbara, Kevin, Daymond, Lori and Mark speaking in three-quarter view" width="960" />
</p>

<p align="center">
  <img src="static/studio-panel.jpg" alt="Five distinct seated poses, from Kevin’s steepled fingers to Mark’s relaxed lean" width="960" />
</p>

| Seat | Focus | On set |
| --- | --- | --- |
| Kevin O’Leary | Cash flow and returns | Black suit, narrow tie, fingers steepled above his lap |
| Lori Greiner | Consumer products | Black knit dress, crossed knee, gold bracelet |
| Daymond John | Brand and distribution | Double-breasted burgundy suit, patterned tie, wide stance |
| Barbara Corcoran | Founder and sales | Tailored red suit, pearls, hands folded over one thigh |
| Mark Cuban | Technology and scale | Open collar, navy jacket, one arm on the chair |

Both episode quality settings use the same cast. The five faces are fitted to a supplied frontal reference. Profiles and moving expressions are approximations. Each head has its own eyelid contours, asymmetric lip line, teeth and jaw travel. The body rig uses independent limb lengths, shoulder slopes, clothing patterns and hand sizes. Each of the ten scripted businesses has a fictional founder.

<p align="center">
  <img src="static/studio-hands.jpg" alt="Six close-ups of fingers, cuffs and wrists during rest, a question and an offer" width="960" />
</p>

### Inspect a handshake

Open [Mark and Avery](http://127.0.0.1:5050/cast.html?frame=deal&pitch=barklight#mark) in **Deal**. Select any investor and change **Founder** to try all 50 pairings.

- **Pair** shows both actors shifting their weight. Their shoulders, elbows and wrists follow a shared grip fitted to their heights and hand sizes.
- [**Grip**](http://127.0.0.1:5050/cast.html?frame=deal&detail=grip&pitch=barklight#mark) brings the camera in close. Drag to orbit or choose **Reverse** to check the other thumb and fingers.
- **Replay** shows the approach, clasp and release. Drag the gold timeline above the names to inspect a pose. With the timeline focused, the arrow keys move by one hundredth of a second. Copy the paused URL to return to that instant, such as [the hands opening](http://127.0.0.1:5050/cast.html?frame=deal&detail=grip&pitch=barklight&at=1.95#mark). **Reset view** returns to the held grip.

<p align="center">
  <img src="static/studio-handshake.jpg" alt="Avery and Mark close the Barklight Labs deal in the scripted episode" width="460" />
  <img src="static/studio-grip.jpg" alt="The cast viewer shows the same grip close up, with controls to replay and reverse the view" width="460" />
</p>

The [archived Blender viewer](http://127.0.0.1:5050/cast.html?archive=blender) still loads the original models for Kevin, Lori, Barbara and Mark. Their 18-bone rigs include `mouthOpen`, `blink`, `smile` and `frown` morphs (see [rigging notes](assets/kevin/RIGGING.md) and [neck repair history](docs/characters/neck-repair.md)).

To review the Kevin asset on its own, open [http://127.0.0.1:5050/kevin.html](http://127.0.0.1:5050/kevin.html) (portrait and full-figure framing, three angles, orbit, zoom). The editable Blender sources are `assets/kevin/kevin.blend` and `assets/kevin/kevin-rigged.blend`.

Barbara Corcoran’s reference-guided study is at [http://127.0.0.1:5050/barbara.html](http://127.0.0.1:5050/barbara.html), with portrait/full-figure views, orbit and four facial controls. It includes an editable [Blender source](assets/barbara/barbara.blend), a rigged GLB, and [build instructions and validation](docs/barbara/README.md).

## Watch an episode

1. Choose **Watch episode** to start Barklight Labs or the pitch currently on screen. **Episodes** opens ten scripted pitches, a custom idea field and the replay seed. **Surprise me** previews a different pitch.
2. Move the pointer or tap to show the player. Drag the timeline to preview a speaker and chapter, then release to jump to that line. Rewinding restores the slide, offers and cast poses for that moment.
3. Open **Deal board** or **Read slide** to pause and review what has aired. Close the panel to continue. The first pitch, product demo, offers and handshake use their own camera setups.
4. Select **View results** for the verdict. Replay a highlight such as **First offer** or **Counteroffer**, or choose any line in **Episode transcript**. These jumps reuse the same episode. You can also download the report or slide deck, watch again or choose **Next pitch**.

<p align="center">
  <img src="static/studio-pitch.jpg" alt="Founder presenting a Barklight Labs slide in the studio" width="460" />
  <img src="static/studio-verdict.jpg" alt="End of the scripted episode with the final terms, replay and transcript controls" width="460" />
</p>

**Budget test** and **API** request new paid episodes. **The API cast** lists the configured providers. Preparation shows progress and can be canceled. Share links never start paid generation automatically.

### Controls

| Key | Action |
| --- | --- |
| `Space` | Play or pause |
| `←` / `→` | Previous or next line |
| `Shift` + `←` or `R` | Restart |
| `Shift` + `→` | Skip to the verdict |
| `C` | Toggle captions |
| `I` | Toggle offer graphics |
| `B` | Open or close the deal board |
| `D` | Read the slides shown so far |
| `F` | Toggle fullscreen where supported |

Controls fade after 2.6 seconds of inactivity during playback and remain available while paused or using the keyboard. Choose 1×, 1.5×, 2× or 3×. The player remembers caption and offer graphic preferences. Muting speech or losing a voice brings up captions automatically. You can turn them off with **CC**. The music and sound effects have a separate switch.

Scripted episodes use installed device voices and a locally synthesized score. At 1×, try Barklight Labs with seed 1. During the answers, Mark takes a note, Daymond reaches for his water, Kevin adjusts his tie and two investors exchange a look. The speaker and captions continue through these camera cuts. Turn on **Info** for the opening title and offer amounts. Reduced motion or playback above 2× skips the extra cuts.

Device speech uses word cues when the installed voice supplies them. Without a voice the script clock drives the gestures and lips. Decoded audio uses the clip's volume and pauses to estimate word timing. API mode prefetches generated speech for the current and next lines. A failed speech request shows an error and leaves captions available.

### Rendering and assets

The lobby displays a local poster rendered from the cast. The WebGL 2 studio loads for playback. It uses a waterfront backdrop, animated aquarium, upholstered seats, a rotating product display and a shared clock for movement, sound and camera cuts. Portrait screens use separate panel views to keep faces legible.

Hardware-accelerated desktop browsers default to high quality with depth of field, bloom, shadows, antialiasing and floor reflections. Touch devices and software renderers default to light mode. Use `?quality=high` or `?quality=low` to override. The frame caps are 60 fps in high quality, 30 fps in light mode and 24 fps on detected software renderers. Software high quality skips the focus pass, multisampling, floor reflections and extra lighting. Captions and graphics remain available if WebGL fails.

The checked-in assets are ready for playback. To rebuild after editing the garment pattern or cast, use Python 3 with NumPy, the JavaScript dependencies and an installed Chrome browser.

```bash
python3 -B scripts/build_cast_jacket.py
PLAYWRIGHT_CHANNEL=chrome node --import ./tests/offline.mjs scripts/render-lineup.mjs public/lineup.webp
```

The first command writes `public/models/cast/tailored.glb` with the wool jacket and both hands, using the bundled CC0 mesh in `assets/kevin/source/anatomical_hands_cc0.npz`. The second renders the lobby poster from the local 3D rigs. The cast and scenery use bundled files and procedural materials.

### Share links

```
/?mode=test&pitch=ledgerloop&seed=7     select a scripted fixture for Watch episode
/?mode=api                             open the start screen (never auto-starts API)
&autoplay=1                            autoplay scripted fixture links only
&speed=2                               playback speed from 0.25 to 40
&quality=low                           light renderer
```

API and Budget test send only `{ "mode": "api" }` or `{ "mode": "budget" }` and generate a fresh idea on the server. Watch episode sends `{ "mode": "test" }` for the default demo. A selected pitch or custom idea adds `pitchId` or `idea` and `seed` to the scripted request.

## Episode format

`POST /api/episodes` with mode `api`, `budget` or `test` returns `{ episode, deck, speech, download, allTime }`. Older programmatic pitch/idea requests remain compatible. The episode is a self-contained script:

| Field | What it holds |
| --- | --- |
| `pitch` | Startup, product, tagline, ask, equity, implied valuation, metrics, founder look |
| `sharks` | The five personas (display fields only; scoring weights stay on the server) |
| `phases` | The six phases, in order |
| `beats[]` | Every line: `speakerId`, `kind`, `phase`, `text`, `targetId`, `tone`, and `effects` |
| `beats[].effects` | Deal-board changes the line causes: `offer`, `out`, `team`, `revise`, `counter`, `deal`, `no_deal` |
| `result` | Outcome, investors, final offer, valuation versus the ask |
| `report` | Feasibility %, good business yes/no, minimum investment, difficulty, time to first revenue, factor scores |

`src/shared/board.js` is a pure reducer over those effects. The browser uses it to drive each shark's state (and body language) as lines land, and the engine replays every episode through it (`assertEpisodeConsistency`) so the script and the result can never disagree.

Other endpoints: `GET /api/config` (sharks, lineup, phases, limits), `GET /api/health`, and `POST /api/feasibility-report` (score any pitch text).

## Live cast, generation and speech

`src/lib/openai/client.js` calls the Responses and Speech APIs with request timeouts, strict JSON schemas and local validation. `providers.js` implements idea/custom-business generation and the existing HTML deck interface. Preset businesses retain their authored data while receiving fresh model-authored dialogue, decisions and decks. `src/lib/liveEpisode.js` runs a bounded conversation: founder pitch, five question/answer exchanges, five investment decisions, and up to one counteroffer round. Each actor receives the shared transcript. Structured decisions update the deal board; invalid terms fail explicitly. Narrator introductions/verdicts and feasibility scores remain deterministic. There is no provider substitution or scripted fallback in live mode. All generated HTML passes through the slide sanitizer.

`POST /api/ideas` accepts an optional short `theme`. `POST /api/speech` accepts only a server-issued show `token` and an existing `beatId`; clients cannot submit arbitrary paid speech text. Audio is generated on demand, deduplicated and cached in memory (128 clips / 32 MB). Sessions expire after two hours and are bounded to 24 shows. Restarting the server requires a new episode for speech. Cross-site browser POSTs are rejected. The default server is a local app, not a publicly authenticated multi-user service.

| Character | Generation provider | Model | OpenAI TTS voice |
| --- | --- | --- | --- |
| Founder / presenter | OpenAI | `gpt-6.2-sol` | ballad or coral, by founder |
| Kevin O’Leary | OpenAI | `gpt-6.2-sol` | onyx |
| Lori Greiner | Anthropic | `claude-opus-5-5` | marin |
| Daymond John | Anthropic | `claude-opus-5-5` | ash |
| Barbara Corcoran | OpenAI | `gpt-6.2-sol` | sage |
| Mark Cuban | OpenAI | `gpt-6.2-sol` | echo |
| Narrator (off-screen) | Scripted | — | cedar |

GPT uses medium reasoning and Ultrafast processing. Claude Opus uses fast inference and medium effort through Anthropic’s direct Messages API; schemas are validated locally, including constraints omitted from its wire schema. Model IDs are fixed, not silently upgraded. See [Claude fast mode](https://platform.claude.com/docs/en/build-with-claude/fast-mode) and [structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). All voices use `gpt-4o-mini-tts` in live mode.

These are original synthetic voices, not cloned panel voices. The lobby discloses AI-generated audio. See [OpenAI TTS documentation](https://developers.openai.com/api/docs/guides/text-to-speech).

## Project structure

```
server.js                      Express app: static files, /shared and Three.js modules, /api routes
src/lib/scriptedEngine.js      Deterministic episode engine (Q&A, offers, negotiation, verdict)
src/lib/scoring.js             Metrics -> business factors -> per-shark interest scores
src/lib/pitchCatalog.js        The ten scripted pitches and their product demos
src/lib/ideaPitch.js           Free-text idea -> structured pitch (seeded)
src/lib/feasibility.js         Feasibility report and Markdown download
src/lib/sharkProfiles.js       Shark personas, weights, thresholds, looks
src/lib/rng.js                 Seeded PRNG (cyrb53 + mulberry32)
src/lib/providers/index.js     Offline episode provider
src/lib/openai/                OpenAI client, idea/pitch/deck providers and cached TTS
src/lib/allTimeStatsStore.js   All-time archive (data/all-time-stats.json)
src/shared/                    Formatting + deal-board reducer, shared with the browser
public/index.html              Lobby, episode picker, player and review dialogs
public/lobby.css               Lobby and episode selection
public/styles.css              Responsive controls, captions, slides, verdict and deal board
public/cast.html               Interactive cast comparison
public/js/cast-viewer.js       Camera, poses, gestures and shareable views
public/js/cast-deal.js         Pair selection, grip framing and replay
public/js/app.js               Lobby, episode, playback and verdict controller
public/js/director.js          Playback clock, shots, seek and replay
public/js/captions.js          Phrase timing and line breaks
public/js/dealBoard.js         Review the current offers and decisions
public/js/pitchDeck.js         Slide display, rasterizer and reader
public/js/studio/studio.js     Renderer, actor blocking and cameras
public/js/studio/set.js        Chairs, product display, rug, reflections and lights
public/js/studio/character.js  Actor and pose system
public/js/studio/performance.js  Foot placement, reach and paired handshake timing
public/js/studio/lens.js       Depth of field and focus transitions
public/js/studio/acting.js     Listening reactions, staggered gaze and camera cuts
public/js/studio/props.js      Notebook strokes, pen placement and water glass
public/js/studio/speech-timing.js  Local timing estimates for decoded audio
public/js/studio/cast-head.js  Facial animation and gaze
public/js/studio/cast-eyes.js  Eye surfaces, eyelids and lashes
public/js/studio/cast-mouth.js Lips, jaw, teeth and tongue
public/js/studio/cast-skin.js  Portrait materials and skin detail
public/js/studio/cast-shape.js Portrait meshes and expressions
public/js/studio/cast-groom.js Hair and beard geometry
public/js/studio/delivery.js   Mouth shapes, syllables and gesture timing
public/js/studio/body.js       Body measurements, legs and shoes
public/js/studio/gesture.js    Shoulder, elbow, wrist and finger poses
public/js/studio/hand-contact.js  Moving shadows between fingers, palms and lap
public/js/studio/neckline.js   Head, neck and collar fit
public/js/studio/upperBody.js  Shoulder, sleeve and hand meshes
public/js/studio/tailoring.js  Garments and cloth deformation
public/js/studio/skin.js       Archived Blender rigs
public/js/studio/score.js      Local score and sound synthesis
public/js/openaiVoice.js       Speech playback, prefetch, pause and cancellation
public/js/voice.js             Installed device speech
scripts/cast_hands.py          Anatomical hands, finger articulation and nail detail
tests/node/                    Engine, reducer, director, and HTTP API tests
tests/e2e/                     Playwright tests against the real server
```

## Tests

```bash
npm run test:node   # node:test: golden episodes, invariants, reducer, director, API
npm run test:e2e    # Software WebGL; first run: npx playwright install chromium
PLAYWRIGHT_CHANNEL=chrome PLAYWRIGHT_GPU=1 npm run test:e2e -- --workers=1  # Installed Chrome + GPU
npm test            # both
```

The Node suite checks golden episodes, invariants across ten pitches and 25 seeds, playback history, lip motion, fingertip contact, armrest geometry and planted feet. Chromium tests cover full episodes, both cast viewers, all 50 handshake pairings, pen and lap poses, speech fixtures, captions, the score, downloads, controls and phone layouts. They launch their own scripted server with temporary history and block external requests.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5050` | Server port |
| `AI_SHARK_TANK_STATS_PATH` | `data/all-time-stats.json` | Where the all-time archive is written |

### HTML pitch decks

Each episode includes a deck separate from its script. Live mode generates the HTML. Mock mode creates deterministic company, opportunity, traction and ask slides. Each slide is tied to a beat ID, advances on the physical studio display and resets on replay. **Download HTML deck** exports a self-contained presentation.

The browser lays out sanitized HTML at 1280×720 and rasterizes it locally through SVG `foreignObject` into a Three.js texture, preserving camera perspective and occlusion. Slides support semantic HTML, inline typography, flex layouts and CSS metric cards. Scripts, external assets and unsupported styles are stripped. The server validates 1–8 slides, chronological beat cues and a 40,000-character limit per slide. Tests verify rendered pixels, timing, replay and downloads in installed Chrome.

`createApp` accepts injected episode/deck providers and a speech service. All tests use scripted fixtures or explicit mock mode. The Node harness blocks external HTTP/fetch requests, Playwright blocks external browser requests and refuses to reuse a running server, and its server is forced to mock mode. No model or TTS API calls are used for testing. Former paid smoke-check entry points are disabled; stored OpenAI results are historical evidence from before this policy. The new multi-provider flow has been verified only with offline fixtures; live Anthropic access has not been tested.
