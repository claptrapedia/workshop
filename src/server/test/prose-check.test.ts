import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { internalNames, internalNamesIn } from '../../shared/prose-check.ts'
import type { ItemDraft } from '../../shared/draft.ts'

describe('internal game names in prose', () => {
  test('catches the forms the repeater and revolver drafts used', () => {
    assert.deepEqual(internalNamesIn('It always spawns with its own barrel, sight1 and mag1. Its material is nearly the same as Material_Maliwan_2.').sort(), ['Material_Maliwan_2', 'mag1', 'sight1'])
    assert.deepEqual(internalNamesIn('The accessory, acc5_Maliwan_Firehawk, is a variant.'), ['acc5_Maliwan_Firehawk'])
    assert.deepEqual(internalNamesIn('Its grade name is CustomWeap_MachinePistol_VladofRevenge.'), ['CustomWeap_MachinePistol_VladofRevenge'])
    assert.deepEqual(internalNamesIn('A repeater built with body5 is a machine pistol.'), ['body5'])
    assert.deepEqual(internalNamesIn('Compared with Barrel 4, it gives +100% fire rate.'), ['Barrel 4'])
    assert.deepEqual(internalNamesIn('It has the handling of the fourth barrel.'), ['fourth barrel'])
    assert.deepEqual(internalNamesIn('An x4 Aries needs body 3, magazine 3 and barrel 3 or 4.').sort(), ['barrel 3', 'body 3', 'magazine 3'])
    assert.deepEqual(internalNamesIn('See gd_weap_repeater_pistol.title.titlem_maliwan1_firehawk for it.'), ['gd_weap_repeater_pistol.title.titlem_maliwan1_firehawk'])
  })

  test('leaves player-facing text alone: patch versions, model names, named parts, card numbers', () => {
    for (const ok of [
      'Patch v1.3.0 (25 February 2010) raised its damage from 0.9 to 1.0.',
      'Version 1.3.0 lowered its recoil.',
      'The model name varies between TMP88, TMP88.2 and TMP88.3.',
      'It can spawn with the Invader sight or the Masher accessory, and the Stabilized prefix.',
      'Its magazines hold 2, 3 or 6 rounds, and a six-shot magazine is common.',
      'Built on the TMP body, it fires 7 projectiles per shot at x4.',
      "S&S Munitions' top-grade material adds +600% knockback.",
    ]) assert.deepEqual(internalNamesIn(ok), [], ok)
  })

  test('a draft lists each field that leaks, including flavour, prefix and part lines', () => {
    const draft = {
      kind: 'item', summary: 'A Maliwan revolver.', description: 'Uses sight1.', notes: null,
      flavours: [{ kind: 'red', quote: 'Mad as a box of frogs', summary: 'Explosive zig-zag bullets.', description: 'From acc5_Madjack.', notes: null, self: false }],
      prefixes: [{ name: 'Cobalt', summary: 'Comes from the Maliwan material part.' }],
      parts: [{ part_id: 'revolver-barrel3', summary: 'Better than the standard barrel3.' }],
    } as unknown as ItemDraft
    assert.deepEqual(internalNames(draft), [
      { field: 'description', names: ['sight1'] },
      { field: 'flavour "Mad as a box of frogs" description', names: ['acc5_Madjack'] },
      { field: 'part revolver-barrel3 summary', names: ['barrel3'] },
    ])
  })
})

describe('rarity claims in prose', async () => {
  const { rarityClaims } = await import('../../shared/prose-check.ts')
  const item = (rarities: string[], description: string, notes: string | null = null) =>
    ({ kind: 'item', summary: 'A launcher.', description, notes, rarities, flavours: [], prefixes: [], parts: [] }) as unknown as ItemDraft

  test('catches a one-tier claim the rarities contradict: the Rocket Launcher, Rifle and Massacre wording', () => {
    assert.deepEqual(rarityClaims(item(['common', 'uncommon', 'rare', 'epic'], 'Vladof makes it, and it appears only at common rarity.')).map((c) => c.phrase), ['only at common', 'common rarity'])
    assert.deepEqual(rarityClaims(item(['common', 'uncommon', 'rare', 'epic'], 'It appears only as a common item.')).map((c) => c.phrase), ['only as a common'])
    assert.deepEqual(rarityClaims(item(['common', 'epic'], 'A common-rarity combat rifle title.')).map((c) => c.field), ['description'])
  })

  test('leaves alone a claim the rarities agree with, other items’ tiers written as non-, and plain wording', () => {
    assert.deepEqual(rarityClaims(item(['epic'], 'It only ever spawns at epic rarity.')), [])
    assert.deepEqual(rarityClaims(item(['common', 'epic'], 'The title goes only to non-legendary machine pistols.')), [])
    assert.deepEqual(rarityClaims(item(['common', 'epic'], 'A generic title; it spawns at any rarity from common to epic.')), [])
  })
})
