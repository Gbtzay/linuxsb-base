import { RAW_PREFIX, rawKeys, rawMigrationRead as read, rawMigrationWrite as write, rawMigrationCanDelete } from '../store.js'

export const MIGRATION_LIMIT = 8 * 1024 * 1024
export const MIGRATION_CATEGORIES = Object.freeze(['preferences', 'reading', 'notes', 'watches'])
const prefix = RAW_PREFIX + ':'
const watchKey = prefix + 'points-title-workbench-extra:quotes-watchlist:v1'
const skinKey = prefix + 'skin:__config'
const resumeKey = prefix + 'resume-reading:__config'
const posKey = prefix + 'resume-reading:positions'
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x) && Object.prototype.toString.call(x) === '[object Object]'
const int = (x, min = 0) => Number.isSafeInteger(x) && x >= min
const id = x => typeof x === 'string' && /^[1-9]\d{0,15}$/.test(x) && int(Number(x), 1)
const notePattern = /^lsb_base:social-tools:(note|note-tags):([1-9]\d*):([1-9]\d*)$/
const metaPattern = /^lsb_base:reading-center:reading-meta:([1-9]\d*)$/
const bad = () => { throw new Error('备份数据格式无效或超出限制') }
const string = n => x => typeof x === 'string' && x.length <= n
const bool = x => typeof x === 'boolean'
const range = (min,max) => x => typeof x === 'number' && x >= min && x <= max
const oneOf = (...xs) => x => xs.includes(x)
const stamp = x => typeof x === 'number' && Number.isFinite(x) && x > 0
const count = x => int(x)
const positive = x => int(x, 1)
const nullable = check => x => x === null || check(x)
const title = string(500)
const schemas = {
  [skinKey]: { uiMode:oneOf('legacy','ios27'), shell:bool, topicSpa:bool, glass:bool, glassOpacity:range(.35,1),
    glassBlur:range(0,32), baseFontSize:range(12,32), typography:bool, compactPostImages:bool,
    density:oneOf('紧凑','舒适'), codeblock:bool, floors:bool, measure:bool },
  [resumeKey]: { minAsk:count, keepDays:positive, cap:positive },
}
const readingMaps = {
  [prefix + 'reading-center:later']: [{ title, addedAt:stamp }, ['title','addedAt'], 500],
  [prefix + 'reading-center:held-topics']: [{ title, addedAt:stamp, baseline:count, latest:count }, ['title','addedAt','baseline','latest'], 500],
  [posKey]: [{ title, f:count, p:positive, ts:stamp, observedReplies:count, observedAt:stamp }, ['f','ts'], 2000],
}
const metaSchema = { group: x => string(40)(x) && x !== '*', priority:oneOf('normal','high','low'), replies:nullable(count), observedAt:nullable(stamp) }
const tags = x => Array.isArray(x) && x.length <= 10 && x.every(string(20)) && new Set(x).size === x.length
const watchRule = { key:x => string(160)(x) && x.lastIndexOf('@') > 0 && !/[\x00-\x1f]/.test(x),
  below:nullable(range(Number.MIN_VALUE, Number.MAX_SAFE_INTEGER)), above:nullable(range(Number.MIN_VALUE, Number.MAX_SAFE_INTEGER)), enabled:bool }

function category(k) {
  if (own(schemas,k)) return 'preferences'
  if (own(readingMaps,k) || metaPattern.test(k)) return 'reading'
  if (notePattern.test(k)) return 'notes'
  if (k === watchKey) return 'watches'
}
function selected(c) {
  if (!Array.isArray(c) || c.some(x => !MIGRATION_CATEGORIES.includes(x)) || new Set(c).size !== c.length) bad()
  return c
}
function fields(x, schema, required, strict) {
  if (!record(x) || required.some(k => !own(x,k))) bad()
  const result = {}
  for (const [key, val] of Object.entries(x)) {
    if (own(schema,key) && schema[key](val)) result[key] = val
    else if (strict || own(schema,key)) bad()
  }
  return result
}
function itemList(entries, limit, map) {
  if (entries.length > limit) bad()
  return entries.map(map)
}
function clean(key, value, strict) {
  const note = key.match(notePattern), meta = key.match(metaPattern)
  if (note) {
    if (!id(note[2]) || !id(note[3]) || note[2] === note[3] || !(note[1] === 'note' ? string(200) : tags)(value)) bad()
    return value
  }
  if (meta) {
    if (!id(meta[1])) bad()
    return fields(value,metaSchema,[],strict)
  }
  if (own(schemas,key)) return fields(value,schemas[key],[],strict)
  if (key === watchKey) {
    if (!Array.isArray(value)) bad()
    const rows = itemList(value,100,row => fields(row,watchRule,Object.keys(watchRule),strict))
    if (new Set(rows.map(r => r.key)).size !== rows.length || rows.some(r => r.below != null && r.above != null && r.above <= r.below)) bad()
    return rows
  }
  const [schema, required, limit] = readingMaps[key]
  if (!record(value)) bad()
  return Object.fromEntries(itemList(Object.entries(value),limit,([k,v]) => {
    if (!id(k)) bad()
    const x = fields(v,schema,required,strict)
    if (x.latest < x.baseline) bad()
    return [k,x]
  }))
}

// Bound all parsed input, including legacy data and values not selected for this run.
function validateJSON(input) {
  let nodes = 0, chars = 0
  function check(x, depth) {
    if (++nodes > 300000 || depth > 24 || chars > MIGRATION_LIMIT) bad()
    if (x === null || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))) return
    if (typeof x === 'string') { chars += x.length; return }
    if (!Array.isArray(x) && !record(x)) bad()
    if (Array.isArray(x) && x.length > 300000) bad()
    for (const [k,v] of Object.entries(x)) {
      if (k === '__proto__' || k === 'prototype' || k === 'constructor') bad()
      chars += k.length
      check(v, depth + 1)
    }
  }
  check(input,0)
  if (new Blob([JSON.stringify(input)]).size > MIGRATION_LIMIT) bad()
}

export function exportMigration(categories = ['preferences'], owner = '') {
  const chosen = selected(categories)
  if (chosen.includes('notes') && !id(owner)) throw new Error('请登录当前账号后再备份备注')
  const data = Object.create(null)
  let omitted = 0
  const badNotes = new Set()
  for (const key of rawKeys()) {
    const kind = category(key), note = kind === 'notes' ? key.match(notePattern) : null
    if (!chosen.includes(kind) || (note && note[2] !== owner)) continue
    try {
      const val = read(key)
      if (val !== undefined) data[key] = clean(key,val,false)
    } catch { omitted++; if (note) badNotes.add(note[3]) }
  }
  for (const key of Object.keys(data)) {
    const note = key.match(notePattern)
    if (note && badNotes.has(note[3])) { delete data[key]; omitted++ }
  }
  if (Object.keys(data).length > 4000) throw new Error('备份项目超过 4000 个键，请分组导出')
  const payload = { app:'lsb', schemaVersion:2, exportedAt:Date.now(), categories:[...chosen],
    ...(chosen.includes('notes') ? {ownerUid:owner} : {}), count:Object.keys(data).length, data }
  validateJSON(payload)
  return {payload,omitted}
}

// Stable comparison is only used during explicit migration. No effects on Store's hot path.
function packed(x) {
  return JSON.stringify(x, (_, v) => record(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v)
}
function rollback(steps) {
  let rolledBack = 0, unrestored = 0
  for (const {key,before,after} of steps.reverse()) {
    try {
      const current = packed(read(key))
      if (current === before) continue
      if (current !== after) { unrestored++; continue }  // Never clobber a concurrent change.
      write(key,before === undefined ? undefined : JSON.parse(before))
      if (packed(read(key)) === before) rolledBack++
      else unrestored++
    } catch { unrestored++ }
  }
  return {rolledBack,unrestored}
}

export function planMigration(payload, { categories = ['preferences'], legacy = false, merge = true } = {}, owner = '') {
  if (!record(payload) || payload.app !== 'lsb' || !record(payload.data) || Object.keys(payload.data).length > 4000) bad()
  validateJSON(payload)
  if (payload.schemaVersion !== 2 && (own(payload,'schemaVersion') || !legacy)) {
    throw new Error(own(payload,'schemaVersion') ? '不支持此备份版本' : '旧版备份请启用兼容模式后预览')
  }
  const oldFormat = payload.schemaVersion !== 2, overwrite = oldFormat && !merge
  const summary = { inserted:0, replaced:0, conflicts:0, unchanged:0, skipped:0, writes:0, entries:[], legacy:oldFormat }
  const steps = [], notes = new Map(), excludedNotes = new Set()
  const track = (type,label) => {
    summary[type]++
    if (summary.entries.length < 60) summary.entries.push({type,label})
  }
  const stage = (key, current, next) => {
    if (current !== undefined) validateJSON(current)
    const before = packed(current), after = packed(next)
    steps.push({key,before,after})
  }
  function mergeRows(key, value, current, asList = false) {
    if (current !== undefined && !(asList ? Array.isArray(current) : record(current))) throw new Error('目标库中的数据格式异常，未执行迁移')
    if (asList && current?.some(row=>!record(row)||typeof row.key!=='string')) throw new Error('目标行情关注规则格式异常')
    const destination = new Map(asList ? (current ?? []).map(v=>[v.key,v]) : Object.entries(current ?? {}))
    const incoming = asList ? value.map(v=>[v.key,v]) : Object.entries(value)
    const cap = asList ? 100 : readingMaps[key]?.[2] ?? Infinity
    let changed = false
    for (const [k,v] of incoming) {
      const label = key.slice(prefix.length) + ' / ' + k
      if (destination.has(k)) {
        if (packed(v) === packed(destination.get(k))) track('unchanged',label)
        else if (!overwrite) track('conflicts',label)
        else { destination.set(k,v); track('replaced',label); changed = true }
      } else if (destination.size >= cap) track('skipped',label)
      else { destination.set(k,v); track('inserted',label); changed = true }
    }
    if (changed) stage(key,current,asList ? [...destination.values()] : Object.fromEntries(destination))
  }
  const available = oldFormat ? MIGRATION_CATEGORIES : selected(payload.categories)
  const want = oldFormat ? available : selected(categories)
  if (!oldFormat && (available.includes('notes') !== own(payload,'ownerUid') || (available.includes('notes') && !id(payload.ownerUid)))) bad()
  for (const [key, val] of Object.entries(payload.data)) {
    const kind = category(key), note = key.match(notePattern)
    if (oldFormat && (!kind || (note && note[2] !== owner))) { track('skipped','非支持项或不属于当前账号的旧键'); continue }
    if (!available.includes(kind) || (!oldFormat && note && note[2] !== payload.ownerUid)) bad()
    let value
    try { value = clean(key,val,!oldFormat) }
    catch(e) {
      if (!oldFormat) throw e
      if (note) notes.set(note[3],null) // Do not import just the valid half of an invalid note.
      track('skipped','旧版记录格式无效'); continue
    }
    if (note && (!want.includes('notes') || (!oldFormat && payload.ownerUid !== owner))) {
      if (!excludedNotes.has(note[3])) { excludedNotes.add(note[3]); track('skipped','未选备注或 UID 不匹配') }
      continue
    }
    if (note) {
      if (!notes.has(note[3])) notes.set(note[3],[])
      notes.get(note[3])?.push([key,value])
      continue
    }
    if (!want.includes(kind)) { track('skipped',kind+' 未选择'); continue }
    const current = read(key)
    if (key === watchKey || own(readingMaps,key) || own(schemas,key)) mergeRows(key,value,current,key === watchKey)
    else {
      const label = key.slice(prefix.length)
      if (current === undefined) { track('inserted',label); stage(key,current,value) }
      else if (packed(current) === packed(value)) track('unchanged',label)
      else if (overwrite) { track('replaced',label); stage(key,current,value) }
      else track('conflicts',label)
    }
  }
  for (const [target,rows] of notes) {
    if (!rows) continue
    const label = '备注 UID '+target
    const observed = ['note','note-tags'].map(type=>prefix+'social-tools:'+type+':'+owner+':'+target).map(k=>[k,read(k)])
    if (observed.every(([,v])=>v === undefined)) {
      track('inserted',label)
      for (const [key,val] of rows) stage(key,undefined,val)
      // Guard the counterpart even when only one of text/tags is in the backup.
      for (const [key] of observed) if (!rows.some(([k])=>k===key)) steps.push({key,guard:true})
    } else {
      const matches = observed.every(([k,v])=>packed(v)===packed(rows.find(([key])=>key===k)?.[1]))
      track(matches ? 'unchanged' : 'conflicts',label)
    }
  }
  summary.writes = steps.filter(s=>!s.guard).length
  return {summary, steps, owner}
}

export function applyMigration(plan, owner) {
  if (plan.owner !== owner) throw new Error('当前账号已变，请重新预览')
  if (!rawMigrationCanDelete() && plan.steps.some(s=>s.before === undefined && !s.guard)) throw new Error('当前存储不支持回退新增键，未执行迁移')
  if (plan.steps.some(s=>packed(read(s.key))!==s.before)) throw new Error('本地数据在预览后已变化，请重新预览')
  const touched = [], skipped = plan.summary.skipped + plan.summary.conflicts
  try {
    for (const step of plan.steps) {
      if (step.guard) continue
      if (packed(read(step.key)) !== step.before) throw new Error('storage changed')
      touched.push(step)
      write(step.key,JSON.parse(step.after))
      if (packed(read(step.key)) !== step.after) throw new Error('readback mismatch')
    }
    if (plan.steps.some(s=>packed(read(s.key))!==s.after)) throw new Error('storage changed')
  } catch {
    return {imported:0,skipped,failed:true,...rollback(touched)}
  }
  return {imported:touched.length,skipped,failed:false,rolledBack:0,unrestored:0}
}
