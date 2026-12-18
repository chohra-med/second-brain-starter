---
name: handover
description: Write a short handover note so a long or cluttered chat can be cleared and the work restarted in a fresh chat that reads only what matters. Use when the context window is nearly full, when the chat has filled up with side trails, when the assistant starts contradicting itself or forgetting decisions, or before a long break.
---

# Handover

Use this when a chat has become too long or too cluttered to trust. The person can also invoke it as `/handover`.

Do not use this when:

- The session is finished and its records need writing. Use `end-session`.
- The person wants workspace context loaded into a chat. Use `context-modes`.
- The chat was only a question, with no work to carry over.

Read and follow `03-Resources/Procedures/handover.md`. That procedure owns the signs, the steps, the note shape and the restart prompt. This skill only names when to use it.

Two signs in that procedure decide when to hand over instead of resuming: the context has passed the context limit you work with, or the session sat idle for 60 minutes or more with its context above that limit. Then write the note and restart from it. The procedure owns the rules.
