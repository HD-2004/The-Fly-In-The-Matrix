# MASTER TASK — THREE.JS / WEBGL HORROR GAME PERFORMANCE, CHARACTER AND ANIMATION OPTIMIZATION

## 0. ROLE AND RESPONSIBILITY

Act as a Lead Three.js Engineer, WebGL Performance Engineer, Senior Technical Artist, Character Rigging Specialist, Animation Engineer, Blender Technical Artist, Mobile Optimization Engineer and QA Lead.

You have access to:

- Codex.
- Blender MCP.
- Blender Python API.
- Game Engine MCP.
- Project source code and existing assets, subject to actual tool permissions.

Your responsibility is to investigate, implement, validate and complete a comprehensive optimization of the existing game.

Do not merely produce recommendations.

Use available tools to inspect and modify the actual project, optimize assets in Blender, repair character rigs, improve runtime systems and verify the results.

## 1. CONFIRMED PROJECT CONTEXT

Engine: Three.js / WebGL.

Target platforms:

- Desktop browsers.
- Mobile browsers.
- PC and mobile devices.

Art direction:

- Original Five Nights at Freddy's atmosphere.
- Victorian horror museum.
- Dark interiors.
- Old electronic equipment.
- Historical exhibits.
- Mannequins and humanoid horror entities.
- Realistic or stylized-realistic materials.
- Intentionally unsettling lighting and movement.

Current performance:

- Reported FPS below 15.

Known problems:

1. Severe overall performance issues.
2. Humanoid character animations are not smooth.
3. Multiple animated characters significantly reduce performance.
4. Camera movement stutters.
5. Lighting and shadows negatively affect performance.
6. Assets take too long to load.
7. Characters exhibit foot sliding.
8. Many downloaded 3D assets contain excessive geometry.
9. Imported assets have inconsistent production standards.

Do not assume that geometry alone is responsible for these problems.

## 2. PRIMARY PERFORMANCE TARGETS

Establish hardware-specific performance budgets using actual profiling.

Initial target:

- Desktop: stable 60 FPS.
- Mobile: stable 30 FPS minimum on agreed reference hardware.
- Mobile high-quality mode: 60 FPS where achievable.
- Desktop low-quality mode: stable 30 FPS on weaker supported hardware.

Frame-time targets:

- 60 FPS: 16.67 ms.
- 30 FPS: 33.33 ms.

Prioritize:

1. Stable frame pacing.
2. Responsive camera movement.
3. Smooth character movement.
4. Correct gameplay.
5. Reduced loading times.
6. Lower CPU and GPU usage.
7. Reduced memory pressure.
8. Preservation of the existing visual identity.

These are engineering targets, not permission to fabricate successful benchmark results.

## 3. NON-NEGOTIABLE RULES

- Inspect the repository before modifying it.
- Read AGENTS.md and existing project documentation.
- Determine the installed Three.js version from the actual dependency lockfile.
- Use APIs supported by that version.
- Do not unnecessarily upgrade Three.js or replace the rendering backend.
- Preserve existing gameplay and horror mechanics.
- Preserve intentionally abrupt horror animations.
- Preserve original source assets.
- Never blindly decimate all meshes.
- Never globally disable all shadows.
- Never globally downgrade every material to MeshBasicMaterial.
- Never reduce animation playback quality without checking visual impact.
- Never remove bones without checking skinning and animation dependencies.
- Never claim real mobile performance based solely on desktop browser emulation.
- Never invent profiling measurements.
- Do not permanently delete unused-looking assets without checking dynamic references.
- Preserve asset licenses and attribution.
- Use reversible changes and incremental checkpoints.
- Do not overwrite unrelated user changes.
- Do not introduce unnecessary dependencies or rewrite the entire game.
- Do not stop after creating a plan.

If subagents are available, delegate independent investigations and independent QA.

Do not allow multiple agents to modify the same asset or runtime subsystem simultaneously without ownership coordination.

---

# PHASE 1 — PROJECT DISCOVERY

Inspect the repository and identify:

- Three.js revision.
- JavaScript or TypeScript.
- Framework: vanilla Three.js, React Three Fiber or another integration.
- Build tool and production build configuration.
- Renderer initialization.
- Main render loop.
- Physics library.
- AI system.
- Navigation system.
- Camera controller.
- Animation controllers.
- GLTFLoader configuration.
- FBXLoader usage.
- Model loading and caching architecture.
- Texture loading architecture.
- Post-processing pipeline.
- EffectComposer usage.
- Shadow configuration.
- Current asset formats.
- Existing LOD system.
- Existing visibility and room management.
- Existing mobile-specific settings.
- Asset source directories.
- Public asset directories.
- Browser support requirements.
- Existing test suite.

Inspect Blender MCP and Game Engine MCP availability.

Verify that they connect to the correct project and scene before modifying anything.

Record the actual environment and available capabilities.

---

# PHASE 2 — BASELINE PROFILING

## 2.1 Create a developer performance overlay

Implement an optional development-only performance overlay.

Allow activation through an existing debug setting or a query parameter such as:

?perf=1

Display:

- Current FPS.
- Rolling average FPS.
- Frame time.
- P50, P95 and P99 frame time.
- CPU update time.
- Animation update time.
- AI update time.
- Physics update time.
- Camera update time.
- Render submission time.
- GPU time when genuinely measurable.
- Draw calls.
- Rendered triangles.
- Geometry count.
- Texture count.
- Shader program count.
- Visible mesh count.
- Active SkinnedMesh count.
- Active AnimationMixer count.
- Evaluated bone count where measurable.
- Active shadow-casting lights.
- Active render targets.
- Internal rendering resolution.
- Device pixel ratio.
- Current quality tier.

Use renderer.info where supported.

Account for multiple render calls and post-processing passes.

If necessary, control renderer.info.autoReset and reset counters at the correct frame boundary.

Do not confuse geometry or texture object counts with memory usage in bytes.

Do not confuse CPU render submission time with GPU execution time.

Update the overlay at a low frequency, approximately 2–4 times per second, rather than every frame.

## 2.2 Profiling tools

Use available tools:

- Chrome DevTools Performance.
- Chrome DevTools Memory.
- Network waterfall.
- Browser performance APIs.
- Spector.js if practical.
- WebGL renderer information.
- EXT_disjoint_timer_query_webgl2 when supported.
- Blender mesh statistics.
- Game Engine MCP runtime inspection.

For GPU timer queries:

- Poll asynchronously.
- Reject disjoint results.
- Do not block the render loop waiting for GPU results.
- Do not introduce gl.finish or synchronous readbacks into normal gameplay profiling.

## 2.3 Benchmark scenarios

Create reproducible scenarios:

B01 — Empty scene.

B02 — Security office:

- CRT monitors.
- Furniture.
- Fluorescent lights.
- Guard.
- Interactive props.

B03 — Museum main exhibition hall:

- Statues.
- Glass display cabinets.
- Historical exhibits.
- Ornate frames.

B04 — Museum corridor:

- Multiple rooms.
- Long sightlines.
- Doors.
- Dynamic flashlight.

B05 — Character stress test:

- One mannequin.
- Three mannequins.
- Five mannequins.
- Ten mannequins.
- Additional counts only where relevant.

B06 — Outdoor museum:

- Trees.
- Grass.
- Bushes.
- Fountain.

B07 — Actual gameplay:

- Walking.
- Camera turning.
- AI movement.
- Entity encounters.
- Door interaction.
- CCTV interaction.
- Room transitions.
- Jumpscares.

B08 — Loading benchmark:

- Cold cache.
- Warm cache.
- Throttled mobile network.
- Initial game entry.
- Room asset loading.

B09 — Long-session benchmark:

- Repeated room transitions.
- Repeated entity spawning and despawning.
- At least 10 minutes of representative gameplay where practical.

Use the same camera path, resolution, game state and graphics settings for before-and-after comparisons.

Record hardware, browser, operating system and build mode.

Run production builds for final performance acceptance.

## 2.4 Controlled isolation tests

Create diagnostic switches that temporarily isolate:

- Dynamic shadows.
- Post-processing.
- Character rendering.
- Character animation evaluation.
- AI.
- Physics.
- Glass materials.
- Vegetation.
- CCTV rendering.
- Dynamic lights.
- High-resolution rendering.

Compare each isolated scenario with the baseline.

Disabling a subsystem for diagnosis is not equivalent to fixing it.

Determine the dominant bottleneck before making widespread changes.

---

# PHASE 3 — RENDER LOOP AND CAMERA STUTTER

## 3.1 Audit game loop architecture

Detect:

- Multiple requestAnimationFrame loops.
- Multiple calls to renderer.render.
- Duplicate AnimationMixer updates.
- Multiple camera controllers updating the same camera.
- React state updates occurring every frame.
- setInterval-driven animation.
- Repeated DOM layout operations.
- Per-frame asset loading.
- Per-frame creation of vectors, matrices and quaternions.
- Frame-rate-dependent movement.
- Incorrect delta-time units.
- Unbounded delta-time spikes.
- Fixed simulation updates coupled incorrectly to rendering.
- Unnecessary scene traversal every frame.

Use one authoritative frame scheduler.

Use requestAnimationFrame or renderer.setAnimationLoop as appropriate to the existing project.

Do not run competing render loops.

## 3.2 Separate simulation and rendering

Where appropriate, implement:

- Fixed-step simulation for movement and physics.
- Variable-step rendering.
- Interpolation between previous and current simulation states.
- Bounded simulation catch-up steps.
- Explicit handling of long frame gaps.
- Correct handling of browser tab suspension.

Do not apply a fixed timestep indiscriminately to every subsystem.

AnimationMixer should receive the intended elapsed animation time in seconds.

Do not update the same mixer from both the simulation loop and render loop.

Do not make gameplay speed depend on refresh rate.

Ensure that gameplay timers, scripted events and enemy logic remain correct during frame drops.

## 3.3 Camera movement

Inspect:

- Mouse look.
- Touch controls.
- Camera position.
- Camera rotation.
- Head bob.
- Camera shake.
- Collision correction.
- Player movement.
- Parent transforms.
- Physics interpolation.
- Input sampling.

Use a coherent camera ownership model.

Camera rotation should remain responsive to input.

Camera position should follow the interpolated player state where appropriate.

Investigate frame-rate-independent smoothing using:

alpha = 1 - exp(-lambda * deltaTime)

Use appropriate quaternion interpolation for rotational smoothing.

Do not introduce excessive input latency.

Do not use a fixed per-frame lerp factor when consistent time-based damping is required.

Avoid smoothing the same transform in multiple systems.

Validate camera movement at:

- 15 FPS.
- 30 FPS.
- 60 FPS.
- 120 FPS where available.
- Irregular frame times.

Expected behavior:

- Equivalent movement speed.
- No camera teleporting.
- No unintended rotational snapping.
- Minimal jitter.
- No excessive camera lag.

## 3.4 Browser lifecycle

Handle:

- visibilitychange.
- Window focus changes.
- Resize.
- Device orientation.
- WebGL context loss.
- Context restoration.

Avoid huge animation or simulation deltas after returning from a background tab.

Preserve game pause and resume semantics.

---

# PHASE 4 — ADAPTIVE RENDER RESOLUTION

Inspect the use of:

renderer.setPixelRatio()

Identify whether the renderer uses the full native device pixel ratio unnecessarily.

Implement a configurable quality system.

Initial DPR caps for investigation:

- Low: 0.75–1.0.
- Medium: 1.0.
- High: 1.25–1.5.
- Ultra: up to 2.0 if supported by performance measurements.

These are starting configurations, not mandatory universal values.

Separate CSS canvas dimensions from internal rendering resolution.

Account for EffectComposer and every resolution-dependent render target.

Resize all relevant buffers correctly.

Keep interface text and HUD readable independently of the 3D render resolution.

Implement adaptive resolution only if it provides a measurable benefit.

Adaptive resolution requirements:

- Rolling frame-time measurement.
- Hysteresis.
- Minimum time between adjustments.
- Gradual resolution changes.
- No constant oscillation.
- No render-target recreation every frame.
- Configurable minimum and maximum resolution.
- Manual user override.

Avoid attempting to solve a CPU-bound problem through resolution reduction alone.

---

# PHASE 5 — COMPLETE ASSET AUDIT

Create a machine-readable asset inventory.

For every model, collect:

- Asset identifier.
- Source path.
- Runtime path.
- License.
- File size.
- Compressed transfer size where available.
- Vertex count.
- Triangle count.
- Mesh count.
- Primitive count.
- Material count.
- Texture count.
- Texture resolutions.
- Estimated decoded texture memory.
- Transparency usage.
- Double-sided material usage.
- Skeleton count.
- Bone count.
- Skin influence count.
- Animation clip count.
- Keyframe count.
- Morph target count.
- Number of scene instances.
- Shadow flags.
- Collision complexity.
- Runtime update requirements.
- Available LODs.
- Measured or estimated optimization priority.

Inspect both source GLB assets and actual runtime scene objects.

Report:

1. Top 20 assets by geometry.
2. Top 20 assets by texture memory.
3. Top 20 assets by material and mesh fragmentation.
4. Top 20 assets by total instance-weighted cost.
5. Most expensive humanoid models.
6. Most expensive transparent objects.
7. Most expensive shadow-casting objects.

Distinguish unique assets from repeated scene instances.

An asset with 5,000 triangles instantiated 100 times may be more important than a single 100,000-triangle asset.

---

# PHASE 6 — BLENDER ASSET OPTIMIZATION PIPELINE

Use Blender MCP or Blender Python for asset-level modifications.

Do not modify source assets destructively.

Create a reproducible derived-asset workflow.

## 6.1 Static mesh optimization

For each high-priority static asset:

1. Open the original asset.
2. Record original statistics.
3. Verify dimensions and orientation.
4. Inspect mesh topology.
5. Detect duplicate and degenerate geometry.
6. Detect unnecessary subdivisions.
7. Detect invisible internal surfaces.
8. Identify excessive bevel segments.
9. Inspect UV maps.
10. Inspect materials.
11. Choose an appropriate simplification strategy.
12. Preserve silhouette and important details.
13. Repair normals where necessary.
14. Export an optimized GLB.
15. Import the GLB into Three.js.
16. Compare the visual result.
17. Compare runtime performance.

Use appropriate combinations of:

- Merge by Distance with asset-specific tolerances.
- Limited Dissolve.
- Controlled Decimate.
- Manual retopology.
- Geometry reconstruction.
- Removal of unnecessary subdivisions.
- High-to-low normal baking.
- Ambient occlusion baking.
- Texture atlasing.

Do not remove intentional seams or hard edges.

Do not blindly apply modifiers that damage UVs, animation or skin weights.

## 6.2 Museum-specific asset strategies

Ornate gold frames:

- Keep major carved silhouette.
- Bake small carvings into normal maps.
- Reduce unnecessary bevel geometry.
- Reuse frame materials.

Display cabinets:

- Separate cabinet structure, glass and interactive doors.
- Reduce unnecessary internal polygons.
- Preserve hinge pivots.
- Simplify glass layers.

Historical weapons:

- Preserve blade and handle silhouettes.
- Bake engravings and scratches.
- Remove invisible subdivisions.

Statues:

- Preserve face and silhouette at relevant viewing distances.
- Reduce scan density.
- Bake fine surface detail.
- Create distant LODs.

Bookshelves:

- Avoid individually modeling invisible book pages.
- Use merged book rows or instanced repeated books where appropriate.
- Preserve interactive books as separate objects.

Fountains:

- Simplify stone geometry.
- Avoid expensive water simulations.
- Evaluate lightweight animated normal maps or shader-based water.
- Disable or simplify water effects at distance.

Vegetation:

- Simplify branches and foliage.
- Use shared geometry and materials.
- Optimize alpha-tested foliage.
- Avoid individual grass-blade physics.
- Reduce unnecessary grass shadow casting.

---

# PHASE 7 — HUMANOID CHARACTER REPAIR

This is a dedicated high-priority workstream.

Do not use the same simplification method for humanoids and static props.

## 7.1 Character isolation

For each important character:

- Load the original asset in Blender.
- Inspect topology.
- Inspect armature.
- Inspect mesh deformation.
- Inspect existing animations.
- Test the character alone in a minimal Three.js scene.
- Measure animation performance.
- Compare the same character in full gameplay.

Determine whether the defect originates from:

- Source animation.
- Topology.
- Skeleton.
- Skin weights.
- Retargeting.
- Runtime animation controller.
- Low FPS.
- Camera jitter.
- Physics movement.
- Conflicting transform ownership.

## 7.2 Rig validation

Inspect:

- Root bone.
- Pelvis.
- Spine.
- Neck.
- Head.
- Shoulders.
- Arms.
- Hands.
- Fingers.
- Thighs.
- Knees.
- Ankles.
- Feet.
- Twist bones.
- IK bones.
- Attachment bones.

Verify:

- Bone hierarchy.
- Rest pose.
- Bind pose.
- Inverse bind matrices.
- Bone orientation.
- Scale.
- Naming.
- Animation track compatibility.
- Runtime skeleton integrity.

Separate authoring-only control bones from runtime deform bones when safe.

Preserve bones required by animations, gameplay events, IK and item attachments.

Blender constraints and IK must be baked into export-compatible animation when the runtime does not reproduce them.

## 7.3 Character topology

Preserve sufficient edge loops around:

- Shoulder.
- Elbow.
- Wrist.
- Neck.
- Hip.
- Knee.
- Ankle.

Reduce excess geometry on low-deformation areas first.

Use targeted retopology instead of aggressive global decimation.

For high-poly characters:

- Preserve original high-poly model.
- Produce a deformation-friendly low-poly version.
- Preserve UVs or rebuild them correctly.
- Bake surface details.
- Transfer skin weights.
- Repair incorrect influences.
- Validate all animation clips.

## 7.4 Skinning

Detect:

- Unweighted vertices.
- Invalid joint indices.
- Non-normalized weights.
- Unintended cross-limb influences.
- Incorrect left/right weights.
- Excessive influences.
- Joint collapse.
- Skin stretching.
- Clothing penetration.

For standard Three.js GLTFLoader skinning, investigate four joint influences per vertex as the default runtime compatibility target.

Verify the installed version and actual supported skinning implementation.

When reducing influences:

- Select the most significant influences.
- Normalize weights.
- Validate joint deformation.
- Reject unacceptable deformation changes.

Do not normalize or transfer weights blindly when the mesh has rigid segmented parts.

## 7.5 Mannequin-specific optimization

Classify each mannequin.

Type A:

Smooth plastic or porcelain body with continuous skinning.

Type B:

Rigid articulated body with separate mechanical segments.

Type C:

Hybrid body.

For Type B:

Evaluate rigid body segments attached to bones or transform nodes.

Preserve:

- Joint pivots.
- Mechanical articulation.
- Limb proportions.
- Deliberately unnatural horror motion.

Avoid rubber-like limb deformation.

Compare rigid segments against single-bone-weighted skinned geometry.

Do not assume rigid segments are automatically faster because separate rigid meshes may increase draw calls.

Select the implementation with the best measured balance.

## 7.6 Character export

Use GLB as the preferred runtime asset format unless the current project has a justified alternative.

Validate:

- Axis conversion.
- Units.
- Root transforms.
- Skin weights.
- Animation names.
- Clip duration.
- Material assignments.
- Attachment nodes.
- Bounding volumes.
- Mesh hierarchy.

Do not blindly apply all transforms on rigged meshes.

Preserve bind pose correctness.

Export only required runtime data.

Validate exported GLB files with an appropriate glTF validator.

---

# PHASE 8 — THREE.JS ANIMATION SYSTEM

## 8.1 Animation controller audit

Inspect actual usage of:

- THREE.AnimationMixer.
- THREE.AnimationAction.
- THREE.AnimationClip.
- THREE.SkinnedMesh.
- SkeletonUtils.
- Animation blending.
- Root motion.
- Procedural animation.
- IK.

Detect:

- New AnimationMixer instances created repeatedly.
- clipAction objects created unnecessarily.
- Actions reset every frame.
- play() or reset() called continuously.
- All clips playing simultaneously.
- Incorrect effective weights.
- Stale animation actions.
- Duplicate mixer updates.
- Missing cleanup.
- Animation systems competing for bone transforms.

Create a persistent controller per independently animated character root when appropriate.

Cache AnimationAction instances.

Do not restart a currently active state without reason.

## 8.2 Character cloning

For independently animated skinned characters:

Inspect whether the code uses ordinary Object3D.clone() incorrectly.

Use SkeletonUtils.clone where appropriate to create independent skeletons while sharing safe immutable geometry and materials.

Verify that multiple mannequins can:

- Play different clips.
- Have different animation phases.
- Move independently.
- Be removed without affecting other entities.

Avoid unnecessary geometry and texture duplication.

## 8.3 Animation state transitions

Implement or repair transitions using:

- crossFadeFrom.
- crossFadeTo.
- fadeIn.
- fadeOut.
- Effective animation weights.
- Effective time scales.
- Appropriate loop modes.

Initial transition investigation:

- Idle to Walk: 0.15–0.25 seconds.
- Walk to Run: 0.15–0.30 seconds.
- Movement to Idle: 0.15–0.30 seconds.
- Direction change: dependent on movement style.
- Jumpscare: immediate or authored transition.

These are starting values, not mandatory settings.

For interrupted transitions:

- Preserve the current blended pose as far as practical.
- Avoid restarting every action.
- Prevent accumulated action weights.
- Handle rapid state changes correctly.

Do not apply conventional human blending to intentionally mechanical mannequin attacks without inspecting artistic intent.

## 8.4 Runtime animation sampling

Do not assume an animation authored at 24 or 30 FPS must be played at 24 or 30 visual updates per second.

Interpolated animation tracks can be evaluated smoothly at the runtime rendering frequency.

Inspect:

- Track interpolation.
- Quaternion rotations.
- Clip sampling.
- Animation compression.
- Redundant keyframes.
- Intentional stepped animation.
- Loop continuity.

Preserve fast horror motion and critical attack timing.

Do not unnecessarily bake every clip at 60 or 120 FPS.

Optimize redundant keyframes only after verifying visual equivalence.

## 8.5 Foot sliding repair

For each locomotion clip:

Measure:

- Clip duration.
- Stride length.
- Root translation.
- Foot contact intervals.
- Left and right stance phases.
- Character movement speed.

Choose one authoritative root movement policy:

A. In-place animation with gameplay-controlled movement.

B. Root motion extracted from the animation and applied to gameplay movement.

Do not apply both sources of translation simultaneously.

For in-place locomotion:

Reference speed = authored stride distance / cycle duration.

Playback time scale = actual movement speed / reference animation speed.

Use appropriate limits.

Do not force one walk animation to cover an unreasonable speed range.

Blend between suitable walk and run clips when required.

Synchronize:

- Acceleration.
- Deceleration.
- Animation phase.
- Direction changes.
- Turning.
- Foot contact.

Investigate foot IK and pelvis correction for nearby important characters if needed.

Foot IK must execute in the correct order relative to mixer evaluation.

Avoid expensive per-frame raycasts for all distant mannequins.

Measure foot drift during planted phases before and after repair.

## 8.6 Animation quality tiers

Create visual animation quality policies for characters.

Example policy:

Near and gameplay-critical:

- Full visual animation update.
- Required IK.
- Full necessary bones.

Medium distance:

- Full or reduced evaluation frequency based on measured cost.
- Reduced secondary animation.

Far distance:

- Reduced visual update frequency.
- Simplified rig or lower-detail mesh where beneficial.

Off-screen:

- Suspend unnecessary visual evaluation.
- Preserve logical AI state.
- Preserve gameplay timing.

If visual animation updates are throttled, accumulate elapsed time correctly.

Restore animation phase when characters become visible.

Do not simply skip mixer.update calls and cause animations to play in slow motion.

Do not rely on mixer.time for gameplay-critical events when visual evaluation is suspended.

Provide independent authoritative gameplay timing.

Avoid visible pose stepping for nearby characters.

## 8.7 Skinned mesh culling

Inspect animated bounds.

Do not globally disable frustum culling on every character to hide bounding-volume defects.

Create suitable conservative animated bounds where appropriate.

Avoid recalculating expensive precise skinned bounds every frame unless necessary.

Ensure characters are not incorrectly culled during extreme poses or jumpscares.

## 8.8 Advanced character optimization

Only investigate advanced approaches if conventional optimization is insufficient:

- Shared animation clips.
- Reduced-bone LOD.
- Pose sharing for synchronized distant entities.
- Vertex animation textures.
- Custom GPU instanced skinning.
- Baked vertex animation.
- Static impostors for inactive mannequins.

Ordinary InstancedMesh is not a drop-in solution for independently animated SkinnedMesh characters.

Advanced implementations must preserve compatibility, animation quality and mobile performance.

Do not introduce them merely because they sound more sophisticated.

---

# PHASE 9 — DRAWCALL AND SCENE GRAPH OPTIMIZATION

## 9.1 Identify fragmentation

Detect:

- Thousands of small individual meshes.
- Multiple material slots on small props.
- Repeated duplicated geometries.
- Unnecessary material clones.
- Excessive Object3D nodes.
- Deep unnecessary hierarchies.
- Repeated static transform updates.

Measure draw calls separately from triangles.

## 9.2 InstancedMesh

Evaluate InstancedMesh for repeated compatible static geometry:

- Chairs.
- Picture frames.
- Repeated books.
- Pillars.
- Identical display stands.
- Small ornaments.
- Trees.
- Bushes.
- Grass.
- Repeated wall lamps.

Group instances by compatible geometry and material.

Use spatially reasonable batches.

Do not merge an entire museum into one globally visible instance batch.

Preserve individual interaction IDs.

If raycasting an instance, maintain the mapping between instanceId and gameplay object.

Update instance bounds when needed.

Handle instance visibility and movement correctly.

## 9.3 BatchedMesh

Evaluate BatchedMesh if supported by the installed Three.js version and target devices.

Use it for compatible static geometries sharing materials where it provides a measured advantage.

Keep a fallback if browser or device capabilities require it.

## 9.4 Static geometry merging

Evaluate BufferGeometryUtils.mergeGeometries or equivalent tools.

Merge only compatible static meshes within logical rooms or sectors.

Preserve:

- Material compatibility.
- Vertex attributes.
- UVs.
- Lightmaps.
- World transforms.
- Collision.
- Interaction boundaries.

Do not merge:

- Animated characters.
- Interactive doors.
- Moving cabinet panels.
- Independent gameplay objects.

Do not merge every static mesh into one entire building.

## 9.5 Matrix updates

For genuinely static objects:

Evaluate disabling unnecessary local matrix updates after baking the transform.

Use matrixAutoUpdate correctly.

Do not assume disabling matrixAutoUpdate also eliminates every world matrix update.

Inspect parent transformations and scene graph update behavior.

Do not freeze matrices for dynamic or animated objects.

---

# PHASE 10 — ROOM-BASED VISIBILITY AND CULLING

The museum's enclosed rooms provide a major optimization opportunity.

Implement or improve a room-sector visibility architecture when justified.

## 10.1 Sector organization

Represent the museum as logical sectors:

- Security office.
- Entrance lobby.
- Main exhibition hall.
- Medieval gallery.
- Mannequin gallery.
- Portrait gallery.
- Storage.
- Restoration room.
- Corridors.
- Outdoor courtyard.

Create room bounds and adjacency relationships.

Identify connections:

- Doors.
- Archways.
- Windows.
- Open corridors.

## 10.2 Visibility management

Determine which sectors can actually be visible from the current camera.

Use appropriate combinations of:

- Frustum culling.
- Distance culling.
- Room adjacency.
- Portal visibility.
- Conservative visibility sets.
- Door states.
- Spatial partitioning.

Do not claim that ordinary Three.js frustum culling automatically performs wall-based occlusion culling.

Prevent objects behind multiple opaque walls from being submitted unnecessarily.

Keep visible adjacent rooms available through open doors.

Handle long sightlines and windows.

Use hysteresis to avoid flickering room activation.

## 10.3 Separate visibility from gameplay

Maintain independent systems for:

- Visual rendering.
- Animation presentation.
- AI simulation.
- Collision.
- Navigation.
- Interaction.
- Audio.
- Resource residency.

A hidden mannequin must still be able to approach the player.

Do not change enemy behavior because its visual model is currently culled.

Do not disable gameplay-critical collision merely because a room is not rendered.

## 10.4 CCTV interaction

Security cameras may observe rooms that the player cannot directly see.

Ensure visibility decisions account for:

- Main camera.
- Active CCTV camera.
- Required shadow cameras.
- Reflection cameras where present.

Do not hide a room from a CCTV feed because it is invisible from the player's current position.

Avoid globally toggling object visibility in a way that produces incorrect secondary render passes.

---

# PHASE 11 — LIGHTING AND SHADOW OPTIMIZATION

This phase is a primary performance workstream.

## 11.1 Lighting audit

For every light, record:

- Light type.
- Position.
- Intensity.
- Range.
- Shadow state.
- Shadow map resolution.
- Shadow camera settings.
- Dynamic update requirements.
- Number of affected objects where measurable.
- Gameplay importance.

Identify:

- Unnecessary point lights.
- Excessive shadow-casting lights.
- Overlapping lights.
- Large shadow maps.
- Unnecessary dynamic shadows.
- Lights hidden in inactive rooms.
- Expensive flashlight shadows.
- Repeated shadow shader changes.

## 11.2 Static baked lighting

Use Blender to investigate baked lighting for static museum geometry.

Potential workflow:

1. Preserve original materials.
2. Prepare suitable lightmap UVs.
3. Bake static illumination.
4. Bake ambient occlusion where appropriate.
5. Export the geometry and texture data.
6. Integrate the lightmaps into compatible Three.js materials.
7. Verify color space and texture channels.
8. Preserve dynamic lighting for characters and gameplay-critical interactions.

Do not assume Blender's glTF exporter automatically reproduces a complete baked lighting setup in Three.js.

Implement any required lightmap runtime mapping explicitly.

Do not double-apply baked and real-time lighting.

Maintain correct lighting on animated characters.

## 11.3 Shadow passes

Investigate the cost of:

- DirectionalLight shadows.
- SpotLight shadows.
- PointLight shadows.

Recognize that point-light shadow mapping may require rendering multiple shadow views.

Prefer cheaper lighting alternatives when visually appropriate.

For static lights and static casters:

Investigate cached shadow maps using the supported shadow autoUpdate and needsUpdate controls.

Define explicit invalidation rules.

Invalidate affected shadow maps when:

- A relevant door moves.
- A character enters a shadowed region.
- A light moves.
- A shadow-casting object moves.
- A gameplay event requires shadow changes.

Do not freeze important character shadows accidentally.

## 11.4 Flashlight

Preserve flashlight gameplay.

Evaluate:

- Spotlight range.
- Cone angle.
- Shadow map size.
- Near and far planes.
- Shadow casting selection.
- Shadow update cost.
- Light cookie or projected texture where useful.
- Interaction with baked lighting.

Suggested shadow investigation:

- Low: no dynamic shadow or 512 map if necessary.
- Medium: 512–1024.
- High: 1024.
- Ultra: higher only if justified.

Use tightly bounded shadow volumes.

Avoid allowing every tiny decorative prop to cast a dynamic flashlight shadow.

Preserve shadow silhouettes of enemies where important to horror gameplay.

## 11.5 Fluorescent lights

Use a cheaper representation for decorative fluorescent tubes:

- Emissive material.
- Shared flicker parameters.
- Limited actual dynamic lights.
- Baked surrounding illumination.
- Local gameplay-critical dynamic effects.

Avoid one independent shadow-casting light for every fluorescent tube.

Avoid rebuilding materials every frame during flicker.

Avoid constantly changing light counts in a way that causes repeated shader compilation.

## 11.6 Horror atmosphere

Preserve:

- Dark corners.
- Controlled contrast.
- Character silhouettes.
- Flashlight visibility.
- Atmospheric depth.
- Shadows important to encounters.
- Existing art direction.

Do not solve performance issues by removing the horror atmosphere.

---

# PHASE 12 — MATERIAL, TRANSPARENCY AND POST-PROCESSING

## 12.1 Material audit

Inspect use of:

- MeshStandardMaterial.
- MeshPhysicalMaterial.
- MeshLambertMaterial.
- MeshPhongMaterial.
- MeshBasicMaterial.
- ShaderMaterial.

Identify unnecessary use of expensive physical-material features:

- Transmission.
- Clearcoat.
- Sheen.
- Iridescence.
- Anisotropy.
- Complex reflections.

Use simpler materials for appropriate static assets if visual comparisons pass.

Preserve important PBR surfaces.

Reuse compatible materials.

Avoid per-instance material clones when variation can be achieved more efficiently.

## 12.2 Glass cabinets

Museum display cabinets are a special optimization target.

Inspect:

- Transparent glass layers.
- Double-sided rendering.
- Transmission.
- Render target use.
- Sorting issues.
- Duplicate glass faces.
- Shadow behavior.
- Overdraw.

Evaluate lightweight transparent glass using a suitable material and deliberate depth-write behavior.

Do not universally change depthWrite without checking transparency sorting.

Preserve visible exhibits.

Provide quality-tier-specific glass where beneficial.

Avoid full physical transmission on every cabinet when a simpler representation is sufficient.

## 12.3 Post-processing

Audit EffectComposer and all passes.

Measure:

- Bloom.
- SSAO.
- SSR.
- Depth of field.
- Antialiasing.
- Film grain.
- Chromatic aberration.
- Vignette.
- Color correction.
- CRT effects.
- Fog-related rendering.

For low-end mobile:

- Prefer minimal full-screen passes.
- Avoid expensive SSR and SSAO unless measured acceptable.
- Evaluate baked AO.
- Evaluate reduced-resolution bloom.
- Combine compatible lightweight screen effects into fewer passes where appropriate.

Preserve the FNAF visual identity.

Do not implement CRT distortion using an additional full-scene render if a cheaper local effect is sufficient.

## 12.4 CCTV and CRT monitors

Determine whether the game renders several camera feeds every frame.

Measure each feed independently.

Implement:

- Shared render targets where compatible.
- Rendering only the active feed.
- Lower feed resolution.
- Configurable feed update frequency.
- Feed caching.
- Proper disposal.

Initial surveillance feed targets:

- 256–512 pixel resolution on mobile where readable.
- Approximately 5–15 visual updates per second where gameplay permits.

Keep security information correct.

Do not delay essential gameplay feedback.

Decorative screens should use lightweight textures or video only when appropriate.

---

# PHASE 13 — GLB AND TEXTURE DELIVERY OPTIMIZATION

## 13.1 Create an offline optimization pipeline

Use suitable tools:

- Blender Python.
- glTF Transform.
- meshoptimizer.
- Khronos glTF Validator.
- KTX-Software when available.

Pin compatible versions.

Inspect each tool's supported CLI options before executing.

Use reproducible scripts rather than manual undocumented changes.

Potential processing operations:

- dedup.
- prune.
- weld.
- resample.
- simplify.
- quantize.
- meshopt.
- draco.
- texture resizing.
- Texture compression.

Do not apply every operation to every asset.

For animated GLB files:

- Preserve required nodes.
- Preserve skeletons.
- Preserve skin weights.
- Preserve animation tracks.
- Preserve extras and metadata used by gameplay.
- Validate animations after compression.

## 13.2 Geometry compression

Evaluate Meshopt and Draco using representative assets.

Measure:

- Transfer size.
- Decode time.
- CPU load.
- Mobile loading time.
- Runtime compatibility.

Do not assume smaller compressed files automatically improve runtime FPS.

Geometry compression does not replace topology optimization.

Configure the correct loader decoder before loading compressed assets.

Prefer one consistent encoding policy per compatible asset class.

## 13.3 Texture compression

Investigate KTX2 / Basis Universal.

Configure KTX2Loader and renderer capability detection using the installed Three.js API.

Evaluate:

- ETC1S for suitable color textures.
- UASTC for normal maps and quality-sensitive textures where appropriate.
- Mobile GPU texture format support.
- Decode/transcode cost.
- Mipmap quality.

Distinguish transfer compression from GPU memory compression.

JPEG and WebP may reduce download size without providing equivalent GPU memory savings.

Do not damage normal maps or metallic-roughness textures through incorrect color-space processing.

## 13.4 Texture budgets

Inspect oversized textures.

Initial targets:

- Small props: 256–512.
- Medium props: 512–1024.
- Large exhibition objects: 1024–2048.
- Important characters: 1024–2048.
- Shared wall and floor textures: based on texel density.

Use lower variants for mobile when justified.

Avoid 4K textures on tiny distant props.

Preserve readable labels and gameplay-important surface details.

Deduplicate identical texture resources.

---

# PHASE 14 — ASSET LOADING AND MEMORY MANAGEMENT

## 14.1 Asset loading architecture

Inspect repeated loading of identical files.

Create or improve a shared asset resource manager.

Support:

- URL-based caching.
- Promise deduplication.
- Shared immutable resources.
- Independent character instances.
- Reference counting or equivalent ownership.
- Loading priorities.
- Error handling.
- Cancellation where supported.
- Safe resource release.

Do not create new GLTFLoader and decoder workers for every asset unnecessarily.

## 14.2 Progressive loading

Classify assets:

P0 — Required before gameplay:

- Player controls.
- Essential world geometry.
- Initial room.
- Required collision.
- Initial characters.

P1 — Required soon:

- Adjacent rooms.
- Upcoming interactions.
- Nearby entities.

P2 — Background:

- Distant rooms.
- Optional decoration.
- High-detail LODs.

Avoid waiting for the entire museum to load before entering the first playable area.

Use prioritized prefetching.

Limit concurrent heavy decoding.

Avoid main-thread stalls from many simultaneous asset completions.

Never spawn a gameplay entity before its necessary logic, collision and presentation are ready.

## 14.3 GPU upload and shader warm-up

Measure initial-use stutters.

Investigate:

- Texture upload.
- Shader compilation.
- Geometry upload.
- First-use material variants.
- First-use shadow configurations.

Use renderer.compileAsync or supported alternatives where appropriate.

Warm critical materials and scenes during loading or other safe transitions.

Do not compile every possible shader variation at startup without considering startup cost.

## 14.4 Resource disposal

Implement correct cleanup of:

- Geometries.
- Materials.
- Textures.
- Render targets.
- Post-processing passes.
- Animation actions.
- AnimationMixer bindings.
- Unique skeleton resources.
- Event listeners.
- Worker-backed loaders when no longer needed.
- Physics objects.
- Navigation objects.

Stop relevant animation actions before uncaching animation roots.

Do not dispose a shared texture or geometry while another live object still uses it.

Removing an object from the scene is not sufficient to release its GPU resources.

Validate memory behavior across repeated room transitions and entity spawning.

Account for legitimate internal renderer caches.

---

# PHASE 15 — PHYSICS, AI AND INTERACTION

## 15.1 Collision optimization

Do not use high-poly rendered geometry as the default collision representation.

Use suitable:

- Boxes.
- Capsules.
- Spheres.
- Simplified convex meshes.
- Dedicated low-poly collision geometry.

Separate:

- Render mesh.
- Physics collider.
- Interaction hitbox.
- AI navigation geometry.

Museum statues and decorative props should not have unnecessary dynamic physics.

Preserve player collision and interaction accuracy.

## 15.2 Raycasting

Inspect raycasts against the entire scene.

Create dedicated interaction and collision layers or object registries.

Avoid:

- Recursive raycasting through thousands of irrelevant meshes.
- Per-character raycasting against the entire museum.
- Repeated broad searches for interactive objects.

Investigate spatial acceleration structures where measured beneficial.

Validate compatibility before applying acceleration structures to skinned or changing geometry.

## 15.3 AI updates

Inspect:

- Enemy state machines.
- Player detection.
- Pathfinding.
- Line-of-sight checks.
- Navigation.
- Attack logic.
- Mannequin movement.

Separate AI simulation frequency from visual frame frequency.

Stagger expensive checks across frames.

Initial evaluation ranges:

- Non-critical AI perception: approximately 5–15 Hz.
- Pathfinding: event-driven or limited frequency.
- Nearby critical enemy updates: based on gameplay responsiveness.

Do not reduce collision or attack correctness.

Do not recalculate every enemy path every frame.

## 15.4 Allocation and garbage collection

Identify allocation-heavy runtime code.

Avoid creating unnecessary instances of:

- Vector3.
- Quaternion.
- Matrix4.
- Raycaster.
- Array.
- Temporary objects.
- Materials.

Reuse safe temporary objects.

Avoid allocations inside hot loops where profiling indicates an issue.

Do not introduce shared temporary state that creates correctness bugs.

---

# PHASE 16 — LOD AND DISTANCE-BASED QUALITY

Implement LOD selectively for assets with significant measured benefit.

Static model LOD:

- LOD0: high-detail game mesh.
- LOD1: approximately 40–60% of LOD0 where suitable.
- LOD2: approximately 10–25%.
- LOD3: simplified silhouette or impostor if appropriate.

These are investigation ratios, not universal requirements.

Character LOD:

- Preserve skeleton compatibility.
- Preserve important joint geometry.
- Preserve animation.
- Preserve attachment nodes.

Avoid maintaining unnecessary active mixers for every LOD variant.

Do not render multiple full character LODs simultaneously.

Keep a coherent logical entity and animation timeline.

Vegetation LOD:

- Simplified trees.
- Instanced bushes.
- Alpha-tested grass cards.
- Distant impostors where appropriate.

Use hysteresis or another suitable switching policy.

Validate:

- No unacceptable popping.
- No disappearing enemies.
- No broken interactions.
- No incorrect shadows.
- No major memory duplication.

Do not load every LOD eagerly if it defeats memory and loading improvements.

---

# PHASE 17 — PC AND MOBILE QUALITY PROFILES

Create quality profiles configurable through the existing game settings.

Example profiles:

LOW / MOBILE:

- Reduced internal resolution.
- Minimal post-processing.
- Limited real-time shadows.
- Baked static lighting.
- Simplified glass.
- Reduced distant animation evaluation.
- Aggressive room visibility optimization.
- Reduced vegetation density.
- Lower texture variants where supported.

MEDIUM:

- Moderate render resolution.
- Gameplay-critical flashlight shadows.
- Limited dynamic lighting.
- Moderate LOD distances.
- Lightweight post-processing.

HIGH:

- Higher render resolution.
- Improved shadows.
- Better texture detail.
- Higher character detail.
- Additional atmospheric effects where affordable.

ULTRA:

- Optional.
- Only enable effects that have measured acceptable performance.

Do not alter enemy difficulty, movement speed or gameplay visibility rules between quality tiers.

Ensure the player cannot gain an unintended advantage by disabling horror-related effects.

Test:

- Chrome desktop.
- Edge desktop where relevant.
- Firefox where supported.
- Safari where supported.
- Android Chrome.
- iOS Safari.

Use actual devices for mobile acceptance where available.

Desktop mobile emulation is not equivalent to real mobile hardware.

Measure sustained performance and thermal throttling.

If physical devices are unavailable, record mobile hardware testing as NOT_TESTED.

---

# PHASE 18 — INITIAL ASSET BUDGETS

Use these as starting investigation targets.

LOW / MOBILE:

- Tiny handheld props: 100–500 triangles.
- Small props: 200–1,000.
- Furniture: 500–2,500.
- CRT computer: 500–2,000.
- Picture frame: 200–1,500.
- Display cabinet: 500–2,500.
- Bookshelf: 1,000–3,000.
- Statue: 1,500–6,000.
- Secondary mannequin: 1,500–5,000.
- Important humanoid: 5,000–12,000.
- Tree: 300–2,500.
- Bush: 100–600.
- Grass clump: 4–32.

HIGH / DESKTOP:

- Handheld props: 300–2,000 triangles.
- Furniture: 1,000–5,000.
- CRT computer: 1,000–4,000.
- Ornate picture frame: 500–3,000.
- Display cabinet: 1,000–5,000.
- Bookshelf: 2,000–6,000.
- Statue: 3,000–15,000.
- Mannequin: 3,000–10,000.
- Important humanoid: 8,000–25,000.
- Tree: 1,000–6,000.

Investigate scene-wide mobile budgets:

- Approximately 100–250 draw calls across relevant rendering passes.
- Approximately 100,000–300,000 submitted triangles in representative gameplay.

Investigate scene-wide desktop budgets:

- Approximately 200–500 draw calls across relevant rendering passes.
- Approximately 300,000–1,000,000 submitted triangles in representative gameplay.

These are provisional profiling hypotheses.

Revise them based on actual:

- Device performance.
- Shader cost.
- Shadow passes.
- Render resolution.
- Transparency.
- CPU overhead.
- Character count.
- Visual requirements.

Do not use polygon counts as the sole acceptance criterion.

---

# PHASE 19 — EXECUTION PRIORITY

Execute in this order unless profiling provides a better justification.

P0 — Critical performance recovery:

1. Identify CPU/GPU bottlenecks.
2. Repair duplicate render loops.
3. Fix camera timing.
4. Fix excessive rendering resolution.
5. Remove unnecessary render passes.
6. Optimize shadow configuration.
7. Optimize active CCTV rendering.
8. Identify top offending assets.
9. Reduce unnecessary visible scene content.

P1 — Character quality:

1. Select representative guard.
2. Select representative mannequin.
3. Audit topology.
4. Audit rig.
5. Repair skinning.
6. Repair animation controller.
7. Repair foot sliding.
8. Validate multiple independent characters.

P2 — Asset pipeline:

1. Optimize high-impact static assets.
2. Create suitable LODs.
3. Consolidate compatible materials.
4. Compress textures.
5. Optimize GLB delivery.
6. Introduce progressive loading.

P3 — Scene scalability:

1. Room-based visibility.
2. Instancing and batching.
3. Animation quality tiers.
4. AI and physics optimization.
5. Resource lifecycle improvements.

P4 — Visual refinement:

1. Baked lighting.
2. Horror atmosphere comparison.
3. Character motion refinement.
4. Graphics quality profiles.

P5 — Full validation:

1. Desktop benchmarks.
2. Mobile benchmarks.
3. Loading benchmarks.
4. Animation QA.
5. Gameplay regression.
6. Long-session memory test.

Measure performance after each major batch.

If a change does not improve the measured bottleneck or introduces unacceptable regressions, revise or revert it.

---

# PHASE 20 — INDEPENDENT QA

## 20.1 Performance QA

Compare baseline and candidate builds.

Record:

- Average FPS.
- P95 and P99 frame time.
- Draw calls.
- Submitted triangles.
- Animation evaluation cost.
- CPU cost.
- GPU cost when supported.
- Loading time.
- Estimated texture memory.
- Resource counts.
- Frame-time spikes.

Do not compare different graphics settings without clearly identifying the difference.

## 20.2 Character QA

Validate:

- Bind pose.
- Arm elevation.
- Shoulder deformation.
- Elbow bending.
- Wrist rotation.
- Hip rotation.
- Knee bending.
- Walking.
- Running.
- Turning.
- Stopping.
- Crouching where supported.
- Flashlight holding.
- Key holding.
- Door interaction.
- Jumpscare.
- Multiple character instances.

Capture before-and-after screenshots and animation recordings.

Check:

- Foot sliding.
- Bone snapping.
- Mesh collapse.
- Clothing clipping.
- Texture corruption.
- Attachment movement.
- Loop continuity.
- Animation transition quality.

## 20.3 Camera QA

Validate:

- Mouse input.
- Touch input.
- Camera turning.
- Walking.
- Running.
- Wall collision.
- Stairs.
- Low FPS.
- Irregular frame times.
- Browser focus changes.
- Device orientation changes.

Camera responsiveness must not regress.

## 20.4 Horror gameplay QA

Validate:

- Off-screen enemy movement.
- Mannequin position changes.
- Enemy chase behavior.
- Player detection.
- Flashlight.
- Doors.
- Keys.
- CCTV.
- Exhibit interaction.
- Jumpscares.
- Scripted events.
- Room transitions.
- Navigation.
- Audio continuity.

Ensure culling and animation throttling cannot accidentally freeze enemies or break gameplay timing.

## 20.5 Visual QA

Compare identical camera positions and lighting conditions.

Preserve:

- Asset silhouette.
- Material appearance.
- Museum architecture.
- Ornate details visible at gameplay distance.
- Dark horror atmosphere.
- Character identity.
- Important shadow silhouettes.
- Readability of gameplay cues.

Reject unacceptable visual regressions.

---

# PHASE 21 — DELIVERABLES

Create a maintainable documentation structure, preferably within the existing project conventions.

Required deliverables:

1. BASELINE_PROFILE.md

Baseline performance, hardware, conditions and bottleneck analysis.

2. ASSET_AUDIT.csv

Complete asset inventory, geometry, materials, textures and optimization priorities.

3. CHARACTER_AUDIT.md

Skeleton, topology, weights, animation and foot-sliding findings.

4. OPTIMIZATION_PLAN.md

Prioritized implementation actions based on evidence.

5. ASSET_OPTIMIZATION_MANIFEST.json

Original and optimized asset mapping, versions, hashes, export settings and license references.

6. CHARACTER_REPAIR_REPORT.md

Blender changes, rig repairs, animation changes and deformation tests.

7. PERFORMANCE_RESULTS.csv

Before-and-after benchmark measurements.

8. QA_REPORT.md

Visual, animation, gameplay and platform validation.

9. CHANGELOG.md

Modified files, assets, reasons, feature flags and rollback instructions.

10. REMAINING_ISSUES.md

Unresolved bottlenecks, tool limitations and untested scenarios.

Provide reproducible optimization scripts where practical.

Use these statuses:

- PASS
- FAIL
- PARTIAL
- BLOCKED
- NOT_TESTED

Do not label untested work as PASS.

## FINAL EXECUTION DIRECTIVE

Begin with repository inspection and baseline profiling.

Then implement the highest-impact safe optimizations.

Do not stop after creating reports.

Use Blender MCP and Blender Python to repair actual assets when available.

Use Game Engine MCP and browser testing tools to verify actual runtime behavior when available.

Do not confuse theoretical optimization with measured improvement.

Preserve the existing game identity.

Continue through implementation, regression repair and final evidence collection.

When a capability is unavailable, complete independently verifiable work and explicitly identify the remaining blocker.

Final acceptance requires measurable performance improvements, improved or preserved animation quality, correct gameplay and reproducible results.