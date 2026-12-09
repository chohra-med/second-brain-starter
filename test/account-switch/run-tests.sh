#!/bin/bash
# Tests for claude-switch. Everything is throwaway: a temporary home, three temporary profile
# folders, a local stub API on 127.0.0.1 and stand-ins for `claude auth status` and `herdr`.
# The real Claude Code binary runs real turns (in --bare print mode, against the stub), so the
# transcripts, the session registry and `--resume` are the real ones. Any other network call is
# sent to a dead local proxy. No real profile, no sign-in, no token, no outside request.
#
# usage: bash run-tests.sh [<work-folder>]   (default: a new folder under $TMPDIR)
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
SWITCH="${CLAUDE_SWITCH_SCRIPT:-}"
if [ -z "$SWITCH" ]; then   # staging keeps the script in ../bin, the starter in its skill folder
  for c in "$HERE/../bin/claude-switch" "$HERE/../../template/shared-skills/account-switch/claude-switch"; do [ -f "$c" ] && SWITCH="$c" && break; done
fi
[ -n "$SWITCH" ] || { echo "claude-switch not found; set CLAUDE_SWITCH_SCRIPT"; exit 1; }
REAL_CLAUDE="$(command -v claude)" || { echo "claude not on PATH"; exit 1; }
T="${1:-$(mktemp -d "${TMPDIR:-/tmp}/claude-switch-test.XXXXXX")}"
rm -rf "$T"; mkdir -p "$T"
T="$(cd -P "$T" && pwd)"
mkdir -p "$T/home/.claude" "$T/second" "$T/narrow" "$T/third/projects/x" "$T/work" "$T/outside" "$T/tmp" "$T/state" "$T/fake/herdr"
touch "$T/third/projects/x/own.jsonl"
MAIN="$T/home/.claude"
PASS=0; FAIL=0; FAILED=""
ok() { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
bad() { FAIL=$((FAIL + 1)); FAILED="$FAILED\n  $1"; printf 'FAIL  %s\n' "$1"; [ -n "${2:-}" ] && printf '      %s\n' "$2"; }
check() { if eval "$2"; then ok "$1"; else bad "$1" "${3:-}"; fi; }

python3 -I "$HERE/stub-api.py" "$T/port" "$T/api.log" & STUB=$!
BG=""
cleanup() { kill $STUB $BG 2>/dev/null; }
trap cleanup EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do [ -s "$T/port" ] && break; sleep 0.3; done
PORT=$(cat "$T/port")

# a first profile with the folders the switch shares, a settings file carrying a hook, and a profiles file
mkdir -p "$MAIN/projects" "$MAIN/skills/demo" "$MAIN/plugins" "$MAIN/file-history"
python3 -I -c 'import json,sys; print(json.dumps({"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"/bin/true"}]}],"StopFailure":[{"matcher":"rate_limit","hooks":[{"type":"command","command":"bash \x27%s\x27 offer" % sys.argv[1]}]}]}}))' "$SWITCH" > "$MAIN/settings.json"
cat > "$T/state/profiles" <<EOF
# label | profile folder | folders this account may work in
main   | ~/.claude    | $T/work
second | $T/second    | $T/work ; $T/elsewhere
narrow | $T/narrow    | $T/outside
third  | $T/third     | *
inherit | $T/inherit  |
EOF

E=(env -i HOME="$T/home" PATH="$HERE/fakebin:/usr/bin:/bin:/usr/sbin:/sbin" TMPDIR="$T/tmp" TERM=dumb
   CLAUDE_SWITCH_HOME="$T/state" REAL_CLAUDE="$REAL_CLAUDE" STUB_PORT="$PORT" FAKE_DIR="$T/fake"
   FAKE_PROMPT_FILE="$T/fake/prompt")
cs() { (cd "$T/work" && "${E[@]}" bash "$SWITCH" "$@" < /dev/null); }
claude_main() { printf '%s' "$1" > "$T/fake/prompt"; (cd "$T/work" && "${E[@]}" "$HERE/fakebin/claude" "${@:2}" < /dev/null); }
last_sid() { tail -1 "$T/fake/claude-out.jsonl" | python3 -I -c 'import json,sys; print(json.load(sys.stdin).get("session_id",""))' 2>/dev/null; }
last_api_users() { grep '"call"' "$T/api.log" | tail -1 | python3 -I -c 'import json,sys; print(" ".join(json.load(sys.stdin)["user_texts"]))'; }
manifest() { (cd "$MAIN" && ls -la . && shasum settings.json); }
utc_start() { LC_ALL=C TZ=UTC ps -o lstart= -p "$1" | sed -e 's/^ *//' -e 's/ *$//'; }
fake_open() { # profile-dir id status -> a live process registered as holding the session
  sleep 300 & local pid=$!; disown $pid; BG="$BG $pid"
  mkdir -p "$1/sessions"
  printf '{"pid":%s,"sessionId":"%s","procStart":"%s","status":"%s","kind":"interactive"}\n' "$pid" "$2" "$(utc_start $pid)" "$3" > "$1/sessions/$pid.json"
  printf '%s' "$pid" > "$T/fake/herdr/session.pid"; printf '%s' "$1/sessions/$pid.json" > "$T/fake/herdr/session.reg"; printf '%s' "$2" > "$T/fake/herdr/session.id"
}
pane_json() { # agent id status
  printf '{"id":"t","result":{"type":"pane","pane":{"pane_id":"P1","agent":"%s","agent_status":"%s","cwd":"%s","agent_session":{"agent":"claude","kind":"id","source":"herdr:claude","value":"%s"}}}}\n' "$1" "$3" "$T/work" "$2" > "$T/fake/herdr/pane.json"
}

echo "== basics"
cs help > "$T/o" 2>&1; check "help prints usage" 'grep -q "claude-switch to" "$T/o"'
cs nonsense > /dev/null 2>&1; check "unknown command exits 2" '[ $? -eq 2 ]'
(cd "$T/work" && "${E[@]}" CLAUDE_SWITCH_HOME="$T/nostate" bash "$SWITCH" status > /dev/null 2>&1); check "no profiles file exits 3" '[ $? -eq 3 ]'
cs to nobody > /dev/null 2>&1; check "unknown profile exits 3" '[ $? -eq 3 ]'

echo "== setup"
cs status > /dev/null 2>&1   # lets Claude Code create its own first-start files before the snapshot
manifest > "$T/snap-before"
cs setup second > "$T/o" 2>&1; rc=$?
check "setup second succeeds" '[ $rc -eq 0 ]' "$(cat "$T/o")"
check "projects linked to the first profile" '[ -L "$T/second/projects" ] && [ "$(cd -P "$T/second/projects" && pwd)" = "$(cd -P "$MAIN/projects" && pwd)" ]'
check "skills, plugins, file-history linked" '[ -L "$T/second/skills" ] && [ -L "$T/second/plugins" ] && [ -L "$T/second/file-history" ]'
check "folders the first profile lacks are not linked" '[ ! -e "$T/second/plans" ]'
check "settings copied" 'cmp -s "$MAIN/settings.json" "$T/second/settings.json"'
check "setup prints the sign-in line for the person, runs no sign-in" 'grep -q "auth login --claudeai" "$T/o" && ! grep -q "auth login" "$T/fake/wrapper.log" 2>/dev/null'
cs setup second > /dev/null 2>&1; check "setup is repeatable" '[ $? -eq 0 ]'
cs setup narrow > /dev/null 2>&1
cs setup inherit > /dev/null 2>&1
cs setup third > "$T/o" 2>&1; rc=$?
check "setup refuses a profile that holds its own conversations" '[ $rc -eq 3 ] && [ -f "$T/third/projects/x/own.jsonl" ] && [ ! -L "$T/third/projects" ]' "$(cat "$T/o")"
cs setup main > /dev/null 2>&1; check "setup refuses the first profile" '[ $? -eq 3 ]'
cs status > "$T/o" 2>&1; check "status runs" '[ $? -eq 0 ] && grep -q "^second" "$T/o"'
manifest > "$T/snap-after"
check "setup and status wrote nothing into the first profile's top folder or its settings" 'cmp -s "$T/snap-before" "$T/snap-after"'

echo "== a conversation in the first profile"
claude_main "turn one ALPHA" > /dev/null 2>&1
ID=$(last_sid)
check "first turn created a conversation" '[ -n "$ID" ] && [ -f "$MAIN/projects/$(ls "$MAIN/projects" | head -1)/$ID.jsonl" ]'

echo "== refusals"
(cd "$T/work" && "${E[@]}" ANTHROPIC_API_KEY=x bash "$SWITCH" to second "$ID" > "$T/o" 2>&1); rc=$?
check "an API key in the shell is refused (4), name only" '[ $rc -eq 4 ] && grep -q ANTHROPIC_API_KEY "$T/o" && ! grep -q "=x" "$T/o"'
(cd "$T/work" && "${E[@]}" FAKE_SIGNED_OUT=1 bash "$SWITCH" to second "$ID" > "$T/o" 2>&1); rc=$?
check "a profile that is not signed in is refused (4)" '[ $rc -eq 4 ] && grep -q "auth login" "$T/o"'
cs to narrow "$ID" > "$T/o" 2>&1; rc=$?
check "an account not allowed in the folder is refused (6), naming its folders and the fix" '[ $rc -eq 6 ] && grep -q "Allowed folders: $T/outside" "$T/o" && grep -q "add the folder to the .narrow. line" "$T/o"' "$(cat "$T/o")"
cs to second 00000000-0000-0000-0000-000000000000 > /dev/null 2>&1; check "unknown conversation exits 5" '[ $? -eq 5 ]'
cs to second 'abc;rm' > /dev/null 2>&1; check "a malformed id exits 5" '[ $? -eq 5 ]'
cs to inherit "$ID" --dry-run > "$T/o" 2>&1; check "a profile with no folder list gets the first profile's folders" '[ $? -eq 0 ]' "$(cat "$T/o")"
printf '{"theme":"x"}\n' > "$T/second/settings.json"
cs to second "$ID" --dry-run > "$T/o" 2>&1; rc=$?
check "settings that differ are refused (8)" '[ $rc -eq 8 ] && grep -q "sync second" "$T/o"'
cs sync second > "$T/o" 2>&1
check "sync copies the settings and keeps the old copy" 'cmp -s "$MAIN/settings.json" "$T/second/settings.json" && ls "$T/second/claude-switch-backups"/*/settings.json > /dev/null 2>&1'

echo "== one writer"
printf 'SLOWTURN held in main' > "$T/fake/prompt"
(cd "$T/work" && "${E[@]}" "$HERE/fakebin/claude" --resume "$ID" < /dev/null) & W=$!
sleep 5
cs to second "$ID" --dry-run > "$T/o" 2>&1; rc=$?
check "a conversation open in the first profile is refused (7)" '[ $rc -eq 7 ] && grep -q "still open" "$T/o"' "$(cat "$T/o")"
wait $W
cs to second "$ID" --dry-run > "$T/o" 2>&1; check "after it closed the switch is allowed" '[ $? -eq 0 ]' "$(cat "$T/o")"
mkdir -p "$T/second/sessions"; printf '{"pid":999999,"sessionId":"%s","status":"busy"}\n' "$ID" > "$T/second/sessions/999999.json"
cs to second "$ID" --dry-run > /dev/null 2>&1; check "a registry entry of an ended process is ignored" '[ $? -eq 0 ]'
rm -f "$T/second/sessions/999999.json"
sleep 300 & P=$!; disown $P; BG="$BG $P"
printf '{"pid":%s,"sessionId":"%s","procStart":"Mon Jan  1 00:00:00 2001","status":"busy"}\n' "$P" "$ID" > "$T/second/sessions/$P.json"
cs to second "$ID" --dry-run > /dev/null 2>&1; check "a reused process id is not taken for a writer" '[ $? -eq 0 ]'
rm -f "$T/second/sessions/$P.json"
mkdir -p "$T/state/locks"; printf '%s' "$P" > "$T/state/locks/$ID.pid"
cs to second "$ID" --dry-run > /dev/null 2>&1; check "a running switch of the same conversation is refused (7)" '[ $? -eq 7 ]'
printf '999999' > "$T/state/locks/$ID.pid"
cs to second "$ID" --dry-run > /dev/null 2>&1; check "a lock left by an ended switch is taken over, and released after" '[ $? -eq 0 ] && [ ! -e "$T/state/locks/$ID.pid" ]'
: > "$T/state/locks/$ID.pid"
cs to second "$ID" --dry-run > /dev/null 2>&1; check "a lock being taken right now (no pid yet) is refused (7)" '[ $? -eq 7 ]'
rm -f "$T/state/locks/$ID.pid"
mkdir -p "$T/state/victim"; touch "$T/state/victim/keep"
cs to second ../victim > /dev/null 2>&1; rc=$?
check "an id with ../ is refused (5) before the lock, and deletes nothing" '[ $rc -eq 5 ] && [ -f "$T/state/victim/keep" ]'
cs pane P1 second --wait-idle > /dev/null 2>&1; check "an option with no value is refused (2), no endless loop" '[ $? -eq 2 ]'
mkdir -p "$T/state2"; printf 'main | ~/.claude | %s/elsewhere\nany | %s/second | *\nslash | %s/second | %s/work/\n' "$T" "$T" "$T" "$T" > "$T/state2/profiles"
(cd "$T/work" && touch a-file && "${E[@]}" CLAUDE_SWITCH_HOME="$T/state2" bash "$SWITCH" to any "$ID" --dry-run < /dev/null > "$T/o" 2>&1); rc=$?
check "'*' allows any folder, also from a folder with files in it" '[ $rc -eq 0 ]' "$(cat "$T/o")"
(cd "$T/work" && "${E[@]}" CLAUDE_SWITCH_HOME="$T/state2" bash "$SWITCH" to slash "$ID" --dry-run < /dev/null > "$T/o" 2>&1); rc=$?
check "a folder written with a trailing slash still matches" '[ $rc -eq 0 ]' "$(cat "$T/o")"

echo "== shared work check (first step)"
cs to second "$ID" --dry-run > "$T/o" 2>&1
check "without a work check the switch says it did not run" 'grep -q "work check: not set up" "$T/o"'
cat > "$T/state/work-check" <<'WC'
#!/bin/bash
printf '%s\n' "$*" >> "$FAKE_DIR/work-check.calls"
mode=$(cat "$FAKE_DIR/wc-mode" 2>/dev/null || echo clear)
echo "ticket: DEMO-1 state: in-progress (last fact 10:02 by codex)"
case "$mode" in
  clear) echo "switch-check: ticket=DEMO-1 holder=none result=clear"; exit 0 ;;
  none) echo "switch-check: ticket=none result=unknown"; exit 5 ;;
  held) echo "switch-check: ticket=DEMO-1 holder=codex/abcd1234 result=held"; exit 7 ;;
  *) echo "ledger not readable" >&2; exit 1 ;;
esac
WC
chmod +x "$T/state/work-check"
printf held > "$T/fake/wc-mode"
(cd "$T/work" && "${E[@]}" FAKE_SIGNED_OUT=1 bash "$SWITCH" to second "$ID" --dry-run < /dev/null > "$T/o" 2>&1); rc=$?
check "the work check runs first: 'held' stops the switch before the sign-in check (7, not 4)" '[ $rc -eq 7 ] && grep -q "result=held" "$T/o"' "rc=$rc $(cat "$T/o")"
check "the work check gets the folder, the conversation, the client, the reason and the account label" 'tail -1 "$T/fake/work-check.calls" | grep -q -- "--cwd $T/work --session $ID --client claude --reason account-switch --to second"'
printf broken > "$T/fake/wc-mode"
cs to second "$ID" --dry-run > "$T/o" 2>&1; check "a failing work check stops the switch (3)" '[ $? -eq 3 ] && grep -q "work check failed" "$T/o"'
printf none > "$T/fake/wc-mode"
cs to second "$ID" --dry-run > "$T/o" 2>&1; check "no ticket for this folder (5) lets the switch go on" '[ $? -eq 0 ]'
printf clear > "$T/fake/wc-mode"
cs to second "$ID" --dry-run > "$T/o" 2>&1; check "a clear work check prints its picture and lets the switch go on" '[ $? -eq 0 ] && grep -q "result=clear" "$T/o" && grep -q "DEMO-1" "$T/o"'
cs status > "$T/o" 2>&1; check "status names the work check" 'grep -q "work check: $T/state/work-check" "$T/o"'

echo "== continue in this terminal"
printf 'turn two BETA' > "$T/fake/prompt"
mkdir -p "$T/state/asks"; printf 'from: main\nto: second\n' > "$T/state/asks/$ID.txt"
cs to second "$ID" > "$T/o" 2>&1; rc=$?
check "a switch clears the conversation's ask" '[ ! -f "$T/state/asks/$ID.txt" ]'
check "switch to the second profile resumes the same conversation" '[ $rc -eq 0 ] && [ "$(last_sid)" = "$ID" ]' "$(cat "$T/o"; tail -3 "$T/fake/claude-err.txt" 2>/dev/null)"
check "it ran under the second profile" 'tail -1 "$T/fake/wrapper.log" | grep -q "config=$T/second "'
check "the second account received the earlier turns" 'last_api_users | grep -q "ALPHA" && last_api_users | grep -q "BETA"'
printf 'turn three GAMMA' > "$T/fake/prompt"
cs to main "$ID" > "$T/o" 2>&1; rc=$?
check "switch back to the first profile resumes the same conversation" '[ $rc -eq 0 ] && [ "$(last_sid)" = "$ID" ]' "$(cat "$T/o")"
check "the first profile runs without CLAUDE_CONFIG_DIR, as it was signed in" 'tail -1 "$T/fake/wrapper.log" | grep -q "config=unset "'
check "one transcript, holding all three turns" '[ "$(ls "$MAIN"/projects/*/"$ID".jsonl | wc -l | tr -d " ")" = 1 ] && grep -q ALPHA "$MAIN"/projects/*/"$ID".jsonl && grep -q BETA "$MAIN"/projects/*/"$ID".jsonl && grep -q GAMMA "$MAIN"/projects/*/"$ID".jsonl'
check "no transcript inside the second profile's own folder" '[ -z "$(find "$T/second" -name "*.jsonl" -not -path "*/projects/*" 2>/dev/null)" ] && [ -L "$T/second/projects" ]'

echo "== herdr pane"
: > "$T/fake/herdr/calls.log"; : > "$T/fake/herdr/screen.txt"
fake_open "$MAIN" "$ID" busy; pane_json claude "$ID" working
cs pane P1 second > "$T/o" 2>&1; rc=$?
check "a busy pane is refused (9) and gets no /exit" '[ $rc -eq 9 ] && ! grep -q send-text "$T/fake/herdr/calls.log"' "$(cat "$T/o")"
sed -i '' 's/"status":"busy"/"status":"idle"/' "$(cat "$T/fake/herdr/session.reg")"; pane_json claude "$ID" idle
printf 'Do you want to proceed?\n  Enter to select\n' > "$T/fake/herdr/screen.txt"
cs pane P1 second > /dev/null 2>&1; check "an open question in the pane is refused (9)" '[ $? -eq 9 ] && ! grep -q send-text "$T/fake/herdr/calls.log"'
printf '❯ half typed message\n' > "$T/fake/herdr/screen.txt"
cs pane P1 second > /dev/null 2>&1; check "unsent text in the prompt is refused (9)" '[ $? -eq 9 ]'
: > "$T/fake/herdr/screen.txt"
cs pane P1 second --expect 11111111-1111-1111-1111-111111111111 > /dev/null 2>&1; check "a pane running another conversation is refused (9)" '[ $? -eq 9 ]'
pane_json codex "$ID" idle
cs pane P1 second > /dev/null 2>&1; check "a pane that does not run Claude is refused (9)" '[ $? -eq 9 ]'
(cd "$T/work" && "${E[@]}" CLAUDE_SWITCH_NOTIFY_PANE=P1 bash "$SWITCH" pane P1 second < /dev/null > /dev/null 2>&1)
check "a refusal in a background switch shows in herdr" 'grep -q "^notification show Account switch stopped" "$T/fake/herdr/calls.log"'
: > "$T/fake/herdr/calls.log"
pane_json claude "$ID" idle
cs pane P1 second --dry-run > "$T/o" 2>&1
check "dry run names /exit and the relaunch line" 'grep -q "export CLAUDE_CONFIG_DIR=.$T/second." "$T/o" && grep -q -- "--resume $ID" "$T/o"' "$(cat "$T/o")"
cs pane P1 second > "$T/o" 2>&1; rc=$?
check "a pane switch with no yes and no terminal is refused (2), no /exit sent" '[ $rc -eq 2 ] && grep -q "needs your yes" "$T/o" && ! grep -q send-text "$T/fake/herdr/calls.log"'
cs pane P1 main > "$T/o" 2>&1; rc=$?
check "a pane switch to the account it already runs under is refused (2)" '[ $rc -eq 2 ] && grep -q "already runs under" "$T/o" && ! grep -q send-text "$T/fake/herdr/calls.log"' "$(cat "$T/o")"
printf 'SLOWTURN pane DELTA' > "$T/fake/prompt"
printf 'from: main\nto: second\n' > "$T/state/asks/$ID.txt"
cs pane P1 second --yes > "$T/o" 2>&1; rc=$?
check "a pane switch clears the conversation's ask" '[ ! -f "$T/state/asks/$ID.txt" ]'
check "pane switch: /exit sent, relaunched, seen open under the second profile" '[ $rc -eq 0 ] && grep -q "^pane send-text P1 /exit" "$T/fake/herdr/calls.log" && grep -q "^pane run P1 " "$T/fake/herdr/calls.log" && grep -q "Switched" "$T/o"' "$(cat "$T/o")"
for i in $(seq 1 30); do grep -q DELTA "$MAIN"/projects/*/"$ID".jsonl 2>/dev/null && ! pgrep -f -- "--resume $ID" > /dev/null && break; sleep 1; done
check "the pane's turn went into the same transcript" 'grep -q DELTA "$MAIN"/projects/*/"$ID".jsonl && [ "$(ls "$MAIN"/projects/*/"$ID".jsonl | wc -l | tr -d " ")" = 1 ]'

echo "== from inside a session"
(cd "$T/work" && "${E[@]}" CLAUDE_CODE_SESSION_ID="$ID" bash "$SWITCH" here second < /dev/null > "$T/o" 2>&1); rc=$?
check "outside herdr, 'here' gives the two-step line" '[ $rc -eq 0 ] && grep -q "claude-switch to second $ID" "$T/o"'
(cd "$T/work" && "${E[@]}" CLAUDE_CODE_SESSION_ID="$ID" bash "$SWITCH" here main < /dev/null > "$T/o" 2>&1); rc=$?
check "'here' to the account this session already runs under is refused (2)" '[ $rc -eq 2 ] && grep -q "already runs under" "$T/o"'
: > "$T/fake/herdr/calls.log"; : > "$T/fake/herdr/screen.txt"
fake_open "$MAIN" "$ID" idle; pane_json claude "$ID" idle
(cd "$T/work" && "${E[@]}" CLAUDE_CODE_SESSION_ID="$ID" HERDR_PANE_ID=P1 bash "$SWITCH" here second --dry-run < /dev/null > "$T/o" 2>&1); rc=$?
check "'here --dry-run' says what it would do and sends nothing" '[ $rc -eq 0 ] && grep -q "would close this session" "$T/o" && ! grep -q "send-text\|pane run" "$T/fake/herdr/calls.log"' "$(cat "$T/o")"
printf 'SLOWTURN here EPSILON' > "$T/fake/prompt"
start=$(date +%s)
(cd "$T/work" && "${E[@]}" CLAUDE_CODE_SESSION_ID="$ID" HERDR_PANE_ID=P1 bash "$SWITCH" here second < /dev/null > "$T/o" 2>&1); rc=$?
took=$(( $(date +%s) - start ))
check "'here' returns at once and hands the switch to a background run" '[ $rc -eq 0 ] && [ $took -le 15 ] && grep -q "Log:" "$T/o"' "$(cat "$T/o") took=${took}s"
LOGF=$(ls -t "$T/state/logs"/*.log 2>/dev/null | head -1)
for i in $(seq 1 60); do grep -q "Switched" "$LOGF" 2>/dev/null && break; sleep 1; done
check "the background run switched the pane" 'grep -q "Switched" "$LOGF"' "$(cat "$LOGF" 2>/dev/null)"
for i in $(seq 1 30); do grep -q EPSILON "$MAIN"/projects/*/"$ID".jsonl 2>/dev/null && ! pgrep -f -- "--resume $ID" > /dev/null && break; sleep 1; done
check "still one transcript for the conversation" '[ "$(ls "$MAIN"/projects/*/"$ID".jsonl | wc -l | tr -d " ")" = 1 ] && grep -q EPSILON "$MAIN"/projects/*/"$ID".jsonl'

echo "== no branch in the transcript"
python3 -I - "$(ls "$MAIN"/projects/*/"$ID".jsonl)" > "$T/o" <<'PY'
import json, sys
kids = {}
for line in open(sys.argv[1], encoding="utf-8"):
    try:
        d = json.loads(line)
    except Exception:
        continue
    if d.get("uuid"):
        kids.setdefault(d.get("parentUuid"), []).append(d["uuid"])
print(sum(1 for p, k in kids.items() if p and len(k) > 1))
PY
check "every switch continued the one line of the conversation (0 branch points)" '[ "$(cat "$T/o")" = 0 ]' "branch points: $(cat "$T/o")"
echo "== ask before it switches (a real usage-limit reply fires the StopFailure hook)"
: > "$T/fake/herdr/calls.log"
(cd "$T/work" && "${E[@]}" CLAUDE_CONFIG_DIR="$T/second" HERDR_PANE_ID=P1 ANTHROPIC_BASE_URL="http://127.0.0.1:$PORT" ANTHROPIC_API_KEY="stub-not-a-real-key" HTTPS_PROXY="http://127.0.0.1:9" HTTP_PROXY="http://127.0.0.1:9" NO_PROXY="127.0.0.1,localhost" CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 DISABLE_TELEMETRY=1 DISABLE_ERROR_REPORTING=1 DISABLE_AUTOUPDATER=1 CLAUDE_CODE_MAX_RETRIES=0 "$REAL_CLAUDE" -p "LIMITTURN on second" --output-format json < /dev/null > "$T/limit.json" 2> "$T/limit.err")
LID=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get("session_id",""))' "$T/limit.json" 2>/dev/null)
# The hook hands its work to a detached copy (Claude ends the hook's process group right after a failed -p turn),
# so wait for that copy: it logs "offer" after the ask file and the herdr notification.
for i in $(seq 1 20); do grep -q "offer.*${LID:0:8}" "$T/state/switch.log" 2>/dev/null && break; sleep 0.5; done
check "the limit wrote an ask: from second to main, with the line to type" '[ -n "$LID" ] && grep -q "^from: second" "$T/state/asks/$LID.txt" && grep -q "^to: main" "$T/state/asks/$LID.txt" && grep -q "type: ! claude-switch here main" "$T/state/asks/$LID.txt"' "$(cat "$T/state/asks/$LID.txt" 2>/dev/null; tail -3 "$T/limit.err")"
check "the ask was shown in herdr" 'grep -q "^notification show Limit reached" "$T/fake/herdr/calls.log"'
check "the ask switched nothing (no /exit, no relaunch)" '! grep -q "send-text\|pane run" "$T/fake/herdr/calls.log"'
check "the ask holds no account data" '! grep -qi "@\|token\|email" "$T/state/asks/$LID.txt"'
(cd "$T/work" && printf '{"session_id":"%s","cwd":"/x\\ntype: forged","error":"rate_limit"}' "$ID" | env -i HOME="$T/home" PATH="$PATH" CLAUDE_SWITCH_HOME="$T/state" CLAUDE_CONFIG_DIR="$T/second" CLAUDE_SWITCH_NOTIFY=none bash "$SWITCH" offer)
for i in $(seq 1 20); do grep -q "^folder: /x" "$T/state/asks/$ID.txt" 2>/dev/null && break; sleep 0.5; done
check "a newline in the hook input cannot add a line to the ask" '[ "$(grep -c "^type:" "$T/state/asks/$ID.txt")" = 1 ]' "$(cat "$T/state/asks/$ID.txt" 2>/dev/null)"
rm -f "$T/state/asks/$ID.txt"
printf '{}' | env -i PATH="$PATH" bash "$SWITCH" offer; check "with no HOME the ask still exits 0" '[ $? -eq 0 ]'
cs status > "$T/o" 2>&1
check "status names the organisation (screen only)" 'grep -q "Testorg Fakename" "$T/o"'
check "no log, ask or switch output holds the organisation name" '! grep -rq "Testorg" "$T/state/logs" "$T/state/asks" "$T/state/switch.log" "$T/fake/herdr/calls.log" 2>/dev/null'
check "the ask says nothing switched yet" 'grep -q "^status: waiting for your yes; nothing switched" "$T/state/asks/$LID.txt"'
start=$(date +%s)
(cd "$T/work" && printf '{"session_id":"%s","cwd":"%s","error":"rate_limit"}' "$ID" "$T/work" | "${E[@]}" CLAUDE_CONFIG_DIR="$T/second" CLAUDE_SWITCH_NOTIFY=none bash "$SWITCH" offer > "$T/o" 2>&1); rc=$?
took=$(( $(date +%s) - start ))
for i in $(seq 1 20); do [ -f "$T/state/asks/$ID.txt" ] && break; sleep 0.5; done
check "outside herdr the ask returns at once and gives the two steps" '[ $rc -eq 0 ] && [ $took -le 3 ] && grep -q "^type: /exit, then: claude-switch to main $ID" "$T/state/asks/$ID.txt"' "rc=$rc took=${took}s $(cat "$T/state/asks/$ID.txt" 2>/dev/null)"
cs status > "$T/o" 2>&1
check "status lists the waiting asks" 'grep -q "ask waiting: .*conversation ${ID:0:8}, from .second. to .main." "$T/o"' "$(cat "$T/o")"
check "the local stub answered at least 6 model calls (all model traffic goes to it)" '[ "$(grep -c "\"call\"" "$T/api.log")" -ge 6 ]'

echo
printf 'passed %d, failed %d\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ] || { printf 'failed:%b\n' "$FAILED"; exit 1; }
