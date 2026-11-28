# Night Shift of Horror (Ca Trực Đêm Kinh Hoàng)

## Elevator pitch

> **You inherit a night shift, five CRT cameras and a fly's brain stitched into the security system. The wax figures were stitched together too, and on night three they turn their heads toward the lens.**

A browser horror game about a museum that builds people out of parts. You watch the feeds, report anything that moved, and ration five charges of a borrowed fly brain that never makes a mistake. The question Mary Shelley asked in 1818 still applies: what happens when you hand your senses to something you assembled and don't understand?

---

## About the project

### Inspiration

This repository started as a reading list on the *Drosophila* connectome. FlyWire mapped a whole adult fly brain: about $140{,}000$ neurons and more than $50$ million synapses. Researchers have run that wiring diagram as a spiking network on a laptop. Reading about it gave me a Frankenstein feeling. Scientists had taken a brain out of the animal and made it run somewhere else.

I wanted a story where that idea was the threat. Minh, a 24-year-old in debt, takes a night shift at a museum where the previous guard disappeared. The security system has a "fly brain" mode. It watches a camera for you and reports every anomaly with 100% accuracy, but it can only be used five times in the whole game. Everything else in the museum is assembled from parts: wax figures built from loose limbs and cracked faces, portraits that rearrange themselves, and an old group photo of guards whose faces have been blacked out. If you lose on night three, the museum adds you to its collection.

Frankenstein shaped the build as well. The game is stitched together from parts that weren't made to fit: procedural Three.js scenes, hand-coded canvas textures, AI-generated oil paintings, synthesized sound and a property-tested rules engine.

### How I built it

**Rules engine first.** All game rules live in one pure class, `Game.update(dt)`, with no DOM and no WebGL, so it can be tested in Node. Pausing just means not calling `update`. The night configuration is small:

| Night | Duration | Reports needed |
|---|---|---|
| 1 | 300 s | 2 |
| 2 | 180 s | 4 |
| 3 | 150 s | 6 |

Every night the in-game clock covers 00:00 to 06:00 no matter how long the night lasts in real time, so the clock is a linear map:

$$
t_{\text{clock}} = 21600 \cdot \left(1 - \frac{t_{\text{left}}}{T_{\text{night}}}\right)
$$

The fly brain is a budget problem. With $B = 5$ charges for the whole game and quotas $q_1 + q_2 + q_3 = 12$, the brain can cover at most

$$
\frac{B}{\sum_n q_n} = \frac{5}{12} \approx 42\%
$$

of all required reports. You still have to find most anomalies yourself. If a charge is still armed when a night ends, or sits on CAM 4 when that camera is destroyed, it is lost.

**Spec-driven development with Kiro.** I wrote requirements in EARS format, then a design document, then a task list with a dependency graph. Kiro ran the tasks in waves. The design defines numbered correctness properties, and each one became a `fast-check` property test with at least 100 runs, for example:

- *Occupancy invariant:* a camera never holds an anomaly and a roaming scare at the same time.
- *Brain charge invariant:* used + armed + lost + remaining $= 5$ across wins, losses, retries and abandoned nights.
- *Pause invariant:* pausing for any length of time leaves the game state unchanged.

The suite now has 47 passing tests, run with `node --test`.

**Visuals.** There are no 3D model files except one optional GLB. The security room, all five camera scenes and every wax figure are built in code from cylinders, spheres and lathe geometry. Wax faces (cracked skin, deep eye sockets, open mouths) are drawn on a 2D canvas and wrapped onto the heads. Each feed is rendered to its own render target and passed through a grey-green CCTV shader. The monitor view adds a CRT pass with curvature, scanlines, chromatic aberration and noise. Zoom on the main feed halves the view angle exactly:

$$
\text{fov}_{2\times} = 2\arctan\!\left(\frac{\tan(\text{fov}_0/2)}{2}\right), \qquad \text{fov}_0 = 60^\circ \Rightarrow \text{fov}_{2\times} \approx 32.2^\circ
$$

The 12 portraits in the painting gallery started as procedural canvases. I replaced them with 24 images from OpenAI's image API: 12 originals plus 12 edits made from those originals. The edits show a sitter whose pose has changed, or a stranger standing inside an empty interior painting. The edits keep each original's frame and lighting, so you can only spot the anomaly by comparing.

**Sound.** Every sound is synthesized with WebAudio: ambient rumble, CRT whine, thunder, the camera smash and the scream. There are no audio files to load.

### Challenges

- **Off-by-one-frame time bugs.** When CAM 4 is destroyed, it should be down for exactly 60 seconds of play. The first version subtracted `dt` in the same frame the outage started, so it lasted $60 - dt$. A property test caught this and it became `BUG-001` in the project's bug log. The fix records whether the camera was already destroyed at the start of the frame.
- **Making a jumpscare fair.** In the first playtest, the roaming wax figure lunged after 1 second of eye contact, which felt random. The redesign uses an *approach phase*. You have to keep watching for 2 seconds while the lights cut out in four steps and the figure jumps closer each time. Then the lunge plays for $0.2 + 0.8 = 1.0$ s. Looking away resets the approach, so you have a choice to make.
- **Readable horror at 384×216.** The thumbnail feeds are tiny. Anomalies such as moving eyes in a portrait disappeared into blur and fog. I raised the main feed to 1280×720 with 4× MSAA, gave the CRT pass a calmer setting in monitor view, and pushed the fog back. To keep the frame rate up, the thumbnails update in rotation, $\lceil 50 / \text{fps} \rceil$ per frame.
- **Painting eyes onto AI images.** The procedural portraits knew where their eyes were. The generated ones did not. I measured eye positions on all 8 figure portraits, then sampled the surrounding skin tone to paint over the original eyes and drew new ones that follow the player. These positions are hand estimates and still need checking by eye in-game.
- **Accessibility in a game built to startle.** A content warning plays before any sound. Reduced Flash mode halves the brightness of every flash and limits flicker to 3 times per second, including the light cuts during the approach phase.

### What I learned

- Property-based tests are a good fit for game rules. They found timing and invariant bugs that I would not have thought to write example tests for.
- A spec with numbered requirements makes playtest feedback easy to act on. "The lunge feels unfair" became a requirement change, a design section and three tasks.
- Restraint is scarier than spectacle. The most effective scare in the game is a portrait that has quietly changed pose.
- A fly brain is less than a millimetre across, and we can already read most of its wiring. Writing horror about it was easier than I expected.

---

## Built with

`javascript` · `three.js` · `webgl` · `glsl` · `html5-canvas` · `web-audio-api` · `vite` · `node.js` · `fast-check` · `kiro` · `html5` · `css3`
