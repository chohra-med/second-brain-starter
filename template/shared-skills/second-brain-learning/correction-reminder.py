#!/usr/bin/env python3
"""Correction reminder: a prompt hook that adds one line when the person's message reads as a correction.

Wire it as a UserPromptSubmit hook in Claude Code (see 03-Resources/Procedures/learning-and-scaling.md).
It reads the hook JSON on stdin and prints at most one line, which the session receives as context.
It only reminds: it writes no file and changes no rule. On any error it prints nothing and exits 0,
so it can never block a prompt.

Accuracy first: a missed correction is still collected at the closeout, and a false alarm costs the
person a reject. So one strong phrase is enough, and weak signals count only when two different ones
meet. Quoted text, code blocks, long pastes and slash commands are not read.

LEARNING_PENDING_DIR sets the folder named in the line (default: 00-Meta/Learning/pending/).
Python standard library only. Run it with: python3 -I correction-reminder.py
"""
import json
import os
import re
import sys

DEFAULT_PENDING = "00-Meta/Learning/pending/"
LESSON_START = "This reads as a correction."


def lesson_line():
    folder = os.environ.get("LEARNING_PENDING_DIR", "").strip() or DEFAULT_PENDING
    if len(folder) > 300 or any(c in folder for c in "\r\n\t"):
        folder = DEFAULT_PENDING
    return (LESSON_START + " Before you go on, write one pending lesson file in \"" + folder + "\" "
            "(shape in the README one folder up): the person's words verbatim, what you did, "
            "the likely owner file. Change no rule now. Then continue the task.")


MAX_SCAN = 2000
_U = r"(?:you|u|ya)"
STRONG = [re.compile(p, re.I) for p in (
    r"\b" + _U + r"\s+(?:still\s+)?ke+p\s+(?:on\s+)?(?:not\b|\w+ing\b)",
    r"\bi\s*(?:'?ve\s+|have\s+)?(?:already\s+)?told\s+(?:you|u)\b",
    r"\bi\s*(?:have\s+|'?ve\s+)?already\s+(?:said|told|asked|mentioned|explained|gave|wrote|shared)\b",
    r"\b(?:like|as)\s+i\s+(?:already\s+)?said\b",
    r"\bhow\s+many\s+(?:more\s+)?times\s+(?:(?:do|did|must|should|have|will)\s+)?(?:i|we)\s+(?:(?:have|need|got|must|should)\s+(?:to\s+)?)?(?:tell|told|say|said|ask|asked|repeat|repeated|explain|explained|remind|reminded|correct|corrected)\b",
    r"\bnot\s+what\s+i\s+(?:asked|wanted|meant|said|need(?:ed)?)\b",
    r"\bi\s+(?:never|didn'?t|did\s+not)\s+ask(?:ed)?\s+(?:you\s+|u\s+)?(?:for|to)\b",
    r"\b(?:that|this)\s*(?:'s|\s+is|\s+was)\s+(?:still\s+|all\s+|completely\s+|totally\s+)?(?:wrong|incorrect|not\s+(?:right|correct))\b",
    r"\b" + _U + r"\s*(?:'re|\s+are|\s+were|re)\s+wrong\b",
    r"\b(?:got|get|getting)\s+(?:it|this|that)\s+wrong\b",
    r"\bwhy\s+(?:did|didn'?t|did\s+not|would|are)\s+" + _U + r"\b"
    r"(?!\s+(?:choose|chose|pick|picked|decide|recommend|suggest|prefer|go\s+with|think)\b)",
    r"\bwhy\s+" + _U + r"\s+(?:keep|not|didn'?t|did\s+not|don'?t|never|still)\b",
    r"\b" + _U + r"\s*(?:forgot|forget|have\s+forgotten|'?ve\s+forgotten|missed|skipped|ignored"
    r"|didn'?t|did\s+not|never(?!\s+(?:know|mind)\b))\b",
    r"\b" + _U + r"\s*(?:'re|\s+are|re)\s+(?:still\s+)?not\s+\w+ing\b",
    r"\bstill\s+(?:(?:not|isn'?t|is\s+not|doesn'?t|does\s+not|don'?t)\s+(?:work(?:ing|s)?|fixed|right|correct)"
    r"|wrong|broken|the\s+same)\b",
    r"\bstop\s+(?:doing|making|adding|asking|using|opening|writing|creating|sending|changing|ignoring"
    r"|forgetting|guessing|inventing|assuming|repeating|skipping|saying)\b",
    r"\b(?:don'?t|do\s+not|never)\s+(?:ever\s+)?do\s+(?:that|this|it)\s+again\b",
    r"\b(?:make|makes|making|made|repeat|repeating|doing)\s+(?:this|that|the\s+same|same)\s+mistake",
    r"\bsame\s+(?:mistake|error|problem|issue|thing)\s+again\b|\bthe\s+same\s+mistake\b",
    r"\b(?:did|doing|done|made|happened|happening|broke|wrong|missed|forgot)\s+(?:it\s+|this\s+|that\s+)?again\b",
    r"\bagain\s*\?\s*\?",
    r"\b" + _U + r"\s+should(?:'ve|\s+have)\s+(?:asked|checked|read|run|used|waited|tested|looked|stopped|kept|told)\b",
)]
WEAK = [re.compile(p, re.I) for p in (
    r"\bfix\s+(?:that|this|it)\s*(?:[.,!?;]|$)",
    r"\?\s*\?",
    r"\b(?:each|every)\s+time\b",
    r"\b(?:as|like)\s+we\s+(?:said|agreed)\b",
    r"\bstill\s+(?:not|no|isn'?t|doesn'?t|failing)\b",
    r"\b" + _U + r"\s+should(?:'ve|\s+have)\s+\w+",
)]
_GUARD = re.compile(r"(?:\b(?:if|whether|unless|in\s+case|make\s+sure|so\s+that|tell\s+me)\b[^.?!\n]*"
                    r"|\b(?:can|could|would|will|should|must|may|might|to)\s*(?:(?:we|i|they)\s+)?)$", re.I)
_YESNO = re.compile(r"(?:^|[.?!\n]\s*)(?:is|are|was|were|has|have|do|does|did)\b[^.?!\n]*$", re.I)
_QUOTED = re.compile(r"```.*?```|`[^`\n]*`|^[ \t]*>[^\n]*$|\"[^\"\n]{0,400}\"|\u201c[^\u201d\n]{0,400}\u201d", re.S | re.M)


def is_correction(prompt):
    if not isinstance(prompt, str) or prompt.lstrip().startswith("/"):
        return False
    text = _QUOTED.sub(" ", prompt.replace("\u2019", "'"))
    if len(text) > MAX_SCAN:
        return False
    for rx in STRONG:
        for m in rx.finditer(text):
            before = text[max(0, m.start() - 60):m.start()]
            if _GUARD.search(before):
                continue
            if m.group(0).lower().startswith("still") and _YESNO.search(before):
                continue
            return True
    return sum(1 for rx in WEAK if rx.search(text)) >= 2


def main():
    try:
        raw = sys.stdin.read()
        data = json.loads(raw) if raw.strip() else {}
        prompt = data.get("prompt", "") if isinstance(data, dict) else ""
        if is_correction(prompt):
            print(lesson_line())
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit(0)
