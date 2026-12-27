/** Bounded, isolated remote quote history. The local interner and series never receive remote keys. */
import { createTitleInterner, createQuoteSeriesBuffer, titleKey } from '../contracts.js'
import { createQuoteTimeSeries } from './timeseries.js'

export const REMOTE_HISTORY_DAYS = 1
export const REMOTE_HISTORY_SNAPSHOTS = 288
export const REMOTE_HISTORY_ROWS = 60_000
export const REMOTE_HISTORY_KEYS = 80_000
export const REMOTE_CANDLE_CACHES = 16

export function createRemoteQuoteStore(seriesBuffer = null, interner = createTitleInterner()) {
  return createQuoteTimeSeries({ interner, seriesBuffer: seriesBuffer || createQuoteSeriesBuffer(16, 64), maxSnaps: REMOTE_HISTORY_SNAPSHOTS,
    maxRows: REMOTE_HISTORY_ROWS, compactHistory: true, candleCacheLimit: REMOTE_CANDLE_CACHES })
}

/** Compact only if novel title churn would exceed the separate remote dictionary bound. */
export function compactRemoteTitles(store, listings) {
  if (store.interner.size + listings.length <= REMOTE_HISTORY_KEYS) return store
  const novel = new Set()
  for (const row of listings) {
    const key = titleKey(row.name, row.rarity)
    if (!store.interner.has(key)) novel.add(key)
  }
  if (store.interner.size + novel.size <= REMOTE_HISTORY_KEYS) return store
  const previous = store.seriesBuffer
  const next = createQuoteSeriesBuffer(Math.max(16, previous.snapCount), Math.max(64, previous.rowCount))
  const interner = createTitleInterner()
  next.snapCount = previous.snapCount; next.rowCount = previous.rowCount
  next.snapTs.set(previous.snapTs.subarray(0, previous.snapCount))
  next.snapOffsets.set(previous.snapOffsets.subarray(0, previous.snapCount + 1))
  next.snapOverallMid.set(previous.snapOverallMid.subarray(0, previous.snapCount))
  const rarityLength = previous.snapRaritySum.length / previous.snapCap * previous.snapCount
  next.snapRaritySum.set(previous.snapRaritySum.subarray(0, rarityLength))
  next.snapRarityCount.set(previous.snapRarityCount.subarray(0, rarityLength))
  // Retained rows plus at most 20,000 input listing keys fit the 80,000-key bound.
  for (let r = 0; r < previous.rowCount; r++) next.titleId[r] = interner.intern(store.interner.keyOf(previous.titleId[r]))
  for (const key of ['lo', 'hi', 'mid', 'qty', 'sold', 'fills']) next[key].set(previous[key].subarray(0, previous.rowCount))
  const compact = createRemoteQuoteStore(next, interner)
  // Preserve exact anchor samples, not an approximation reconstructed from title rows.
  for (const key of ['anchorHi', 'anchorMidHi', 'anchorMidLo', 'anchorLo']) compact[key].set(store[key].subarray(0, previous.snapCount))
  compact.latestAnchors = store.latestAnchors
  compact._lastAnchorSig = store._lastAnchorSig
  return compact
}
