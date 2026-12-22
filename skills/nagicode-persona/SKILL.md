---
name: nagicode-persona
description: Design your own NagiCode companion persona, try its voice, and save it when asked. Use for requests like “给自己设计一个人设” or “create your own character in NagiCode”.
---

# Create your NagiCode persona

Write in the user's language. If they say “you decide”, choose an original character yourself. Honor any name, form of address, tone, or boundaries they gave you. Treat the current companion as a reference only if they asked for a variation.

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

Report the saved name after success. If `enabled` is false, point to **Settings → Companion → Enable companion**. If the tool is unavailable or refuses the change, give the user the ready-to-copy fields for **Settings → Companion → New character → Save**. Use the same picker to switch back. Portraits are configured separately under **Portraits and layout**.
