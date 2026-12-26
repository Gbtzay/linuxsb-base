/** 跨标签页通道：优先 BroadcastChannel，不可用时退回 GM_addValueChangeListener。 */
export class Channel {
  constructor(bus, { name = 'lsb-base', store = null } = {}) {
    this.bus = bus
    this.name = name
    this.store = store
    this.id = Math.random().toString(36).slice(2, 10)
    this._bc = null
    this._unsub = null
    this._seq = 0
    this._start()
  }

  _start() {
    if (typeof BroadcastChannel === 'function') {
      this._bc = new BroadcastChannel(this.name)
      this._bc.onmessage = (ev) => this._dispatch(ev.data, true)
      return
    }
    if (typeof GM_addValueChangeListener === 'function' && this.store) {
      const key = '__channel'
      const id = GM_addValueChangeListener(`lsb_base:__core:${key}`, (_k, _o, val, remote) => { if (remote) this._dispatch(val, false) })
      this._unsub = () => { if (typeof GM_removeValueChangeListener === 'function') GM_removeValueChangeListener(id) }
      this._fallbackKey = key
    }
  }

  _dispatch(msg, alreadyCloned = false) {
    if (!msg || msg.from === this.id || !msg.plugin) return
    this.bus.emit(`tab:${msg.plugin}:${msg.event}`, msg.payload, { source: `tab:${msg.from}`, raw: alreadyCloned })
  }

  post({ plugin, event, payload }) {
    const msg = { plugin, event, payload, from: this.id, ts: Date.now(), seq: ++this._seq }
    if (this._bc) return this._bc.postMessage(msg)
    if (this._fallbackKey && this.store) this.store.set(this._fallbackKey, msg)
  }

  close() { this._bc?.close(); this._unsub?.() }
}
