# Lesson use log

Append only. One line each time a session follows a lesson from the lesson list (`00-Meta/Lessons.md`), a lesson stops a miss, or a session finds it skipped one. Never edit or delete a line; correct with a new line.

Format, one line:

`<YYYY-MM-DD HH:MM> | <lesson ID> | <tool> · <session name> | followed / blocked-a-miss / not-followed | <evidence path or one phrase>`

- The time comes from the system clock.
- followed: the session did what the lesson's owner says. blocked-a-miss: the lesson's check stopped a wrong step. not-followed: the session or the person found it was skipped; also write a pending lesson.
- A line is evidence for a later review and for the fresh-session test. On its own it never makes a lesson verified.

## Examples (format only, not real uses)

EXAMPLE 2030-01-15 09:12 | L01 | Claude Code · release notes | followed | ran the project's tests before saying done
EXAMPLE 2030-01-15 11:40 | L02 | Codex · status page | blocked-a-miss | the path check rejected a bare file name; fixed before sending

## Log
