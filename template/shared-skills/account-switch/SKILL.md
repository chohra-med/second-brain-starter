---
name: account-switch
description: Continues the same Claude Code session under a second Claude subscription after a usage limit, in the same terminal or terminal tab, with one command that checks the account, the folder it may see and that nothing else has the session open. Also sets up the second profile once and starts a new session under a chosen profile. Use when the person asks to go on with a session on their other Claude account, to set up a second subscription on one machine, or to choose which account a new session runs on.
metadata:
  scope: oss
---

# Account switch

One job: let the person go on with the same Claude Code session under their other Claude subscription, on one machine, with the right account doing the work and only one process writing the conversation at a time.

The person signs in and chooses the account. This skill runs no sign-in for them, stores no token and changes no billing setting.

The script `claude-switch` beside this file does the checks and the relaunch. Each subscription keeps its own profile folder (`CLAUDE_CONFIG_DIR`) and its own sign-in. Setup links the second profile's session folders to the first profile's, so both see the same conversations and project memory. A switch ends the session and starts it again under the other profile with `claude --resume <id>`: the same id, the same file, the whole context. Claude Code itself lets two processes write one conversation, and they split it, so the script refuses while the conversation is open anywhere.

## Do not use this when

- The person wants another model or another agent tool. That is a tool choice, not an account switch.
- The other account is not theirs to use for this data. Every account must be allowed to see the task's data. When unsure, ask first.
- A usage-limit message appeared and the person has said nothing. A limit alone moves no work: the session stays on its account until the person chooses.

## Steps

1. **Find which case this is.** Setup of the second profile, a new session under a chosen profile, the same session going on under the other profile, or a task that moves by a handover note because the two profiles must not share conversations. Ask if it is not clear.
   Check: you can name the case in one sentence.

2. **Set up the second profile once.** The first profile stays as it is. The person writes the profiles file, `~/.config/claude-switch/profiles`, one line per profile: a label, the profile folder, and the folders that account may work in (`*` for any). The first line is the current profile. Then the person runs the setup and signs in, in their own terminal:

   ```text
   main   | ~/.claude                 | <folders the first account may see>
   second | <second-profile-folder>   | <folders the second account may see>
   ```

   ```sh
   bash <skill folder>/claude-switch setup second
   CLAUDE_CONFIG_DIR="<second-profile-folder>" claude auth login --claudeai
   CLAUDE_CONFIG_DIR="<second-profile-folder>" claude auth status --text
   bash <skill folder>/claude-switch status
   ```

   Setup links the shared folders, copies the user settings (hooks and permission rules included) and names the user-level MCP servers the new profile lacks, without their keys. Signing in to the second profile does not sign the first account out. A link on the path (`ln -s <skill folder>/claude-switch ~/.local/bin/claude-switch`) makes the command `claude-switch`; the person decides.
   Check: the status output names the account and organisation the person expects, and `claude-switch status` says "set-up: ok" for both profiles. If it shows an API key, a cloud provider or another organisation, stop and tell the person.

3. **Start a new session under a chosen profile.** For the first profile, start Claude Code as usual. For the second, start it in the task's folder with the variable set:

   ```sh
   CLAUDE_CONFIG_DIR="<second-profile-folder>" claude
   ```

   When a session manager or terminal multiplexer opens the tab, set the variable on the new tab, so the shell and the Claude process both inherit it. Leave other tabs on their own profile.
   Check: `/status` inside the new session shows the expected account. A tab label or a session name proves nothing about the account.

4. **Go on with the same session under the other profile.** Only when the person chose it. One command, by where the session runs:

   | Where | Command |
   |---|---|
   | A plain terminal | `/exit`, then `claude-switch to second <id>` (the id Claude printed at `/exit`; with no id it offers the newest closed conversation of that folder and asks first) |
   | A herdr pane, typed in the session | `! claude-switch here second` (the `!` runs without the model, so it works at a limit) |
   | A herdr pane, from another shell | `claude-switch pane <pane-id> second --expect <conversation id>` (it asks on a terminal; `--yes` only once the person said yes for that session) |

   An agent never runs `here` or `to` on its own: those commands are the person's yes, typed by the person.

   The session can ask first. A `StopFailure` hook with the matcher `rate_limit` runs `claude-switch offer` when a turn stops on a limit. It says that nothing has changed yet and shows the line to type: in a herdr notification inside herdr, otherwise in a local macOS notification. It also writes the ask to `~/.config/claude-switch/asks/`, and `claude-switch status` lists the asks still waiting. An ask stays until a switch of that conversation removes it, so after the limit resets an old ask is stale. It never switches by itself. The person adds that hook to their own settings.

   Its first step is the shared work check, when one is set up as `~/.config/claude-switch/work-check`. That is an optional script of your own that checks whether other work is in flight, for example in a ticket tracker or in git. It prints a picture of the work and exits 7 when the work is held, which stops the switch. Read that picture before going on. Then, before it relaunches, the script checks that:

   - the profile is signed in with a subscription;
   - its settings match the first profile's;
   - the account may work in the conversation's folder;
   - no process in any profile has the conversation open.

   A refused switch changes nothing and says why (exit codes are in the script's help). Never resume a conversation by hand under the other profile while it is open somewhere. Two sessions never write to one checkout, and two processes never write one conversation.

   When the two profiles must not share conversations (the second account may not see this data), use a handover note instead: write branch, head commit, last verified step, what is left and unsaved state with the `handover` skill when it is installed; wait until the first session is idle and its checkout is free; start the other profile, compare the note with the checkout and continue from the last verified step.
   Check: after the switch the session shows the same conversation, and `/status` shows the chosen account.

5. **Report the stage actually reached.** A plan, a printed command or a sign-in prompt is not a signed-in, verified session. Say which one it is, with the script's exit code when it refused.
   Check: the report names the account check you saw, or says that it was not seen.

To go back to the first account, run the same command with its label. The person may also prefer to stay on one account and buy usage credits: that is a billing choice and theirs alone.

## Rules

- Record only a short profile label, such as `second`, and its folder. Tokens, sign-in links and sign-in output never go into a note, a ticket or a shared file. The script prints none, and no e-mail address.
- An approval the person gave travels only within what they approved. A push, a pull request, a merge or a post to a tracker needs their go in the session that does it.
- Under the other account, claude.ai connectors, organisation settings and user-level MCP servers are that account's own. Check that the ones the task needs are there before continuing.
- The folders in the profiles file are the person's decision. Never widen them to make a switch pass.

## Example

A session in a herdr pane reaches its usage limit after the tests passed. The person types `! claude-switch here second`. The session closes and opens again in the same pane with the same conversation, `/status` shows the second account, and the person types "go on" to continue at the review step. Had the conversation been open in another pane, or the second account not been allowed in that folder, the script would have refused and changed nothing.

## Checklist

- [ ] The person chose the account; a limit message alone moved nothing.
- [ ] The account was checked with the status command or `/status`, not by a label.
- [ ] One writer per conversation and per checkout at every moment.
- [ ] The account is allowed in the conversation's folder, by the person's profiles file.
- [ ] No token, sign-in link, sign-in output or e-mail address in any record.
- [ ] The report says which stage was really reached.
