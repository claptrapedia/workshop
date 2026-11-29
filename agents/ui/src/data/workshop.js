export const GAME = {
  id: "borderlands",
  name: "Borderlands 1",
  release: "Borderlands 1 Enhanced",
  releaseLabel: "Enhanced",
};

export const EXTRACT = {
  id: "extract-20261110-124546-348467",
  short: "extract-20261110-124546",
  extractor: "0.3.2",
  formatVersion: 1,
  status: "complete",
  created: "10 Nov 2026",
  candidates: "1,115",
};

export const AGENTS = [
  {
    id: "claude",
    name: "Claude Code",
    model: "Sonnet 5.5",
    effort: "medium",
    cli: "claude -p",
    role: "Primary",
    accent: "#FF8A3D",
  },
  {
    id: "codex",
    name: "Codex",
    model: "GPT Sol 6.2",
    effort: "medium",
    cli: "codex exec",
    role: "Reserve",
    accent: "#7DD3FC",
  },
];

export const RARITY = {
  Common: "#E6EDF5",
  Uncommon: "#3BE07A",
  Rare: "#2E9BFF",
  Epic: "#A855F7",
  Legendary: "#FF8A1F",
  Pearlescent: "#7DF9FF",
};

export const ELEMENT = {
  Incendiary: "#FF4D1A",
  Shock: "#3EC8FF",
  Corrosive: "#A5FF00",
  Explosive: "#FFD400",
};

export const STATUS = {
  "Not started": "#9FABBC",
  Drafted: "#3EC8FF",
  Exported: "#A5FF00",
  "Needs attention": "#FFD400",
};

export const WORK = {
  bar: {
    mode: "working",
    label: "Fetching the Hellfire wiki page",
    counts: "18 done · 2 skipped · 184 left",
    current: "hellfire",
    progress: 0.66,
  },
  line: { level: "error", text: "Hellfire · capture failed · LootLemon" },
};

export const ACTIVITY = [
  {
    time: "14:31:07",
    level: "success",
    text: "Hellfire renamed.",
    detail: null,
  },
  {
    time: "14:29:44",
    level: "note",
    text: "The Clipper · wiki unchanged, skipped.",
    detail: null,
  },
  {
    time: "14:28:02",
    level: "warning",
    text: "Healing Shield · LootLemon showed a check. Open is the way through.",
    detail: null,
  },
  {
    time: "14:24:51",
    level: "error",
    text: "Transfusion · both agents failed while writing the draft.",
    detail: `$ claude -p --output-format json --model sonnet-5.5 --effort medium
{"type":"result","subtype":"error_max_turns","is_error":true,"num_turns":12,
 "result":"I could not finish the draft: the captured page lists two damage values and neither is marked as the card value."}
exit code 1

--- Codex fallback ---
$ codex exec --model gpt-sol-6.2
Error: model 'gpt-sol-6.2' is not available for this account.
Available: gpt-sol-6.0, gpt-sol-6.1
exit code 1`,
  },
  {
    time: "14:22:18",
    level: "success",
    text: "Catalyst exported · 20261129143000_DATA_bl1_catalyst.sql",
    detail: null,
  },
];

export const ROWS = {
  hellfire: {
    id: "hellfire",
    name: "Hellfire",
    extractName: "Hellfire",
    meta: "Maliwan · SMG",
    status: "Exported",
    rarity: "Legendary",
    element: "Incendiary",
    imagePath: "borderlands/weapons/hellfire.png",
    chips: ["Weapon", "SMG", "Maliwan", "Legendary", "Incendiary", "Base game"],
    fields: [
      ["asset path", "gd_weap_patrol_smg.Title.TitleM_Maliwan1_HellFire"],
      ["PartName", "HellFire"],
      ["manufacturer", "Maliwan"],
      ["item type", "weapon"],
      ["subtype", "smg"],
      ["rarity", "legendary"],
      ["element", "incendiary · x3–x4"],
      ["dlc", "base game"],
    ],
    raw: [
      {
        kind: "object",
        path: "gd_weap_patrol_smg.Title.TitleM_Maliwan1_HellFire",
        fields: [
          ["class", "WeaponNamePartDefinition"],
          ["PartName", "HellFire"],
          ["balance", "balance_maliwan_3_legendary"],
          ["rarity", "Rarity_Legendary"],
          ["element", "Incendiary"],
          ["projectiles", "1"],
        ],
      },
      {
        kind: "identity",
        path: "identity:object:gd_weap_patrol_smg.title.titlem_maliwan1_hellfire",
        fields: [
          ["identity_status", "asset_evidence"],
          ["names[0]", "Hellfire"],
          ["names[1]", "HellFire"],
        ],
      },
    ],
    draft: {
      summary: "A Maliwan SMG that sets enemies alight and lets the fire jump.",
      description: `The Hellfire trades raw damage for a burn that keeps working after the burst. Rounds carry a high incendiary rating, so a target that survives the magazine usually dies to the fire a few seconds later.

Accuracy holds up past the range most SMGs fall apart at, which makes it the gun players keep equipped when a firefight turns into a retreat.`,
      notes: "The splash can hit the shooter at very short range.",
    },
    sources: [
      {
        id: "wiki-hellfire",
        page: "Wiki · Hellfire (Borderlands)",
        site: "Borderlands Wiki",
        url: "https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)",
        state: "Fetched",
        scope: null,
        signal: "revision 2841993",
        capture: [
          "{{Infobox weapon",
          "| name         = Hellfire",
          "| manufacturer = Maliwan",
          "| type         = Submachine gun",
          "| rarity       = Legendary",
          "| element      = Incendiary",
          "| damage       = 41 – 76",
          "| accuracy     = 88.5",
          "| fire rate    = 8.3",
          "| magazine     = 60",
          "}}",
          "",
          "The '''Hellfire''' is a legendary submachine gun manufactured",
          "by [[Maliwan]]. It is obtained from [[Bone Head]] in",
          "[[Skag Gully]], and from the Crimson Lance chests in the",
          "[[Crimson Fastness]].",
          "",
          "== Usage ==",
          "The incendiary effect spreads to nearby targets, so a burst",
          "into a group keeps burning after the trigger is released.",
        ].join("\n"),
      },
      {
        id: "lootlemon-hellfire",
        page: "LootLemon · hellfire-bl1",
        site: "LootLemon",
        url: "https://www.lootlemon.com/weapon/hellfire-bl1",
        state: "Extension",
        scope: null,
        signal: "ETag 8f2c · fact hash 4a91be",
        capture: [
          "Hellfire",
          "Legendary Submachine Gun",
          "",
          "Manufacturer   Maliwan",
          "Rarity         Legendary",
          "Element        Incendiary",
          "",
          "Card",
          "  Damage          41 – 76",
          "  Accuracy        88.5",
          "  Fire rate       8.3",
          "  Magazine        60",
          "  Element         x3 – x4",
          "",
          "Parts",
          "  Body            Maliwan body 3",
          "  Barrel          Maliwan barrel (Hellfire)",
          "  Grip            Maliwan grip",
          "  Stock           Dahl stock",
          "  Sight           Hyperion sight",
          "  Accessory       none",
          "",
          "Red text",
          "  Some people just want to watch the world burn.",
          "",
          "Sources",
          "  Bone Head             Skag Gully          dedicated",
          "  Crimson Lance chest   Crimson Fastness    world pool",
          "  SMG world pool        all sources         pool",
          "",
          "Notes",
          "  The burn keeps ticking after the target stops moving.",
          "  Splash damage can hit the shooter at very short range.",
          "",
          "Updated 2 Nov 2026",
        ].join("\n"),
      },
      {
        id: "shared-incendiary",
        page: "Shared · Incendiary · element",
        site: "Borderlands Wiki",
        url: "https://borderlands.fandom.com/wiki/Incendiary",
        state: "Fetched",
        scope: "element · incendiary",
        signal: "revision 2839981",
        capture: [
          "Incendiary is one of the four elements in Borderlands.",
          "A target set alight takes damage over time, and the burn",
          "can spread to a nearby target.",
          "",
          "Tech rating runs x1 to x4 on a weapon card.",
        ].join("\n"),
      },
      {
        id: "shared-maliwan",
        page: "Shared · Maliwan · manufacturer",
        site: "Borderlands Wiki",
        url: "https://borderlands.fandom.com/wiki/Maliwan",
        state: "Fetched",
        scope: "manufacturer · maliwan",
        signal: "revision 2841020",
        capture: [
          "Maliwan is a manufacturer of energy weapons.",
          "Its guns fire projectiles rather than hitscan rounds,",
          "and its barrels carry the element printed on the card.",
        ].join("\n"),
      },
    ],
  },

  typhoon: {
    id: "typhoon",
    name: "Typhoon",
    extractName: "Typhoon",
    meta: "Maliwan · SMG",
    status: "Drafted",
    rarity: "Legendary",
    fields: [
      ["PartName", "Typhoon"],
      ["manufacturer", "Maliwan"],
      ["item type", "weapon"],
      ["subtype", "smg"],
      ["rarity", "legendary"],
    ],
    raw: [],
    draft: null,
    sources: [],
  },

  bitch: {
    id: "bitch",
    name: "Bitch",
    extractName: "Bitch",
    meta: "Hyperion · SMG",
    status: "Not started",
    rarity: "Legendary",
    fields: [
      ["PartName", "Bitch"],
      ["manufacturer", "Hyperion"],
      ["item type", "weapon"],
      ["subtype", "smg"],
      ["rarity", "legendary"],
    ],
    raw: [],
    draft: null,
    sources: [],
  },

  "hellfire-dlc": {
    id: "hellfire-dlc",
    name: "Hellfire",
    extractName: "Hellfire",
    meta: "dlc3 path · duplicate of the base-game row",
    status: "Not started",
    duplicate: "Removed",
  },

  "the-clipper": {
    id: "the-clipper",
    name: "The Clipper",
    extractName: "The Clipper",
    meta: "S&S · Repeater pistol",
    status: "Needs attention",
    rarity: "Rare",
    fields: [
      ["PartName", "The Clipper"],
      ["manufacturer", "S&S"],
      ["item type", "weapon"],
      ["subtype", "repeater-pistol"],
      ["rarity", "rare"],
    ],
    raw: [],
    draft: null,
    sources: [
      {
        id: "wiki-clipper",
        page: "Wiki · The Clipper",
        site: "Borderlands Wiki",
        url: "https://borderlands.fandom.com/wiki/The_Clipper",
        state: "Fetched",
        scope: null,
        signal: "revision 2842117",
        capture: [
          "The Clipper is a repeater pistol manufactured by S&S.",
          "Card damage is listed twice on the captured page,",
          "once for the level 24 roll and once for the level 28 roll.",
        ].join("\n"),
      },
    ],
    error: {
      step: "writing the draft",
      url: "",
      detail: `$ claude -p --output-format json --model sonnet-5.5 --effort medium
{"type":"result","subtype":"error_max_turns","is_error":true,"num_turns":9,
 "result":"I could not finish the draft: the captured page lists two damage values and neither is marked as the card value."}
exit code 1

--- Codex fallback ---
$ codex exec --model gpt-sol-6.2
Error: model 'gpt-sol-6.2' is not available for this account.
Available: gpt-sol-6.0, gpt-sol-6.1
exit code 1`,
    },
  },

  "healing-shield": {
    id: "healing-shield",
    name: "Healing Shield",
    extractName: "Healing Shield",
    meta: "Anshin · Shield · healing",
    status: "Drafted",
    rarity: "Uncommon",
    fields: [
      ["PartName", "Healing Shield"],
      ["manufacturer", "Anshin"],
      ["item type", "shield"],
      ["subtype", "healing"],
      ["rarity", "uncommon"],
    ],
    raw: [],
    draft: {
      summary: "An Anshin shield that gives health back while it holds.",
      description:
        "Health returns over time as long as the shield is not broken, so a player who breaks contact for a few seconds comes back with more than they left with.",
      notes: "",
    },
    sources: [],
  },

  catalyst: {
    id: "catalyst",
    name: "Catalyst",
    extractName: "Catalyst",
    meta: "Lilith · Class mod",
    status: "Not started",
    rarity: "Rare",
    fields: [
      ["PartName", "Catalyst"],
      ["character", "Lilith"],
      ["item type", "class-mod"],
      ["rarity", "rare"],
    ],
    raw: [],
    draft: null,
    sources: [],
  },

  shock: {
    id: "shock",
    name: "Shock",
    extractName: "Shock",
    meta: "Lilith · Artifact · shock",
    status: "Not started",
    rarity: "Rare",
    element: "Shock",
    fields: [
      ["PartName", "Shock"],
      ["character", "Lilith"],
      ["item type", "artifact"],
      ["element", "shock"],
    ],
    raw: [],
    draft: null,
    sources: [],
  },

  "bone-head": {
    id: "bone-head",
    name: "Bone Head",
    extractName: "Bone Head",
    meta: "bandit · named",
    status: "Drafted",
    fields: [
      ["PartName", "Bone Head"],
      ["family", "bandit"],
      ["kind", "named"],
      ["dlc", "base game"],
    ],
    raw: [],
    draft: null,
    sources: [],
  },
};

export function getRow(id) {
  return ROWS[id] || null;
}

export const LIBRARY = [
  {
    id: "weapons",
    label: "Weapons",
    hue: "#FF8A1F",
    done: 40,
    needs: 3,
    total: 164,
    open: true,
    children: [
      { id: "combat-rifle", label: "Combat rifle", done: 0, needs: 0, total: 20, rows: [] },
      { id: "eridian-weapon", label: "Eridian weapon", done: 0, needs: 0, total: 14, rows: [] },
      { id: "weapons-none", label: "No subtype", done: 0, needs: 0, total: 9, rows: [] },
      { id: "repeater-pistol", label: "Repeater pistol", done: 4, needs: 0, total: 29, rows: ["the-clipper"] },
      { id: "revolver", label: "Revolver", done: 0, needs: 0, total: 15, rows: [] },
      { id: "rocket-launcher", label: "Rocket launcher", done: 0, needs: 0, total: 20, rows: [] },
      { id: "shotgun", label: "Shotgun", done: 0, needs: 0, total: 22, rows: [] },
      { id: "smg", label: "SMG", done: 6, needs: 1, total: 14, open: true, rows: ["hellfire", "typhoon", "bitch", "hellfire-dlc"] },
      { id: "sniper-rifle", label: "Sniper rifle", done: 0, needs: 0, total: 21, rows: [] },
    ],
  },
  {
    id: "shields",
    label: "Shields",
    hue: "#3EC8FF",
    done: 2,
    needs: 1,
    total: 42,
    open: true,
    children: [
      { id: "shields-none", label: "No subtype", done: 2, needs: 1, total: 42, open: true, rows: ["healing-shield"] },
    ],
  },
  {
    id: "grenade-mods",
    label: "Grenade mods",
    hue: "#FFD400",
    done: 1,
    needs: 0,
    total: 11,
    children: [
      { id: "bouncing-betty", label: "Bouncing Betty", done: 0, needs: 0, total: 1, rows: [] },
      { id: "contact", label: "Contact", done: 0, needs: 0, total: 1, rows: [] },
      { id: "longbow", label: "Longbow", done: 0, needs: 0, total: 1, rows: [] },
      { id: "mirv", label: "MIRV", done: 0, needs: 0, total: 1, rows: [] },
      { id: "grenade-none", label: "No subtype", done: 1, needs: 0, total: 2, rows: [] },
      { id: "proximity-mine", label: "Proximity mine", done: 0, needs: 0, total: 1, rows: [] },
      { id: "rain", label: "Rain", done: 0, needs: 0, total: 1, rows: [] },
      { id: "rubberized", label: "Rubberized", done: 0, needs: 0, total: 1, rows: [] },
      { id: "sticky", label: "Sticky", done: 0, needs: 0, total: 1, rows: [] },
      { id: "transfusion", label: "Transfusion", done: 0, needs: 0, total: 1, rows: [] },
    ],
  },
  {
    id: "class-mods",
    label: "Class mods",
    hue: "#A855F7",
    done: 0,
    needs: 0,
    total: 46,
    characters: [
      { id: "brick", label: "Brick", done: 0, needs: 0, total: 11, rows: [] },
      { id: "lilith", label: "Lilith", done: 0, needs: 0, total: 11, rows: ["catalyst"] },
      { id: "mordecai", label: "Mordecai", done: 0, needs: 0, total: 11, rows: [] },
      { id: "class-none", label: "No character", done: 0, needs: 0, total: 1, rows: [] },
      { id: "roland", label: "Roland", done: 0, needs: 0, total: 12, rows: [] },
    ],
  },
  {
    id: "artifacts",
    label: "Artifacts",
    hue: "#A5FF00",
    done: 0,
    needs: 0,
    total: 16,
    characters: [
      { id: "brick-artifacts", label: "Brick", done: 0, needs: 0, total: 4, rows: [] },
      { id: "lilith-artifacts", label: "Lilith", done: 0, needs: 0, total: 4, rows: ["shock"] },
      { id: "mordecai-artifacts", label: "Mordecai", done: 0, needs: 0, total: 4, rows: [] },
      { id: "roland-artifacts", label: "Roland", done: 0, needs: 0, total: 4, rows: [] },
    ],
  },
  { id: "enemies", label: "Enemies", hue: "#FF0055", done: 1, needs: 0, total: 515, rows: ["bone-head"] },
  { id: "locations", label: "Locations", hue: "#00F0FF", done: 0, needs: 0, total: 91, rows: [] },
  { id: "missions", label: "Missions", hue: "#FF3DBE", done: 0, needs: 0, total: 230, rows: [] },
];

export const REMOVED = [
  {
    id: "elemental-artifact",
    name: "Elemental Artifact",
    reason: "six level paths folded onto Shock",
  },
  {
    id: "under-water",
    name: "under water",
    reason: "engine.watervolume is not a location",
  },
];

export const QUEUE = [
  {
    id: "hellfire",
    name: "Hellfire",
    kind: "items",
    change: "Update",
    tone: "ion",
    statements: 7,
    sql: `-- hellfire · items
INSERT INTO catalogue.items
  (id, game_id, dlc_id, slug, name, item_type_id, subtype_id,
   character_id, plain, projectile_min, projectile_max, summary, description)
VALUES
  ('hellfire', 'borderlands', NULL, 'hellfire', 'Hellfire', 'weapon', 'smg',
   NULL, false, 1, 1,
   'A Maliwan SMG that sets enemies alight and lets the fire jump.',
   'The Hellfire trades raw damage for a burn that keeps working after the burst.')
ON CONFLICT (id, game_id) DO UPDATE SET
  summary = EXCLUDED.summary,
  description = EXCLUDED.description;

-- hellfire · item_elements
INSERT INTO catalogue.item_elements
  (item_id, game_id, element_id, multiplier_min, multiplier_max)
VALUES ('hellfire', 'borderlands', 'incendiary', 3, 4)
ON CONFLICT (item_id, game_id, element_id) DO UPDATE SET
  multiplier_min = EXCLUDED.multiplier_min,
  multiplier_max = EXCLUDED.multiplier_max;

-- hellfire · item_stat_ranges
INSERT INTO catalogue.item_stat_ranges
  (item_id, game_id, card_stat_id, value_min, value_max)
VALUES
  ('hellfire', 'borderlands', 'accuracy', 88.0, 94.0),
  ('hellfire', 'borderlands', 'fire-rate', 8.3, 9.2),
  ('hellfire', 'borderlands', 'magazine', 42.0, 60.0)
ON CONFLICT (item_id, game_id, card_stat_id) DO UPDATE SET
  value_min = EXCLUDED.value_min,
  value_max = EXCLUDED.value_max;`,
  },
  {
    id: "healing-shield",
    name: "Healing Shield",
    kind: "items",
    change: "Insert",
    tone: "signal",
    statements: 3,
    sql: `-- healing-shield · items
INSERT INTO catalogue.items
  (id, game_id, dlc_id, slug, name, item_type_id, subtype_id,
   character_id, plain, projectile_min, projectile_max, summary)
VALUES ('healing-shield', 'borderlands', NULL, 'healing-shield', 'Healing Shield',
   'shield', 'healing', NULL, false, NULL, NULL,
   'An Anshin shield that gives health back while it holds.')
ON CONFLICT (id, game_id) DO UPDATE SET
  summary = EXCLUDED.summary;

-- healing-shield · item_rolls
INSERT INTO catalogue.item_rolls
  (item_id, game_id, level, capacity, recharge_rate, recharge_delay)
VALUES ('healing-shield', 'borderlands', 28, 412, 96.0, NULL)
ON CONFLICT (item_id, game_id) DO UPDATE SET
  capacity = EXCLUDED.capacity,
  recharge_rate = EXCLUDED.recharge_rate;`,
  },
];

export const EXPORT_TARGET = {
  file: "20261129143000_DATA_bl1_weapon_drops.sql",
  databaseDir: "/Users/keogh/Sites/claptrapedia/database",
  destination: "db/migrations/",
  siteDir: "/Users/keogh/Sites/claptrapedia/site",
  imageDir: "Workshop/src/data/img",
  testImage: "claptrapedia-postgres:17.2",
  testHost: "127.0.0.1:5433",
};