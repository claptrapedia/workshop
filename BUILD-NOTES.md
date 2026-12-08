# Build notes

A running record of how the workshop was built, chunk by chunk: what each chunk does, how it was tested, and any judgement call or number that did not land exactly.

## Running it

```sh
command pnpm install   # first time
pnpm dev               # http://127.0.0.1:7914, opens the browser
pnpm test              # the store and rule tests
```

The store lives in `.data/store` (git-ignored). The tests use the capture zip at `CLAPTRAPEDIA_TEST_EXTRACT_ZIP`, defaulting to the copy in the extractions checkout, as the file an operator would upload. The app itself never reads the extractions checkout.

## Chunk 1 · Extract library

- Upload splash, manifest check (extractor 0.3.2, format 1, status complete, created 2026-11-10, game BL1E, 9,924 identities, chunk checksums), unzip into the store.
- Candidate rule, duplicate pass, folds, enemy pass and cull in `src/server/extract/` as pure functions over the scanned records. Results on this capture:
  - 5,964 rows (5,894 asset paths + 70 maps), 203 weapons, 16 SMGs, 515 enemies, 230 missions, 91 in the location group, 49 shields, 11 grenade mods, 47 class mods, 96 artifacts. All as the spec says.
  - Duplicate pass: 136 (92 with no object, 44 DLC copies). As the spec says.
  - Working set: 1,037 — 164 weapons, 42 shields, 11 grenade mods, 46 class mods, 16 artifacts, 254 enemies, 4 characters, 77 locations, 226 missions, 69 maps, 114 skills, 14 manufacturers; Bandits 27. As the spec says.
  - **Not exact:** the fold count is 172 (80 artifact levels + 92 copies), not 171 (80 + 91). One row is folded that the spec counts in a later pass. The final working set is the same 1,037 either way, so I left it.
  - 107 enemy names point at more than one path, but one of those is the empty name; 106 real names, as the spec says.
- The grenade subtype comes from the PartName only for the eight subtypes the spec lists. Transfusion therefore has no subtype from the extract; the draft (or a type correction) supplies it.
- Working set, grouped list, search (display name, extract name, asset path), status filter, delete, restore, duplicate chips, type and character correction, manual rename (work bar), card images with **Refresh images** and the list of rows without a file.
- Snapshot export and import (check, confirm, previous copy), **Clear generated work**, **Reset app** with `CONFIRM`.
- One work bar for the whole app, the line under it, the recent toggle and the log screen over `activity.jsonl`.
- The earlier build (deleted in `70d7586`) was used as a reference for the reverse-engineered duplicate, fold and cull heuristics, because those encode the counts the spec states. Everything else is new.

## Chunk 2 · Agents

- `src/server/agents/run.ts` shells out to `claude -p --output-format json --model claude-sonnet-5-5 --effort medium` and `codex exec -m gpt-6.2-sol -c model_reasoning_effort=medium`, prompt on stdin, from an empty working folder under the store's temp directory. Web search is on only for finding pages (`--tools WebSearch,WebFetch` / `-c web_search=live`); prose calls have no tools.
- The model that ran is read from Claude Code's `modelUsage` and from Codex's `model:` header line.
- A failed call tries the other CLI once; a call with no output for five minutes is killed as hung and tries the other CLI once; both failing throws with every stdout and stderr in full. A rejected model name is logged with the models that CLI lists and a substitute (`sonnet`, or the next `sol` model in Codex's cache) is used. A missing selected CLI is a hard error.
- **Settings → Agents** sends one short prompt to the header's agent and shows the reply and the model. Checked live on 2026-11-29: Claude Code answered with `claude-sonnet-5-5` in 4.0s, Codex with `gpt-6.2-sol` in 6.1s.
- Tests use stub `claude` and `codex` scripts on PATH for success, failure, hang, rejected model and missing CLI.

## Chunk 3 · One source

- **Wiki proof** (`Sources` screen): MediaWiki parse API for `Hellfire_(Borderlands)`, no browser. Saved revision 541461 (2026-01-06T03:09:57Z) and `manufacturer = Maliwan` from the infobox wikitext.
- **LootLemon proof**: Playwright, headless Chromium, rendered DOM of `https://www.lootlemon.com/weapon/hellfire-bl1`. Saved the 22 part names the render contained (Body_1 … Stock_5, Twisted, Thumper). A plain GET is recorded beside it for comparison and does not count.
- **Fetch**: wiki URLs go through the parse API (redirects followed, a redirect to a section stores that section); everything else is rendered in Chromium. The cleaned DOM is converted to the stored text in `src/server/sources/text.ts`. A page that shows a check is a warning with the response the browser got, and Open stays the way through.
- **Change signals**: wiki revision id and timestamp; for other pages ETag and Last-Modified plus a hash of the normalised facts (short labelled lines, numbers, list items, table rows; prose sentences are left out).
- **Open** asks the server for a 30-minute ticket and hands the page to the extension. Without the extension the page simply opens in a new tab.
- **Capture modal** shows the exact stored text with **Copy**, no editor.
- **Extension**: `src/extension` is Borderlens Page Capture 1.3.0 copied and rebranded (names, message channels, meta tag, default port 7914, dark Claptrapedia colours). Install it unpacked from that folder; instructions are in its README and on the Sources screen.
- Tests: text conversion, fact hashing, URL normalisation, one capture per URL, extension tickets. The two live proofs run with `WORKSHOP_LIVE=1 pnpm test` (they passed on 2026-11-29).

## Chunk 4 · One weapon draft

- **Find pages** (`src/server/research/find.ts`): the selected agent searches with web tools and returns JSON. Every address is checked before it is stored (the wiki API for wiki titles, a GET for the rest); an address that does not exist is dropped and logged. A URL the operator rejected for that candidate is never stored again; **Restore** puts it back. A URL already shared for a scope the item matches stays shared. Nothing found puts the item on **Needs attention**.
- **Sources** on the item screen: Open, Fetch, Fetch all, Reject, Restore, Add by URL, and **Share with** (game, item type, subtype, character, element or manufacturer). Sharing moves the URL off the item onto that one scope and keeps the capture. The item lists the shared captures that match it, read-only, each naming its scope.
- **Write draft** (`src/server/research/write.ts`) is two agent calls. The facts call (medium effort) gets the extract records, the item's own captures, the matching shared captures, the schema columns with their COMMENT text, the published ids from the catalogue database and the current published row; it returns facts only. The workshop keeps the facts inside the published vocabulary (an unknown id is dropped and listed under conflicts). The prose call (low effort, same agent) gets the decided facts, the column rules and the published sentences, and returns the sentences, which are stored trimmed and otherwise as returned.
- A draft needs the item's own captured page; a shared capture does not stand in for it. `notes` stays empty when the evidence has no bug, quirk or exception. The prose call is told to use only the facts and evidence notes it was given: on the first live run it invented a song for Hellfire's red text, which this rule fixed.
- **Review**: the draft panel (prose fields with the published value beside them when one exists, the decided facts, conflicts and unknowns, the enemies, locations and missions that source it) next to the game data and the sources. Edit, Save, Approve, Unapprove (returns to the approval-time text), and a draft by hand when the agent or a source is unavailable.
- Live check on 2026-11-29: Find pages stored the wiki and LootLemon pages for Hellfire; the draft took about 45 seconds with Sonnet 5.5.

## Chunk 5 · One migration

- **SQL generator** (`src/server/sql/`): an explicit table and column mapping with the conflict targets from the database contract (`tables.ts`), a PostgreSQL literal encoder, and row operations planned against the current catalogue rows (`plan.ts`). A missing row is inserted with `ON CONFLICT … DO UPDATE` (or `DO NOTHING` for a pure link row). A present row is updated only in the columns the revision changes. A published `summary`, `description` or `notes` stays unless the agent (or the operator) marked that it records a fact the published sentence does not; a null is filled. A row missing from a revision is never a deletion.
- The same renderer produces the per-item preview and the batch file, so the preview is exactly that entry's part. Statements are ordered so parents come first; the down section is the reverse (children before the item), deleting inserted rows and restoring updated columns. Same revisions, same bytes.
- Before a test: every table and column is checked against `db/schema.sql`; a reference that is in neither the catalogue nor the batch, and two entries changing one row differently, are reported.
- **Test migration** (`src/server/migrate/`): starts its own container `claptrapedia-workshop-test` from `claptrapedia-postgres:17.2` on `127.0.0.1:5433` with an anonymous volume, copies the checkout's migrations plus the candidate file into a temp folder, runs `dbmate migrate`, counts the rows it wrote, runs `dbmate rollback` to check the down section, then removes the container. The `claptrapedia` container on 5432 is never touched.
- **Export** needs a passing test of the same selection, the same SQL bytes and the same migration history. It stays off while a `*_DATA_<name>.sql` file with the same name is in `db/migrations`, refuses a version clash, writes the tested bytes unchanged, copies each `item_images` file to `CLAPTRAPEDIA_SITE_DIR/public/img/<path>` when missing or different, marks the drafts exported and clears them from the queue. "Already applied" when the revisions change nothing.
- **Apply locally** runs the checkout's `pnpm migrate` with `DATABASE_URL` set to the catalogue URL. Only the button runs it. I did not click it during the build, so your local catalogue database was not migrated.
- Live check on 2026-11-29: Hellfire's revision built 189 statements, passed the test on 5433 in about 5 seconds (apply and rollback), and exported into a scratch copy of the database checkout and a scratch site folder. Your real `database` and `site` repos were not written.
- The integration test (`migrate.test.ts`) does the same against temporary copies, including a failing statement (a two-line summary breaks the `catalogue.summary` domain) that is never exported. It skips if Docker, the image or port 5433 is unavailable.

## Chunk 6 · Runs

- `src/server/runs.ts`. A run is a job (**Find pages**, the full run, or **Check for updates**) over a scope: one item, **Start from here** (a row or a group, skipping rows already done), one subtype, one type, or everything. Runs are stored in SQLite, so the queue and the finished items survive a restart. One run at a time.
- The full run, per item: find pages if it has none, capture each shared URL once in the run, capture its own pages (an already captured page with no recapture flag is skipped and the run says so; **Refetch** captures it again), then write the draft. An item whose evidence did not change keeps its draft. An approved revision is left alone. A first pass stays a draft. An exported item whose new capture changed the facts gets a tested update file (below).
- **Pause** finishes the step in flight, then stops; **Resume** continues the same scope and job, including after a restart. A run that was going when the app stopped continues from the next unfinished item. A paused run stays paused. **Cancel** clears the remaining items; finished items, captures and drafts stay. Closing the tab does not stop a run.
- A step that fails (both agents, a capture, nothing found) puts that item on **Needs attention** with the full output and the run takes the next item. A hard error (the selected CLI missing, the catalogue database down, a disk write failing) stops the run; the bar names the item, and the Log screen's Runs panel shows the full error.
- The bar names what is happening now (`Finding pages for Thumper`, `Fetching the Hellfire Wiki page`, `Waiting on the agent: writing the Hellfire draft`), with the done, skipped and left counts and the run's name. **Current** clears the search and the filter and scrolls to that row.
- **Check for updates** walks every saved URL once (each item's own pages, then each shared URL). Wiki: the revision id from the API, before downloading anything. Other pages: ETag or Last-Modified with a HEAD request; with neither, the rendered page's fact hash. Unchanged is skipped without calling the agent. Changed is marked for recapture. With Refetch on, the page is captured again and the fact check decides.
- **A recapture whose facts changed** (from Fetch, the extension, or a Refetch): the agent rewrites the exported items that read that page, and `src/server/migrate/auto.ts` approves the revision, tests it on 5433 and writes `<timestamp>_DATA_bl1_<id>_update.sql` only if the test passes. A change that is only wording produces no file. Nothing is applied to 5432 and nothing is committed.
- Live check on 2026-11-29: Find pages over the 14 SMGs ran unattended, paused and resumed, and continued after a server restart from the next item.

## Chunks 7, 8 and 11 · One weapon card, the rest of the card, parts

These tables come from the same item draft; the facts call returns them and `src/server/sql/plan.ts` writes them.

- **Rolls** (`item_rolls`): the one card a page shows. A weapon needs level, damage, accuracy and fire rate, and magazine when the card prints one (an Eridian weapon recharges and has none); a shield capacity and recharge rate; a grenade mod damage, or the roll is dropped with a note. `projectiles` and `multiplier` are written only when the card picked a value inside a spread. A Borderlands 1 shield's recharge delay is always null. Class mods and artifacts have no roll.
- **Stat ranges** (`item_stat_ranges`): accuracy, fire rate and magazine on a weapon. Never damage, capacity or recharge rate.
- **Where the card comes from**: the wiki keeps Borderlands 1 example cards on the article's Talk page. Find pages checks the Talk page of each stored wiki article through the API and adds it when it holds card tables. Live, Hellfire came back with a level 22 card (damage 66, accuracy 78.7, fire rate 6.9, magazine 36). The agent took the first row, not the highest level it was asked for, and says which card under conflicts.
- **Card text** (chunk 8): `item_skills` with the character, `item_abilities` in card order, one red `item_flavours` row with the quote as printed, `prefixes`, `aliases` (the extract name after a rename), `item_tags` only for a word that is not a keyword, and `keywords` only for a new word with exactly one target. A published keyword is never pointed at a second target.
- **Parts** (chunk 11): the part id is the subtype plus the part name (`smg-body-2`), so the same body on a second SMG reuses the row, while Body_2 on a repeater is a different row. Modifier lines are stored as printed. `item_part_slots` and `item_parts` attach them. The slot must already be a published `part_slots` row; none is inserted.

## Chunks 9 and 10 · One enemy, one place, one mission; one drop

- `src/server/research/write-other.ts` drafts enemies, locations and missions with the same two calls. An enemy whose path has `Named` stays `named` until a page says `boss`. Family and rank must be published ids; anything else is left null and listed for review. A mission lists the named enemies it sends you to fight.
- `src/server/sql/plan-other.ts` writes `enemies`, `locations`, `missions` and `mission_enemies`. Names are resolved (`resolve.ts`) to the approved draft or the published row of that name. A name that is neither is held back with a note, never invented.
- **Drops**: a dedicated source is its own `drops` row (enemy, location or mission set, `pool_id` null). A world pool is a separate row with only `pool_id`. There is no chance column. Removing a source is an explicit entry in the draft's "drop sources to remove", written as a `DELETE` of that one row, with the down section putting it back. Other sources are untouched.

## Chunk 12 · The long text

- **Catalogue** screen: every row the base migration published, grouped by table, showing which still has a null `description` (and `card_line` on an element). On this catalogue that was 192 of 201 rows on 2026-11-29.
- A base row opens on the same review screen as a candidate (Find pages, sources, captures, the draft, approve, queue). Character, skill and manufacturer candidates in the working set stand for their published row.
- The agent writes only the description that is null (and a missing card line). A published summary, description or number is kept as it is. The statement updates only that column and carries the published values for the rest.
- **Write the long text** runs the full job over every published row that still needs text.
- Live check: Lilith's description was written from her wiki and LootLemon pages. The agent flagged a conflict between the wiki's six Sirens and the manual's thirteen rather than picking one.

## End-to-end pass · 2026-11-29

These ran live with Claude Code (Sonnet 5.5) against a scratch copy of the database checkout and a scratch site folder. Your `database` and `site` repos were not written, and your 5432 catalogue was only read.

- **Full runs**, one item each: The Clipper, Healing Shield, Transfusion, Fireball, Shock (Lilith), Catalyst, Bone Head, Skag Gully, Bone Head's Theft, plus Hellfire and Lilith from earlier. Each took one to three minutes (Find pages, Fetch, facts, prose).
- **What the live pass fixed**:
  - Healing Shield found nothing. The agent's own fetches of Fandom get HTTP 402. Find pages now gives the agent the wiki's own search results (from the wiki API, which does answer the workshop) to choose from, and says a common item uses the Borderlands 1 overview page of its kind. It then picked `Shields/Borderlands`.
  - The facts call wrote the subtype as `shield/healing`. The prompt now lists subtype ids per bucket, and that form is accepted.
  - Fireball came back as General Knoxx DLC while the extract says base game. The extract's origin now always sets `dlc_id`, and a page that disagrees is listed under conflicts ("the extract wins until you accept the page").
- **One batch** of all eleven approved revisions: 367 statements, no reference problems, passed on 5433 (366 inserts and one description update on Lilith, then a clean rollback), exported, and copied six card images to the scratch site (Hellfire's was already there and unchanged). Two drop sources were held back with a note because they are not catalogue rows yet (Nine-Toes for The Clipper, Shock Crystal Harvest for Shock). Bone Head's Theft wrote its `mission_enemies` row to Bone Head in the same batch, and The Clipper's drop at Skag Gully resolved to the location in the batch.

## Things to know when you test

- Start with `pnpm dev` and upload the zip. The store is `.data/` (git-ignored). Settings → Reset app takes you back to the splash.
- Run the source proofs first (Sources screen). Install the extension from `src/extension` if you want **Open** to send selections back.
- Settings → Agents → **Ask** checks the selected CLI. Switch the header to check the other.
- A draft's **conflicts** list is where the agent says what it could not settle, and which example card it used for a roll. Read it before approving.
- When a page names a source that is not a catalogue row yet (an enemy you have not exported), the drop is held back with a note in the SQL header rather than invented. Export that enemy, then requeue the item.
- **Apply locally** runs `pnpm migrate` in your database checkout against 5432. I never clicked it.
- Not done, by choice:
  - Two fold totals differ from the spec while the end result matches (the fold count is 172, not 171; the working set is still 1,037).
  - The agent sometimes picks the first example card rather than the highest level.
  - A family or rank the agent names that is not published is left null for review, not added.

## LootLemon tabs · 2026-11-29

LootLemon item pages put About, Variants and Parts (and Changelog; Skills on a class mod) in Webflow tabs. All the panes are in the rendered DOM without clicking, and clicking each tab adds nothing, so Fetch captures every tab, the inactive ones included.

What needed fixing was the opposite problem. The pages also contain fields Webflow hides because they don't apply to that item (`.w-condition-invisible`, `.w-dyn-bind-empty`). Hellfire's Variants read "variants … fixed parts … Splash Anoints possible none" in the capture, where the page shows "Elements: Fire" and "Weapon Parts: variants". Those hidden fields are now dropped, and so is a pane whose tab the page hides (such as Parts on The Clipper, a fixed-parts unique). Stat rows read as `Elements: Fire`, and parts read as `- Body_2: +10% Damage`, then one modifier per line. The extension's whole-page capture drops the same hidden fields.

Checked live on Hellfire, The Clipper, Transfusion and Catalyst; a fixture test in `sources.test.ts` pins it.

## General rules, not item lists · 2026-11-29

- **Extract rules** (`src/server/extract/rules.ts`). What used to be lists of specific files is now general:
  - **Wrong-gun titles.** A weapon title whose string another weapon title also uses, and whose file names something else, is renamed from its file. This fires on exactly The Plague, Executioner and Driver, and ignores misspelt files such as `vengence`.
  - **Skill names.** A skill in one character's file whose shared string names another character takes its own character's name (the two adrenaline skills).
  - **Reskins.** Any enemy file marked as a reskin (`cl…` or `friendly`/`frindly`), with the same display name and family as an unmarked enemy whose file contains the rest of its name, sits on that enemy. An unmarked pair with one name stays apart: MINAC and The Destroyer's head, and the Scorpio Turret rows.
- **Still listed by hand**, because the files cannot say it: the spelling "The Plague"; the Lance Driver, whose string reads Lance Infantry; two unmarked copies (Poison Scythid, Bloodwing Return); and the spec's Knoxx bandit aliases and loyalty brands. The working set is still 1,037 with every group count. `rules.test.ts` checks the general rules on made-up rows.

## How Find pages finds pages · 2026-11-29

Nothing is guessed. The agent chooses from real addresses, plus its own web search:

1. **LootLemon's sitemap** (read at most once a day): pages whose address contains every word of the name, Borderlands 1 (`-bl1`) only, best match first. A common item with no page (Healing Shield) has no match, which steers it to the overview route.
2. **The wiki's own search** for the name, and the **subpages** of an article whose title is the name (such as `/Mechanics`), through the API.
3. **Links on pages already captured** for the entity, one hop: a link that names the entity, or a subpage or the Talk page of its stored article. During a full run, after an item's pages are captured, the agent judges these (no web search) and the ones it keeps are captured too.

There is no fixed number. The agent keeps every page about the entity (its own page on each site, the Talk page with cards, subpages, the overview for a common item) and leaves out pages that only mention it, lists, other games and look-alikes. Every address is still checked to exist, and rejected ones stay rejected. Live: Hellfire now finds four pages (LootLemon, the article, its Mechanics subpage, its Talk page). Gasher's full run found one more page through a link and captured it.

## Item card rolls, prose voice, pane order (2026-11-30)

- The roll comes from the LootLemon item card image (`img#item-card`). The capture saves it as PNG in `.data/store/cards/` (Chromium draws the AVIF; the agents cannot open AVIF). The agent reads it once per image (Claude Code opens it with Read only; Codex attaches it with `-i`); the reading is stored on the capture and re-read only when the image changes. Pages captured earlier get their card from the stored HTML on the next draft. The reading overrides the roll the facts step proposes; a disagreement with page text is listed in conflicts. The multiplier and projectile count are kept only when the item rolls a spread.
- The References pane (renamed from Sources) shows each saved card and what was read off it.
- Item panes run Game data, References, Draft.
- Prose never names a source (wiki, talk page, LootLemon, "players on…"); disputed or anecdotal facts are hedged in general terms. The shared STYLE carries the rule, so enemies, locations, missions and base rows follow it too.
- The migrate test copies only the STRUC and base DATA migrations from the database checkout, so an item file the operator exported does not break the fixture.
- Rolls keep the element xN as `multiplier` and the xN beside damage as `projectiles` whenever the card prints them, at the operator's request. This departs from the `item_rolls.multiplier` and `.projectiles` column comments in the database repo ("null when min and max are equal"); the CHECK constraints allow it. The comments should be updated there.
- The side rail lists every row: type → subtype/character/family → item (and type → item for flat groups), collapsed by default, each level collapsible; items render only when their group is open.
- Find pages describes every wiki candidate to the agent (infobox type, model, rarity, part, and the first lines), from one batched API call, because Fandom refuses the agent's own fetches. It also checks the exact titles `Name` and `Name (Borderlands)`. A page whose infobox `part` is the row's own game part (the last segment of its asset path, such as Title_Firerate1_Havoc) is marked MATCH and stored even if the agent leaves it out. The prompt explains that a common gun is named by its title (Havoc) and that the wiki page for that title is its own page.
- Preview (top nav): a read-only look at every item in the catalogue database on 5432. Items listed by type → subtype/character → item; each item shows its overview prose and facts, card roll, stat ranges, brands/tiers/elements, card lines, flavour text, prefixes, parts by slot with modifiers, skill points, drops, search words and references, with a sticky bar to jump between sections. "Every table" lists every row of every catalogue table with an item_id (found from information_schema, so new tables appear) plus the item's part_modifiers. SELECT only. Apply locally refreshes it.
- The Library group counts are pages found (blue) / done / needs attention / total. "Pages found" means Find pages ran to the end for the row (table `finds`, written when findPages returns, even if it stored nothing; an agent failure does not count). On first start, a row the agent already found pages for is counted. Rejecting pages does not change it.

## Find pages: LootLemon enemy, mission and location pages

LootLemon's enemy, boss and quest pages (`/loot-source/…`) and place pages (`/location/…`) carry no game in the address, unlike item pages that end in `-bl1`, so the sitemap match used to drop them and the prompt told the agent LootLemon had no enemy pages. They are now kept as candidates, and each one's page title (such as "Bone Head • BL1 – Unique Enemy") is fetched once and kept in meta; a page whose title names another game is dropped, and the agent sees the title beside the address. The prompt now says LootLemon covers named enemies, quests and places. Live: Bone Head stores `loot-source/bone-head` and `wiki/Bone_Head`.

## Remembered UI state

`src/client/persist.ts` keeps UI state in this browser's localStorage under `workshop.`, so it survives refreshes and server restarts: the rail's open groups, the Library's open groups, search, status filter, "without an image" and "removed" toggles and Refetch, the Preview tree's filter and closed branches, the Catalogue's open tables, the Log's level and search, the work bar's Recent panel, "show rejected" on an item, and each draft section's show/hide (kept across items; until set, a section opens when it has data). The app always opens at `/`; the last page is not restored (the operator asked for root). Reset app clears every `workshop.` key.

## Phases: Find, Draft, Queue

The Library's Find pages / Run / Start from here (and From here on a row, and Find pages · everything / Run everything at the top) are replaced by three phase buttons, run over the scope they sit on (everything, a group, one row), each with a tooltip:

- **Find** (`job: 'find'`) skips rows in `finds` (the blue count).
- **Draft** (`job: 'draft'`, `draftItem`) fetches kept pages not fetched yet, then writes. It finds no pages and no longer follows links on captured pages (Find pages already offers those links as candidates), so only vetted pages feed a draft. Skips rows with a draft, rows with no kept pages, and approved drafts.
- **Approve** (`job: 'approve'`) approves each draft not approved yet, as the item page's Approve does (added 2026-12-07 at the operator's request). It skips rows with no draft, approved and exported drafts, and a draft waiting in the draft line or being written. A draft with a red box (internal game names, or a rarity its rarities contradict) is not approved: it is marked Needs attention with the reason, for the operator to check on the item page. Approving queues nothing.
- **Queue** (`job: 'queue'`) adds approved drafts not already queued at their revision.

**Redo** replaces Refetch: the phases do done rows again (Draft refetches every kept page), Check for updates refetches unchanged pages, and the toggle switches itself off once a run starts. Skipped rows are counted when the run starts, and the start and finish lines in the log say why they were skipped. `full` stays for the item page's Run and Catalogue's Write the long text.

## Source images (removed)

The workshop no longer collects pictures from fetched pages. The `source_images` table is dropped when the store opens, `src/data/img/_workshop-sources` is gone, and Reset app no longer touches `src/data/img`. Card art is placed by hand.

## Card art goes to the site as WebP

- Card art is supplied as PNG in `src/data/img` and stays PNG there (the lossless master).
- The catalogue path is the site's: `borderlands/weapons/hellfire.png` in the workshop is written to `item_images.path` as `borderlands/weapons/hellfire.webp` (`siteImagePath`). A card already published under a `.png` path gets an update to the `.webp`.
- Export (and the automatic update migration) converts each card with sharp, WebP quality 90, alpha lossless, into `site/public/img/<path>.webp` (`migrate/site-images.ts`). A source that is already WebP is copied byte for byte. Unchanged bytes are left alone. No PNG reaches the site.
- On the 257 cards: 101 MB as PNG, about 11 MB as WebP.
- The workshop's `/img/` route serves a `.webp` catalogue path from the PNG it came from, so the Preview still shows it.

## Enemy card images

- `enemy_images` (enemy_id, game_id, kind, path) works like `item_images`: chunk 9, written right after `enemies`.
- An enemy matches `borderlands/enemies/<family>/<slug>.png`, the family slugged from the extract (`Bandits` is `bandits`, `CrabWorms` is `crabworms`). No family, no match: the family folder is never dropped. The operator can point the row at another file with Change image, as for an item.
- The plan writes the `card` row only when the row has a file, with the site path (`…/bone-head.webp`). Export and the automatic update convert it to WebP in `site/public/img` like an item card.
- Enemies show their card in the Library, on their page, and in Without an image.

## Keyword search

- A row's page has a ready-made Google search, `"Mortar" Borderlands 1 rocket launcher` (`shared/web-search.ts`): the name in quotes, the game, and what kind of thing it is.
- It shows in Needs attention when the failed step is Find pages, and in References while the row has no pages.
- The query opens Google in a new tab, with Copy. Narrower links: the wiki only, LootLemon only, Google Images, and the extract name when it differs from the row's name.

## The page library

- Replaces sharing up the tree (↑ / ↓ / Share with). One global list of pages, `library_pages` (url unique), and `library_links` (page, target kind, target value). A target is `item` (a candidate id), `game` (Everything), `group` (a Library group key: `weapon`, `weapon/smg`, `artifact/roland`, `enemy/Bandits`), `element` or `manufacturer`.
- A row gets every page linked to it or to a place it sits in (`scopesOf`, lowest first: the row, its subgroup, its group, elements and brands on its draft, Everything). `matchingLibrary` gives each page once, named by the lowest link, and evidence leaves out a library page the row also has as its own.
- A library URL is never also a row's own page. To library (`moveToLibrary`) and Add to library (`addToLibrary`) turn every row's own copy into an item link. `addSource` (operator or Find pages) links a library URL instead of storing it. Take out (`takeOut`) gives linked items their own copy back and drops the place links. Unlink removes one link.
- A row can be drafted from library pages alone. The prompt marks each page: linked to this entity, or for the group it describes. A page linked straight to an item counts as one of its references; one through a place does not. Runs draft a row with library pages and no own page; a full run only runs Find pages for such a row when it has not been found yet.
- An older store's `shared_sources` becomes library pages and links on open (a character place becomes `class-mod/<c>` and `artifact/<c>`), and a row that still had one of those URLs as its own page is linked instead. The table is then dropped.
- UI: References has To library on each own page, From library (a picker; pasting a new URL adds it and uses it), and a From the library section with where each page comes from and Unlink. Library group rows and the toolbar have a library button (count, or +) that lists the place's pages and has Add from library. The Sources tab has the Page library: every page, who uses it with × to unlink, rows reached, Use for… and Take out.

## No Maps group

- Map mentions in the extract (the game's internal level names) no longer become candidates. No catalogue table holds maps, no page is about one, and nothing was ever drafted or exported for them. An older store's map rows, and any corrections or Needs attention kept against them, are deleted on open.

## Image enlarge, kept snapshots, stepwise collapse

- A row's card image and a page's item card open in `ImageZoom` (ui/image-zoom.tsx): up to 94% of the screen, the image at its own size or shrunk to fit, never stretched.
- Snapshots are kept by the app in `data/snapshots/` (outside the store, so reset and reinstate leave them): `<id>.zip` plus `<id>.json` with name, description, time, origin (created, automatic, from a zip), size, extract, counts and the app commit. The zip's marker carries the name and description, so an exported zip added back keeps them. Settings has Create snapshot, Reinstate snapshot and View snapshots (export zip, delete, add a zip from disk). Reinstate can snapshot the current store first (on by default). The old Export and Import snapshot routes are gone. Snapshots are deleted only from View snapshots (one, or Delete all with DELETE ALL typed); Reset app, reinstate and import never touch data/snapshots.
- The rail and the Library Groups panel collapse one level per click, deepest first (ui/tree-collapse.ts). There is no Expand: once everything is closed the button is disabled.
- The Library keeps its scroll position (sessionStorage `library.scroll`) and puts it back on return, so ← Library on an item lands where you left. A rail group pick and Current scroll to their own place instead.

## Borderlands 1 pages only

- Find pages checks the game of every page before storing it (sources/game-check.ts). Wiki: the page's categories (a Talk page or subpage uses its article's); kept when any names Borderlands 1 or a BL1 DLC, dropped when the only games named are others (Raider (enemy) is BL2, Captain Scarlett). LootLemon: the -bl2/-tps/... suffix, then the "• BL1" tag in the title. A page naming no game is kept. Pages found through links on captured pages get the same check. The prompt names the four DLCs and warns that names come back in later games.
- The candidate list is checked before the agent sees it (research/index.ts checkWikiGames): wiki categories for every candidate in one batched request (wikiCategoriesMany); a plain title with a "(Borderlands)" twin gives way to the twin unless it names Borderlands 1 itself; then other-game pages are marked dropped. LootLemon pages tagged for another game are marked dropped too. Dropped candidates are left out of the prompt.
- The prompt lists the library pages the row already gets, so the agent does not search for them.
- Every page left out (before the agent, or refused after) goes in the log line's detail; when nothing is found, Needs attention lists them with the reason, and says when the only pages found were for another game.
- Every row has Search images under its card image (or in its place): Google Images for the narrow search ("Name" Borderlands 1 kind), plus Wiki files (the wiki's file search, Special:Search ns 6), and Google Images limited to the wiki and to LootLemon.

## One fetch at a time

Every page fetch (the Fetch button, Fetch all, and runs) waits in one line in `routes/sources.ts`, so the sites get one request at a time and one browser tab renders. A Fetch click returns at once and reports to the bar and the log when its turn comes; clicking Fetch on a page that is already waiting does not add it twice. The bar shows "N fetches queued" beside running while fetches wait. Fetches started together share one Chromium launch.

## Legendary and pearlescent badges

The item page puts a Legendary or Pearlescent badge beside the name, never a lower rarity. It comes from the game files when they say so, and from the draft's rarities otherwise. `extract/rarity.ts` scans the extract on import (and once at startup for a store indexed before it existed) into `extract_rarities`: legendary is an object whose own Rarity is a `...Rarity6_Legendary` attribute (49 weapon titles, the Ironclad, Omega and Rose shields); pearlescent is a legendary title named in the TitleList of a DLC3 unique part that a `Pearlescent_PartCollections` collection uses (the nine DLC3 pearlescents). Class mods, grenade mods and artifacts roll their rarity from parts, so only their draft can give them a badge.

Some legendary titles are marked Common, and the legendary rarity sits on the special part that names them (the Draco's accessory, the Onslaught's and Penetrator's barrels, the six Gearbox guns' materials). A title a legendary part names counts as legendary, unless a weapon type uses it as its default name: Cannon is every Eridian cannon's name as well as the Mega Cannon barrel's. The scan carries a version (`SCAN_VERSION` in `rarity.ts`); raising it rescans an existing store once at startup.

## No internal game names in prose

Description and notes stay plain text, written for a player. The shared style rule tells every writer (items, enemies, locations, missions, base rows) never to use an internal game-file name: no part ids (`body5`, `mag3`, "the fifth barrel"), no asset names (`Material_Maliwan_2`, `acc5_Maliwan_Firehawk`), nothing with an underscore or a dotted path. It says what the part does instead ("a six-shot magazine", "the TMP body"). Named parts a player sees (the Invader sight, the Masher accessory) keep their names.

`src/shared/prose-check.ts` finds any that slip through. The draft panel lists them in a red box, live as you edit, and a freshly written draft that has any logs a warning. Patch versions (`v1.3.0`) and model names (`TMP88`) are not flagged. The repeater pistol and revolver drafts written before the rule were reworded by hand through `editDraft`, after the snapshot "Before rewording part names".

## Shared pages go in the library on their own

When `addSource` (every Find pages step and the manual add) is given a URL another row already has as its own active page, the page goes in the library instead of becoming a second copy: the rows that had it link to it, the new row links to it, and the log says so (result `moved`). After that, any row that finds it gets the library link. A row that rejected the page is not given it by a run, and a row's rejected copy does not count as having it. Pages already owned by two rows before this stay as they are until Move to library is clicked; Out of library still gives copies back, and they only move again when yet another row finds the page. Find pages also looks for the Talk page of a shared wiki page.

## Rarity from the game files

The wiki lists generic names (Rifle, Repeater, Revolver) as Common only, because the name part is Common, but a spawn's colour comes from all its parts. `src/server/extract/rarity-range.ts` works out every weapon, shield and grenade mod name's range from the extract: the rarity level is the sum of each part's Rarity score (name parts included) plus the definition's base rarity, and `gd_globals` RarityLevelColors turns it into a colour (`BANDS`). The balances say which manufacturers make an item and which parts each can roll; a part with an AwesomeLevel weight counts as possible (chests, bosses); when two parts name a spawn the higher Priority wins. The scan runs with the legendary scan (`SCAN_VERSION` 3) and stores `extract_rarity_ranges`. Class mods (named by prefixes) and elemental artifacts are not covered.

After a draft is written, `research/game-rarity.ts` applies the operator's rule: an item with its own captured LootLemon page keeps its rarities; otherwise, when the highest rarity is rare or below (or there is none), the rarities become the game range and a "Rarity from the game files" note goes in the conflicts box. Epic or above from the pages stands. A name chosen by stats (Stomper, Cobra) has the range its parts allow, and the note says so.

Checked against 125 weapon drafts: every legendary and pearlescent matched, fixed-part uniques matched exactly (Krom's Sidearm epic, The Clipper rare, The Dove uncommon, Patton rare), and the Rose, Ironclad and Omega come out pearlescent, which corrected their badge (they carry the legendary marker). The existing drafts were backfilled once through `editDraft` (36 changed, after the operator's snapshot backup-003).

The rarity check runs on the facts, before the prose step, so the prose agent writes from the rarities that are stored. The prose prompt's RARITY rule says the FACTS rarities win over any evidence note, and that the tier words (common, uncommon, rare, epic, legendary, pearlescent) are only ever tiers: a non-unique name is "generic" or "standard", something hard to find is "seldom seen" or "scarce". `rarityClaims` in `src/shared/prose-check.ts` flags prose that pins the item to one tier its rarities do not match ("appears only at common rarity" on a Common to Epic item); the draft panel shows them in a red box. The drafts written before this were reworded by hand through `editDraft` (31 drafts).

## Write draft waits its turn (2026-12-04)

Drafts are written one at a time, in a line in `routes/research.ts` (`inDraftLine`). The Write draft button on an item returns at once: click Bandit Raider, then Badass Bruiser, and Bandit Raider carries on while Badass Bruiser waits, then is written. Runs and the rewrite after a page's facts change wait in the same line. The bar shows "N drafts queued" beside running, with the names in order on hover, and the log says when a click had to wait. Clicking Write draft again on a row already waiting or being written does not add it twice. A failed draft does not hold up the ones behind it. An agent or catalogue that is down goes to the log, since the click has already returned.

## A big queue stays quick; the bar shows the page loading (2026-12-07)

Adding 200 enemies to the queue froze the app. Each load of the Queue screen planned every entry's SQL three times (each row's preview, the export state and the batch), every row's preview read the whole queue again, and `findRow` loaded every Library row once per entry. Each of the 200 queue steps also told open pages to reload, so the server had a pile of those loads to work through after the run had finished.

- `/api/queue` is the list only (0.05s for 200 entries, down from several seconds). A row's SQL comes from `/api/queue/preview?id=` when the row is opened, and plans that one entry. The batch check (statements, problems, export state) is `/api/queue/batch`: it plans the batch once, goes on the work bar with its progress ("Checking the queue: working out the SQL for Bandit (12 of 200)"), and a request that arrives while it is being worked out for the same queue shares it (`sharedBatch`). Measured on a scratch copy: 200 enemies, 400 statements, three requests at once, about half a second.
- `findRows` loads the Library rows once for many ids. The queue list and `selectedEntries` use it.
- `invalidate` gathers keys and sends them at most twice a second, so a run of any size asks pages to reload a handful of times.
- The work bar shows the browser's side too: when the server has nothing on the bar but the page has been waiting on it for more than 300ms, the bar reads "Loading the page: waiting on the server (N requests)" with the moving bar; while a server job is on the bar, a "page loading · N" chip shows beside it.
- Testing a migration reports the planning on the bar the same way.

## One id per row, even when names are shared (2026-12-07)

The first enemies export wrote 199 enemies from 200 drafts: the base game's Gatling Turret and Robot Revolution's both had the id `gatling-turret`, so the second insert updated the first (`ON CONFLICT DO UPDATE`). Nothing flagged it, because the batch's clash check told entries apart by their id. The migration was rolled back on 5432 with the database repo's own `pnpm rollback`, its file moved out of `db/migrations`, and the 200 drafts put back to approved (`revertExport`).

- **The id rule** (`research/ids.ts`): a name only one row has keeps the plain slug. When several rows of one kind share a name, the one that ranks first on its own keeps it and the rest get a suffix saying what differs. Items: a legendary or pearlescent weapon, shield or grenade mod first, then the others, then class mods, then artifacts; a weapon's suffix is its subtype, a class mod's `class-mod`, an artifact's `artifact`, plus the character when several of that kind share the name. Enemies, locations and missions: the base game first, the others get their DLC. Still equal: a number, in a fixed order. The name stays exactly as the game shows it. The slug (the page address) is the id. An enemy and an item may share an id: they are different tables.
- The existing drafts were given the new ids (21 drafts: the Robot Revolution turret, Cobra combat rifle, Defender, Ogre and Sniper class mods, and the 16 element artifacts). Each was unapproved for the change and needs approving again.
- **Finding the published row** no longer goes by name when the name is shared: only the id counts.
- **Batch check**: two entries with one id in the same table is a problem ("… both use the id gatling-turret in catalogue.enemies"), and the clash check tells entries apart by their plan, not their id.
- **Draft panel**: a red "the id clashes" box when another draft uses the same id, or the name is shared and the id is not the one the rule gives. Batch Approve leaves those drafts, marked needs attention.
- **Drops and mission enemies by name**: when two share the name, the one from the same DLC as the draft that names it wins, then the base game's. A row taken out of the Library does not count, even though its draft stays stored: Robot Revolution's Gatling Turret was removed on purpose, so a Robot Revolution mission naming it gets the base game's `gatling-turret`.
- **Items need a schema change**: `catalogue.items` has `UNIQUE (game_id, name)`, which the game's own names break (two Cobras, two Defenders, four artifacts called Corrosive). That constraint is dropped or replaced in the database repo before items are migrated.

## Names the pages use, and rows added by hand (2026-12-07)

A check of every name in the approved item drops and mission enemy lists found 49 that matched no draft and no catalogue row, so those links would have been held back.

- **Name mappings** (`sql/ref-aliases.ts`): the pages' name for an enemy, location or mission the Library calls something else, checked by the operator. Crawmerax is Crawmerax the Invincible, Kyros and Typhon are the Commanders, Dr. Ned is Ned, Mr. Shank is Shank, Pumpkinhead is Pumpkin Head, the plural "Bandit Raiders" and "Psychos" are the singular rows, Chemical Trooper, Shock Trooper and Pyro are the Lance ones, Moe & Marley is both, Salt Flats is The Salt Flats, CoD: Corporal is Circle of Duty: Corporal, and so on. `resolveRefs` looks a name up through them; the drafts keep the pages' wording, so nothing needs approving again.
- **Add a row** (Library toolbar, `manual-rows.ts`): an enemy, location or mission the extract has no record of. It lives in `manual_rows` as well as `candidates`, so an extract import puts it back. It has no extract evidence: the facts prompt says so, and its DLC comes from the pages. It shows as "Added by hand". Twelve zones were added this way: Arid Badlands, Rust Commons East and West, Sunken Sea, Craw's Lair, Crimson Armory, Road's End, Deep Fathoms, The Ridgeway, Lockdown Palace, Circle of Duty and The Backdoor.
- Left unlinked on purpose, held back with a note: groups and factions (Crimson Lance, Claptrap, Omega Assassins), chests, the ships of I've Got A Sinking Feeling, and enemies removed from the Library or never in it (Badass Desperado, Mad Mel, Skar, Motorhead, the Rakk Hive, Undead Ned-Trap), plus Hidden Basement.

## Shared parts settle on one version per batch (2026-12-07)

A part row (shotgun sight 1, the Eridian body 1) is shared by every item of its type, but each item's draft describes it from that item's pages. The first weapons batch had 166 "both change catalogue.parts … differently" problems: one page gives the manufacturer and the rest leave it blank, summaries are worded differently, and stat lines are rounded differently (the Jackal's page has "2.2x Zoom" where four other shotguns' pages have "2.0x").

`sql/shared-parts.ts` settles each shared part before the batch is checked: each column takes the value most drafts give (blanks not counted; on a tie a summary takes the shortest, since a shared part wants the general wording), and a part's stat lines are settled as one list, the one most drafts give, so lines from different pages are never mixed. Entries are taken in id order. The batch notes say how many parts were settled. The per-row preview on the Queue screen still shows each draft's own description of its parts; the batch file writes the settled one.

Checked on a scratch copy with the 149 queued weapons: 72 shared parts settled, 0 problems, 14,167 statements (149 items and card images, 273 drops, 2,162 parts, 6,112 stat lines). Held back as agreed: Lance Chest, Badass Desperado, Destroyer Chest, Crimson Lance, Rakk-Trap Hive, Hidden Basement.

## Card rules checked before Test (2026-12-07)

The weapons test failed on `item_rolls_type_check`: the 11 Eridian weapons' cards have no magazine, because Eridian guns recharge. The catalogue rule now leaves magazine optional on a weapon card (still above 0 when given); `_STRUC_tables`, `_STRUC_comments` and `schema.sql` were changed in the database repo, and the operator resets the migrations.

- `rollProblems` (`migrate/pipeline.ts`) checks every card in a batch against the catalogue's card rules (which numbers each type fills and leaves empty, the lowest values, projectiles, the multiplier) and that a new item's card element is one of its elements (`item_rolls_element_fkey`). A card that breaks one is a "before export" problem, not a failed test.
- That check found two more: Kyros' Power's card read as shock and Firebomb's as explosive, while both pages (and the agent, in its notes) gave explosive and incendiary. The card image reader had misread the element icon. Both drafts were corrected and need approving again.
- Write draft now keeps a card's numbers but not an element the item does not have: the agent's element wins, or the item's only element, or none.
- On a scratch copy with the 149 weapons, the app's own Test migration passed on 5433 with the changed structure files.

## Shields, grenade mods, class mods and artifacts pre-checked (2026-12-07)

Before the operator queued the last four groups, the whole batch (105 items) was built and tested on 5433 from a scratch copy. It found three drafts the catalogue would refuse:

- Longbow and Proximity Mine: the card reading put "Grenade Damage 212" in a text line, so the card had no damage, and it replaced the agent's roll, which had 212. Corrected to 212. Write draft now fills a number the card reading left empty from the agent's roll for the same card, and drops a card still missing a number its kind needs, with a note.
- The generic Shield title had no subtype; every shield needs one. Set to standard (Shield is the plain shield's title).
- `itemProblems` (`migrate/pipeline.ts`) checks items against `items_subtype_check`, `items_character_check` and `items_projectile_check`, as `rollProblems` does for cards, so these show before Test.

With the corrections, the 105 items tested clean on 5433: 2,358 statements, two drop sources held back as agreed (Skar, Omega Assassins).

## Red and white flavour text (2026-12-08)

Eight flavour lines were stored as white: The Sentinel, The Dove and the six Eridian weapons. All eight are red text. A page's text lost the wiki's red colour, so the agent fell back on "red text is the legendary line". Carnage had no line at all: its page never prints "Holy crap! It shoots rockets!", the white line its barrel adds to the card.

- `htmlToText` keeps the wiki's red (the `text-flavor` template or an inline red colour) as `[red text: …]`. Pages captured from now on carry it; stored captures keep their text until recaptured.
- The Write draft prompt and the `item_flavours.kind` comment (`STRUC_comments`) say red is the special line of a unique or legendary item at any rarity, and white only a line shown in white, such as a part's or title's line on a generic gun (Carnage). Never white because the item is not legendary.
- The nine drafts were corrected, approved again and exported as `DATA_bl1_cannon_and_8_more`: 9 statements.
- `settleSharedParts` now lets a published part's other items vote: each published item outside the batch counts once for the published version (columns and stat list). Without it, the nine weapons alone re-settled shared Eridian parts and a stock's stat lines away from what the whole weapons batch had settled.
