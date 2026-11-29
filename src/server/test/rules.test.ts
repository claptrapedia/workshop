import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { runRules } from '../extract/rules.ts'
import type { Candidate } from '../extract/candidates.ts'

/** The general rules, on made-up rows, so they are not tied to the items that taught them. */

function cand(over: Partial<Candidate> & { pathKey: string; name: string }): Candidate {
  return {
    id: over.pathKey,
    pathOriginal: over.pathKey,
    extractName: over.name,
    className: 'WeaponNamePartDefinition',
    category: 'equipment_name',
    group: 'weapon',
    itemType: 'weapon',
    subtype: 'smg',
    characterId: null,
    family: null,
    named: false,
    origin: '',
    hasObject: true,
    records: [],
    ...over,
  }
}

describe('general extract rules', () => {
  test('a weapon title whose string belongs to another gun takes its name from the file', () => {
    const rows = [
      cand({ pathKey: 'gd_weap_x.title.titlem_dahl1_sparrow', name: 'Sparrow' }),
      cand({ pathKey: 'gd_weap_x.title.titlem_dahl1_falcon', name: 'Sparrow' }),
      cand({ pathKey: 'gd_weap_y.title.titlem_dahl1_vengence', name: 'Vengeance' }),
      cand({ pathKey: 'gd_weap_y.title.titlem_dahl2_vengence', name: 'Vengeance' }),
    ]
    const r = runRules(rows)
    assert.equal(r.renames.get('gd_weap_x.title.titlem_dahl1_falcon'), 'Falcon')
    assert.equal(r.renames.get('gd_weap_x.title.titlem_dahl1_sparrow'), undefined, 'the file that matches its string keeps it')
    assert.equal(r.renames.get('gd_weap_y.title.titlem_dahl1_vengence'), undefined, 'a misspelt file name is not a different gun')
  })

  test("a skill in one character's file that names another character takes its own character's name", () => {
    const rows = [cand({ pathKey: 'gd_skills2_mordecai.tree.focus_mordecai', name: 'Focus - Brick', className: 'SkillDefinition', category: 'skill', group: 'skill', itemType: null, subtype: null })]
    assert.equal(runRules(rows).renames.get('gd_skills2_mordecai.tree.focus_mordecai'), 'Focus - Mordecai')
  })

  test('any marked reskin sits on the enemy it copies; an unmarked same-name enemy stays', () => {
    const enemy = (pathKey: string, name: string, family = 'Guards') => cand({ pathKey, name, family, className: 'AIPawnBalanceDefinition', category: 'character', group: 'enemy', itemType: null, subtype: null })
    const rows = [
      enemy('gd_x.guards.pawn_balance_sentry', 'Gate Sentry'),
      enemy('gd_x.guards.pawn_balance_clsentry', 'Gate Sentry'),
      enemy('gd_x.guards.pawn_balance_sentry_friendly', 'Gate Sentry'),
      enemy('gd_x.boss.pawn_balance_overlord', 'Overlord', 'Boss'),
      enemy('gd_x.boss.pawn_balance_overlord_head', 'Overlord', 'Boss'),
    ]
    const r = runRules(rows)
    assert.equal(r.removals.get('gd_x.guards.pawn_balance_clsentry')?.keeperId, 'gd_x.guards.pawn_balance_sentry')
    assert.equal(r.removals.get('gd_x.guards.pawn_balance_sentry_friendly')?.keeperId, 'gd_x.guards.pawn_balance_sentry')
    assert.equal(r.removals.has('gd_x.guards.pawn_balance_sentry'), false)
    assert.equal(r.removals.has('gd_x.boss.pawn_balance_overlord_head'), false, 'two unmarked enemies with one name are not merged')
  })
})
