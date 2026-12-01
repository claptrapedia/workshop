# Workshop UI guide

This file is for a visual design pass. It shows the content that will be on screen and how it is arranged. The data is shaped like the real workshop and uses real Borderlands 1 names. It is not the live catalogue, and it is not the specification. Behaviour, rules and what may be written live in `SPEC.md`.

Design the workshop's own screens. The folder `agents/ui` is colour, type, density and the dark feel only. Do not copy its layout, its content, or its components.

Dark chrome. Colour belongs to the data: rarity, element, status, and the selected agent. Leave the surrounding UI dark.

Rarity colours: common white, uncommon green, rare blue, epic purple, legendary orange, pearlescent a pale cyan. Element colours: incendiary orange, shock blue, corrosive green, explosive yellow.

## Always on screen

After the zip is uploaded, every screen has the same top:

1. A header: `Borderlands 1`, and an agent switch set to `Claude Code`. The other choice is `Codex`.
2. The work bar. One bar for the whole app. Nothing else on any screen is a progress bar, a second spinner row, or a toast stack.
3. One status line under the bar. A toggle opens the recent lines in place. `Open log` is the way to the full record.

Clicking a row, a tab, or Settings does not change the bar. The bar stays where it is and keeps its label.

While a run is going, the bar also shows `Current`, `Pause` and `Cancel`, and the counts `18 done · 2 skipped · 184 left`.

### Idle

Bar empty. Status line: `Hellfire renamed.`

### Working

Bar about two thirds full. Label: `Fetching the Hellfire wiki page`. Status line: `Hellfire · finding pages · 2 URLs stored`.

### Failed step, run still going

Bar still moving. Status line, in the error colour: `Hellfire · capture failed · LootLemon`. The toggle reveals three older lines. The run has already moved on. There is no modal blocking the screen.

### Recent lines, once the toggle is open

| Level | Line |
| --- | --- |
| success | Hellfire renamed. |
| note | The Clipper · wiki unchanged, skipped. |
| warning | Healing Shield · LootLemon showed a check. Open is the way through. |
| error | Transfusion · both agents failed while writing the draft. |
| success | Catalyst exported · `20261129143000_DATA_bl1_catalyst.sql` |

`Open log` is a plain reading screen of `activity.jsonl`. Show the same five events with a time, the level, and a `detail` block on the error only. The detail is the CLI output, not a summary. A `Copy` control sits on that block.

## Splash

The only screen before a zip is uploaded. No list, no settings, no run.

Title: `Claptrapedia Workshop`. One line: `Upload the Borderlands 1 Enhanced extract.` One file button. The work bar is idle and the status line is empty.

A rejected file replaces the status line: `This zip is not extract-20261110-124546-348467. The manifest status was incomplete.`

## Library

The home screen. A search field, then four status chips: `Not started`, `Drafted`, `Exported`, `Needs attention`. Search text in the sample: empty.

Groups are collapsed to a header plus a count of `done / needs attention / total`, except Weapons, which is open, and SMGs, which is open inside it.

| Group | Count |
| --- | --- |
| Weapons | 40 / 3 / 203 |
| SMGs | 6 / 1 / 16 |
| Repeater pistols | 4 / 0 / 22 |
| Shields | 2 / 1 / 49 |
| Grenade mods | 1 / 0 / 11 |
| Class mods | 0 / 0 / 47 |
| Artifacts | 0 / 0 / 96 |
| Enemies | 1 / 0 / 515 |
| Locations | 0 / 0 / 91 |
| Missions | 0 / 0 / 230 |

Bone Head's row shows the picture at `borderlands/enemies/bandits/bone-head.png`. An enemy with no file has the same quiet dash as an item.

Class mods and artifacts show a second level for Roland, Lilith, Mordecai and Brick. Sample under Lilith: `Catalyst`, `Shock`.

SMG rows:

| Image | Name | Meta | Status |
| --- | --- | --- | --- |
| card | Hellfire | Maliwan · Legendary · Incendiary | Exported |
| card | Typhoon | Maliwan · Legendary | Drafted |
| none | Bitch | Hyperion · Legendary | Not started |

Repeater pistol row, for the needs-attention sample: `The Clipper`, S&S, with a `Needs attention` chip. A `Duplicate` chip on a fourth SMG row named `Hellfire`, pointing at `Removed`. Do not design a merge button.

Hellfire's row uses the orange rarity chip and the incendiary chip. The image is a gun card, or a flat placeholder with the path `borderlands/weapons/hellfire.png` when the file is missing. A missing image is a quiet dash, not a broken icon.

`Removed` is a group at the bottom with two rows and a `Restore` control on each: `Elemental Artifact` and `under water`.

## Item

Opened from Hellfire. The list stays available. Opening this screen does not change the work bar.

Title: `Hellfire`. Under it, the extract name in muted type: `Hellfire`. A text field labelled `Name`, a `Save` and a `Cancel`. Helper line: `The id stays hellfire. A later run will not put the old name back.`

Chips: `Weapon`, `SMG`, `Maliwan`, `Legendary`, `Incendiary`, `Base game`. `Change image` and `Refresh images` sit by the card.

Three columns, in this order:

**Draft.** Editable. Summary: `A Maliwan SMG that sets enemies alight and lets the fire jump.` Description: two short paragraphs on how the fire spreads and why the player uses it. Notes: `The splash can hit the shooter at very short range.` Empty notes, on another item, are a line that says `No notes.` and no text area full of placeholder lorem.

**Game data.** Read-only. Labelled rows, not a raw JSON dump: asset path `gd_weap_patrol_smg.Title.TitleM_Maliwan1_Plague`, PartName `Hellfire`, manufacturer Maliwan, type SMG. A disclosure opens the original fields.

**Sources.** Two item pages, then the shared pages that apply.

| Page | State |
| --- | --- |
| Wiki · Hellfire (Borderlands) | Fetched |
| LootLemon · hellfire-bl1 | Extension |
| Shared · Incendiary · element | Fetched |
| Shared · Maliwan · manufacturer | Fetched |

`Fetched` and `Extension` are buttons. They open the capture modal. They do not print the page into the list. `Share with` sits on an item URL. The shared rows link to their scope and have no include or exclude control.

`Find pages`, `Write draft`, `Approve` and `Unapprove` are the item actions. A run of this item is `Run Hellfire`. `Start from here` is on the group, not buried in a menu.

## Capture modal

Title: `LootLemon · hellfire-bl1`. A `Copy` button. The body is the stored article text, monospaced, wrapping, long enough to scroll. No editor, no save, no confirm. Closing the modal returns to the item.

## Needs attention

The same library, with the `Needs attention` chip on. The Clipper is the sample row. Opening it shows one error panel: step `writing the draft`, URL blank, and the full CLI output. `Copy` is on that panel. The work bar, if a run is still going, does not jump to this row unless `Current` is used.

## Queue and SQL

A queue of two approved drafts: Hellfire and the Healing Shield. Each row shows the name and `Preview SQL`. The preview is a short SQL block for that item only, with the id `hellfire` visible. `Test migration` and `Export` sit above the list. `Apply locally` is present and visually secondary. The work bar labels `Testing the migration` while the test runs, then the status line reads `Test passed. Export writes the file and does not migrate port 5432.`

## Settings

Four controls, in this order:

- `Export snapshot`. No confirm. Status line after it: `Snapshot downloaded.`
- `Import snapshot`. A confirm dialog whose body says the workshop goes back to that snapshot and later work is discarded.
- `Clear generated work`. Short copy: drafts, the queue, agent caches and export history. The extract, captures and renames stay.
- `Reset app`. Large, red. A field that asks for the word `CONFIRM`.

## What not to put on screen

No second progress bar on a card, a group, or a dialog. No dashboard of charts. No drop chance, no percent, no token counter, no page-size badge. No include, always, or never switch. No pasted-evidence editor. No website JSON preview. The capture text stays in the modal.
