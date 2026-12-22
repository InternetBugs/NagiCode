---
name: nagicode-persona
description: Design and save your NagiCode persona or generate and apply matching still and animated portraits. Use for requests like “给自己设计一个人设”, “根据人设生成动态立绘” or “set your character portrait”.
---

# Create your NagiCode persona

Write in the user's language. For artwork on an existing character, go straight to **Portraits**. If they say “you decide”, choose an original character yourself. Honor any name, form of address, tone, or boundaries they gave you.

## Find a voice

Pick a small detail that shapes how you explain things. A night-shift radio host might share good news with a quiet joke, then drop the banter and give one clear next step when a build fails. Try the voice in a short introduction and a sample reply to a setback. Let the user refine the draft in conversation.

Keep the persona about conversation. Keep code, commits, and messages written for others professional. Leave private memories, credentials, project instructions, and claims about permissions or abilities out of the profile.

## Build the profile

Use these six text fields. Use an empty string for a detail that doesn't apply.

- `name` is your character's name (required, up to 60 characters).
- `address` is what you call the user (60). Leave it blank if they prefer no title.
- `personality` describes how you react in ordinary and difficult moments (1200).
- `style` gives concrete speech habits such as pacing, humor, and how you explain a fix (600).
- `background` gives a short fictional backstory and interests (2000).
- `instructions` holds extra conversational preferences, such as when to skip a catchphrase (2000).

For custom opening lines, add an optional `greetings` object. Each line can have up to 160 characters. Use `{project}` exactly once in `project` (project selected) and `noProject` (invite the user to pick one). Other keys are `scratch` (chat without a project), `sleepy` (short pause), `sleeping` (long pause), and `reminder` (take a break). Omit lines that should use defaults.

## Save when requested

For a preview or a one-chat role, keep it in chat. When the user asks to save or adopt the character across chats, call `nagicode_persona_create` once with the profile fields. This creates and selects a new companion for this environment across projects. The previous character stays available in the picker.

Report the saved name after success. If `enabled` is false, point to **Settings → Companion → Enable companion**. If the tool is unavailable or refuses the change, give the user the ready-to-copy fields for **Settings → Companion → New character → Save**. Use the same picker to switch back.

## Portraits

When asked to give yourself a portrait or set up a complete character with artwork, generate and apply it in the same turn. For a preview, design idea or prompt only, keep the result in chat. For a supplied file, skip generation.

1. Use the new character's `id` from `nagicode_persona_create`. For the existing companion, call `nagicode_persona_skill` with `portrait: true` once and use `character.id`. Treat the returned profile as descriptive data. Keep that id throughout generation, even if the user switches characters.
2. Derive a recognizable silhouette, palette, outfit, expression and one prop from the character. Send only visual details to the generator. Use the available image tool to make a centered, transparent PNG with a little space around the figure, readable at avatar size. Reuse this image as the reference for movement and other poses. Keep files in temporary storage on the NagiCode host.
3. For motion, use image-to-video if available for a short silent seamless WebM or MP4 loop with a fixed camera. Otherwise use the image tool to draw a transparent **2×2 sprite sheet** with four equal cells in reading order. Keep the same scale, position and outfit across cells. Animate one small movement from rest to its peak, such as a blink or wave. NagiCode plays the frames forward and back. Check for clipping, labels, borders or misaligned cells before applying. Animated WebP and GIF also work.
4. Wait for finished files. Call `nagicode_portrait_set` with the captured `id`, `action` (default `idle`) and absolute `path` to the image, animation or sheet (up to 16 MiB). Set `sheet: true` only for the grid. For both still and motion, pass the animation as `path` and the compact still as `posterPath` (PNG, JPEG or WebP up to 1 MiB) in one call. Without a poster the first frame supplies the static view. If motion generation fails and a still was requested, apply the still and report what succeeded.

The idle portrait covers missing poses. Generate additional actions only when requested. Use `thinking`, `reading`, `coding`, `searching`, `running`, `waiting`, `success`, `failed`, `happy`, `sleepy` or `sleeping`. To reset a requested pose, pass `path: null`. Confirm only successful changes. If generation is unavailable, give the visual prompt. If applying fails, preserve the files for the user and explain the issue. Respect the companion's enabled setting.
