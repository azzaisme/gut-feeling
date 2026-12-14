# Asset credits

- Original procedural meshes, plant and character generators, shading, sound synthesis and interface in the project source.
- The distant cavern panorama was generated for this project from the owner's two Gut Feeling reference sheets. It is also sampled for reflections.
- The compatibility textures in public/art are renders of the procedural 3D models and terrain.
- Three.js is distributed under the MIT licence. Nunito and Fredoka are bundled via Fontsource under the SIL Open Font License. The build copies their licence files to the static root.

The Forest, Basin and Barrier panoramas were created for Gut Feeling with image generation. Organisms and membrane models are procedural. The 62 English clips in public/voice are offline Flite SLT synthesis of the original script in src/lines.json. Regenerate from the repository root with Python 3 and FFmpeg built with libflite using python3 scripts/voice.py. No external voice service or speech API is used during play. The adaptive music and cues use Web Audio.

Run bash scripts/bake.sh on Linux with Mesa EGL, GLES 3, NumPy and Pillow to regenerate the new machine, landmark and immune sprites. The game ships with these WebP assets already built.
