/** Device-local watches and snapshot-only price alerts. No polling. */
export const WATCH_KEY = 'quotes-watchlist:v1'
export const WATCH_STATE_KEY = 'quotes-watch-alert-state:v1'
const validPrice = v => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= Number.MAX_SAFE_INTEGER
const validKey = k => typeof k === 'string' && k.length <= 160 && k.lastIndexOf('@') > 0 && !/[\x00-\x1f]/.test(k)
export function normalizeWatches(raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set(), result = []
  for (const r of raw) {
    if (!validKey(r?.key) || seen.has(r.key)) continue
    seen.add(r.key)
    const below = validPrice(r.below) ? r.below : null, above = validPrice(r.above) ? r.above : null
    result.push({ key:r.key, below, above: below != null && above != null && above <= below ? null : above, enabled:r.enabled === true })
    if (result.length >= 100) break
  }
  return result
}
export function evaluateWatchAlerts(watches, previous, market, mode, now = Date.now()) {
  if (!market?.coverage?.complete || !Number.isFinite(market.fetchedAt) || market.fetchedAt > now + 300000 || now - market.fetchedAt > 600000) return null
  const at = market.fetchedAt
  if (previous?.at >= at) return null
  const prior = new Map(Array.isArray(previous?.rules) ? previous.rules.map(r => [r.key,r]) : [])
  const rules = [], hits = []
  for (const r of normalizeWatches(watches)) {
    if (!r.enabled || (r.below == null && r.above == null)) continue
    const old = prior.get(r.key), same = old?.below === r.below && old?.above === r.above
    const price = market.titles?.[r.key]?.lo
    if (!validPrice(price)) { if (same) rules.push(old); continue }
    const low = r.below != null && price <= r.below, high = r.above != null && price >= r.above
    if (low && (!same || !old.low)) hits.push({key:r.key,direction:'below',price,threshold:r.below,mode,at})
    if (high && (!same || !old.high)) hits.push({key:r.key,direction:'above',price,threshold:r.above,mode,at})
    rules.push({key:r.key,below:r.below,above:r.above,low,high})
  }
  return {at,rules,hits}
}
export function describeListingDistribution(market, key, maxLevels = 8) {
  const grouped = new Map()
  for (const row of market?.listings || []) {
    if (row.key !== key || !validPrice(row.price) || !Number.isFinite(row.qty) || row.qty <= 0) continue
    grouped.set(row.price,(grouped.get(row.price)||0)+row.qty)
  }
  const levels = [...grouped].sort((a,b)=>a[0]-b[0])
  const total = levels.reduce((n,r)=>n+r[1],0)
  return {total,levelCount:levels.length,levels:levels.slice(0,maxLevels)}
}
