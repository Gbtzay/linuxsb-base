import { sanitizeDiagnostic } from './redaction.js'

export const CAPABILITIES = Object.freeze(['read', 'write', 'storage', 'ui', 'net', 'admin', 'events'])
const KNOWN = new Set(CAPABILITIES)

function normalizeCapabilities(manifest) {
  const input = manifest?.permissions ?? manifest?.capabilities ?? []
  const values = Array.isArray(input) ? input : []
  return Object.freeze([...new Set(values.map((v) => String(v)).filter((v) => KNOWN.has(v)))])
}

const capabilityError = (code, fields, message) => Object.assign(new Error(message || code), { code }, fields || {})
const safePurpose = (purpose) => String(purpose || '未说明用途').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 120)

/** 创建插件范围的能力上下文（本地安全链入口）。 */
export function createCapabilityContext(manifest = {}, services = {}) {
  const parent = services.parent || null
  const owner = String(manifest.id || services.owner || 'anonymous')
  const capabilities = normalizeCapabilities(manifest)
  const capabilitySet = new Set(capabilities)
  const controller = new AbortController()
  let disposed = false
  let parentStop = null
  const disposers = []

  const parentSignal = services.signal || parent?.signal
  if (parentSignal) {
    parentStop = () => controller.abort()
    if (parentSignal.aborted) controller.abort()
    else parentSignal.addEventListener('abort', parentStop, { once: true })
  }

  const context = {
    owner, capabilities, signal: controller.signal,
    get disposed() { return disposed },
    require(capability, purpose) {
      if (!disposed && typeof capability === 'string' && capabilitySet.has(capability)) return true
      const name = String(capability || '')
      if (disposed) throw capabilityError('capability.disposed', { owner, capability: name, purpose: safePurpose(purpose) }, '能力上下文已停用')
      throw capabilityError('capability.denied', { owner, capability: name, purpose: safePurpose(purpose) }, `插件 ${owner} 未声明 '${name}' 权限，无法 ${safePurpose(purpose)}`)
    },
    child(purpose, allowed = capabilities) {
      if (disposed) throw capabilityError('capability.disposed', { owner, purpose: safePurpose(purpose) }, '能力上下文已停用')
      const requested = Array.isArray(allowed) ? [...new Set(allowed.map((v) => String(v)))] : []
      const escalation = requested.filter((n) => !capabilitySet.has(n))
      if (escalation.length) {
        throw capabilityError('capability.escalation', { owner, purpose: safePurpose(purpose), capabilities: Object.freeze(escalation) }, '子上下文不能扩大能力范围')
      }
      const child = createCapabilityContext({ id: `${owner}/${safePurpose(purpose)}`, permissions: requested }, { parent: context, signal: controller.signal })
      context.own(() => child.dispose())
      return child
    },
    own(dispose) {
      if (typeof dispose !== 'function') throw new TypeError('能力清理器必须是函数')
      if (disposed) { try { dispose() } catch { /* ignore */ } return dispose }
      disposers.push(dispose)
      return dispose
    },
    dispose() {
      if (disposed) return
      disposed = true
      controller.abort()
      if (parentSignal && parentStop) parentSignal.removeEventListener('abort', parentStop)
      for (const dispose of disposers.splice(0)) try { dispose() } catch { /* ignore */ }
    },
    summary: () => Object.freeze({ owner, capabilities }),
  }

  if (typeof services.onDispose === 'function') context.own(services.onDispose)
  if (parent) parent.own(() => context.dispose())
  return context
}

export { sanitizeDiagnostic }
