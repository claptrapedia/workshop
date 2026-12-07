import { now, one, run } from '../store/db.ts'
import type { Draft, DraftRecord } from '../../shared/draft.ts'

/**
 * Drafts persist in the workshop store, so a restart or a failed research step loses
 * nothing. A new proposal never replaces an approved revision.
 */

type DraftRow = {
  candidate_id: string
  data: string
  status: string
  revision: number
  approved_data: string | null
  approved_at: string | null
  agent: string | null
  model: string | null
  prose_model: string | null
  written_at: string | null
  edited_at: string | null
  exported_revision: number | null
  exported_file: string | null
  exported_at: string | null
  published: string | null
  facts: string | null
  inputs_hash: string | null
}

function toRecord(r: DraftRow): DraftRecord {
  return {
    candidateId: r.candidate_id,
    data: JSON.parse(r.data) as Draft,
    status: r.status as DraftRecord['status'],
    revision: r.revision,
    approvedData: r.approved_data ? (JSON.parse(r.approved_data) as Draft) : null,
    approvedAt: r.approved_at,
    agent: r.agent,
    model: r.model,
    proseModel: r.prose_model,
    writtenAt: r.written_at,
    editedAt: r.edited_at,
    exportedRevision: r.exported_revision,
    exportedFile: r.exported_file,
    exportedAt: r.exported_at,
    published: r.published ? JSON.parse(r.published) : null,
  }
}

export function getDraft(id: string): DraftRecord | null {
  const row = one<DraftRow>('SELECT * FROM drafts WHERE candidate_id = ?', id)
  return row ? toRecord(row) : null
}

export function draftInputsHash(id: string): string | null {
  return one<{ inputs_hash: string | null }>('SELECT inputs_hash FROM drafts WHERE candidate_id = ?', id)?.inputs_hash ?? null
}

export class DraftLocked extends Error {}

/** Stores what the agent proposed. Refused while a revision is approved. */
export function saveProposal(id: string, data: Draft, meta: { agent: string; model: string; proseModel: string | null; published: unknown; inputsHash: string }): DraftRecord {
  const existing = getDraft(id)
  if (existing?.status === 'approved') throw new DraftLocked(`${data.kind === 'base' ? data.name : data.name} has an approved revision. Unapprove it before writing a new draft.`)
  if (existing) {
    run(
      `UPDATE drafts SET data = ?, status = 'draft', revision = revision + ?, agent = ?, model = ?, prose_model = ?, written_at = ?, published = ?, inputs_hash = ? WHERE candidate_id = ?`,
      JSON.stringify(data),
      existing.status === 'exported' ? 1 : 0,
      meta.agent,
      meta.model,
      meta.proseModel,
      now(),
      JSON.stringify(meta.published ?? null),
      meta.inputsHash,
      id,
    )
  } else {
    run(
      `INSERT INTO drafts (candidate_id, data, status, revision, agent, model, prose_model, written_at, published, inputs_hash) VALUES (?, ?, 'draft', 1, ?, ?, ?, ?, ?, ?)`,
      id,
      JSON.stringify(data),
      meta.agent,
      meta.model,
      meta.proseModel,
      now(),
      JSON.stringify(meta.published ?? null),
      meta.inputsHash,
    )
  }
  return getDraft(id)!
}

/** The operator's edit. Allowed when the agent or a source is unavailable. */
export function editDraft(id: string, data: Draft): DraftRecord {
  const existing = getDraft(id)
  if (!existing) {
    run(`INSERT INTO drafts (candidate_id, data, status, revision, edited_at) VALUES (?, ?, 'draft', 1, ?)`, id, JSON.stringify(data), now())
  } else {
    run('UPDATE drafts SET data = ?, edited_at = ? WHERE candidate_id = ?', JSON.stringify(data), now(), id)
  }
  return getDraft(id)!
}

export function approveDraft(id: string): DraftRecord {
  const existing = getDraft(id)
  if (!existing) throw new Error('There is no draft to approve.')
  if (existing.status === 'approved') return existing
  run(`UPDATE drafts SET status = 'approved', approved_data = data, approved_at = ?, revision = revision + 1 WHERE candidate_id = ?`, now(), id)
  return getDraft(id)!
}

/** Withdraws the approval: the draft returns to the text from the approval click. */
export function unapproveDraft(id: string): DraftRecord {
  const existing = getDraft(id)
  if (!existing || existing.status !== 'approved') throw new Error('That draft is not approved.')
  run(`UPDATE drafts SET status = 'draft', data = COALESCE(approved_data, data), approved_at = NULL WHERE candidate_id = ?`, id)
  run('DELETE FROM queue WHERE candidate_id = ?', id)
  return getDraft(id)!
}

/**
 * Undoes markExported after the migration was rolled back and its file taken out of
 * db/migrations: the draft is approved at the same revision again, ready to queue.
 */
export function revertExport(id: string): DraftRecord {
  const existing = getDraft(id)
  if (!existing || existing.status !== 'exported') throw new Error('That draft is not exported.')
  run(`UPDATE drafts SET status = 'approved', exported_revision = NULL, exported_file = NULL, exported_at = NULL WHERE candidate_id = ?`, id)
  return getDraft(id)!
}

export function markExported(id: string, revision: number, file: string): void {
  run(`UPDATE drafts SET status = 'exported', exported_revision = ?, exported_file = ?, exported_at = ? WHERE candidate_id = ?`, revision, file, now(), id)
}
