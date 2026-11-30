import { expect, type Page, test } from '@playwright/test'
import { center, drawStroke, snapshot, waitForSaved } from './helpers.ts'

// Issue #57: `window.__whiteboardStorage = { pendingWrites }` is installed at startup on every route
// (also the board list, where `window.__whiteboard` does not exist); `pendingWrites()` returns the
// number of local IndexedDB writes in flight.

type StorageGlobal = { __whiteboardStorage?: { pendingWrites(): number } }

function storageGlobal(page: Page) {
  return page.evaluate(() => {
    const s = (window as unknown as StorageGlobal).__whiteboardStorage
    return { hasFunction: typeof s?.pendingWrites === 'function', pending: s?.pendingWrites() ?? -1 }
  })
}

test('board list: __whiteboardStorage exists without __whiteboard and nothing is pending', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.getByTestId('board-list')).toBeVisible()
  expect(await page.evaluate(() => 'pendingWrites' in ((window as unknown as StorageGlobal).__whiteboardStorage ?? {}))).toBe(true)
  expect(await page.evaluate(() => '__whiteboard' in window)).toBe(false)
  await expect.poll(() => storageGlobal(page)).toEqual({ hasFunction: true, pending: 0 })
})

test('freshly loaded board: nothing is pending; after drawing, writes settle back to 0', async ({ page }) => {
  await page.goto('/#/')
  await page.getByTestId('new-board').click()
  await expect(page.getByTestId('board-root')).toBeVisible()
  await expect.poll(async () => (await snapshot(page).catch(() => null))?.boardId).toBeTruthy()

  const c = await center(page)
  await drawStroke(page, 'pen', [
    { x: c.x - 40, y: c.y },
    { x: c.x, y: c.y + 10 },
    { x: c.x + 40, y: c.y },
  ])
  await expect.poll(async () => (await snapshot(page)).strokes.length).toBe(1)
  await expect.poll(() => storageGlobal(page)).toEqual({ hasFunction: true, pending: 0 })

  await waitForSaved(page)
  await page.reload()
  await expect.poll(async () => (await snapshot(page).catch(() => null))?.strokes.length).toBe(1)
  await expect.poll(() => storageGlobal(page)).toEqual({ hasFunction: true, pending: 0 })
})
