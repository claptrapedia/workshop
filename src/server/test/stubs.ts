import fs from 'node:fs'
import path from 'node:path'

/**
 * Stub `claude` and `codex` CLIs for tests. The stub reads the prompt on stdin and answers
 * from files in a replies folder: find.json for Find pages, facts.json for the facts step,
 * prose.json for the prose step, other.txt for anything else. FAIL_ALL=1 makes both fail.
 * The last prompt each reply answered is saved beside it, as prose.json.prompt and so on.
 */
export function installStubAgents(root: string): { replies: string; reply: (name: string, value: unknown) => void } {
  const bin = path.join(root, 'bin')
  const replies = path.join(root, 'replies')
  fs.mkdirSync(bin, { recursive: true })
  fs.mkdirSync(replies, { recursive: true })
  const pick = `
input=$(cat)
dir="${replies}"
if [ "$FAIL_ALL" = "1" ]; then echo "stub failure for test" >&2; exit 4; fi
case "$input" in
  *"Find the pages"*) file="$dir/find.json" ;;
  *"Decide the facts only"*) file="$dir/facts.json" ;;
  *"catalogue prose"*) file="$dir/prose.json" ;;
  *"Decide the enemy facts"*|*"Decide the location facts"*|*"Decide the mission facts"*) file="$dir/other-facts.json" ;;
  *"write the long description"*|*"Write the description"*) file="$dir/base.json" ;;
  *) file="$dir/other.txt" ;;
esac
if [ ! -f "$file" ]; then echo "no stub reply for this prompt" >&2; exit 5; fi
printf '%s' "$input" > "$file.prompt"
`
  const claude = `#!/bin/sh
model="claude-sonnet-5-5"
${pick}
python3 -c 'import json,sys; print(json.dumps({"type":"result","subtype":"success","is_error":False,"result":open(sys.argv[1]).read(),"modelUsage":{sys.argv[2]:{}}}))' "$file" "$model"
`
  const codex = `#!/bin/sh
out=""
while [ $# -gt 0 ]; do if [ "$1" = "-o" ]; then out="$2"; fi; shift; done
${pick}
echo "model: gpt-6.2-sol" >&2
cp "$file" "$out"
`
  fs.writeFileSync(path.join(bin, 'claude'), claude, { mode: 0o755 })
  fs.writeFileSync(path.join(bin, 'codex'), codex, { mode: 0o755 })
  process.env.PATH = `${bin}:/usr/bin:/bin`
  return {
    replies,
    reply: (name, value) => fs.writeFileSync(path.join(replies, name), typeof value === 'string' ? value : JSON.stringify(value)),
  }
}

/** A small published vocabulary, the shape the catalogue returns. */
export const TEST_VOCAB = {
  manufacturers: [{ id: 'maliwan', name: 'Maliwan' }, { id: 'jakobs', name: 'Jakobs' }, { id: 'anshin', name: 'Anshin' }, { id: 'dahl', name: 'Dahl' }],
  elements: [{ id: 'incendiary', name: 'Incendiary' }, { id: 'shock', name: 'Shock' }, { id: 'corrosive', name: 'Corrosive' }, { id: 'explosive', name: 'Explosive' }],
  rarities: [{ id: 'common', name: 'Common' }, { id: 'legendary', name: 'Legendary' }],
  itemSubtypes: [
    { id: 'smg', item_type_id: 'weapon', name: 'SMG' },
    { id: 'repeater-pistol', item_type_id: 'weapon', name: 'Repeater Pistol' },
    { id: 'healing', item_type_id: 'shield', name: 'Healing' },
    { id: 'transfusion', item_type_id: 'grenade-mod', name: 'Transfusion' },
  ],
  characters: [{ id: 'lilith', name: 'Lilith', class_id: 'siren' }, { id: 'roland', name: 'Roland', class_id: 'soldier' }],
  dlcs: [{ id: 'general-knoxx', name: 'The Secret Armory of General Knoxx' }],
  pools: [{ id: 'smg', name: 'SMG' }],
  partSlots: [{ id: 'body', item_type_id: 'weapon', name: 'Body' }, { id: 'barrel', item_type_id: 'weapon', name: 'Barrel' }, { id: 'accessory', item_type_id: 'weapon', name: 'Accessory' }],
  cardStats: [{ id: 'accuracy', name: 'Accuracy' }, { id: 'fire-rate', name: 'Fire Rate' }, { id: 'magazine', name: 'Magazine' }],
  effects: [{ id: 'ignite', name: 'Ignite' }],
  families: [{ id: 'bandit', name: 'Bandit' }],
  ranks: [{ id: 'badass', name: 'Badass' }],
  actionSkills: [{ id: 'phasewalk', character_id: 'lilith', name: 'Phasewalk' }],
  skillTrees: [{ id: 'controller', character_id: 'lilith', name: 'Controller' }],
  skills: [{ id: 'mind-games', character_id: 'lilith', tree_id: 'controller', name: 'Mind Games', points: 5 }],
  keywords: [{ keyword: 'ignite' }],
}
