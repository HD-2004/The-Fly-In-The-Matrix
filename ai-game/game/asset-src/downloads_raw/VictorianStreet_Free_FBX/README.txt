Victorian Street - Free (FBX / glTF)
====================================
21 models from the Victorian Industrial District Kit (+ small mesh decals), real-world scale in metres.

  FBX/ or the .gltf files   one file per model; moving parts (doors, sash, crate lid, lamp door, gas cock) are separate
                            child objects with their pivot on the hinge / axis.
  Textures/ or textures/    PBR sets named <Material>_<Map>.png. FBX: BaseColor, Normal (OpenGL / Y+),
                            MetallicSmoothness (R metallic, A smoothness), AO, Height, Emission. glTF: BaseColor,
                            Normal, ORM (G roughness, B metallic), Emission.
  Decals/                   decal atlas + layout JSON (FBX version).
  materials.json            render mode per material (opaque / transparent ...) and emission.

The Unity version (prefabs with working doors, windows and gas lights, demo street) is the .unitypackage.
The full Victorian Industrial District Kit has 100 models and 6 variants: pub interior, workshop, factory with a working
steam engine, boiler house, quay with cranes and the sewers.

Made procedurally with Python scripts in Blender, written with the help of Claude (Anthropic), an AI assistant.
No image- or 3D-generation model and no third-party assets were used.
