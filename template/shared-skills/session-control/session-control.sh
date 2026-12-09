#!/bin/bash
# session-control.sh: measure the machine, class its load, and run one heavy job under a slot lock.
# It reads system counters and writes only its own lock folders. It changes no setting, installs
# nothing, and never signals a process it did not start itself.
#
#   session-control.sh measure                         numbers, then CLASS=green|amber|red (exit 0|10|20)
#   session-control.sh slots                           the slot locks and how long each is still valid
#   session-control.sh run <kind> <seconds> -- <cmd>   run <cmd> in a slot, ended after <seconds>
#
# The time limit ends the job and every process in its process group. A process that starts its own
# session leaves the group and is not reached.
# Exit codes of run: the command's own code; 124 ended by the time limit (the message also covers 137, a
# job that ignored the first stop signal and was ended 10 seconds later); 75 not started (red, or no
# free slot: wait and try again later); 76 stopped by the opt-in size guard; 2 wrong use;
# 73 the lock folder cannot be written (report it, do not run the job another way).
#
# Thresholds are shares of RAM and of the core count, so they scale with the machine. Why these
# values (seen on a 32 GB Apple-silicon Mac): the machine froze with the compressor near 35 % of
# RAM and a load near 3.6 times the core count, and it was calm with the compressor near 2 %,
# swap near 1.5 GB and a load below half the core count. Amber starts well before the calm
# values end; red starts at about half of the freeze values. They decide what may START. They
# cannot catch a job that grows by gigabytes in a minute: the time limit and the guard do that.

set -u
LC_ALL=C; export LC_ALL

AMBER_LEVEL=50        # kern.memorystatus_level below this (percent of memory still available)
RED_LEVEL=25
AMBER_COMP_PCT=10     # compressor size as a percent of RAM
RED_COMP_PCT=20
AMBER_SWAP_PCT=6      # swap in use as a percent of RAM
RED_SWAP_PCT=19
AMBER_LOAD_X10=10     # 1-minute load divided by cores, times 10
RED_LOAD_X10=20
RED_PROC_PCT=25       # one process holding this percent of RAM: a likely runaway, red only with another sign of load
AMBER_BATTERY=30      # on battery below this percent
SLOTS_GREEN=2
SLOTS_AMBER=1
GUARD_EVERY=5         # seconds between size checks while a job runs
LOCK_MARGIN=90        # seconds a lock stays valid after its job's time limit

LOCK_DIR="${SESSION_CONTROL_DIR:-/private/tmp/session-control-$(id -u)}"

num() { awk -v v="${1:-0}" 'BEGIN{printf "%d", v+0}'; }

measure() {
  local ram_mb ncpu pressure level swap_mb comp_mb free_mb load1 load_x10 power batt therm big_mb big_line top_out
  ram_mb=$(( $(sysctl -n hw.memsize) / 1048576 ))
  ncpu=$(sysctl -n hw.ncpu)
  pressure=$(num "$(sysctl -n kern.memorystatus_vm_pressure_level 2>/dev/null)")
  level=$(num "$(sysctl -n kern.memorystatus_level 2>/dev/null || echo 100)")
  swap_mb=$(sysctl -n vm.swapusage | awk '{for(i=1;i<=NF;i++) if($i=="used"){v=$(i+2); u=substr(v,length(v)); v+=0; if(u=="G")v*=1024; if(u=="K")v/=1024; printf "%d", v}}')
  comp_mb=$(vm_stat | awk '/page size of/{ps=$8} /occupied by compressor/{gsub("\\.","",$5); printf "%d", $5*ps/1048576}')
  free_mb=$(vm_stat | awk '/page size of/{ps=$8} /^Pages free/{gsub("\\.","",$3); printf "%d", $3*ps/1048576}')
  load1=$(sysctl -n vm.loadavg | awk '{print $2}')
  load_x10=$(awk -v l="$load1" -v n="$ncpu" 'BEGIN{printf "%d", l*10/n}')
  power=$(pmset -g batt 2>/dev/null | awk -F"'" 'NR==1{print $2}')
  batt=$(pmset -g batt 2>/dev/null | awk 'match($0,/[0-9]+%/){print substr($0,RSTART,RLENGTH-1); exit}')
  therm=$(pmset -g therm 2>/dev/null | awk -F= '/CPU_Speed_Limit/{gsub(" ","",$2); print $2}')
  # top counts compressed memory, ps does not. top is not allowed in every sandbox: then say so.
  top_out=$(top -l 1 -o mem -n 5 -stats pid,mem,command 2>/dev/null | awk 'f&&NF{print} /^PID/{f=1}')
  big_mb=0; big_line="processes: not readable here (sandbox); system numbers above still hold"
  if [ -n "$top_out" ]; then
    big_mb=$(printf '%s\n' "$top_out" | awk 'NR==1{v=$2; gsub("[+-]","",v); u=substr(v,length(v)); v+=0; if(u=="G")v*=1024; if(u=="K")v/=1024; if(u=="B")v/=1048576; printf "%d", v}')
    big_line=$(printf '%s\n' "$top_out" | awk '{printf "%s%s %s (pid %s)", (NR>1?", ":""), $3, $2, $1}')
  fi

  local class=green why=""
  amber() { [ "$class" = green ] && class=amber; why="$why $1;"; }
  red()   { class=red; why="$why $1;"; }
  # Each sign gives one reason: red when it passes the red level, else amber when it passes the amber level.
  if [ "$level" -lt "$RED_LEVEL" ]; then red "available memory ${level}%"; elif [ "$level" -lt "$AMBER_LEVEL" ]; then amber "available memory ${level}%"; fi
  if [ $(( comp_mb * 100 / ram_mb )) -ge "$RED_COMP_PCT" ]; then red "compressor ${comp_mb} MB"; elif [ $(( comp_mb * 100 / ram_mb )) -ge "$AMBER_COMP_PCT" ]; then amber "compressor ${comp_mb} MB"; fi
  if [ $(( swap_mb * 100 / ram_mb )) -ge "$RED_SWAP_PCT" ]; then red "swap ${swap_mb} MB"; elif [ $(( swap_mb * 100 / ram_mb )) -ge "$AMBER_SWAP_PCT" ]; then amber "swap ${swap_mb} MB"; fi
  if [ "$load_x10" -ge "$RED_LOAD_X10" ]; then red "load ${load1} on ${ncpu} cores"; elif [ "$load_x10" -ge "$AMBER_LOAD_X10" ]; then amber "load ${load1} on ${ncpu} cores"; fi
  [ "$power" = "Battery Power" ] && [ "$(num "$batt")" -lt "$AMBER_BATTERY" ] && amber "battery ${batt}%"
  [ -n "$therm" ] && [ "$(num "$therm")" -lt 100 ] && amber "thermal limit ${therm}%"
  [ "$pressure" -ge 2 ] && red "memory pressure level ${pressure}"
  # One large process alone does not make the machine red (a virtual machine or emulator can hold that much
  # on purpose): it counts only together with another sign of load.
  [ $(( big_mb * 100 / ram_mb )) -ge "$RED_PROC_PCT" ] && [ "$class" != green ] && red "one process holds ${big_mb} MB"

  echo "ram=${ram_mb}MB cores=${ncpu} available=${level}% pressure_level=${pressure} free=${free_mb}MB compressor=${comp_mb}MB swap=${swap_mb}MB"
  echo "load1=${load1} power=${power:-unknown} battery=${batt:-?}% thermal_limit=${therm:-none}"
  echo "largest: ${big_line}"
  echo "CLASS=${class}${why:+ because${why%;}}"
  case "$class" in green) return 0;; amber) return 10;; *) return 20;; esac
}

# A lock is one folder: slot-N/, with a file "lock" holding: expiry epoch, kind, wrapper pid, start time.
# It is valid until its expiry, which is the job's time limit plus a margin. No process check is
# needed, so a dead run frees its slot by itself and a sandbox that cannot see other processes still works.
slot_expiry() { awk 'NR==1{print $1+0}' "$1/lock" 2>/dev/null || echo 0; }

slots() {
  local now d exp n=0 rest
  now=$(date +%s)
  echo "lock folder: $LOCK_DIR"
  [ -d "$LOCK_DIR" ] || { echo "no slot is held (the folder does not exist yet)"; return 0; }
  for d in "$LOCK_DIR"/slot-*; do
    [ -d "$d" ] || continue
    n=$(( n + 1 ))
    exp=$(slot_expiry "$d")
    if [ "$(num "$exp")" -gt "$now" ]; then
      rest=$(awk 'NR==1{$1=""; sub(/^ /,""); print}' "$d/lock" 2>/dev/null)
      echo "$(basename "$d") held, valid at most $(( exp - now ))s more: $rest"
    else echo "$(basename "$d") expired (its run is over or dead): the next run takes it"; fi
  done
  [ "$n" -eq 0 ] && echo "no slot is held"
  return 0
}

take_slot() {  # $1 slot number, $2 lock text. Prints the folder on success.
  local d="$LOCK_DIR/slot-$1" now exp
  now=$(date +%s)
  if [ -d "$d" ]; then
    # A folder without its lock file that is younger than 5 seconds is being made by another run: not free yet.
    [ -f "$d/lock" ] || [ $(( now - $(stat -f %m "$d" 2>/dev/null || echo 0) )) -ge 5 ] || return 1
    exp=$(slot_expiry "$d")
    [ "$(num "$exp")" -gt "$now" ] && return 1
    # Expired: move it aside. Only one caller wins the rename, so two sessions cannot both take it.
    mv "$d" "$LOCK_DIR/.expired-$1-$$-$now" 2>/dev/null || return 1
    rm -rf "$LOCK_DIR/.expired-$1-$$-$now"
  fi
  mkdir "$d" 2>/dev/null || return 1
  printf '%s\n' "$2" > "$d/lock"
  echo "$d"
}

tree_mb() {  # footprint of one process group, compressed memory included; empty when top is not allowed
  top -l 1 -stats pid,pgrp,mem 2>/dev/null | awk -v g="$1" 'f&&$2==g{v=$3; gsub("[+-]","",v); u=substr(v,length(v)); v+=0; if(u=="G")v*=1024; if(u=="K")v/=1024; if(u=="B")v/=1048576; s+=v; seen=1} /^PID/{f=1} END{if(seen) printf "%d", s}'
}

run() {
  local kind="${1:-}" secs="${2:-}" sep="${3:-}"
  case "$secs" in ''|*[!0-9]*) secs="";; esac
  [ -n "$secs" ] && [ "$secs" -eq 0 ] && secs=""   # a limit of 0 would mean no limit for timeout: refuse it
  case "$kind" in test|mutation|typecheck|lint|build) ;; *) kind="";; esac   # a typo must not start a job with the wrong slot weight
  if [ -z "$kind" ] || [ -z "$secs" ] || [ "$sep" != "--" ] || [ $# -lt 4 ]; then
    echo "usage: session-control.sh run <kind> <seconds> -- <command...>   (kind: test, mutation, typecheck, lint or build; seconds: a whole number above 0)" >&2; return 2
  fi
  shift 3
  local tbin
  tbin=$(command -v timeout || command -v gtimeout) || { echo "REFUSED: no timeout or gtimeout command on PATH. Tell the person: GNU coreutils provides gtimeout. Do not run the job without a time limit." >&2; return 73; }
  case "${SESSION_CONTROL_MAX_GB:-}" in ''|*[!0-9]*) [ -n "${SESSION_CONTROL_MAX_GB:-}" ] && echo "WARNING: SESSION_CONTROL_MAX_GB is not a whole number: the size guard is off." >&2;; esac

  local out class allowed weight=1
  out=$(measure); case $? in 0) class=green; allowed=$SLOTS_GREEN;; 10) class=amber; allowed=$SLOTS_AMBER;; *) class=red; allowed=0;; esac
  [ "$kind" = build ] && weight=2
  if [ "$allowed" -lt "$weight" ]; then
    printf '%s\n' "$out" >&2
    echo "NOT STARTED: load is ${class}; a ${kind} job needs ${weight} slot(s) and ${allowed} are allowed now. Wait, measure again later, tell the person." >&2
    return 75
  fi

  mkdir -p "$LOCK_DIR" 2>/dev/null
  [ -w "$LOCK_DIR" ] || { echo "REFUSED: cannot write $LOCK_DIR. Report it; do not run the job without a slot." >&2; return 73; }
  local now text held="" got n d
  now=$(date +%s)
  text="$(( now + secs + LOCK_MARGIN )) kind=${kind} wrapper_pid=$$ started=$(date '+%Y-%m-%d %H:%M:%S') limit=${secs}s"
  got=0
  for n in $(seq 1 "$allowed"); do
    d=$(take_slot "$n" "$text") && { held="$held $d"; got=$(( got + 1 )); }
    [ "$got" -ge "$weight" ] && break
  done
  release() { local h; for h in $held; do rm -rf "$h"; done; held=""; }
  if [ "$got" -lt "$weight" ]; then
    release; slots >&2
    echo "NOT STARTED: no free slot (load ${class}, ${allowed} allowed). Wait for a slot; do not start the job another way." >&2
    return 75
  fi

  set -m   # the job gets its own process group, so the guard can measure and end the whole tree
  local t0
  t0=$(date +%s)
  "$tbin" -k 10 "$secs" "$@" < /dev/null &
  local job=$! code guard_hit=0 mb limit_mb=0 warned=0 tick=0
  [ -n "${SESSION_CONTROL_MAX_GB:-}" ] && limit_mb=$(( $(num "$SESSION_CONTROL_MAX_GB") * 1024 ))
  trap 'kill -TERM -- -'"$job"' 2>/dev/null; release; exit 143' TERM INT HUP
  while kill -0 "$job" 2>/dev/null; do
    sleep 1   # a short job ends within a second; the size is checked every GUARD_EVERY seconds
    tick=$(( tick + 1 )); [ "$tick" -ge "$GUARD_EVERY" ] || continue; tick=0
    mb=$(tree_mb "$job"); [ -n "$mb" ] || continue
    if [ "$limit_mb" -gt 0 ] && [ "$mb" -gt "$limit_mb" ]; then
      echo "GUARD: this run holds ${mb} MB, above its limit of ${limit_mb} MB. Ending this run only." >&2
      guard_hit=1; kill -TERM -- -"$job" 2>/dev/null; sleep 3; kill -KILL -- -"$job" 2>/dev/null; break
    fi
    if [ "$warned" -eq 0 ] && [ "$mb" -gt $(( $(sysctl -n hw.memsize) / 1048576 / 5 )) ]; then
      echo "WARNING: this run holds ${mb} MB (more than a fifth of RAM). Tell the person now." >&2; warned=1
    fi
  done
  wait "$job"; code=$?
  trap - TERM INT HUP
  release
  [ "$guard_hit" -eq 1 ] && return 76
  # 137 after the time has passed: the job ignored the first stop signal and was ended 10 seconds later.
  { [ "$code" -eq 124 ] || { [ "$code" -eq 137 ] && [ $(( $(date +%s) - t0 )) -ge "$secs" ]; }; } && echo "TIME LIMIT: the run was ended after ${secs}s, with every process in its process group. A process that started its own session is not reached: check with pgrep." >&2
  return "$code"
}

case "${1:-}" in
  measure) measure ;;
  slots)   slots ;;
  run)     shift; run "$@" ;;
  *) echo "usage: session-control.sh measure | slots | run <kind> <seconds> -- <command...>" >&2; exit 2 ;;
esac
