import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

const store = tempStore('sources')
const { htmlToText, extractFacts, factsHash } = await import('../sources/text.ts')
const { infobox, wikiTitle, wikiUrl } = await import('../sources/wiki.ts')
const cap = await import('../sources/captures.ts')
const { closeDb } = await import('../store/db.ts')
const { closeBrowser } = await import('../sources/browser.ts')

const LIVE = process.env.WORKSHOP_LIVE === '1'

after(async () => {
  await closeBrowser()
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('capture text and facts', () => {
  test('the wiki prints red text in red, and the colour is kept as a tag', () => {
    const text = htmlToText('<main><h2>Special Weapon Effects</h2><p><span class="text-flavor">A watchful eye</span> – 3.9x zoom.</p><p><span style="color:red"><b>"Full of electric death"</b></span> - shock balls.</p><p><span style="color:#999">grey</span></p></main>')
    assert.match(text, /\[red text: A watchful eye\] – 3\.9x zoom/)
    assert.match(text, /\[red text: "Full of electric death"\] - shock balls/)
    assert.doesNotMatch(text, /red text: grey/)
  })

  test('an article becomes readable text: headings, list items and table rows', () => {
    const text = htmlToText('<main><h1>Hellfire</h1><nav>menu</nav><p>Every shot ignites.</p><ul><li>Body_1</li><li>Barrel_2</li></ul><table><tr><th>Level</th><th>Damage</th></tr><tr><td>48</td><td>359</td></tr></table><script>x()</script></main>')
    assert.match(text, /^Hellfire/)
    assert.match(text, /- Body_1/)
    assert.match(text, /Level \| Damage/)
    assert.match(text, /48 \| 359/)
    assert.doesNotMatch(text, /menu|x\(\)/)
  })

  test('a LootLemon page keeps every tab (About, Variants, Parts) and drops the fields the page hides by condition', () => {
    const html = `<main><h1>Hellfire</h1><div class="w-tabs">
      <div class="w-tab-menu"><a class="w-tab-link">About</a><a class="w-tab-link">Variants</a><a class="w-tab-link">Parts</a></div>
      <div class="w-tab-content">
        <div class="w-tab-pane w--tab-active"><h3>Hellfire - About</h3><p>The Legendary SMG Hellfire is manufactured by Maliwan.</p></div>
        <div class="w-tab-pane"><h3>Hellfire - Variants</h3><ul>
          <li class="stat_container"><div class="stat_attribute">Elements</div><div><img src="fire.svg" alt="Fire"></div></li>
          <li class="stat_container w-condition-invisible"><div class="stat_attribute">Listed Projectiles</div><div class="stat_value w-dyn-bind-empty"></div></li>
          <li class="stat_container"><div class="stat_attribute">Weapon Parts</div><div class="stat_value positive">variants</div><div class="stat_value negative w-condition-invisible">fixed parts</div></li>
          <li class="stat_container w-condition-invisible"><div class="stat_attribute">Splash Anoints</div><div class="stat_value negative">none</div></li>
        </ul></div>
        <div class="w-tab-pane"><h3>Hellfire - SMG Parts</h3><h4>Body</h4><ul><li><strong>Body_2</strong>+10% Damage<br><em>-20% Fire Rate</em></li></ul></div>
      </div></div></main>`
    const text = htmlToText(html)
    assert.match(text, /Hellfire - About\nThe Legendary SMG Hellfire is manufactured by Maliwan\./)
    assert.match(text, /Elements: Fire/)
    assert.match(text, /Weapon Parts: variants/)
    assert.match(text, /Hellfire - SMG Parts/)
    assert.match(text, /- Body_2: \+10% Damage\n-20% Fire Rate/)
    assert.match(text, /\n- Elements: Fire/)
    assert.doesNotMatch(text, /fixed parts|Splash Anoints|Listed Projectiles/)
  })

  test('a reworded paragraph keeps the fact hash; a changed number changes it', () => {
    const a = 'Manufacturer: Maliwan\nDamage: 20 - 359\n- Body_1\nThe Hellfire is a strong gun that sets enemies on fire and keeps burning them.'
    const b = 'Manufacturer: Maliwan\nDamage: 20 - 359\n- Body_1\nThis powerful weapon ignites targets and continues to burn them for a long time.'
    const c = 'Manufacturer: Maliwan\nDamage: 20 - 360\n- Body_1\nThe Hellfire is a strong gun that sets enemies on fire and keeps burning them.'
    assert.equal(factsHash(extractFacts(a)), factsHash(extractFacts(b)))
    assert.notEqual(factsHash(extractFacts(a)), factsHash(extractFacts(c)))
  })

  test('wiki URLs and titles, and the infobox in the wikitext', () => {
    assert.equal(wikiTitle('https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'), 'Hellfire (Borderlands)')
    assert.equal(wikiUrl('Hellfire (Borderlands)'), 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)')
    assert.equal(cap.normaliseUrl('https://borderlands.fandom.com/wiki/Hellfire_%28Borderlands%29#Notes'), 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)')
    assert.equal(cap.normaliseUrl('https://lootlemon.com/weapon/hellfire-bl1/'), 'https://www.lootlemon.com/weapon/hellfire-bl1')
    assert.equal(cap.siteOf('https://www.lootlemon.com/weapon/hellfire-bl1'), 'lootlemon')
    const box = infobox('{{infobox weapon\n|manufacturer = Maliwan\n|rarity = Legendary\n|burst = \n}}\nText')
    assert.deepEqual(box, { manufacturer: 'Maliwan', rarity: 'Legendary' })
  })
})

describe('stored captures', () => {
  test('one capture per URL; a new capture replaces it and reports whether the facts changed', () => {
    const url = 'https://www.lootlemon.com/weapon/test-gun'
    const first = cap.saveCapture({ url, text: 'Damage: 10\n- Body_1', method: 'fetch', signal: { kind: 'http', etag: null, lastModified: null, factsHash: '' } })
    assert.equal(first.previous, null)
    const same = cap.saveCapture({ url, text: 'Damage: 10\n- Body_1', method: 'fetch', signal: null })
    assert.equal(same.factsChanged, false)
    const changed = cap.saveCapture({ url, text: 'Damage: 12\n- Body_1', method: 'fetch', signal: null })
    assert.equal(changed.factsChanged, true)
    assert.equal(cap.getCapture(url)!.text, 'Damage: 12\n- Body_1')
  })

  test('the extension capture needs the ticket the workshop issued, for that URL, in time', () => {
    const url = 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'
    const ticket = cap.issueTicket(url, 'hellfire')
    assert.throws(() => cap.saveExtensionCapture({ jobId: ticket.jobId, token: 'f'.repeat(64), url, html: '<p>x</p>' }), /not one the workshop issued/)
    assert.throws(() => cap.saveExtensionCapture({ jobId: ticket.jobId, token: ticket.token, url: 'https://borderlands.fandom.com/wiki/Other', html: '<p>x</p>' }), /not https/)
    const saved = cap.saveExtensionCapture({ jobId: ticket.jobId, token: ticket.token, url: `${url}#Notes`, html: '<main><h1>Hellfire</h1><p>Selected text</p></main>' })
    assert.equal(saved.capture.method, 'extension')
    assert.match(saved.capture.text, /Selected text/)
    ticket.expiresAt = Date.now() - 1
    assert.throws(() => cap.saveExtensionCapture({ jobId: ticket.jobId, token: ticket.token, url, html: '<p>x</p>' }), /expired/)
  })

  test('a recapture flag is kept until the next capture', () => {
    const url = 'https://www.lootlemon.com/weapon/test-gun'
    cap.markRecapture(url, 'The ETag changed.')
    assert.equal(cap.getCapture(url)!.needsRecapture, true)
    cap.saveCapture({ url, text: 'Damage: 12\n- Body_1', method: 'extension', signal: null })
    assert.equal(cap.getCapture(url)!.needsRecapture, false)
  })
})

describe('the source proofs (live network, WORKSHOP_LIVE=1)', { skip: !LIVE }, () => {
  test('the wiki proof saves the revision id and one fact from the wikitext', async () => {
    const proof = await cap.runWikiProof()
    assert.ok(proof.revid && proof.revid > 0)
    assert.match(proof.summary, /manufacturer = Maliwan/)
    assert.equal(cap.getCapture(proof.url)!.signal?.kind, 'wiki')
  })

  test('the LootLemon proof comes from a rendered page and saves the part names', async () => {
    const proof = await cap.runLootlemonProof()
    assert.ok(proof.ok)
    assert.ok(proof.facts.includes('Body_1'))
    assert.equal(cap.getCapture(proof.url)!.method, 'fetch')
  })
})
