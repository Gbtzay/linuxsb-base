const BEAT_MS = 10000, LEADER_TIMEOUT_MS = 30000, ANNOUNCE_THROTTLE_MS = 50

export class Election {
  constructor(tabs, { onPromote, onDemote, jitter = 800, id = null, beatMs = BEAT_MS, leaderTimeoutMs = LEADER_TIMEOUT_MS, scope = '' } = {}) {
    this.tabs = tabs; this.onPromote = onPromote; this.onDemote = onDemote
    this.jitter = Math.max(0, Number(jitter) || 0)
    this.beatMs = Math.max(200, Number(beatMs) || BEAT_MS)
    this.leaderTimeoutMs = Math.max(this.beatMs * 2, Number(leaderTimeoutMs) || LEADER_TIMEOUT_MS)
    this.id = id || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    this.scope = String(scope); this.role = 'pending'
    this.lastBeat = Date.now(); this.lastLeaderBeat = 0; this.leaderId = null
    this._beatTimer = this._promoteTimer = this._offBeat = null; this._lastAnnounce = 0
  }

  start() {
    this._offBeat = this.tabs.on('beat', (msg) => this._onBeat(msg))
    this._beatTimer = setInterval(() => { this._announce(); this._maybeElect() }, this.beatMs)
    this._beatTimer?.unref?.()
    this._announce(); this._scheduleElection()
  }

  _yieldsTo(otherId) { return String(this.id) > String(otherId) }

  _onBeat(msg) {
    const from = msg?.id
    if (!from || from === this.id || String(msg.scope || '') !== this.scope) return
    if (msg.role === 'leaving') {
      if (this.leaderId === from) { this.leaderId = null; this.lastLeaderBeat = 0; this._scheduleElection() }
      return
    }
    this.lastBeat = Date.now()
    if (msg.role === 'leader') {
      this.lastLeaderBeat = Date.now()
      if (this.role === 'leader') {
        if (this._yieldsTo(from)) { this.leaderId = from; this.demote() } else this._forceAnnounce()
      } else {
        this.leaderId = from; this._cancelElection()
        if (this.role === 'pending') this.demote()
      }
      return
    }
    if (this.role === 'leader') this._forceAnnounce()
  }

  _announce() {
    const now = Date.now()
    if (now - this._lastAnnounce < ANNOUNCE_THROTTLE_MS) return
    this._lastAnnounce = now
    this.tabs.post('beat', { id: this.id, role: this.role, scope: this.scope })
  }

  _forceAnnounce() { this._lastAnnounce = 0; this._announce() }
  _maybeElect() { if (this.role !== 'leader' && Date.now() - this.lastLeaderBeat > this.leaderTimeoutMs) this._scheduleElection() }

  _scheduleElection() {
    if (this._promoteTimer) return
    this._promoteTimer = setTimeout(() => {
      this._promoteTimer = null
      if (this.role !== 'leader' && Date.now() - this.lastLeaderBeat > this.leaderTimeoutMs) this.promote()
    }, this.jitter ? Math.random() * this.jitter : 0)
    this._promoteTimer?.unref?.()
  }

  _cancelElection() { if (this._promoteTimer) { clearTimeout(this._promoteTimer); this._promoteTimer = null } }

  promote() {
    if (this.role === 'leader') return
    this.role = 'leader'; this.leaderId = this.id; this._forceAnnounce()
    try { this.onPromote?.() } catch (e) { console.error('[LSB election] onPromote', e) }
  }

  demote() {
    if (this.role === 'follower') return
    this.role = 'follower'; this._forceAnnounce()
    try { this.onDemote?.() } catch (e) { console.error('[LSB election] onDemote', e) }
  }

  stop() {
    if (this.isLeader) this.tabs.post('beat', { id: this.id, role: 'leaving', scope: this.scope })
    clearInterval(this._beatTimer); this._beatTimer = null; this._cancelElection()
    this._offBeat?.(); this._offBeat = null
  }

  setScope(scope) {
    const next = String(scope || '')
    if (next === this.scope) return
    if (this.isLeader) this.tabs.post('beat', { id: this.id, role: 'leaving', scope: this.scope })
    this._cancelElection()
    this.scope = next; this.role = 'pending'; this.leaderId = null; this.lastLeaderBeat = 0
    this._forceAnnounce(); this._scheduleElection()
  }

  get isLeader() { return this.role === 'leader' }

  state() {
    return {
      id: this.id, role: this.role, scope: this.scope, leaderId: this.leaderId,
      sinceLeaderBeat: this.lastLeaderBeat ? Date.now() - this.lastLeaderBeat : null,
      beatMs: this.beatMs, leaderTimeoutMs: this.leaderTimeoutMs,
    }
  }
}
