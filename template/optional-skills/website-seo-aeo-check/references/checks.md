# What to check

Contents: A. The doors · B. The page · C. Structured data · D. Images · E. Trust and contradictions · F. Structure of the site · G. Languages · H. What not to report

For each point write: seen, not seen, or not checked. "Not seen in the saved text" is not the same as "missing", because some tools drop scripts and hidden parts.

## A. The doors

1. `robots.txt`: does it exist, does it block a page that should be found, does it name the sitemap?
2. AI crawlers in `robots.txt`. There are three kinds, and they are separate decisions: search (OAI-SearchBot, PerplexityBot, Claude-SearchBot, Googlebot, Bingbot), a person's request (ChatGPT-User, Claude-User), and training (GPTBot, ClaudeBot, Google-Extended). Blocking training does not have to block search.
3. What `robots.txt` allows, a firewall can still stop. You cannot test that from your own computer: a crawler's name sent from your address is not the crawler. Only the log of the firewall or the server shows it. Ask the owner for it.
4. `noindex` on pages that should be found, and the other way round. On a hidden new version `noindex` can be right. Then it is a step for going live, not an error.
5. Canonical: one per page, full address, points to itself or to the right page.
6. Sitemap: exists, lists the pages that matter, lists no dead, redirected or `noindex` page.
7. One address per page: with and without `www`, with and without a slash at the end, `http` to `https`.
8. Main text without scripts: is it in the delivered page source? Many AI crawlers do not run scripts. Look at code examples and at text on health, money and law with extra care, because a mistake there can harm a reader. A third case: the text is delivered, but hidden behind a loading screen. A machine can read it, and it is still worth a look, because a reader sees the loading screen first.
9. `llms.txt`: note whether it exists and whether its facts match the pages. No large search engine has said that it uses the file for ranking, so a missing file is never a serious finding.

## B. The page

1. Title: says what the page is, with the words a customer uses. One title per page, no repeats. Long titles are cut, so the important part comes first.
2. Description: one per page, says what the reader gets.
3. One main heading, and headings in order.
4. The answer comes early: what is it, for whom, what does it cost, how do I get it? A machine quotes a short clear passage more easily than a long story.
5. Facts as text. A price or a size that exists only in a picture, a video, a calculator or a script is missing for a machine.
6. Tables for comparisons, lists for steps.
7. Dates: when was it written, when was it last really changed. A new date without a change is worse than an old one.
8. Draft text: "pending", "lorem", "TODO", text in square brackets, example names.

## C. Structured data

1. Which types are there (Organization, Product, Article, Service, SoftwareApplication, BreadcrumbList, WebSite)? Does each block parse?
2. Every value in it must also stand on the page. A rating, a price or an author that the page does not show is a serious finding, and it must not be added to "fix" a warning.
3. The company block: one name, one logo, the same address and the same profiles everywhere.
4. Look in the rendered page, not only in the saved text. Some tools remove scripts, and then structured data looks missing.
5. FAQ and HowTo markup give no special result in Google for most websites. Do not sell them as a win.

## D. Images

1. Text for a picture that carries a fact. Empty text is right for decoration.
2. The text says what can be seen, not a list of search words.
3. The same text on many pictures helps nobody.
4. Size and file type only when the page is slow in real measurements.

## E. Trust and contradictions

1. Choose 10 to 20 facts that change a decision to buy: price, what is included, delivery, guarantee, company address, who runs it, numbers such as customers or years.
2. Copy the exact sentence for each fact from each page, with the address. Do not put it in your own words, because that hides the difference.
3. Compare. Typical cases: two values, an old value left behind, the same number with another condition, "always" on one page and "except" on another, markup that says something else than the page.
4. Who says it? Name the person or team, and what they know. Show a source for health, money, law and safety.
5. Claims such as "best", "first" or a number of customers need a proof on the page.
6. Company details, contact, privacy and terms: complete, easy to find, the same everywhere.
7. Look at other places that AI tools use: directories, app shops, reviews, profiles. An old fact there comes back in the answer.

## F. Structure of the site

1. Can a visitor reach each important page in three clicks from the home page?
2. Pages without any internal link to them, and links that go nowhere.
3. Two pages for the same question compete with each other. Say which one should win.
4. Link text that says where it leads.

## G. Languages

1. One address per language. The page language is set.
2. `hreflang`: each version names itself and all others, and they name it back.
3. A translated page has its own canonical.
4. Is the main text translated, or only the menu?

## H. What not to report

- A score that you made up. Say what is wrong and what it costs.
- A missing extra that no customer and no search engine needs.
- A ranking promise. Nobody can promise a place in a search result or an AI answer.
- A point from a general list that does not fit this website.
