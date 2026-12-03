# Claptrapedia Workshop

A local app for maintaining the [Claptrapedia](https://claptrapedia.com) Borderlands catalogue. It turns the Borderlands 1 Enhanced extract, the Borderlands Wiki and LootLemon into reviewed catalogue changes, then writes tested PostgreSQL migrations into the database checkout.

`SPEC.md` is what the app does. `BUILD-NOTES.md` is how it was built and what to know when testing it.

## Run it

```sh
command pnpm install
pnpm dev
```

`pnpm dev` serves `http://127.0.0.1:7914` and opens it. The first screen asks for `extract-20261110-124546-348467.zip`.

The workshop reads `.env` (copy `.env.example`):

| Variable | What it is |
| --- | --- |
| `CLAPTRAPEDIA_DATABASE_DIR` | The database repo checkout. Migrations are written to its `db/migrations`. |
| `CLAPTRAPEDIA_SITE_DIR` | The site repo. Card images are copied to its `public/img`. |
| `CLAPTRAPEDIA_DATABASE_URL` | The catalogue database on `127.0.0.1:5432`, read to compare drafts with what is published. |
| `CLAPTRAPEDIA_TEST_DATABASE_URL` | The disposable test database on `127.0.0.1:5433`, started and removed for each migration test. |

It needs Node 26.13.1, Docker with the `claptrapedia-postgres:17.2` image (built from the database repo's `Dockerfile` if missing), and the `claude` and `codex` CLIs, logged in.

## The loop

1. **Library**: upload the zip, check the working set, delete duds, rename, correct a bucket.
2. **Find pages** on an item, or run it over a group: the selected agent stores the wiki and LootLemon URLs. A page another item already has goes in the page library, and both use it from there.
3. **Fetch** each page (or **Open** it and send a selection with the extension).
4. **Write draft**: the agent decides the facts from the extract and the captures, then writes the prose.
5. **Approve**, then **Add to queue**.
6. **Queue**: preview the SQL, **Test migration** (5433), **Export** (writes the tested file), and **Apply locally** when you want your 5432 catalogue migrated.

Runs (**Run**, **Start from here**, **Find pages**, **Check for updates**) do steps 2 to 4 across many items and can be left running.

## Export order

Items link to the enemies, locations and missions they drop from, so those rows have to be in the catalogue first. Only the order of **Add to queue** and **Export** matters; Find pages and drafts can be done in any order.

1. **Enemies**: every family, bosses and named enemies included.
2. **Locations**
3. **Missions**: after enemies, so each mission gets its "enemies you fight" links.
4. **Items**: weapons, shields, grenade mods, class mods, artifacts and the rest, in any order between types.
5. **Base descriptions** (manufacturers, elements, skills and so on): any time. They only fill in empty descriptions on rows that already exist.

There is no order within a group. If something goes out of order, nothing breaks: the batch notes the drop or mission links it left out, and re-approving and queueing that item later adds just those links.

## The Chrome extension

`src/extension` is Claptrapedia Page Capture. Open `chrome://extensions`, turn on Developer mode, **Load unpacked**, choose `src/extension`, pin it, and reload the workshop tab. Details are in `src/extension/README.md` and on the Sources screen.

## Tests

```sh
pnpm test                    # store and rules, about 30 seconds
WORKSHOP_LIVE=1 pnpm test    # also the live wiki and LootLemon proofs
```

The migration test needs Docker and a free port 5433; it skips itself otherwise.
