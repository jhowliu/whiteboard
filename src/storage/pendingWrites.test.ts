import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db.ts'
import {
  addStroke,
  applyStrokeChanges,
  createBoard,
  importPdf,
  onLocalWrite,
  pendingWriteCount,
  type NewStroke,
} from './index.ts'

// Issue #57: `pendingWriteCount()` counts repository writes on the default database that have
// started and not yet settled (resolved or rejected), whether or not any onLocalWrite listener exists.

function stroke(id: string): NewStroke {
  return {
    id,
    tool: 'pen',
    color: '#000',
    size: 4,
    points: [
      [0, 0, 0.5],
      [10, 5, 0.6],
    ],
    bbox: { minX: 0, minY: 0, maxX: 10, maxY: 5 },
    createdAt: Date.now(),
  }
}

function pdfFile() {
  return new File([new Uint8Array([37, 80, 68, 70])], 'doc.pdf', { type: 'application/pdf' })
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('pendingWriteCount', () => {
  it('is 0 at rest', async () => {
    expect(pendingWriteCount()).toBe(0)
    await createBoard()
    expect(pendingWriteCount()).toBe(0)
  })

  it('is 1 while an addStroke is pending and 0 after it resolves', async () => {
    const board = await createBoard()
    const p = addStroke(board.id, stroke('s1'))
    expect(pendingWriteCount()).toBe(1)
    await p
    expect(pendingWriteCount()).toBe(0)
    expect(await db.strokes.get('s1')).toBeDefined()
  })

  it('counts two concurrent writes as 2, then 0', async () => {
    const board = await createBoard()
    await addStroke(board.id, stroke('old'))
    const a = addStroke(board.id, stroke('s1'))
    const b = applyStrokeChanges(board.id, ['old'], [stroke('s2')])
    expect(pendingWriteCount()).toBe(2)
    await Promise.all([a, b])
    expect(pendingWriteCount()).toBe(0)
  })

  it('returns to 0 after a write that rejects', async () => {
    const board = await createBoard()
    const bad = { ...stroke('x'), id: undefined as unknown as string }
    const p = addStroke(board.id, bad)
    expect(pendingWriteCount()).toBe(1)
    await expect(p).rejects.toBeDefined()
    expect(pendingWriteCount()).toBe(0)
  })

  it('counts importPdf while pending, also when it rejects', async () => {
    const board = await createBoard()
    const ok = importPdf(board.id, pdfFile(), [{ width: 100, height: 200 }], { x: 0, y: 0 })
    expect(pendingWriteCount()).toBe(1)
    await ok
    expect(pendingWriteCount()).toBe(0)

    const missingBoard = importPdf('no-such-board', pdfFile(), [{ width: 100, height: 200 }], { x: 0, y: 0 })
    expect(pendingWriteCount()).toBe(1)
    await expect(missingBoard).rejects.toThrow()
    expect(pendingWriteCount()).toBe(0)

    const noPages = importPdf(board.id, pdfFile(), [], { x: 0, y: 0 })
    await expect(noPages).rejects.toThrow()
    expect(pendingWriteCount()).toBe(0)
  })

  it('counts with a listener registered and still notifies the listener', async () => {
    const board = await createBoard()
    const seen: Promise<unknown>[] = []
    const off = onLocalWrite((done) => seen.push(done))
    try {
      const p = addStroke(board.id, stroke('s1'))
      expect(pendingWriteCount()).toBe(1)
      expect(seen).toHaveLength(1)
      await p
      await seen[0]
      expect(pendingWriteCount()).toBe(0)
    } finally {
      off()
    }
  })
})
