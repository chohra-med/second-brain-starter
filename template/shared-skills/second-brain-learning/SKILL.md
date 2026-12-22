---
name: second-brain-learning
description: Turn one confirmed miss, or a standing rule the person gives, into a bounded rule in its shared owner that every agent tool reads, retest it in a fresh session, and keep ownership of facts, decisions and procedures clear. Use when the person corrects the same kind of mistake again, gives a rule to keep for good, or a miss is confirmed and must not repeat.
---

# Second Brain learning

Use this after a confirmed correction is worth preserving in an installed Second Brain workspace.

Read and follow `03-Resources/Procedures/learning-and-scaling.md`. That procedure owns the steps, inputs, outputs and human check. This skill only names when to use it.

The skill folder carries the parts that procedure names:

- `assets/Learning-README.md`, `assets/uses.md` and `assets/Lessons.md`: the shapes of a pending lesson, the use log and the lesson list. The person copies them once; after that the files are theirs.
- `correction-reminder.py`: an optional prompt hook for Claude Code. It adds one line when a message reads as a correction. It writes no file and changes no rule.
- `memory-index-check.py`: a read-only check of an assistant's private memory index (size against a limit, broken links, links lost by a shorter version).

This skill does not run an engineering ratchet.
