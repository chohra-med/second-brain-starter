# Evidence, order and second review

Contents: 1. One finding · 2. How serious · 3. Check the serious ones twice · 4. Brief for the second reviewer

## 1. One finding

| Field | Content |
| --- | --- |
| Number | E01, E02 and so on. The report names this number |
| Finding | One sentence a customer would understand |
| State | live today, new version, or both |
| Proof | Page address or file, the exact words, date and time, or a picture. The words are the proof. A line number helps only in source files, because built pages often stand on one line. A contradiction needs the words of both pages, separated by " ; " |
| Effect | What a customer, a search engine or an AI answer gets wrong because of it |
| Smallest repair | The least that fixes it, with the text before and after |
| Owner and size | Who can do it; S under an hour, M under a day, L more |
| Known before? | yes or no. A known point is named apart, not as new |
| Sure? | high, medium, low |

No proof: write "claim, not checked". An old report, a tool's score or an agent's summary is not a proof.

## 2. How serious

| Level | Meaning |
| --- | --- |
| Critical | A page that should be found cannot be found, or the website states something false about law, money, health or the company itself |
| High | Customers or AI answers get a wrong or missing fact on an important page, or a strong claim has no proof |
| Medium | The page works, but says less than it could |
| Step for going live | Right for a hidden new version, and must change on the day it goes online, such as `noindex` |
| Not reported | It changes nothing for a reader |

Sort the tasks by effect for small effort, not by level alone. Ten small repairs today are better than one project next year.

## 3. Check the serious ones twice

For each critical or high finding use a second way that does not rest on the first: the delivered source and the page as seen, the file and the live page, two different pages. Try the same way on a page where you know the answer. If it fails there, do not trust it.

Common mistakes:
- The word was found, but in a sentence that says the opposite.
- One page was read and the sentence says "all pages".
- The tool dropped scripts, and structured data looked missing.
- The code shows one thing, and the live site runs an older version.
- Something new on a hidden version is reported as an error on the live site.

## 4. Brief for the second reviewer

Use a fresh agent with a strong model. Give it the report, the evidence and these rules. Ask:

1. Open the proof of every critical and high finding. Does it show what the sentence says?
2. Count every number again.
3. Where does the report claim more than it knows?
4. What important point is missing? What can be left out?
5. Does each task hold all the information the owner needs to act on it?

Ask for a list with number, place, problem and repair. Keep a table: followed, followed in part, or not followed with the reason. One round is normal. A second round only when the content changed.
