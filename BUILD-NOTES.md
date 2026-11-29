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
