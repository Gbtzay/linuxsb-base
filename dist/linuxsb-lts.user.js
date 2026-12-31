// ==UserScript==
// @name         LINUX.SB（LTS）
// @name:en      LINUX.SB (LTS)
// @namespace    https://linux.sb/
// @version      2.0.100
// @description  【LTS】一份脚本含基座与精简功能包。请先卸掉「LINUX.SB 氢」和「LINUX.SB 氧」。冻新功能，只修阻断。
// @description:en  [LTS] Base + feature pack in one script. Uninstall Hydrogen and Oxygen first. Feature-frozen.
// @author       xB70sR71
// @license      MIT
// @run-at       document-start
// @match        https://linux.sb/*
// @match        https://www.linux.sb/*
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @connect      linux.sb
// @connect      localhost
// @connect      127.0.0.1
// @connect      *
// @noframes
// ==/UserScript==


(function () {
  'use strict'
  var W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  try { if (W.self !== W.top) return } catch (e) { return }
  if (W.LSB && W.LSB.__core) {
    var MSG = "请先在油猴里关掉或卸掉「LINUX.SB 氢」和「LINUX.SB 氧」，只留 LINUX.SB（LTS）。"
    var show = function () {
      var d = W.document
      if (!d || !d.documentElement) return
      var el = d.createElement('div')
      el.setAttribute('data-lsb-lts-collision', '1')
      el.textContent = MSG
      el.setAttribute('style', 'position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:320px;padding:9px 12px;border-radius:8px;background:#fff;color:#222;font-size:13px;box-shadow:0 6px 18px rgba(0,0,0,.18)')
      d.documentElement.appendChild(el)
      W.setTimeout(function () { el.remove() }, 8000)
    }
    if (W.document && W.document.documentElement) show()
    else W.addEventListener('DOMContentLoaded', show, { once: true })
    return
  }
  W.__LSB_CHANNEL__ = 'lts'
  W.__LSB_LTS_VERSION__ = "2.0.100";
(() => {
  var __defProp = Object.defineProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: !0 });
  };

  // src/util.js
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms)), CLONE_FALLBACK = Symbol("clone-fallback"), CLONE_DEEP = Symbol("clone-deep"), isCrossRealmPlainProto = (proto) => proto !== null && Object.getPrototypeOf(proto) === null && typeof proto.constructor == "function";
  function cloneFast(v, depth) {
    if (depth > 16) throw CLONE_DEEP;
    if (Array.isArray(v)) {
      let out = new Array(v.length);
      for (let i = 0; i < v.length; i++) {
        let item = v[i];
        if (item === null || typeof item != "object") {
          if (typeof item == "function" || typeof item == "symbol") throw CLONE_FALLBACK;
          out[i] = item;
        } else out[i] = cloneFast(item, depth + 1);
      }
      return out;
    }
    let proto = Object.getPrototypeOf(v);
    if (proto === Object.prototype) {
      let out = { ...v };
      for (let k in out) {
        let val = out[k];
        if (val !== null && typeof val == "object") out[k] = cloneFast(val, depth + 1);
        else if (typeof val == "function" || typeof val == "symbol") throw CLONE_FALLBACK;
      }
      return out;
    }
    if (proto === null || isCrossRealmPlainProto(proto)) {
      let out = proto === null ? /* @__PURE__ */ Object.create(null) : {};
      for (let k in v) {
        if (proto !== null && !Object.prototype.hasOwnProperty.call(v, k)) continue;
        let val = v[k];
        if (val === null || typeof val != "object") {
          if (typeof val == "function" || typeof val == "symbol") throw CLONE_FALLBACK;
          out[k] = val;
        } else out[k] = cloneFast(val, depth + 1);
      }
      return out;
    }
    if (proto === Date.prototype) return new Date(v.getTime());
    if (proto === RegExp.prototype) return new RegExp(v.source, v.flags);
    throw CLONE_FALLBACK;
  }
  function cloneCyclic(v, seen) {
    if (v === null || typeof v != "object") {
      if (typeof v == "function" || typeof v == "symbol") throw CLONE_FALLBACK;
      return v;
    }
    let hit = seen.get(v);
    if (hit !== void 0) return hit;
    if (Array.isArray(v)) {
      let out = new Array(v.length);
      seen.set(v, out);
      for (let i = 0; i < v.length; i++) out[i] = cloneCyclic(v[i], seen);
      return out;
    }
    let proto = Object.getPrototypeOf(v);
    if (proto === Object.prototype || proto === null || isCrossRealmPlainProto(proto)) {
      let out = proto === null ? /* @__PURE__ */ Object.create(null) : {};
      seen.set(v, out);
      for (let k in v) (proto === null || Object.prototype.hasOwnProperty.call(v, k)) && (out[k] = cloneCyclic(v[k], seen));
      return out;
    }
    if (proto === Date.prototype) return new Date(v.getTime());
    if (proto === RegExp.prototype) return new RegExp(v.source, v.flags);
    throw CLONE_FALLBACK;
  }
  function clone(v) {
    if (v === null || typeof v != "object") return v;
    try {
      return cloneFast(v, 0);
    } catch (e) {
      if (e === CLONE_DEEP)
        try {
          return cloneCyclic(v, /* @__PURE__ */ new Map());
        } catch (e2) {
          if (e2 !== CLONE_FALLBACK) return v;
        }
      else if (e !== CLONE_FALLBACK) return v;
    }
    if (typeof structuredClone == "function")
      try {
        return structuredClone(v);
      } catch {
        return v;
      }
    try {
      return JSON.parse(JSON.stringify(v));
    } catch {
      return v;
    }
  }
  function deepFreeze(v) {
    if (v && typeof v == "object" && !Object.isFrozen(v))
      if (Object.freeze(v), Array.isArray(v))
        for (let item of v) item && typeof item == "object" && deepFreeze(item);
      else for (let k of Object.getOwnPropertyNames(v)) v[k] && typeof v[k] == "object" && deepFreeze(v[k]);
    return v;
  }
  function parseVersion(v) {
    let m = String(v || "").trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  var cmpArr = (a, b) => {
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
  }, compareVersion = (a, b) => cmpArr(parseVersion(a) || [0, 0, 0], parseVersion(b) || [0, 0, 0]), SATISFIES_CACHE = /* @__PURE__ */ new Map();
  function satisfiesOne(v, comparator) {
    let m = comparator.match(/^(\^|~|>=|<=|>|<|=)?\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+][0-9A-Za-z.-]+)?$/);
    if (!m) return !1;
    let op = m[1] || "=", t = [Number(m[2]), m[3] === void 0 ? 0 : Number(m[3]), m[4] === void 0 ? 0 : Number(m[4])], cmp = cmpArr(v, t);
    return op === "=" ? cmp === 0 : op === ">" ? cmp > 0 : op === ">=" ? cmp >= 0 : op === "<" ? cmp < 0 : op === "<=" ? cmp <= 0 : op === "^" ? cmp >= 0 && (t[0] === 0 ? t[1] === 0 ? v[0] === 0 && v[1] === 0 && v[2] === t[2] : v[0] === 0 && v[1] === t[1] : v[0] === t[0]) : op === "~" && cmp >= 0 && v[0] === t[0] && v[1] === t[1];
  }
  function satisfies(version, range2) {
    let vStr = String(version ?? ""), key = `${vStr.length}:${vStr}\0${range2}`, cached = SATISFIES_CACHE.get(key);
    if (cached !== void 0) return cached;
    let r = String(range2 || "*").trim(), ok = !r || r === "*" || r === "latest";
    if (!ok) {
      let v = parseVersion(version);
      v && (ok = r.split("||").some((part) => part.split(/\s+/).filter(Boolean).every((c) => satisfiesOne(v, c))));
    }
    return SATISFIES_CACHE.size >= 256 && SATISFIES_CACHE.clear(), SATISFIES_CACHE.set(key, ok), ok;
  }
  var ID_FROM_WORD = /^[a-zA-Z0-9_-]+$/, ID_FROM_NEEDLES = /* @__PURE__ */ new Map(), ID_FROM_REGEXES = /* @__PURE__ */ new Map(), UID_SALT = Math.random().toString(36).slice(2, 6), uidSeq = 0, ESC_TEST = /[&<>"'`]/, WS_RE = /\s/, WS_RUN_RE = /\s+/g;
  function num(s) {
    if (typeof s == "number") return Number.isFinite(s) ? Math.trunc(s) : 0;
    if (s == null) return 0;
    let str = typeof s == "string" ? s : String(s), len = str.length, neg = !1, seenSign = !1, found = !1, acc = 0, digits = 0;
    for (let i = 0; i < len; i++) {
      let c = str.charCodeAt(i);
      if (c >= 48 && c <= 57)
        if (found || (found = !0, neg = seenSign), digits++, digits <= 15) acc = acc * 10 + (c - 48);
        else {
          let m = str.replace(/[,\s]/g, "").match(/-?\d+/);
          return m ? Number(m[0]) : 0;
        }
      else {
        if (c === 44 || c === 32 || c >= 9 && c <= 13 || c === 160 || c === 65279 || c > 127 && WS_RE.test(str[i]))
          continue;
        if (found)
          break;
        seenSign = c === 45;
      }
    }
    return found ? neg ? acc === 0 ? -0 : -acc : acc : 0;
  }
  function text(el) {
    let raw = el?.textContent;
    if (!raw) return "";
    let str = typeof raw == "string" ? raw : String(raw), len = str.length;
    if (len === 0) return "";
    let c0 = str.charCodeAt(0), cLast = str.charCodeAt(len - 1);
    if (c0 <= 32 || cLast <= 32 || c0 === 160 || cLast === 160 || c0 === 65279 || cLast === 65279 || c0 === 12288 || cLast === 12288)
      return str.replace(WS_RUN_RE, " ").trim();
    let prevSpace = !1;
    for (let i = 0; i < len; i++) {
      let c = str.charCodeAt(i);
      if (c === 32) {
        if (prevSpace) return str.replace(WS_RUN_RE, " ").trim();
        prevSpace = !0;
      } else if (prevSpace = !1, c < 32 || c === 160 || c === 65279 || c === 12288 || c >= 5760 && c <= 8287 && WS_RE.test(str[i]))
        return str.replace(WS_RUN_RE, " ").trim();
    }
    return str;
  }
  function idFrom(href, prefix2) {
    if (!href) return null;
    let str = String(href), needle = ID_FROM_NEEDLES.get(prefix2);
    if (needle === void 0 && ID_FROM_WORD.test(prefix2) && (needle = `/${prefix2}/`, ID_FROM_NEEDLES.size < 64 && ID_FROM_NEEDLES.set(prefix2, needle)), needle !== void 0) {
      for (let pos = 0; (pos = str.indexOf(needle, pos)) !== -1; ) {
        let start = pos + needle.length, end = start, acc = 0;
        for (; end < str.length; ) {
          let d = str.charCodeAt(end) - 48;
          if (d < 0 || d > 9) break;
          acc = acc * 10 + d, end++;
        }
        if (end > start) return end - start <= 15 ? acc : Number(str.slice(start, end));
        pos = start;
      }
      return null;
    }
    let re = ID_FROM_REGEXES.get(prefix2);
    re || (re = new RegExp(`/${prefix2}/(\\d+)`), ID_FROM_REGEXES.size < 64 && ID_FROM_REGEXES.set(prefix2, re));
    let m = str.match(re);
    return m ? Number(m[1]) : null;
  }
  var uid = (prefix2 = "lsb") => `${prefix2}-${UID_SALT}${(++uidSeq).toString(36)}`;
  function throttle(fn, wait) {
    let last = 0, timer = null, pending = null;
    return function(...args) {
      pending = args;
      let now = Date.now(), rest = wait - (now - last);
      rest <= 0 ? (last = now, fn.apply(this, pending)) : timer || (timer = setTimeout(() => {
        timer = null, last = Date.now(), fn.apply(this, pending);
      }, rest));
    };
  }
  function esc(s) {
    if (s == null) return "";
    let str = typeof s == "string" ? s : String(s);
    if (!ESC_TEST.test(str)) return str;
    let out = "", last = 0;
    for (let i = 0; i < str.length; i++) {
      let rep;
      switch (str.charCodeAt(i)) {
        case 38:
          rep = "&amp;";
          break;
        case 60:
          rep = "&lt;";
          break;
        case 62:
          rep = "&gt;";
          break;
        case 34:
          rep = "&quot;";
          break;
        case 39:
          rep = "&#39;";
          break;
        case 96:
          rep = "&#96;";
          break;
        default:
          continue;
      }
      i > last && (out += str.slice(last, i)), out += rep, last = i + 1;
    }
    return last < str.length ? out + str.slice(last) : out;
  }

  // src/bus.js
  var isWildcard = (ev) => ev === "*" || ev.length >= 2 && ev.charCodeAt(ev.length - 1) === 42 && ev.charCodeAt(ev.length - 2) === 58, EventMeta = class {
    constructor(event, source, prefix2, seq, ts) {
      this.event = event, this.source = source, this._p = prefix2, this._s = seq, this._ts = ts, this._id = null;
    }
    get ts() {
      return this._ts || (this._ts = Date.now());
    }
    get id() {
      return this._id || (this._id = `${this._p}${this._s}`);
    }
    toJSON() {
      return { event: this.event, source: this.source, ts: this.ts, id: this.id };
    }
  }, RpcMeta = class {
    constructor(name) {
      this.name = name, this._ts = 0;
    }
    get ts() {
      return this._ts || (this._ts = Date.now());
    }
    toJSON() {
      return { name: this.name, ts: this.ts };
    }
  }, Bus = class {
    constructor({ onError } = {}) {
      this._map = /* @__PURE__ */ new Map(), this._wildcards = /* @__PURE__ */ new Map(), this._wildcardCache = /* @__PURE__ */ new Map(), this._owners = /* @__PURE__ */ new Map(), this._handlers = /* @__PURE__ */ new Map(), this._onError = onError || ((e, info) => console.error("[LSB bus]", info, e)), this._replay = /* @__PURE__ */ new Map(), this._evPrefix = `${uid("ev")}-`, this._evSeq = 0;
    }
    _ownerBucket(owner) {
      let bucket = this._owners.get(owner);
      return bucket || (bucket = { listeners: /* @__PURE__ */ new Set(), handlers: /* @__PURE__ */ new Set() }, this._owners.set(owner, bucket)), bucket;
    }
    _deleteFromMap(rec) {
      let map = rec.wildcard ? this._wildcards : this._map, set = map.get(rec.event);
      return !set || !set.delete(rec) ? !1 : (set._arr = null, set.size || (map.delete(rec.event), rec.wildcard && this._wildcardCache.clear()), !0);
    }
    _removeRec(rec) {
      if (!this._deleteFromMap(rec)) return !1;
      let ob = this._owners.get(rec.owner);
      return ob && (ob.listeners.delete(rec), !ob.listeners.size && !ob.handlers.size && this._owners.delete(rec.owner)), !0;
    }
    on(event, fn, { owner = "anonymous", once = !1 } = {}) {
      if (typeof fn != "function") throw new TypeError("on(event, fn): fn 必须是函数");
      let wildcard = isWildcard(event), rec = { fn, owner, once, event, wildcard }, map = wildcard ? this._wildcards : this._map, set = map.get(event);
      if (set || (set = /* @__PURE__ */ new Set(), set._arr = null, map.set(event, set), wildcard && this._wildcardCache.clear()), set.add(rec), set._arr = null, this._ownerBucket(owner).listeners.add(rec), this._replay.has(event)) {
        let { payload, meta, raw } = this._replay.get(event);
        this._invoke(rec, raw || payload === null || typeof payload != "object" ? payload : clone(payload), meta);
      }
      return () => this._removeRec(rec);
    }
    once(event, fn, opts = {}) {
      return this.on(event, fn, { ...opts, once: !0 });
    }
    off(event, fn) {
      let set = (isWildcard(event) ? this._wildcards : this._map).get(event);
      if (!set) return !1;
      for (let rec of set) if (rec.fn === fn) return this._removeRec(rec);
      return !1;
    }
    offOwner(owner) {
      let ob = this._owners.get(owner);
      if (ob) {
        for (let rec of ob.listeners) this._deleteFromMap(rec);
        for (let name of ob.handlers) this._handlers.get(name)?.owner === owner && this._handlers.delete(name);
        this._owners.delete(owner);
      }
    }
    hasListeners(event) {
      return this._map.has(event) ? !0 : this._wildcards.size > 0 && this._matchWildcards(event) !== null;
    }
    emit(event, payload, opts) {
      let exact = this._map.get(event), wildcards = this._wildcards.size > 0 ? this._matchWildcards(event) : null, sticky = opts !== void 0 && opts.sticky;
      if (exact === void 0 && wildcards === null && !sticky) return 0;
      let raw = opts !== void 0 && opts.raw, needsClone = !raw && payload !== null && typeof payload == "object", meta = new EventMeta(event, opts !== void 0 && opts.source || "core", this._evPrefix, ++this._evSeq, sticky ? Date.now() : 0);
      sticky && this._replay.set(event, { payload: needsClone ? clone(payload) : payload, meta, raw: !!raw });
      let n = 0;
      if (wildcards !== null)
        for (let i = 0; i < wildcards.length; i++) {
          let set = wildcards[i], arr = set._arr || (set._arr = [...set]);
          for (let j = 0; j < arr.length; j++)
            n++, this._invoke(arr[j], needsClone ? clone(payload) : payload, meta);
        }
      if (exact !== void 0) {
        let arr = exact._arr || (exact._arr = [...exact]);
        for (let i = 0; i < arr.length; i++)
          n++, this._invoke(arr[i], needsClone ? clone(payload) : payload, meta);
      }
      return n;
    }
    _invoke(rec, payload, meta) {
      rec.once && this._removeRec(rec);
      try {
        let r = rec.fn(payload, meta);
        r != null && typeof r.catch == "function" && r.catch((e) => this._onError(e, { event: meta.event, owner: rec.owner, async: !0 }));
      } catch (e) {
        this._onError(e, { event: meta.event, owner: rec.owner });
      }
    }
    _matchWildcards(event) {
      let cached = this._wildcardCache.get(event);
      if (cached !== void 0) return cached;
      let ev = typeof event == "string" ? event : String(event), matched = null, star = this._wildcards.get("*");
      star && (matched = [star]);
      for (let pos = -1; (pos = ev.indexOf(":", pos + 1)) !== -1; ) {
        let b = this._wildcards.get(`${ev.slice(0, pos)}:*`);
        b && (matched === null ? matched = [b] : matched.push(b));
      }
      return this._wildcardCache.size >= 512 && this._wildcardCache.clear(), this._wildcardCache.set(event, matched), matched;
    }
    handle(name, fn, { owner = "anonymous", fallback = !1, onYield = null } = {}) {
      let prev = this._handlers.get(name);
      if (prev) {
        if (!prev.fallback || fallback) throw new Error(`handle('${name}') 已被 ${prev.owner} 占用`);
        let prevOb = this._owners.get(prev.owner);
        if (prevOb && (prevOb.handlers.delete(name), !prevOb.listeners.size && !prevOb.handlers.size && this._owners.delete(prev.owner)), this._handlers.delete(name), typeof prev.onYield == "function")
          try {
            prev.onYield(owner);
          } catch {
          }
      }
      return this._handlers.set(name, { owner, fn, fallback: !!fallback, onYield }), this._ownerBucket(owner).handlers.add(name), () => {
        if (this._handlers.get(name)?.fn !== fn) return;
        this._handlers.delete(name);
        let ob = this._owners.get(owner);
        ob && (ob.handlers.delete(name), !ob.listeners.size && !ob.handlers.size && this._owners.delete(owner));
      };
    }
    hasHandler(name) {
      return this._handlers.has(name);
    }
    request(name, payload, opts) {
      let rec = this._handlers.get(name);
      if (!rec) return Promise.reject(new Error(`no handler for '${name}'`));
      let timeout = opts === void 0 || opts.timeout === void 0 ? 15e3 : opts.timeout, res;
      try {
        res = rec.fn(payload === null || typeof payload != "object" ? payload : clone(payload), new RpcMeta(name));
      } catch (err) {
        return Promise.reject(err);
      }
      return res === null || typeof res != "object" && typeof res != "function" || typeof res.then != "function" || !timeout ? Promise.resolve(res) : new Promise((resolve, reject) => {
        let settled = !1, timer = null, done = (fn, val) => {
          settled || (settled = !0, timer !== null && clearTimeout(timer), fn(val));
        }, arm = () => {
          settled || (timer = setTimeout(() => done(reject, new Error(`request '${name}' 超时 ${timeout}ms`)), timeout));
        };
        res.then((v) => done(resolve, v), (e) => done(reject, e)), typeof queueMicrotask == "function" ? queueMicrotask(arm) : arm();
      });
    }
    listEvents() {
      return this._wildcards.size ? [...this._map.keys(), ...this._wildcards.keys()].sort() : [...this._map.keys()].sort();
    }
    listHandlers() {
      return [...this._handlers.entries()].map(([name, r]) => ({ name, owner: r.owner }));
    }
  };

  // src/abort.js
  function abortError() {
    return Object.assign(new Error("请求已停止"), { name: "AbortError" });
  }
  function throwIfAborted(signal) {
    if (signal?.aborted) throw abortError();
  }
  function withAbort(value, signal) {
    return signal ? new Promise((resolve, reject) => {
      let stop = () => {
        signal.removeEventListener("abort", stop), reject(abortError());
      };
      signal.addEventListener("abort", stop, { once: !0 }), Promise.resolve(value).then(resolve, reject).finally(() => signal.removeEventListener("abort", stop)), signal.aborted && stop();
    }) : Promise.resolve(value);
  }
  function abortableDelay(ms, signal) {
    return throwIfAborted(signal), new Promise((resolve, reject) => {
      let timer = setTimeout(() => {
        signal?.removeEventListener("abort", stop), resolve();
      }, ms), stop = () => {
        clearTimeout(timer), signal.removeEventListener("abort", stop), reject(abortError());
      };
      signal?.addEventListener("abort", stop, { once: !0 });
    });
  }

  // src/site.js
  var site_exports = {};
  __export(site_exports, {
    ROUTES: () => ROUTES,
    SEL: () => SEL,
    USER_TABS: () => USER_TABS,
    detectPage: () => detectPage,
    installNativeListCompatibility: () => installNativeListCompatibility,
    listPages: () => listPages,
    nativeListConfig: () => nativeListConfig,
    nativeListOwned: () => nativeListOwned,
    parseLikeTargets: () => parseLikeTargets,
    parseList: () => parseList,
    parseListItem: () => parseListItem,
    parseNotifications: () => parseNotifications,
    parsePost: () => parsePost,
    parseTopic: () => parseTopic,
    parseTopicFavoriteState: () => parseTopicFavoriteState,
    parseUser: () => parseUser,
    parseUserReplies: () => parseUserReplies,
    readCsrf: () => readCsrf,
    readCurrentUser: () => readCurrentUser,
    readForums: () => readForums,
    readTopicTitle: () => readTopicTitle,
    snapshot: () => snapshot
  });

  // src/site/routes.js
  var USER_TABS = ["topics", "replies", "attachments", "notifications", "points_rewards", "favorites"], NODE_TABS = ["topics", "mine", "followed", "popular", "recommended", "latest"], NODE_SORTS = ["comment", "new", "joined", "hot"], posInt = (v) => {
    let n = Number(v);
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  }, querySuffix = (entries) => {
    let q = new URLSearchParams();
    for (let [k, v] of entries) v != null && v !== "" && q.set(k, String(v));
    let s = q.toString();
    return s ? `?${s}` : "";
  }, ROUTES = {
    home: "/",
    homeSorted: (sort = "post", p = 1) => `/index.php?sort=${sort}${p > 1 ? `&p=${p}` : ""}`,
    forum: (id2, { sort, p } = {}) => `/forum/${id2}${querySuffix([["sort", sort || null], ["p", p > 1 ? p : null]])}`,
    topic: (id2, p = 1) => `/topic/${id2}${p > 1 ? `?p=${p}` : ""}`,
    topicReply: (topicId, postId) => {
      let topic = posInt(topicId), post = posInt(postId);
      if (!topic || !post) throw new Error("主题或回帖路由 ID 无效");
      return `/topic/${topic}?replyid=${post}`;
    },
    user: (id2, tab, p = 1) => {
      let uid2 = posInt(id2), page = posInt(p);
      if (!uid2 || !page) throw new Error("用户路由 ID 或页码无效");
      if (tab != null && !USER_TABS.includes(String(tab))) throw new Error("用户路由 tab 无效");
      return `/user/${uid2}${querySuffix([["tab", tab], ["p", page > 1 ? page : null]])}`;
    },
    forumList: "/forum_list",
    profile: "/profile",
    topicEdit: "/topic_edit",
    search: "/search",
    searchResults: (query, field, p = 1) => {
      let q = String(query || "").trim(), page = posInt(p);
      if (!q || !["title", "body", "reply"].includes(String(field))) throw new Error("搜索结果路由参数无效");
      if (!page) throw new Error("搜索结果页码无效");
      return `/index.php${querySuffix([["q", q], ["field", field], ["p", page > 1 ? page : null]])}`;
    },
    checkin: "/daily_checkin",
    leaderboard: (type = "points") => `/leaderboard?type=${type}`,
    invite: "/invite_center",
    inviteLegacy: "/invite_code",
    gacha: "/gacha",
    gachaMarket: "/gacha_market",
    gachaProfile: "/gacha_profile",
    gachaForge: "/gacha_forge_center",
    gachaRecycle: "/gacha_recycle_center",
    gachaRecipes: "/gacha_recipes",
    wallet: "/community_wallet",
    featured: "/topic_featured",
    hotDiscussions: "/hot_discussions",
    resourceVoteRanking: "/resource_vote_ranking",
    footprint: "/unread_topic_notice_footprint",
    collections: "/topic_collections",
    collection: (id2) => `/topic_collection/${id2}`,
    nodes: (tab, p = 1) => {
      let page = posInt(p), key = tab === "everyone" ? "popular" : tab == null ? null : String(tab);
      if (!page || key != null && !NODE_TABS.includes(key)) throw new Error("节点目录 tab 或页码无效");
      return `/nodes${querySuffix([["tab", key], ["p", page > 1 ? page : null]])}`;
    },
    node: (id2, { sort, p = 1 } = {}) => {
      let nodeId = posInt(id2), page = posInt(p);
      if (!nodeId || !page) throw new Error("节点路由 ID 或页码无效");
      if (sort != null && !NODE_SORTS.includes(String(sort))) throw new Error("节点路由排序无效");
      return `/node/${nodeId}${querySuffix([["sort", sort], ["p", page > 1 ? page : null]])}`;
    },
    identity: "/identity_center",
    promotions: "/promotions",
    essenceReview: "/topic_essence_review_list",
    colorScheme: "/color_scheme",
    keywordFilter: "/home_keyword_filter_settings",
    messages: "/direct_messages",
    userBlock: "/user_block",
    login: "/login",
    register: "/register",
    sitePlugins: "/runtime_info_plugins",
    dailyHotTopicsRss: "/daily_hot_topics_rss",
    userModeration: "/user_moderation",
    donate: (topicId) => `/donate${topicId ? `?topic_id=${topicId}` : ""}`,
    donateFeed: "/donate_feed",
    notify: (id2) => `/notify/${id2}`,
    report: (id2) => `/content_report/${id2}`,
    post: {
      reply: "/reply_edit",
      topic: "/topic_edit",
      favorite: "/topic_favorite",
      likeCoin: "/lsb_like_coin",
      attachment: "/attachment_upload",
      preview: "/nb_editor_preview",
      featured: "/topic_featured",
      search: "/search"
    }
  };
  function listPages(root = document) {
    let doc = root?.nodeType === 9 ? root : root?.ownerDocument, baseHref = doc?.location?.href || doc?.defaultView?.location?.href || "https://linux.sb/", origin = "https://linux.sb";
    try {
      origin = new URL(baseHref).origin;
    } catch {
    }
    let pages = /* @__PURE__ */ new Set([1]);
    for (let a of root?.querySelectorAll?.(".pagination a[href]") || [])
      try {
        let url = new URL(a.getAttribute("href"), baseHref);
        if (url.origin !== origin) continue;
        let page = posInt(url.searchParams.get("p"));
        page && pages.add(page);
      } catch {
      }
    return [...pages].sort((a, b) => a - b);
  }

  // src/site/selectors.js
  var SEL = {
    topicPosts: "ul.topic-post-list > li.post-entry:not(.reply-pin-duplicate), ul.post-list > li.post-entry:not(.reply-pin-duplicate)",
    topicUl: "ul.topic-post-list, ul.post-list",
    listItems: "ul.post-list > li.post-item:not(.post-entry):not(.topic-collections-collection-row)",
    listUl: "ul.post-list",
    postEntry: "li.post-entry"
  };

  // src/site/chrome.js
  var KNOWN_STATIC_ROUTES = Object.assign(/* @__PURE__ */ Object.create(null), {
    "/profile": "profile",
    "/topic_edit": "topic_edit",
    "/daily_checkin": "checkin",
    "/leaderboard": "leaderboard",
    "/invite_center": "invite",
    "/invite_code": "invite",
    "/forum_list": "forum_list",
    "/search": "search",
    "/donate": "donate",
    "/gacha": "gacha",
    "/gacha_market": "gacha_market",
    "/gacha_profile": "gacha_profile",
    "/gacha_forge_center": "gacha_forge",
    "/gacha_recycle_center": "gacha_recycle",
    "/gacha_recipes": "gacha_recipes",
    "/community_wallet": "wallet",
    "/topic_featured": "featured",
    "/hot_discussions": "hot_discussions",
    "/resource_vote_ranking": "resource_vote_ranking",
    "/unread_topic_notice_footprint": "footprint",
    "/identity_center": "identity",
    "/promotions": "promotions",
    "/topic_essence_review_list": "essence_review",
    "/color_scheme": "color_scheme",
    "/home_keyword_filter_settings": "keyword_filter",
    "/direct_messages": "messages",
    "/user_block": "user_block",
    "/login": "login",
    "/register": "register",
    "/runtime_info_plugins": "site_plugins",
    "/daily_hot_topics_rss": "hot_topics_rss",
    "/user_moderation": "user_moderation",
    "/donate_feed": "donate_feed"
  });
  function hasClassToken(cn, tok) {
    if (typeof cn != "string") return !1;
    let len = tok.length;
    if (cn.length < len) return !1;
    let pos = cn.indexOf(tok);
    for (; pos !== -1; ) {
      if ((pos === 0 || cn.charCodeAt(pos - 1) <= 32) && (pos + len === cn.length || cn.charCodeAt(pos + len) <= 32)) return !0;
      pos = cn.indexOf(tok, pos + 1);
    }
    return !1;
  }
  function parseTrailingUint(path, prefixLen) {
    let len = path.length;
    if (len <= prefixLen) return -1;
    let acc = 0;
    for (let i = prefixLen; i < len; i++) {
      let d = path.charCodeAt(i) - 48;
      if (d < 0 || d > 9) return -1;
      acc = acc * 10 + d;
    }
    return len - prefixLen <= 15 ? acc : Number(path.slice(prefixLen));
  }
  function makeQueryReader(search) {
    if (!search || search.length <= 1) return () => null;
    let usp = null;
    return (key) => {
      if (usp !== null) return usp.get(key);
      let kLen = key.length, pos = search.charCodeAt(0) === 63 ? 1 : 0, len = search.length;
      for (; pos <= len; ) {
        let amp = search.indexOf("&", pos);
        amp === -1 && (amp = len);
        let eq = search.indexOf("=", pos);
        if ((eq !== -1 && eq < amp ? eq : amp) - pos === kLen && search.startsWith(key, pos)) {
          if (eq === -1 || eq >= amp) return "";
          let val = search.slice(eq + 1, amp);
          return val.indexOf("%") === -1 && val.indexOf("+") === -1 ? val : (usp = new URLSearchParams(search), usp.get(key));
        }
        if (amp === len) break;
        pos = amp + 1;
      }
      return null;
    };
  }
  function detectPage(loc = location) {
    let path = loc.pathname || "/", end = path.length;
    for (; end > 0 && path.charCodeAt(end - 1) === 47; ) end--;
    path = end === 0 ? "/" : end === path.length ? path : path.slice(0, end);
    let staticType = KNOWN_STATIC_ROUTES[path];
    if (staticType !== void 0) return { type: staticType };
    let qp = makeQueryReader(loc.search), pRaw = qp("p"), page = pRaw ? Number(pRaw) : 1;
    if (path === "/" || path === "/index.php") {
      let query = qp("q");
      return query != null && query.trim() !== "" ? { type: "search", query, field: qp("field") || "title", page } : { type: "home", page, sort: qp("sort") || "post" };
    }
    let ch1 = path.charCodeAt(1);
    if (ch1 === 116) {
      if (path.startsWith("/topic/")) {
        let id2 = parseTrailingUint(path, 7);
        if (id2 >= 0) return { type: "topic", id: id2, page };
      } else if (path.startsWith("/topic_collection/")) {
        let id2 = parseTrailingUint(path, 18);
        if (id2 >= 0) return { type: "collection", id: id2 };
      } else if (path === "/topic_collections")
        return { type: "collections", tab: qp("tab") || "mine" };
    } else if (ch1 === 102) {
      if (path.startsWith("/forum/")) {
        let id2 = parseTrailingUint(path, 7);
        if (id2 >= 0) return { type: "forum", id: id2, page, sort: qp("sort") || "comment" };
      } else if (path === "/forum_oauth_apps" && qp("view") === "directory")
        return { type: "app_directory" };
    } else if (ch1 === 117) {
      if (path.startsWith("/user/")) {
        let id2 = parseTrailingUint(path, 6);
        if (id2 >= 0) return { type: "user", id: id2, tab: qp("tab") || "topics" };
      }
    } else if (ch1 === 110) {
      if (path === "/nodes") {
        let tab = qp("tab") || "mine";
        return { type: "nodes", tab: tab === "everyone" ? "popular" : tab, page };
      }
      if (path.startsWith("/node/")) {
        if (path.charCodeAt(6) >= 49 && path.charCodeAt(6) <= 57) {
          let id2 = parseTrailingUint(path, 6);
          if (id2 > 0 && Number.isSafeInteger(id2)) return { type: "node", id: id2, sort: qp("sort") || "comment", page };
        }
      } else if (path.startsWith("/notify/")) {
        let id2 = parseTrailingUint(path, 8);
        if (id2 >= 0) return { type: "notify", id: id2 };
      }
    } else if (ch1 === 99 && path.startsWith("/content_report/")) {
      let id2 = parseTrailingUint(path, 16);
      if (id2 >= 0) return { type: "report", id: id2 };
    }
    return { type: "unknown", path };
  }
  function readCsrf(doc = document) {
    let forms = doc?.forms;
    if (forms && forms.length)
      for (let i = 0; i < forms.length; i++) {
        let el = forms[i].elements?._csrf;
        if (el) {
          if (el.tagName === "INPUT") return el.value ?? null;
          if (el.length) {
            for (let j = 0; j < el.length; j++) if (el[j].tagName === "INPUT") return el[j].value ?? null;
          }
        }
      }
    return doc?.querySelector?.('input[name="_csrf"]')?.value ?? null;
  }
  var MY_MENU_RE = /^我的(主题|回帖|收藏|通知|积分|称号)/;
  function readCurrentUser(doc = document) {
    let uidOf = (a) => a ? idFrom(a.getAttribute("href"), "user") : null, myUid = null, fallbackB = null, inspectLinks = (links) => {
      for (let i = 0; i < links.length; i++) {
        let a = links[i], href = a.getAttribute("href");
        if (!href || href.indexOf("/user/") === -1) continue;
        let fc = a.firstChild, rawText = fc && fc.nodeType === 3 && !fc.nextSibling ? fc.nodeValue : a.textContent;
        if (!rawText || rawText.indexOf("我的") === -1) continue;
        let s = text(a);
        if (s === "我的主页") {
          let uid2 = uidOf(a);
          if (uid2 != null)
            return myUid = uid2, !0;
        } else fallbackB == null && MY_MENU_RE.test(s) && (fallbackB = uidOf(a));
      }
      return !1;
    };
    try {
      let drawer = doc.getElementById?.("mobile-menu-drawer"), found = drawer ? inspectLinks(drawer.getElementsByTagName("a")) : !1;
      if (!found && doc.getElementsByClassName) {
        let userLinks = doc.getElementsByClassName("user-links");
        for (let i = 0; i < userLinks.length && !found; i++) found = inspectLinks(userLinks[i].getElementsByTagName("a"));
      }
      !found && fallbackB == null && inspectLinks(doc.querySelectorAll('a[href*="/user/"]')), myUid == null && (myUid = fallbackB);
    } catch {
      myUid = null;
    }
    let card = null;
    if (doc.getElementsByClassName) {
      let cards = doc.getElementsByClassName("user-card");
      for (let i = 0; i < cards.length; i++)
        if (hasClassToken(cards[i].className, "sidebar-card")) {
          card = cards[i];
          break;
        }
    } else
      card = doc.querySelector(".sidebar-card.user-card");
    let cardLink = null;
    if (card)
      if (card.getElementsByClassName) {
        let names = card.getElementsByClassName("user-name");
        for (let i = 0; i < names.length; i++) if (names[i].tagName === "A") {
          cardLink = names[i];
          break;
        }
      } else
        cardLink = card.querySelector("a.user-name");
    if (myUid == null)
      try {
        doc.querySelector('a[href="/profile"], a.btn-post[href="/topic_edit"], a[href="/daily_checkin"]') && (myUid = uidOf(cardLink));
      } catch {
      }
    let isSelf = myUid != null && uidOf(cardLink) === myUid, rankEl = card ? card.getElementsByClassName ? card.getElementsByClassName("user-rank")[0] : card.querySelector(".user-rank") : null, rank = text(rankEl), sep = rank.indexOf("·"), avatarEl = isSelf && card ? card.getElementsByClassName ? card.getElementsByClassName("avatar-img")[0] : card.querySelector(".avatar-img") : null;
    return {
      guest: myUid == null,
      uid: myUid,
      name: isSelf ? text(cardLink) : null,
      rank: isSelf ? rank : null,
      points: isSelf ? num(sep !== -1 ? rank.slice(sep + 1) : "") : null,
      group: isSelf && (sep !== -1 ? rank.slice(0, sep) : rank).trim() || null,
      avatar: avatarEl && avatarEl.getAttribute("src") || null
    };
  }
  function readForums(doc = document) {
    let out = /* @__PURE__ */ new Map(), addNavLink = (a) => {
      let href = a.getAttribute("href");
      if (!href || !href.startsWith("/forum/")) return;
      let id2 = idFrom(href, "forum");
      id2 && !out.has(id2) && out.set(id2, { id: id2, name: text(a) });
    }, addCountLink = (a) => {
      let href = a.getAttribute("href");
      if (!href || !href.startsWith("/forum/")) return;
      let id2 = idFrom(href, "forum");
      if (!id2) return;
      let nameEl = null, countEl = null, stack = [a];
      for (; stack.length; ) {
        let parent = stack.pop();
        for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
          let cn = el.className;
          typeof cn == "string" && cn.length > 0 && cn.indexOf("forum-enhancements-") !== -1 && (!nameEl && (hasClassToken(cn, "forum-enhancements-left-name") || hasClassToken(cn, "forum-enhancements-sidebar-name") || hasClassToken(cn, "forum-enhancements-name")) && (nameEl = el), !countEl && (hasClassToken(cn, "forum-enhancements-left-count") || hasClassToken(cn, "forum-enhancements-sidebar-count") || hasClassToken(cn, "forum-enhancements-count")) && (countEl = el)), el.firstElementChild && stack.push(el);
        }
      }
      let rec = out.get(id2) || { id: id2, name: nameEl ? text(nameEl) : text(a) };
      if (nameEl && (rec.name = text(nameEl)), countEl) {
        let n = num(text(countEl));
        Number.isFinite(n) && (rec.topics = n);
      }
      out.set(id2, rec);
    };
    if (doc?.body && doc.body.nodeType === 1) {
      let scanContainer = (el, fn) => {
        if (!el) return;
        let links = el.getElementsByTagName("a");
        for (let i = 0; i < links.length; i++) fn(links[i]);
      }, navContainers = [], countContainers = [], directCountLinks = [], drawer = doc.getElementById?.("mobile-menu-drawer") || null, walk = (el) => {
        let tag = el.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "SVG" || tag === "svg" || tag === "HEAD") return;
        let cn = el.className;
        if (typeof cn == "string" && cn.length > 0) {
          if (tag === "UL" && hasClassToken(cn, "post-list") || tag === "LI" && hasClassToken(cn, "post-item")) return;
          if (cn.indexOf("forum-") !== -1) {
            if (hasClassToken(cn, "forum-nav") || hasClassToken(cn, "forum-more-region")) {
              navContainers.push(el);
              return;
            }
            if (hasClassToken(cn, "forum-enhancements-left-navigation") || hasClassToken(cn, "forum-enhancements-sidebar-list")) {
              countContainers.push(el);
              return;
            }
            if (tag === "A" && hasClassToken(cn, "forum-enhancements-link")) {
              directCountLinks.push(el);
              return;
            }
          }
        }
        if (el !== drawer)
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c);
      };
      walk(doc.body);
      for (let i = 0; i < navContainers.length; i++) scanContainer(navContainers[i], addNavLink);
      scanContainer(drawer, addNavLink);
      for (let i = 0; i < countContainers.length; i++) scanContainer(countContainers[i], addCountLink);
      for (let i = 0; i < directCountLinks.length; i++) addCountLink(directCountLinks[i]);
    } else {
      let navSel = '.forum-nav a[href^="/forum/"], #mobile-menu-drawer a[href^="/forum/"], .forum-more-region a[href^="/forum/"]';
      for (let a of doc.querySelectorAll(navSel)) addNavLink(a);
      let cntSel = '.forum-enhancements-left-navigation a[href^="/forum/"], .forum-enhancements-sidebar-list a[href^="/forum/"], a.forum-enhancements-link[href^="/forum/"]';
      for (let a of doc.querySelectorAll(cntSel)) addCountLink(a);
    }
    return [...out.values()].sort((a, b) => a.id - b.id);
  }

  // src/site/parsers.js
  var RED_PACKET_ENDED = /结束|已抢|抢完|已领|ended|expired/i, VIRTUAL_CARD_ENDED = /结束|已结束|已发完|ended|expired/i, COUNT_RE = /^\d[\d,]*$/, WS_RUN = /\s+/g, blobOf = (el) => el.className + " " + text(el);
  function hasClassToken2(cn, tok) {
    if (typeof cn != "string") return !1;
    let len = tok.length;
    if (cn.length < len) return !1;
    let pos = cn.indexOf(tok);
    for (; pos !== -1; ) {
      if ((pos === 0 || cn.charCodeAt(pos - 1) <= 32) && (pos + len === cn.length || cn.charCodeAt(pos + len) <= 32)) return !0;
      pos = cn.indexOf(tok, pos + 1);
    }
    return !1;
  }
  var redPacketState = (els) => els.length ? els.some((el) => hasClassToken2(el.className, "is-ended") || RED_PACKET_ENDED.test(blobOf(el))) ? "ended" : "live" : null;
  function virtualCardState(els) {
    return els.length ? els.some((el) => hasClassToken2(el.className, "finished") || VIRTUAL_CARD_ENDED.test(blobOf(el))) ? "ended" : els.some((el) => hasClassToken2(el.className, "active") || /发卡中|发放中/.test(text(el))) ? "live" : "ended" : null;
  }
  function docBaseUrl(root) {
    let doc = root?.ownerDocument || root, href = doc?.location?.href || doc?.defaultView?.location?.href || "";
    try {
      return /^https?:\/\//i.test(href) ? new URL(href) : new URL("https://linux.sb/");
    } catch {
      return null;
    }
  }
  function collectTextSkipping(root, skipFn) {
    let out = "", walk = (node) => {
      for (let c = node.firstChild; c; c = c.nextSibling)
        c.nodeType === 3 ? out += c.nodeValue || "" : c.nodeType === 1 && !skipFn(c) && walk(c);
    };
    return walk(root), out ? out.replace(WS_RUN, " ").trim() : "";
  }
  function parseNodeIdFromHref(href, base) {
    if (!href) return 0;
    if (href.startsWith("/node/")) {
      let len = href.length;
      if (len <= 6) return 0;
      let first = href.charCodeAt(6);
      if (first < 49 || first > 57) return 0;
      let acc = first - 48;
      for (let i = 7; i < len; i++) {
        let d = href.charCodeAt(i) - 48;
        if (d < 0 || d > 9) return 0;
        acc = acc * 10 + d;
      }
      let id2 = len - 6 <= 15 ? acc : Number(href.slice(6));
      return Number.isSafeInteger(id2) && id2 > 0 ? id2 : 0;
    }
    try {
      let url = new URL(href, base);
      if (url.origin !== base.origin || url.search || url.hash) return 0;
      let m = url.pathname.match(/^\/node\/([1-9]\d*)$/), id2 = m ? Number(m[1]) : 0;
      return Number.isSafeInteger(id2) && id2 > 0 ? id2 : 0;
    } catch {
      return 0;
    }
  }
  function skipNodeTagDecor(el) {
    let tag = el.tagName;
    return tag === "SVG" || tag === "svg" || tag === "IMG" || el.getAttribute("aria-hidden") === "true";
  }
  function nodeAssociationsFromAnchors(anchors, base) {
    if (!base || !anchors?.length) return [];
    let nodes = /* @__PURE__ */ new Map();
    for (let i = 0; i < anchors.length; i++) {
      let anchor = anchors[i], href = anchor.getAttribute("href");
      if (!href) continue;
      let id2 = parseNodeIdFromHref(href, base);
      if (!id2 || nodes.has(id2)) continue;
      let name = anchor.firstElementChild ? collectTextSkipping(anchor, skipNodeTagDecor) : text(anchor);
      name && nodes.set(id2, { id: id2, name, url: `/node/${id2}` });
    }
    return [...nodes.values()];
  }
  function isVoteRateBadge(el) {
    return hasClassToken2(el.className, "resource_vote-rate");
  }
  function readTopicTitle(heading) {
    if (!heading) return "";
    if (!heading.firstElementChild) return text(heading);
    if (heading.getElementsByClassName) {
      if (heading.getElementsByClassName("resource_vote-rate").length === 0) return text(heading);
    } else if (!heading.querySelector(".resource_vote-rate"))
      return text(heading);
    return collectTextSkipping(heading, isVoteRateBadge);
  }
  function parseListItemInternal(li, skipAncestorCheck) {
    let cn0 = li.className;
    if (typeof cn0 == "string") {
      if (hasClassToken2(cn0, "post-entry") || hasClassToken2(cn0, "topic-collections-collection-row") || hasClassToken2(cn0, "node-node-row")) return null;
    } else {
      let cl = li.classList;
      if (cl.contains("post-entry") || cl.contains("topic-collections-collection-row") || cl.contains("node-node-row")) return null;
    }
    if (!skipAncestorCheck) {
      for (let p = li.parentElement; p; p = p.parentElement) if (hasClassToken2(p.className, "node-node-list")) return null;
    }
    let titleA = null, avatarAuthorA = null, metaAuthorA = null, forumA = null, stamp2 = null, replies = null, pinned = hasClassToken2(cn0, "topic-pinned"), badges = null, redEls = null, vcEls = null, nodeTagsEl = null, walk = (parent, inAvatar, inMeta, inForumMeta) => {
      for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
        let tag = el.tagName;
        if (tag === "SVG" || tag === "svg" || tag === "IMG" || tag === "BR" || tag === "HR") continue;
        let cn = el.className, hasCls = typeof cn == "string" && cn.length > 0;
        if (tag === "A") {
          if (!titleA && hasCls && hasClassToken2(cn, "post-title") && !hasClassToken2(cn, "post-author") && (titleA = el), inAvatar || inMeta || inForumMeta) {
            let href = el.getAttribute("href");
            href && (href.startsWith("/user/") ? inAvatar && !avatarAuthorA ? avatarAuthorA = el : inMeta && !metaAuthorA && (metaAuthorA = el) : !forumA && (inForumMeta || inMeta) && href.startsWith("/forum/") && (forumA = el));
          }
        } else if (tag === "SPAN") {
          if (!stamp2 && el.hasAttribute("data-performance-time"))
            stamp2 = el;
          else if (inMeta) {
            let fc = el.firstChild;
            if (fc && fc.nodeType === 3 && !fc.nextSibling) {
              let raw = fc.nodeValue;
              if (raw && raw.length > 0) {
                let t = raw.trim();
                t && t.charCodeAt(0) >= 48 && t.charCodeAt(0) <= 57 && COUNT_RE.test(t) && (replies = num(t));
              }
            } else {
              let t = text(el);
              t && t.charCodeAt(0) >= 48 && t.charCodeAt(0) <= 57 && COUNT_RE.test(t) && (replies = num(t));
            }
          }
        }
        let nextAvatar = inAvatar, nextMeta = inMeta, nextForumMeta = inForumMeta;
        if (hasCls) {
          if (cn.indexOf("badge") !== -1 || cn.indexOf("status") !== -1 || cn.indexOf("node-") !== -1) {
            let isStamp = hasClassToken2(cn, "topic-stamp-badge"), isRed = hasClassToken2(cn, "red-packet-title-status"), isVc = hasClassToken2(cn, "virtual-card-title-status");
            (isStamp || isRed || isVc) && ((badges || (badges = [])).push(text(el)), isRed && (redEls || (redEls = [])).push(el), isVc && (vcEls || (vcEls = [])).push(el)), !pinned && hasClassToken2(cn, "topic-badge") && hasClassToken2(cn, "pinned") && (pinned = !0), !nodeTagsEl && hasClassToken2(cn, "node-list-tags") && (nodeTagsEl = el);
          }
          !nextAvatar && cn.indexOf("post-avatar") !== -1 && hasClassToken2(cn, "post-avatar") && (nextAvatar = !0), !nextMeta && cn.indexOf("post-meta") !== -1 && hasClassToken2(cn, "post-meta") && (nextMeta = !0), !nextForumMeta && cn.indexOf("post-forum-meta") !== -1 && hasClassToken2(cn, "post-forum-meta") && (nextForumMeta = !0);
        }
        el.firstElementChild && walk(el, nextAvatar, nextMeta, nextForumMeta);
      }
    };
    if (walk(li, !1, !1, !1), !titleA) return null;
    let titleHref = titleA.getAttribute("href");
    if (titleHref && titleHref.indexOf("/topic_collection/") !== -1) return null;
    let authorA = avatarAuthorA || metaAuthorA, authorName = null;
    return authorA && (authorName = text(authorA), authorName || (authorName = (authorA.getElementsByTagName ? authorA.getElementsByTagName("img")[0] : authorA.querySelector("img"))?.getAttribute("alt") || null)), {
      id: idFrom(titleHref, "topic"),
      title: readTopicTitle(titleA),
      url: titleHref,
      authorId: authorA ? idFrom(authorA.getAttribute("href"), "user") : null,
      authorName,
      forumId: forumA ? idFrom(forumA.getAttribute("href"), "forum") : null,
      forumName: forumA ? text(forumA) : null,
      nodes: nodeTagsEl ? nodeAssociationsFromAnchors(nodeTagsEl.getElementsByTagName("a"), docBaseUrl(li)) : [],
      replies,
      lastActiveTs: stamp2 ? num(stamp2.getAttribute("data-performance-time")) : null,
      pinned,
      badges: badges || [],
      marks: { redPacket: redEls ? redPacketState(redEls) : null, virtualCard: vcEls ? virtualCardState(vcEls) : null },
      el: li
    };
  }
  function parseListItem(li) {
    return parseListItemInternal(li, !1);
  }
  function hasNodeListAncestor(el) {
    for (let p = el; p; p = p.parentElement) if (hasClassToken2(p.className, "node-node-list")) return !0;
    return !1;
  }
  var FAST_WALK_SKIP = /* @__PURE__ */ new Set(["HEAD", "SCRIPT", "STYLE", "SVG", "svg", "NOSCRIPT", "TEMPLATE"]);
  function findPostLists(root) {
    let out = [], start = root?.nodeType === 9 ? root.body || root.documentElement : root;
    if (!start || start.nodeType !== 1) return out;
    let walk = (el) => {
      let tag = el.tagName;
      if (!FAST_WALK_SKIP.has(tag) && !(tag === "DIV" && el.id === "lsb-shell")) {
        if (tag === "UL" && hasClassToken2(el.className, "post-list")) {
          out.push(el);
          return;
        }
        if (!(tag === "LI" && hasClassToken2(el.className, "post-item")))
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c);
      }
    };
    return walk(start), out;
  }
  function fastListItems(root) {
    if (!root || root.nodeType !== 1 && root.nodeType !== 9) return root?.querySelectorAll ? [...root.querySelectorAll(SEL.listItems)] : [];
    let out = [], uls = findPostLists(root);
    for (let i = 0; i < uls.length; i++) {
      let ul = uls[i];
      if (!hasNodeListAncestor(ul))
        for (let el = ul.firstElementChild; el; el = el.nextElementSibling) {
          if (el.tagName !== "LI") continue;
          let cn = el.className;
          hasClassToken2(cn, "post-item") && !hasClassToken2(cn, "post-entry") && !hasClassToken2(cn, "topic-collections-collection-row") && out.push(el);
        }
    }
    return out;
  }
  function fastTopicPosts(doc) {
    if (!doc || doc.nodeType !== 1 && doc.nodeType !== 9) return doc?.querySelectorAll ? [...doc.querySelectorAll(SEL.topicPosts)] : [];
    let out = [], start = doc.nodeType === 9 ? doc.body || doc.documentElement : doc;
    if (!start || start.nodeType !== 1) return out;
    let walk = (el) => {
      let tag = el.tagName;
      if (!FAST_WALK_SKIP.has(tag) && !(tag === "DIV" && el.id === "lsb-shell")) {
        if (tag === "LI") {
          let cn = el.className;
          if (hasClassToken2(cn, "post-entry")) {
            hasClassToken2(cn, "reply-pin-duplicate") || out.push(el);
            return;
          }
          if (hasClassToken2(cn, "post-item")) return;
        }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c);
      }
    };
    return walk(start), out;
  }
  function parseList(root = document) {
    let items = fastListItems(root), out = [], canSkipAncestor = typeof root?.getElementsByClassName == "function";
    for (let i = 0; i < items.length; i++) {
      let item = parseListItemInternal(items[i], canSkipAncestor);
      item?.id && out.push(item);
    }
    return out;
  }
  function parsePost(li) {
    let idStr = li.id || "", postId = null;
    if (idStr.startsWith("post-") && idStr.length > 5) {
      let acc = 0, ok = !0;
      for (let i = 5; i < idStr.length; i++) {
        let d = idStr.charCodeAt(i) - 48;
        if (d < 0 || d > 9) {
          ok = !1;
          break;
        }
        acc = acc * 10 + d;
      }
      ok && (postId = idStr.length - 5 <= 15 ? acc : Number(idStr.slice(5)));
    }
    let rawFloor = li?.getAttribute ? li.getAttribute("data-floor") : li?.dataset?.floor, floor = rawFloor != null && rawFloor !== "" && Number.isSafeInteger(Number(rawFloor)) && Number(rawFloor) >= 0 ? Number(rawFloor) : null, authorTitleA = null, avatarAuthorA = null, stamp2 = null, likeBtn = null, likeCountEl = null, donateEl = null, floorEl = null, contentEl = null, groups = [], walk = (parent, inAvatar) => {
      for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
        let tag = el.tagName;
        if (tag === "SVG" || tag === "svg" || tag === "IMG" || tag === "BR" || tag === "HR") continue;
        let cn = el.className, hasCls = typeof cn == "string" && cn.length > 0;
        if (tag === "A") {
          if (!authorTitleA && hasCls && hasClassToken2(cn, "post-title") && hasClassToken2(cn, "post-author") && (authorTitleA = el), inAvatar && !avatarAuthorA) {
            let href = el.getAttribute("href");
            href && href.startsWith("/user/") && (avatarAuthorA = el);
          }
        } else tag === "SPAN" && !stamp2 && el.hasAttribute("data-performance-time") && (stamp2 = el);
        if (!likeBtn && (tag === "BUTTON" || tag === "A" || tag === "SPAN" || tag === "DIV") && el.hasAttribute("data-like-coin-action") && (likeBtn = el), hasCls) {
          if (!contentEl && cn.indexOf("post-content") !== -1 && hasClassToken2(cn, "post-content")) {
            contentEl = el;
            continue;
          }
          if (!likeCountEl && cn.indexOf("like-coin-count") !== -1 && hasClassToken2(cn, "like-coin-count") && (likeCountEl = el), floor === null && !floorEl && cn.indexOf("post-floor") !== -1 && hasClassToken2(cn, "post-floor") && (floorEl = el), !likeBtn && !donateEl && (cn.indexOf("donate-topic-reaction-count") !== -1 && hasClassToken2(cn, "donate-topic-reaction-count") || (tag === "SPAN" || tag === "BUTTON" || tag === "A" || tag === "DIV") && el.hasAttribute("data-donate-topic-like-count")) && (donateEl = el), cn.indexOf("post-user-group") !== -1 && hasClassToken2(cn, "post-user-group") && !hasClassToken2(cn, "gacha-title-post-badge") && !hasClassToken2(cn, "user-uid-badge")) {
            let t = text(el);
            t && !t.startsWith("UID") && groups.push(t);
          }
        } else !likeBtn && !donateEl && (tag === "SPAN" || tag === "BUTTON" || tag === "A" || tag === "DIV") && el.hasAttribute("data-donate-topic-like-count") && (donateEl = el);
        el.firstElementChild && walk(el, inAvatar || hasCls && cn.indexOf("post-avatar") !== -1 && hasClassToken2(cn, "post-avatar"));
      }
    };
    if (walk(li, !1), floor === null) {
      let fTxt = floorEl ? text(floorEl) : "", m = fTxt ? fTxt.match(/#?\s*(\d+)\s*$/) : null;
      floor = m ? Number(m[1]) : 0;
    }
    let authorA = authorTitleA || avatarAuthorA, authorName = null;
    authorA && (authorName = text(authorA), authorName || (authorName = (authorA.getElementsByTagName ? authorA.getElementsByTagName("img")[0] : authorA.querySelector("img"))?.getAttribute("alt") || null));
    let likes = null;
    if (likeBtn) likes = num(text(likeCountEl));
    else if (donateEl) {
      let n = num(text(donateEl));
      likes = Number.isFinite(n) ? n : num(donateEl.getAttribute("data-donate-topic-like-count"));
    }
    let post = {
      postId,
      floor,
      authorId: authorA ? idFrom(authorA.getAttribute("href"), "user") : null,
      authorName,
      groups,
      ts: stamp2 ? num(stamp2.getAttribute("data-performance-time")) : null,
      likes,
      liked: likeBtn ? likeBtn.getAttribute("data-like-coin-liked") === "1" : null,
      coined: likeBtn ? num(likeBtn.getAttribute("data-like-coin-coined")) : null,
      el: li
    };
    return Object.defineProperties(post, {
      html: {
        enumerable: !0,
        configurable: !0,
        get() {
          let v = contentEl ? contentEl.innerHTML : "";
          return Object.defineProperty(this, "html", { value: v, writable: !0, enumerable: !0, configurable: !0 }), v;
        },
        set(v) {
          Object.defineProperty(this, "html", { value: v, writable: !0, enumerable: !0, configurable: !0 });
        }
      },
      content: {
        enumerable: !0,
        configurable: !0,
        get() {
          let v = text(contentEl);
          return Object.defineProperty(this, "content", { value: v, writable: !0, enumerable: !0, configurable: !0 }), v;
        },
        set(v) {
          Object.defineProperty(this, "content", { value: v, writable: !0, enumerable: !0, configurable: !0 });
        }
      }
    }), post;
  }
  function parseTopic(doc = document) {
    let stats = [], crumbForum = null, rawPosts = null, pages = 1, activePageHref = "", hasReplyForm = !1, repliesGated = !1, titleHeading = null, scanStatsBox = (box) => {
      let spans = box.getElementsByTagName("span");
      for (let j = 0; j < spans.length; j++) stats.push(num(text(spans[j])));
    }, scanBreadcrumb = (crumb) => {
      let as = crumb.getElementsByTagName("a");
      for (let j = 0; j < as.length; j++) {
        let href = as[j].getAttribute("href");
        href && href.startsWith("/forum/") && (crumbForum = as[j]);
      }
    }, scanPagination = (pager) => {
      let as = pager.getElementsByTagName("a");
      for (let j = 0; j < as.length; j++) {
        let a = as[j], href = a.getAttribute("href");
        if (href) {
          if (href.indexOf("p=") !== -1) {
            let m = href.match(/[?&]p=(\d+)/);
            if (m) {
              let p = num(m[1]);
              p > pages && (pages = p);
            }
          }
          if (!activePageHref) {
            let pe = a.parentElement;
            pe && pe.tagName === "LI" && hasClassToken2(pe.className, "active") && (activePageHref = href);
          }
        }
      }
    }, start = doc?.nodeType === 9 ? doc.body || doc.documentElement : doc;
    if (start && start.nodeType === 1) {
      rawPosts = [];
      let walk = (el) => {
        let tag = el.tagName;
        if (FAST_WALK_SKIP.has(tag) || tag === "DIV" && el.id === "lsb-shell") return;
        let cn = el.className;
        if (typeof cn == "string" && cn.length > 0) {
          if (tag === "LI") {
            if (hasClassToken2(cn, "post-entry")) {
              hasClassToken2(cn, "reply-pin-duplicate") || rawPosts.push(el);
              return;
            }
            if (hasClassToken2(cn, "post-item")) return;
          }
          tag === "H1" && !titleHeading && hasClassToken2(cn, "post-content-title") && (titleHeading = el), tag === "FORM" && !hasReplyForm && hasClassToken2(cn, "ajax-reply-form") && (hasReplyForm = !0), !repliesGated && cn.indexOf("replies-login-visible") !== -1 && hasClassToken2(cn, "replies-login-visible") && (repliesGated = !0), cn.indexOf("post-content-stats") !== -1 && hasClassToken2(cn, "post-content-stats") && scanStatsBox(el), cn.indexOf("breadcrumb") !== -1 && hasClassToken2(cn, "breadcrumb") && scanBreadcrumb(el), cn.indexOf("pagination") !== -1 && hasClassToken2(cn, "pagination") && scanPagination(el);
        }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c);
      };
      if (walk(start), rawPosts.length && (!titleHeading || !stats.length)) {
        let opEl = rawPosts[0];
        if (!titleHeading && opEl.getElementsByClassName) {
          let heads = opEl.getElementsByClassName("post-content-title");
          for (let i = 0; i < heads.length; i++) if (heads[i].tagName === "H1") {
            titleHeading = heads[i];
            break;
          }
        }
        if (!stats.length && opEl.getElementsByClassName) {
          let statBoxes = opEl.getElementsByClassName("post-content-stats");
          for (let i = 0; i < statBoxes.length; i++) scanStatsBox(statBoxes[i]);
        }
      }
    } else {
      for (let s of doc.querySelectorAll(".post-content-stats span")) stats.push(num(text(s)));
      let crumbForums = doc.querySelectorAll('.breadcrumb a[href^="/forum/"]');
      crumbForum = crumbForums.length ? crumbForums[crumbForums.length - 1] : null, rawPosts = fastTopicPosts(doc), pages = [...doc.querySelectorAll('.pagination a[href*="p="]')].reduce((mx, a) => Math.max(mx, num((a.getAttribute("href").match(/[?&]p=(\d+)/) || [])[1])), 1), activePageHref = doc.querySelector(".pagination li.active a[href]")?.getAttribute("href") || "", hasReplyForm = !!doc.querySelector("form.ajax-reply-form"), repliesGated = !!doc.querySelector("section.replies-login-visible, .replies-login-visible"), titleHeading = doc.querySelector("h1.post-content-title");
    }
    let posts = new Array(rawPosts.length);
    for (let i = 0; i < rawPosts.length; i++) posts[i] = parsePost(rawPosts[i]);
    let docHref = doc.location?.href || doc.defaultView?.location?.href || "https://linux.sb/", baseUrl = null;
    try {
      baseUrl = new URL(docHref);
    } catch {
    }
    let parsePage = (href) => {
      if (!baseUrl || !href || href.indexOf("p=") === -1) return null;
      try {
        let url = new URL(href, baseUrl), values = url.searchParams.getAll("p"), page = Number(values[0]);
        return url.origin === baseUrl.origin && values.length === 1 && /^\d+$/.test(values[0]) && Number.isSafeInteger(page) && page > 0 ? page : null;
      } catch {
        return null;
      }
    }, currentPage = parsePage(docHref) ?? parsePage(activePageHref) ?? 1, canonicalHref = "", findCanonical = (links) => {
      for (let i = 0; i < links.length; i++) if (links[i].getAttribute("rel") === "canonical") return links[i].getAttribute("href") || "";
      return "";
    };
    doc.head?.getElementsByTagName ? canonicalHref = findCanonical(doc.head.getElementsByTagName("link")) : doc.getElementsByTagName ? canonicalHref = findCanonical(doc.getElementsByTagName("link")) : doc.querySelector && (canonicalHref = doc.querySelector('link[rel="canonical"]')?.getAttribute("href") || "");
    let nodes = [];
    if (posts[0]?.el?.getElementsByClassName) {
      let tagEls = posts[0].el.getElementsByClassName("node-topic-tags");
      if (tagEls.length) {
        let base = docBaseUrl(posts[0].el), anchors = [];
        for (let i = 0; i < tagEls.length; i++) {
          let te = tagEls[i];
          if (te.parentElement && hasClassToken2(te.parentElement.className, "post-content")) {
            let as = te.getElementsByTagName("a");
            for (let j = 0; j < as.length; j++) anchors.push(as[j]);
          }
        }
        nodes = nodeAssociationsFromAnchors(anchors, base);
      }
    }
    return {
      id: idFrom(canonicalHref, "topic") ?? posts[0]?.postId ?? null,
      title: readTopicTitle(titleHeading),
      forumId: crumbForum ? idFrom(crumbForum.getAttribute("href"), "forum") : null,
      forumName: crumbForum ? text(crumbForum) : null,
      nodes,
      views: stats[0] ?? null,
      replies: stats[1] ?? null,
      pages,
      currentPage,
      op: posts[0] || null,
      posts,
      replyForm: hasReplyForm,
      loginRequired: !hasReplyForm,
      repliesGated,
      repliesVisible: !repliesGated
    };
  }
  function parseUser(doc = document) {
    let card = doc.querySelector(".sidebar-card.user-card"), link = card?.querySelector("a.user-name"), rank = text(card?.querySelector(".user-rank"));
    return {
      uid: link ? idFrom(link.getAttribute("href"), "user") : null,
      name: text(link),
      rank,
      group: (rank.split("·")[0] || "").trim() || null,
      points: num(rank.split("·")[1] || ""),
      avatar: card?.querySelector(".avatar-img")?.getAttribute("src") || null,
      tabs: [...doc.querySelectorAll('.tab[href*="tab="]')].map((a) => ({ key: (a.getAttribute("href").match(/tab=(\w+)/) || [])[1], name: text(a), active: a.classList.contains("active") })),
      items: parseList(doc)
    };
  }
  function parseUserReplies(root = document, expectedUserId = null) {
    let doc = root?.nodeType === 9 ? root : root?.ownerDocument, activeTab = doc && root.querySelector(".tab-bar a.tab.active[href]");
    if (!activeTab) return [];
    let activeHref = activeTab.getAttribute("href") || "", pageUrl;
    try {
      let href = doc.location?.href || doc.defaultView?.location?.href;
      if (href && /^https?:\/\//i.test(href)) pageUrl = new URL(href);
      else if (/^\/(?!\/)/.test(activeHref)) pageUrl = new URL(activeHref, "https://linux.sb/");
      else return [];
    } catch {
      return [];
    }
    let userPath = pageUrl.pathname.match(/^\/user\/(\d+)$/);
    if (expectedUserId != null && (!Number.isSafeInteger(Number(expectedUserId)) || Number(expectedUserId) <= 0 || Number(userPath?.[1]) !== Number(expectedUserId))) return [];
    if (!userPath || pageUrl.searchParams.getAll("tab").length !== 1 || pageUrl.searchParams.get("tab") !== "replies") return [];
    try {
      let activeUrl = new URL(activeHref, pageUrl);
      if (activeUrl.origin !== pageUrl.origin || activeUrl.pathname !== pageUrl.pathname || activeUrl.searchParams.getAll("tab").length !== 1 || activeUrl.searchParams.get("tab") !== "replies") return [];
    } catch {
      return [];
    }
    let replies = [], seen = /* @__PURE__ */ new Set();
    for (let row of root.querySelectorAll(".forum-main ul.post-list > li.post-item")) {
      let anchor = row.querySelector("a.post-title[href]");
      if (anchor)
        try {
          let url = new URL(anchor.getAttribute("href"), pageUrl), topicMatch = url.pathname.match(/^\/topic\/(\d+)$/), postValues = url.searchParams.getAll("replyid"), topicId = Number(topicMatch?.[1]), postId = Number(postValues[0]);
          if (url.origin !== pageUrl.origin || !topicMatch || url.searchParams.size !== 1 || postValues.length !== 1 || !Number.isSafeInteger(topicId) || topicId <= 0 || !Number.isSafeInteger(postId) || postId <= 0) continue;
          let key = `${topicId}:${postId}`, topicTitle = text(anchor).slice(0, 240);
          topicTitle && !seen.has(key) && (seen.add(key), replies.push({ postId, topicId, topicTitle }));
        } catch {
        }
    }
    return replies;
  }
  function parseNotifications(root = document) {
    return [...root.querySelectorAll("li.notification-item")].map((el) => {
      let href = el.querySelector('a[href*="/topic/"]')?.getAttribute("href") || "", content = el.querySelector(".notification-content");
      return { id: href ? idFrom(href, "topic") : null, title: content ? text(content) : text(el), href, unread: el.classList.contains("unread") };
    });
  }
  function parseLikeTargets(doc = document) {
    let coins = [...doc.querySelectorAll("[data-like-coin-action]")].map((btn) => {
      let tiers = [...new Set((btn.getAttribute("data-like-coin-tiers") || "").split(",").map((v) => v.trim()).filter((v) => /^\d+$/.test(v)).map(Number).filter((v) => Number.isSafeInteger(v) && v > 0))], likedValue = btn.getAttribute("data-like-coin-liked");
      return {
        type: btn.getAttribute("data-like-coin-type"),
        id: num(btn.getAttribute("data-like-coin-id")),
        tiers,
        liked: likedValue === "1" ? !0 : likedValue === "0" ? !1 : null,
        coined: num(btn.getAttribute("data-like-coin-coined")),
        count: num(text(btn.parentElement?.querySelector(".like-coin-count"))),
        el: btn
      };
    });
    if (coins.length) return coins;
    let targets = /* @__PURE__ */ new Map();
    for (let btn of doc.querySelectorAll("[data-donate-btn], [data-donate-reaction]")) {
      let replyRaw = btn.getAttribute("data-donate-reply-id") ?? btn.getAttribute("data-reply-id"), targetType = replyRaw != null && replyRaw !== "" ? "reply" : "topic", id2 = num(targetType === "reply" ? replyRaw : btn.getAttribute("data-donate-topic-id") ?? btn.getAttribute("data-topic-id")), countEl = btn.querySelector(".donate-reaction-count, .donate-topic-reaction-count, [data-donate-topic-like-count]") || btn, likedRaw = btn.getAttribute("data-liked"), coinedRaw = btn.getAttribute("data-coined"), row = {
        type: "donate",
        targetType,
        id: id2,
        tiers: [],
        liked: likedRaw === "1" ? !0 : likedRaw === "0" ? !1 : btn.classList.contains("active") ? !0 : null,
        coined: coinedRaw === "1" ? !0 : coinedRaw === "0" ? !1 : null,
        count: num(text(countEl)),
        el: btn
      }, key = `${targetType}:${id2}`, prev = targets.get(key);
      prev ? (row.liked != null && (prev.liked = row.liked), row.coined != null && (prev.coined = row.coined), Number.isFinite(row.count) && (!Number.isFinite(prev.count) || row.count > prev.count) && (prev.count = row.count)) : targets.set(key, row);
    }
    return [...targets.values()];
  }
  function parseTopicFavoriteState(doc = document) {
    if (!doc?.querySelectorAll) return null;
    let base = docBaseUrl(doc) || new URL("https://linux.sb/"), forms = [...doc.querySelectorAll("form.topic-favorites-action, form[action]")].filter((form) => {
      if (String(form.method || "").toLowerCase() !== "post") return !1;
      try {
        let action = new URL(form.getAttribute("action") || base.href, base);
        return action.origin === base.origin && action.pathname === ROUTES.post.favorite && !action.search && !action.hash;
      } catch {
        return !1;
      }
    });
    if (forms.length !== 1) return null;
    let buttons = forms[0].querySelectorAll('button.fav-btn, input[type="submit"].fav-btn');
    if (buttons.length !== 1 || buttons[0].disabled) return null;
    let btn = buttons[0], state = String(btn.getAttribute("data-favorite-state") || btn.getAttribute("data-favorited") || "").trim().toLowerCase();
    if (["1", "true", "favorited", "saved"].includes(state)) return !0;
    if (["0", "false", "not-favorited", "unsaved"].includes(state)) return !1;
    let pressed = btn.getAttribute("aria-pressed");
    if (pressed === "true") return !0;
    if (pressed === "false") return !1;
    if (btn.classList.contains("active") || btn.classList.contains("is-favorited")) return !0;
    let label = `${btn.getAttribute("aria-label") || ""} ${btn.getAttribute("title") || ""} ${text(btn)}`.trim();
    return /取消收藏|已收藏/.test(label) ? !0 : /^收藏(?:主题)?(?:\s+收藏(?:主题)?)?$/.test(label) ? !1 : null;
  }

  // src/site/snapshot.js
  var LIST_PAGES = /* @__PURE__ */ new Set(["home", "forum", "featured", "hot_discussions", "resource_vote_ranking", "footprint", "node", "nodes", "search"]);
  function readSiteVersion(doc) {
    let scanLinks = (links) => {
      for (let i = 0; i < links.length; i++) {
        let href = links[i].getAttribute("href");
        if (!href) continue;
        let idx = href.indexOf("index.css?v=");
        if (idx === -1) continue;
        let m = href.slice(idx + 10).match(/v=v?([\d.]+)/);
        return m ? m[1] : null;
      }
      return null;
    };
    if (doc?.head?.getElementsByTagName) {
      let found = scanLinks(doc.head.getElementsByTagName("link"));
      if (found) return found;
    }
    return doc?.getElementsByTagName ? scanLinks(doc.getElementsByTagName("link")) : doc?.querySelector?.('link[href*="index.css?v="]')?.getAttribute("href")?.match(/v=v?([\d.]+)/)?.[1] || null;
  }
  function snapshot(doc = document, loc = location, prev = null) {
    let page = detectPage(loc), same = prev?.page?.type === page.type && (prev.page.id ?? null) === (page.id ?? null), snap = {
      page,
      csrf: readCsrf(doc),
      me: readCurrentUser(doc),
      forums: same && prev.forums ? prev.forums : readForums(doc),
      version: same && prev.version ? prev.version : readSiteVersion(doc)
    };
    if (page.type === "topic") {
      snap.topic = same && prev.topic ? prev.topic : parseTopic(doc);
      let posts = snap.topic?.posts;
      if (posts?.length) {
        let map = /* @__PURE__ */ new WeakMap();
        for (let i = 0; i < posts.length; i++) posts[i]?.el && map.set(posts[i].el, posts[i]);
        Object.defineProperty(snap, "_postByEl", { value: map, enumerable: !1, configurable: !0 });
      }
    }
    if (page.type === "user" && (snap.user = same && prev.user ? prev.user : parseUser(doc)), LIST_PAGES.has(page.type)) {
      let sameNodeList = same && prev.page.sort === page.sort && prev.page.tab === page.tab && prev.page.page === page.page;
      if (page.type === "nodes" && page.tab !== "topics" ? snap.list = [] : snap.list = (page.type === "node" || page.type === "nodes" ? sameNodeList : same) && prev.list ? prev.list : parseList(doc), snap.list?.length) {
        let map = /* @__PURE__ */ new WeakMap();
        for (let i = 0; i < snap.list.length; i++) snap.list[i]?.el && map.set(snap.list[i].el, snap.list[i]);
        Object.defineProperty(snap, "_listByEl", { value: map, enumerable: !1, configurable: !0 });
      }
    }
    return snap;
  }

  // src/store.js
  var PREFIX = "lsb_base", gmAvailable = () => typeof GM_getValue == "function" && typeof GM_setValue == "function", Backend = class {
    constructor() {
      this._mem = /* @__PURE__ */ new Map(), this._gmListeners = /* @__PURE__ */ new Map(), this._lsRef = null;
    }
    _observeGm(key) {
      if (this._gmListeners.has(key)) return !0;
      if (typeof GM_addValueChangeListener != "function") return !1;
      try {
        let id2 = GM_addValueChangeListener(key, () => this._mem.delete(key));
        return !Number.isInteger(id2) || id2 < 0 ? !1 : (this._gmListeners.set(key, id2), !0);
      } catch {
        return !1;
      }
    }
    _syncCacheScope() {
      if (!gmAvailable())
        try {
          this._lsRef !== localStorage && (this._mem.clear(), this._lsRef = localStorage);
        } catch {
          this._mem.clear(), this._lsRef = null;
        }
    }
    get(key, def) {
      if (this._syncCacheScope(), gmAvailable()) {
        let cacheable = this._observeGm(key);
        if (cacheable && this._mem.has(key)) {
          let hit = this._mem.get(key);
          return hit.value === void 0 ? def : hit.value;
        }
        let v = GM_getValue(key, void 0);
        return cacheable && this._mem.set(key, { value: v }), v === void 0 ? def : v;
      }
      try {
        let raw = localStorage.getItem(key);
        if (raw === null)
          return this._mem.delete(key), def;
        let hit = this._mem.get(key);
        if (hit && hit.raw === raw) return hit.value;
        let v = JSON.parse(raw);
        return this._mem.set(key, { raw, value: v }), v;
      } catch {
        return def;
      }
    }
    getPersisted(key, def) {
      if (gmAvailable()) {
        let v2 = GM_getValue(key, void 0);
        return v2 === void 0 ? def : v2;
      }
      this._syncCacheScope();
      let raw = localStorage.getItem(key);
      if (raw === null) return def;
      let hit = this._mem.get(key);
      if (hit && hit.raw === raw && (hit.value === null || typeof hit.value != "object")) return hit.value;
      let v = JSON.parse(raw);
      return (v === null || typeof v != "object") && this._mem.set(key, { raw, value: v }), v;
    }
    getPersistedRaw(key) {
      if (!gmAvailable()) {
        this._syncCacheScope();
        try {
          return localStorage.getItem(key);
        } catch {
          return;
        }
      }
    }
    set(key, value) {
      if (this._syncCacheScope(), gmAvailable()) {
        let cacheable = this._observeGm(key), result = GM_setValue(key, value);
        return cacheable ? this._mem.set(key, { value }) : this._mem.delete(key), result;
      }
      try {
        let raw = JSON.stringify(value);
        localStorage.setItem(key, raw), this._mem.set(key, { raw, value });
      } catch (e) {
        console.warn("[LSB store] 写入失败", e);
      }
    }
    del(key) {
      if (this._syncCacheScope(), this._mem.delete(key), gmAvailable() && typeof GM_deleteValue == "function") return GM_deleteValue(key);
      try {
        localStorage.removeItem(key);
      } catch {
      }
    }
    // Migration needs write errors and must not trust the ordinary read/write cache.
    writePersisted(key, value) {
      if (this._mem.delete(key), gmAvailable())
        if (value !== void 0) GM_setValue(key, value);
        else if (typeof GM_deleteValue == "function") GM_deleteValue(key);
        else throw new Error("GM_deleteValue unavailable");
      else value === void 0 ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value));
    }
    keys() {
      if (gmAvailable() && typeof GM_listValues == "function") return GM_listValues();
      try {
        return Object.keys(localStorage);
      } catch {
        return [];
      }
    }
  }, backend = new Backend(), CONFIG_SCHEMA_CACHE = /* @__PURE__ */ new WeakMap();
  function compileConfigSchema(defaults) {
    let entries = CONFIG_SCHEMA_CACHE.get(defaults);
    if (entries !== void 0) return entries;
    entries = [];
    for (let k in defaults) {
      if (!Object.prototype.hasOwnProperty.call(defaults, k)) continue;
      let def = defaults[k];
      entries.push([k, typeof def == "object" && def !== null && "default" in def ? def.default : def]);
    }
    return CONFIG_SCHEMA_CACHE.set(defaults, entries), entries;
  }
  var Store = class {
    constructor(ns) {
      this.ns = ns, this._prefix = `${PREFIX}:${ns}:`, this._watchers = /* @__PURE__ */ new Set();
    }
    _k(key) {
      return this._prefix + key;
    }
    get(key, def = null) {
      return backend.get(this._k(key), def);
    }
    getPersisted(key, def = null) {
      return backend.getPersisted(this._k(key), def);
    }
    getPersistedRaw(key) {
      return backend.getPersistedRaw(this._k(key));
    }
    set(key, value) {
      let fullKey = this._k(key);
      if (!this._watchers.size)
        return backend.set(fullKey, value), value;
      let old = backend.get(fullKey, void 0);
      backend.set(fullKey, value);
      for (let fn of this._watchers)
        try {
          fn(key, value, old);
        } catch (e) {
          console.error("[LSB store watcher]", e);
        }
      return value;
    }
    del(key) {
      backend.del(this._k(key));
    }
    update(key, fn, def = null) {
      return this.set(key, fn(this.get(key, def)));
    }
    keys() {
      let all = backend.keys(), pfx = this._prefix, pLen = pfx.length, out = [];
      for (let i = 0; i < all.length; i++) {
        let k = all[i];
        k.startsWith(pfx) && out.push(k.slice(pLen));
      }
      return out;
    }
    all() {
      let out = {};
      for (let k of this.keys()) out[k] = this.get(k);
      return out;
    }
    clear() {
      for (let k of this.keys()) this.del(k);
    }
    watch(fn) {
      return this._watchers.add(fn), () => this._watchers.delete(fn);
    }
    config(defaults = {}) {
      let saved = this.get("__config", null), out = {}, entries = defaults && typeof defaults == "object" ? compileConfigSchema(defaults) : [];
      if (saved && typeof saved == "object")
        for (let i = 0; i < entries.length; i++) {
          let [k, defVal] = entries[i];
          out[k] = k in saved ? saved[k] : defVal;
        }
      else
        for (let i = 0; i < entries.length; i++) out[entries[i][0]] = entries[i][1];
      return out;
    }
    saveConfig(patch) {
      return this.update("__config", (cur) => ({ ...cur || {}, ...patch }), {});
    }
  }, makeStore = (ns) => new Store(ns), coreStore = new Store("__core"), RAW_PREFIX = PREFIX, rawKeys = () => backend.keys().filter((k) => k.startsWith(PREFIX)), rawGet = (k) => backend.get(k, void 0);
  var rawMigrationRead = (k) => backend.getPersisted(k, void 0), rawMigrationWrite = (k, v) => backend.writePersisted(k, v), rawMigrationCanDelete = () => !gmAvailable() || typeof GM_deleteValue == "function";

  // src/site/native-list.js
  var documents = /* @__PURE__ */ new WeakMap(), ownedDocuments = /* @__PURE__ */ new WeakSet(), CONFIG_NAMES = ["__sbInfiniteScrollConfig", "__infiniteScrollConfig"], defaultWin = () => typeof unsafeWindow < "u" ? unsafeWindow : globalThis.window;
  function homeUrl(win) {
    try {
      let url = new URL(win.location.href);
      return !["/", "/index.php"].includes(url.pathname) || url.searchParams.get("q") || url.searchParams.get("a") && url.searchParams.get("a") !== "home" ? null : url;
    } catch {
      return null;
    }
  }
  var socialList = (url) => url?.searchParams.get("sort") === "following" && ["following", "followers"].includes(url.searchParams.get("follow_view"));
  function skinOwnsList(win) {
    if (rawGet("lsb_base:__core:disabled:skin") === !0) return !1;
    let cfg = rawGet("lsb_base:skin:__config");
    if (cfg && cfg.shell === !1) return !1;
    if (cfg != null || rawGet("lsb_base:skin:canvas-state:v2") != null || rawGet("lsb_base:skin:topicSpaNewWorldDefaultMigrationV1") != null || win?.__LSB_CHANNEL__ === "lts") return !0;
    try {
      return !!(win?.LSB?.__core?.plugins?.has?.("skin") || Array.isArray(win?.LSB_PLUGINS) && win.LSB_PLUGINS.some((x) => x?.manifest?.id === "skin"));
    } catch {
      return !1;
    }
  }
  function nativeListConfig(win = defaultWin()) {
    let state = documents.get(win);
    if (state?.readConfig) return state.readConfig();
    let raw = win?.__sbInfiniteScrollConfig || win?.__infiniteScrollConfig;
    return raw && typeof raw == "object" ? { ...raw } : null;
  }
  function nativeListOwned(win = defaultWin()) {
    if (win?.document && ownedDocuments.has(win.document)) return !0;
    let state = documents.get(win);
    return state ? (state.check(), state.owned) : !1;
  }
  function installNativeListCompatibility(win) {
    let prior = documents.get(win);
    if (prior) return prior.dispose;
    let readers = [], restorers = [], state = {
      owned: !1,
      candidate: null,
      queued: !1,
      check: () => {
      },
      dispose: () => {
      },
      readConfig: () => {
        for (let read of readers) {
          let v = read();
          if (v && typeof v == "object") return { ...v };
        }
        return null;
      }
    };
    documents.set(win, state), state.check = () => {
      if (state.owned || !state.candidate) return;
      let { pagination, key } = state.candidate;
      win.history.state?.sbInfiniteScrollEntry === key && pagination.classList.contains("sb-infinite-scroll-pagination-hidden") && (state.owned = !0, ownedDocuments.add(win.document));
    };
    let consumed = (value) => {
      let url = homeUrl(win);
      if (socialList(url) || skinOwnsList(win) && url && !state.owned) return value && { ...value, enabled: !1 };
      if (value?.enabled !== !0 || !url || state.owned) return value;
      let list = win.document.querySelector(".main-panel > ul.post-list"), pagination = win.document.querySelector(".pagination-bar");
      return !list || !pagination || (url.searchParams.delete("p"), state.candidate = { pagination, key: `sb_infinite_scroll_state_v1:${url.pathname}?${url.searchParams.toString()}` }, state.check(), state.queued || (state.queued = !0, win.queueMicrotask(() => {
        state.queued = !1, documents.get(win) === state && state.check();
      }))), value;
    };
    for (let name of CONFIG_NAMES) {
      let desc = Object.getOwnPropertyDescriptor(win, name);
      if (desc?.configurable === !1) continue;
      let value = desc?.value, read = () => desc?.get ? desc.get.call(win) : value;
      readers.push(read);
      let get = () => consumed(read()), set = (next) => {
        desc?.set ? desc.set.call(win, next) : value = next;
      };
      Object.defineProperty(win, name, { configurable: !0, enumerable: desc?.enumerable ?? !0, get, set }), restorers.push(() => {
        Object.getOwnPropertyDescriptor(win, name)?.get === get && (desc?.get || desc?.set ? Object.defineProperty(win, name, desc) : desc ? Object.defineProperty(win, name, { ...desc, value }) : value === void 0 ? delete win[name] : Object.defineProperty(win, name, { configurable: !0, enumerable: !0, writable: !0, value }));
      }), consumed(read());
    }
    return state.dispose = () => {
      if (documents.get(win) === state) {
        state.check();
        for (let restore of restorers) restore();
        documents.delete(win);
      }
    }, state.dispose;
  }

  // src/net.js
  var WRITE_MESSAGE_LIMIT = 240, ALLOWED_REDIRECT = /^\/(?:(?:topic|forum|user)\/\d+\/?|index\.php|(?:topic_edit|daily_checkin)\/?)$/;
  function normalizeRequestUrl(path, origin) {
    let raw = String(path ?? ""), url;
    try {
      url = new URL(raw, origin);
    } catch {
      throw new Error(`请求 URL 无效：${raw.slice(0, 160)}`);
    }
    if (!["http:", "https:"].includes(url.protocol)) throw new Error(`请求 URL 协议不受支持：${url.protocol || "unknown"}`);
    if (url.username || url.password) throw new Error("请求 URL 不得包含用户名或密码");
    if (url.hash) throw new Error("请求 URL 不得包含 hash fragment");
    return url.href;
  }
  var writeMessage = (v) => String(v || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, WRITE_MESSAGE_LIMIT);
  function safeWriteRedirect(value, origin) {
    if (!value) return "";
    try {
      let url = new URL(String(value), origin);
      return url.origin === origin && !url.hash && ALLOWED_REDIRECT.test(url.pathname) ? url.pathname + url.search : "";
    } catch {
      return "";
    }
  }
  function classifyWriteResponse(response, { actionPath = "" } = {}) {
    let status = Number(response?.status), output = { outcome: "unknown", status: Number.isFinite(status) ? status : 0 };
    if (!Number.isFinite(status) || status <= 0) return output;
    let data = null;
    try {
      data = JSON.parse(String(response?.text || ""));
    } catch {
      data = null;
    }
    if (status >= 500) return { ...output, outcome: "unknown", message: `HTTP ${status}` };
    if (status < 200 || status >= 300) return { ...output, outcome: "failure", message: writeMessage(data?.message || data?.tip || `HTTP ${status}`) };
    if (status === 204 || !data || typeof data != "object" || Array.isArray(data)) return output;
    let explicit = data.ok, message = writeMessage(data.message || data.tip), origin = "https://linux.sb";
    try {
      origin = new URL(String(response?.url || origin), origin).origin;
    } catch {
    }
    let redirect = safeWriteRedirect(data.redirect, origin);
    return explicit === !0 || explicit === 1 || explicit === "1" ? { ...output, outcome: "success", message, ...redirect ? { redirect } : {} } : explicit === !1 || explicit === 0 || explicit === "0" ? { ...output, outcome: "failure", message: message || `本站拒绝了${actionPath || "写入"}请求` } : { ...output, message, ...redirect ? { redirect } : {} };
  }
  var Net = class {
    constructor({ origin = location.origin, rate = 900, log = () => {
    }, gmRequest = null } = {}) {
      Object.assign(this, { origin, rate, log, gmRequest }), this._queue = Promise.resolve(), this._last = 0, this._csrf = null, this._inflight = /* @__PURE__ */ new Map(), this._signalIds = /* @__PURE__ */ new WeakMap(), this._nextSignalId = 1;
    }
    setCsrf(token) {
      this._csrf = token || null;
    }
    classifyWrite(response, opts = {}) {
      return classifyWriteResponse(response, opts);
    }
    csrf() {
      return this._csrf || (this._csrf = readCsrf(document));
    }
    _gate(task, signal) {
      let run = this._queue.then(async () => {
        throwIfAborted(signal);
        let wait = this.rate - (Date.now() - this._last);
        return wait > 0 && await abortableDelay(wait, signal), throwIfAborted(signal), this._last = Date.now(), task();
      });
      return this._queue = run.then(() => {
      }, () => {
      }), withAbort(run, signal);
    }
    _url(path) {
      return normalizeRequestUrl(path, this.origin);
    }
    _inflightKey(url, signal) {
      if (!signal || typeof signal != "object" && typeof signal != "function") return `GET ${url}`;
      let id2 = this._signalIds.get(signal);
      return id2 || (id2 = this._nextSignalId++, this._signalIds.set(signal, id2)), `GET ${url} signal:${id2}`;
    }
    _sameOrigin(url) {
      try {
        return new URL(url, this.origin).origin === this.origin;
      } catch {
        return !1;
      }
    }
    isSameOrigin(path) {
      return this._sameOrigin(this._url(path));
    }
    transport(path, opts = {}) {
      return this.raw(path, opts);
    }
    async raw(path, { method = "GET", body = null, headers = {}, external = !1, retry, timeout = 2e4, backoff, queue, signal, onChunk, redirect } = {}) {
      throwIfAborted(signal);
      let url = this._url(path), isExternal = !this._sameOrigin(url);
      if (isExternal && !external) throw new Error(`跨域请求被拒绝：${url}（需 external:true 且脚本已 @connect）`);
      retry == null && (retry = method === "GET" || method === "HEAD" ? 2 : 0);
      let bo = { rate: 1500, err: 800, ...backoff || {} }, useQueue = queue == null ? !isExternal : !!queue, delivered = !1, notify = typeof onChunk == "function" ? (chunk) => {
        throwIfAborted(signal), chunk && (delivered = !0, onChunk(chunk));
      } : null, attempt = async () => {
        let lastErr;
        for (let i = 0; i <= retry; i++) {
          throwIfAborted(signal);
          try {
            let options = { method, body, headers, timeout, signal, onChunk: notify, redirect }, res = isExternal && this.gmRequest ? await this._viaGm(url, options) : await this._viaFetch(url, options);
            if (throwIfAborted(signal), res.status === 429 || res.status === 503) {
              if (i === retry) return res;
              this.log(`限流 ${res.status}，退避重试 ${i + 1}/${retry}`), await abortableDelay(bo.rate * (i + 1), signal), lastErr = new Error(`HTTP ${res.status}`);
              continue;
            }
            return res;
          } catch (e) {
            if (throwIfAborted(signal), delivered) throw e;
            if (lastErr = e, i === retry) break;
            await abortableDelay(bo.err * (i + 1), signal);
          }
        }
        throw lastErr;
      };
      return useQueue ? this._gate(attempt, signal) : attempt();
    }
    async _viaFetch(url, { method, body, headers, timeout, signal, onChunk, redirect }) {
      throwIfAborted(signal);
      let ctrl = new AbortController(), stop = () => ctrl.abort();
      signal?.addEventListener("abort", stop, { once: !0 });
      let timer = setTimeout(stop, timeout);
      try {
        let res = await withAbort(fetch(url, { method, body, headers, credentials: "same-origin", redirect: redirect === "error" ? "error" : "follow", signal: ctrl.signal }), ctrl.signal), text2 = "";
        if (onChunk && res.ok && res.body?.getReader && typeof TextDecoder == "function") {
          let reader = res.body.getReader(), decoder = new TextDecoder();
          try {
            for (; ; ) {
              let { done, value } = await withAbort(reader.read(), ctrl.signal), chunk = done ? decoder.decode() : decoder.decode(value, { stream: !0 });
              if (text2 += chunk, text2.length > 1e6) throw new Error("流式响应超过长度上限");
              if (throwIfAborted(ctrl.signal), chunk && onChunk(chunk), done) break;
            }
          } catch (error) {
            throw reader.cancel().catch(() => {
            }), error;
          } finally {
            reader.releaseLock?.();
          }
        } else if (text2 = await withAbort(res.text(), ctrl.signal), throwIfAborted(ctrl.signal), onChunk && res.ok) {
          if (text2.length > 1e6) throw new Error("流式响应超过长度上限");
          onChunk(text2);
        }
        throwIfAborted(ctrl.signal);
        let type = res.headers?.get?.("content-type");
        return { status: res.status, ok: res.ok, url: res.url, text: text2, ...type ? { headers: { "content-type": type } } : {} };
      } finally {
        clearTimeout(timer), signal?.removeEventListener("abort", stop);
      }
    }
    _viaGm(url, { method, body, headers, timeout, signal, onChunk, redirect }) {
      throwIfAborted(signal);
      let data = body && typeof body != "string" && (typeof FormData > "u" || !(body instanceof FormData)) ? JSON.stringify(body) : body;
      return new Promise((resolve, reject) => {
        let settled = !1, handle, offset = 0, finish = (fn, value) => {
          settled || (settled = !0, signal?.removeEventListener("abort", stop), fn(value));
        }, stop = () => {
          finish(reject, abortError());
          try {
            handle?.abort?.();
          } catch {
          }
        }, fail = (why) => finish(reject, new Error(`GM 请求失败: ${url}（${why}。氢需 @connect 该域名，请确认已更新氢脚本并允许跨域）`));
        signal?.addEventListener("abort", stop, { once: !0 });
        let progress = (r) => {
          if (settled || !onChunk || r?.status < 200 || r?.status >= 300) return;
          let text2 = String(r?.responseText || "");
          if (!(text2.length < offset))
            try {
              if (text2.length > 1e6) throw new Error("流式响应超过长度上限");
              let end = /[\uD800-\uDBFF]$/.test(text2) ? text2.length - 1 : text2.length, chunk = text2.slice(offset, end);
              offset = end, chunk && onChunk(chunk);
            } catch (error) {
              finish(reject, error);
              try {
                handle?.abort?.();
              } catch {
              }
            }
        };
        try {
          handle = this.gmRequest({
            url,
            method,
            data,
            headers,
            timeout,
            anonymous: !0,
            responseType: "text",
            ...redirect === "error" ? { redirect } : {},
            ...redirect === "error" ? {} : { onprogress: progress, onreadystatechange: progress },
            onload: (r) => {
              if (settled) return;
              if (!r || !r.status) return fail(r?.error || "status 0，多半是域名未放行");
              if (redirect === "error" && (r.status >= 300 && r.status < 400 || r.finalUrl && r.finalUrl !== url))
                return finish(reject, new Error("请求目标发生重定向"));
              progress(r);
              let type = /^content-type:[ \t]*([^\r\n]+)/im.exec(r.responseHeaders || "")?.[1].trim();
              finish(resolve, { status: r.status, ok: r.status >= 200 && r.status < 300, url, text: r.responseText, ...type ? { headers: { "content-type": type } } : {} });
            },
            onerror: (r) => fail(r?.error || r?.status || "网络失败或被油猴拦截"),
            ontimeout: () => finish(reject, new Error(`GM 请求超时: ${url}`)),
            onabort: () => finish(reject, abortError())
          });
        } catch (error) {
          finish(reject, error);
        }
        signal?.aborted && stop();
      });
    }
    async doc(path, opts = {}) {
      let key = this._inflightKey(this._url(path), opts.signal);
      if (this._inflight.has(key)) return this._inflight.get(key);
      let p = (async () => {
        let res = await this.raw(path, opts);
        if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
        let d = new DOMParser().parseFromString(res.text, "text/html"), t = readCsrf(d);
        return t && (this._csrf = t), d;
      })();
      this._inflight.set(key, p);
      try {
        return await p;
      } finally {
        this._inflight.delete(key);
      }
    }
    async json(path, opts = {}) {
      let res = await this.raw(path, { ...opts, headers: { accept: "application/json", ...opts.headers || {} } });
      try {
        return JSON.parse(res.text);
      } catch {
        throw new Error(`${path} 返回非 JSON（HTTP ${res.status}）`);
      }
    }
    async search(query, field = "title", opts = {}) {
      let q = String(query || "").trim();
      if (!q || q.length > 120 || /[\u0000-\u001f\u007f]/.test(q)) throw new Error("关键词长度或字符不合法");
      if (!["title", "body", "reply"].includes(field)) throw new Error("搜索字段不合法");
      let res = await this.form(ROUTES.post.search, { q, field }, opts);
      if (!res?.ok) throw new Error(`HTTP ${Number(res?.status) || 0}`);
      let parsed;
      try {
        parsed = JSON.parse(res.text || "{}");
      } catch {
        throw new Error("搜索接口返回异常");
      }
      if (!(parsed && (parsed.ok === !0 || parsed.ok === 1 || parsed.ok === "1"))) throw new Error(String(parsed?.message || parsed?.tip || "搜索接口返回异常"));
      let target;
      try {
        target = new URL(parsed.redirect || "", this.origin);
      } catch {
        throw new Error("搜索接口返回了未知 redirect");
      }
      let targetPath = target.pathname + target.search;
      if (target.origin !== this.origin || !/^\/(?:index\.php|search)(?:\?|$)/.test(targetPath)) throw new Error("搜索接口返回了站外或未知 redirect");
      return { url: targetPath, doc: await this.doc(targetPath, opts) };
    }
    async form(path, fields2 = {}, opts = {}) {
      let fd = fields2 instanceof FormData ? fields2 : new FormData();
      if (!(fields2 instanceof FormData))
        for (let [k, v] of Object.entries(fields2)) v != null && fd.append(k, v);
      if (!fd.has("_csrf")) {
        let token = this.csrf();
        if (!token) throw new Error("缺少 _csrf：当前页面未登录或未渲染表单");
        fd.append("_csrf", token);
      }
      return this.raw(path, { method: "POST", body: fd, headers: { "x-requested-with": "XMLHttpRequest", ...opts.headers || {} }, ...opts });
    }
  }, Actions = class {
    constructor(net) {
      this.net = net;
    }
    async _write(path, fields2) {
      let p = classifyWriteResponse(await this.net.form(path, fields2), { actionPath: path });
      return { ok: p.outcome === "success", outcome: p.outcome, status: p.status, ...p.message ? { message: p.message } : {}, ...p.redirect ? { redirect: p.redirect } : {} };
    }
    async reply(topicId, body, extra = {}) {
      if (!body || !String(body).trim()) throw new Error("回复内容不能为空");
      return this._write(ROUTES.post.reply, { topic_id: topicId, body, ...extra });
    }
    async topic(forumId, title2, body, extra = {}) {
      if (!title2 || !String(title2).trim()) throw new Error("主题标题不能为空");
      if (!body || !String(body).trim()) throw new Error("主题内容不能为空");
      return this._write(ROUTES.post.topic, { forum_id: forumId, title: title2, body, ...extra });
    }
    toggleFavorite(topicId) {
      return this._write(ROUTES.post.favorite, { topic_id: topicId });
    }
    likeCoin({ type = "reply", id: id2, coin = 0 }) {
      return this._write(ROUTES.post.likeCoin, { like_coin_type: type, like_coin_id: id2, ...coin ? { coin } : {} });
    }
    async preview(body) {
      return (await this.net.form(ROUTES.post.preview, { body })).text;
    }
    async search(q, field = "title") {
      let res = await this.net.form(ROUTES.post.search, { q, field }), j = null;
      try {
        j = JSON.parse(res.text || "");
      } catch {
      }
      if (!(j?.ok && j.redirect)) throw new Error("搜索接口返回异常：" + String(res.text || "").slice(0, 80));
      return this.net.doc(j.redirect);
    }
    donateFeed(topicId, lastId = 0) {
      return this.net.json(`${ROUTES.donateFeed}?topic_id=${topicId}&last_id=${lastId}`);
    }
  };

  // src/runtime/redaction.js
  var DEFAULT_SENSITIVE = /(?:authorization|cookie|csrf|api[-_]?key|token|password|passwd|secret|credential|body|raw[-_]?query)/i, URL_RE = /^https?:\/\//i, REDACT_TRIGGER = /(?:\b(?:Bearer|Basic)\s|[?&](?:token|key|api_key|csrf|code|secret|password)=)/i, BEARER_RE = /\b(?:Bearer|Basic)\s+[^\s]+/gi, PARAM_RE = /([?&](?:token|key|api_key|csrf|code|secret|password)=)[^&#\s]*/gi;
  function redactString(value) {
    let input = typeof value == "string" ? value : String(value);
    if (input.length >= 7 && (input.charCodeAt(0) === 104 || input.charCodeAt(0) === 72) && URL_RE.test(input))
      try {
        let u = new URL(input);
        return `${u.origin}${u.pathname}`;
      } catch {
      }
    return REDACT_TRIGGER.test(input) ? input.replace(BEARER_RE, "[redacted]").replace(PARAM_RE, "$1[redacted]") : input;
  }
  function sanitizeDiagnostic(value, policy = {}) {
    let sensitive = policy.sensitiveKeys instanceof RegExp ? policy.sensitiveKeys : DEFAULT_SENSITIVE, maxDepth = Number.isFinite(policy.maxDepth) ? Math.max(1, policy.maxDepth) : 8, seen = null, walk = (input, key, depth) => {
      if (key != null && sensitive.test(typeof key == "string" ? key : String(key))) return "[redacted]";
      let t = typeof input;
      if (input == null || t === "boolean" || t === "number") return input;
      if (t === "string") return redactString(input);
      if (t === "bigint") return `${input}n`;
      if (t === "function" || t === "symbol") return "[redacted]";
      if (depth >= maxDepth) return "[truncated]";
      if (seen === null) seen = /* @__PURE__ */ new WeakSet();
      else if (seen.has(input)) return "[circular]";
      if (seen.add(input), Array.isArray(input)) {
        let len = input.length, arr = new Array(len);
        for (let i = 0; i < len; i++) arr[i] = walk(input[i], null, depth + 1);
        return arr;
      }
      let proto = Object.getPrototypeOf(input);
      if (proto !== Object.prototype && proto !== null) {
        if (input instanceof URL) return `${input.origin}${input.pathname}`;
        if (input instanceof Error || Object.prototype.toString.call(input) === "[object Error]" || typeof input.message == "string" && typeof input.name == "string" && (input.name.endsWith("Error") || input.name === "DOMException")) return { name: redactString(input.name), code: input.code == null ? void 0 : redactString(input.code), message: redactString(input.message) };
      } else if (typeof input.message == "string" && typeof input.name == "string" && (input.name.endsWith("Error") || input.name === "DOMException"))
        return { name: redactString(input.name), code: input.code == null ? void 0 : redactString(input.code), message: redactString(input.message) };
      let out = {};
      for (let k in input)
        (proto === null || Object.prototype.hasOwnProperty.call(input, k)) && (out[k] = walk(input[k], k, depth + 1));
      return out;
    };
    return walk(value, null, 0);
  }

  // src/runtime/capabilities.js
  var CAPABILITIES = Object.freeze(["read", "write", "storage", "ui", "net", "admin", "events"]), KNOWN = new Set(CAPABILITIES);
  function normalizeCapabilities(manifest) {
    let input = manifest?.permissions ?? manifest?.capabilities ?? [], values = Array.isArray(input) ? input : [];
    return Object.freeze([...new Set(values.map((v) => String(v)).filter((v) => KNOWN.has(v)))]);
  }
  var capabilityError = (code, fields2, message) => Object.assign(new Error(message || code), { code }, fields2 || {}), safePurpose = (purpose) => String(purpose || "未说明用途").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 120);
  function createCapabilityContext(manifest = {}, services = {}) {
    let parent = services.parent || null, owner = String(manifest.id || services.owner || "anonymous"), capabilities = normalizeCapabilities(manifest), capabilitySet = new Set(capabilities), controller = new AbortController(), disposed = !1, parentStop = null, disposers = [], parentSignal = services.signal || parent?.signal;
    parentSignal && (parentStop = () => controller.abort(), parentSignal.aborted ? controller.abort() : parentSignal.addEventListener("abort", parentStop, { once: !0 }));
    let context = {
      owner,
      capabilities,
      signal: controller.signal,
      get disposed() {
        return disposed;
      },
      require(capability, purpose) {
        if (!disposed && typeof capability == "string" && capabilitySet.has(capability)) return !0;
        let name = String(capability || "");
        throw disposed ? capabilityError("capability.disposed", { owner, capability: name, purpose: safePurpose(purpose) }, "能力上下文已停用") : capabilityError("capability.denied", { owner, capability: name, purpose: safePurpose(purpose) }, `插件 ${owner} 未声明 '${name}' 权限，无法 ${safePurpose(purpose)}`);
      },
      child(purpose, allowed = capabilities) {
        if (disposed) throw capabilityError("capability.disposed", { owner, purpose: safePurpose(purpose) }, "能力上下文已停用");
        let requested = Array.isArray(allowed) ? [...new Set(allowed.map((v) => String(v)))] : [], escalation = requested.filter((n) => !capabilitySet.has(n));
        if (escalation.length)
          throw capabilityError("capability.escalation", { owner, purpose: safePurpose(purpose), capabilities: Object.freeze(escalation) }, "子上下文不能扩大能力范围");
        let child = createCapabilityContext({ id: `${owner}/${safePurpose(purpose)}`, permissions: requested }, { parent: context, signal: controller.signal });
        return context.own(() => child.dispose()), child;
      },
      own(dispose) {
        if (typeof dispose != "function") throw new TypeError("能力清理器必须是函数");
        if (disposed) {
          try {
            dispose();
          } catch {
          }
          return dispose;
        }
        return disposers.push(dispose), dispose;
      },
      dispose() {
        if (!disposed) {
          disposed = !0, controller.abort(), parentSignal && parentStop && parentSignal.removeEventListener("abort", parentStop);
          for (let dispose of disposers.splice(0)) try {
            dispose();
          } catch {
          }
        }
      },
      summary: () => Object.freeze({ owner, capabilities })
    };
    return typeof services.onDispose == "function" && context.own(services.onDispose), parent && parent.own(() => context.dispose()), context;
  }

  // src/runtime/route-utils.js
  function snapshotValue(source) {
    try {
      return typeof source == "function" ? source() : source || {};
    } catch {
      return {};
    }
  }
  function routeFingerprint(snapshot2) {
    return snapshot2?.routeFingerprint ?? snapshot2?.route?.fingerprint ?? snapshot2?.page?.fingerprint ?? snapshot2?.page?.type;
  }

  // src/runtime/request-broker.js
  var METHODS = /* @__PURE__ */ new Set(["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"]), IDEMPOTENT = /* @__PURE__ */ new Set(["GET", "HEAD", "OPTIONS"]);
  function errorWith(code, message, fields2 = {}) {
    let error = Object.assign(new Error(message || code), { code }, fields2);
    return code === "request.aborted" && (error.name = "AbortError"), error;
  }
  function nowOrigin(value) {
    if (value) try {
      return new URL(String(value)).origin;
    } catch {
    }
    try {
      return location.origin;
    } catch {
      return "https://linux.sb";
    }
  }
  var headersObject = (h) => h ? typeof h.entries == "function" ? Object.fromEntries(h.entries()) : { ...h } : {}, isFormData = (v) => typeof FormData < "u" && v instanceof FormData, isUrlSearchParams = (v) => typeof URLSearchParams < "u" && v instanceof URLSearchParams;
  function hasFormToken(body) {
    return isFormData(body) || isUrlSearchParams(body) ? body.has("_csrf") && !!body.get("_csrf") : body && typeof body == "object" && !Array.isArray(body) ? body._csrf != null && String(body._csrf) !== "" : typeof body == "string" && /(?:^|&)\s*_csrf=/.test(body);
  }
  function addCsrf(body, token, headers) {
    if (hasFormToken(body)) return body;
    if (isFormData(body)) {
      let next = new FormData();
      for (let [k, v] of body.entries()) next.append(k, v);
      return next.append("_csrf", token), next;
    }
    if (isUrlSearchParams(body)) {
      let next = new URLSearchParams(body);
      return next.set("_csrf", token), next;
    }
    if (body == null) return { _csrf: token };
    if (typeof body == "object" && !Array.isArray(body)) return { ...body, _csrf: token };
    if (String(headers?.["content-type"] || headers?.["Content-Type"] || "").toLowerCase().includes("application/x-www-form-urlencoded") || typeof body == "string") {
      let next = new URLSearchParams(String(body));
      return next.set("_csrf", token), next;
    }
    throw errorWith("csrf.body-unsupported", "当前请求正文不支持安全的 CSRF 注入");
  }
  var REP_TEXT = /* @__PURE__ */ new Set(["text"]), REP_JSON_TEXT = /* @__PURE__ */ new Set(["json", "text"]), REP_JSON = /* @__PURE__ */ new Set(["json"]), REP_DOC = /* @__PURE__ */ new Set(["document"]);
  function normalizeRepresentations(v) {
    if (v == null || v === "text") return REP_TEXT;
    if (v === "json") return REP_JSON;
    if (v === "document") return REP_DOC;
    if (Array.isArray(v)) {
      if (v.length === 1) {
        if (v[0] === "text") return REP_TEXT;
        if (v[0] === "json") return REP_JSON;
        if (v[0] === "document") return REP_DOC;
      } else if (v.length === 2 && (v[0] === "json" && v[1] === "text" || v[0] === "text" && v[1] === "json"))
        return REP_JSON_TEXT;
      let set = /* @__PURE__ */ new Set();
      for (let i = 0; i < v.length; i++) {
        let s2 = String(v[i]);
        (s2 === "text" || s2 === "json" || s2 === "document") && set.add(s2);
      }
      return set;
    }
    let s = String(v);
    return s === "text" ? REP_TEXT : s === "json" ? REP_JSON : s === "document" ? REP_DOC : /* @__PURE__ */ new Set();
  }
  function readKey(url, options, route) {
    if (options.method !== "GET" || options.external || options.body != null || options.onChunk != null || options.redirect === "error") return null;
    let h = options.headers, bo = options.backoff, queueFlag = options.queue == null || options.queue ? 1 : 0;
    if ((!h || Object.keys(h).length === 0) && !bo)
      return `${url}${route ?? ""}${options.timeout}${options.retry}${queueFlag}`;
    let entries = h ? Object.entries(h) : [], headers = [];
    if (entries.length === 1) headers = [[entries[0][0].toLowerCase(), String(entries[0][1])]];
    else if (entries.length > 1) {
      headers = entries.map(([k, v]) => [k.toLowerCase(), String(v)]);
      let seen = /* @__PURE__ */ new Set();
      for (let [k] of headers) {
        if (seen.has(k)) return null;
        seen.add(k);
      }
      headers.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    }
    let rate = bo && Object.prototype.hasOwnProperty.call(bo, "rate") ? bo.rate : 1500, err = bo && Object.prototype.hasOwnProperty.call(bo, "err") ? bo.err : 800;
    return typeof rate != "number" || !Number.isFinite(rate) || typeof err != "number" || !Number.isFinite(err) ? null : JSON.stringify([url, route, headers, options.timeout, options.retry, [rate, err], !!queueFlag]);
  }
  function normalizeResponse(response, requested, requestUrl) {
    let status = Number(response?.status), rawText = typeof response?.text == "string" ? response.text : "", output = {
      ok: response?.ok == null ? status >= 200 && status < 300 : !!response.ok,
      status: Number.isFinite(status) ? status : 0,
      headers: response?.headers ? sanitizeDiagnostic(headersObject(response.headers)) : {}
    }, respUrl = response?.url;
    if (respUrl && respUrl !== requestUrl)
      try {
        let reqUrl = new URL(requestUrl), finalUrl = new URL(String(respUrl), reqUrl.href);
        (finalUrl.protocol === "http:" || finalUrl.protocol === "https:") && !finalUrl.username && !finalUrl.password && finalUrl.origin === reqUrl.origin && finalUrl.href !== reqUrl.href && (output.finalUrl = finalUrl.href);
      } catch {
      }
    if (requested.has("text") && (output.text = rawText), requested.has("json"))
      if (response && Object.prototype.hasOwnProperty.call(response, "json")) output.json = response.json;
      else try {
        output.json = JSON.parse(rawText);
      } catch {
        output.json = null;
      }
    if (requested.has("document"))
      try {
        output.document = typeof DOMParser < "u" ? new DOMParser().parseFromString(rawText, "text/html") : null;
      } catch {
        output.document = null;
      }
    return output;
  }
  var RequestBroker = class {
    constructor({ transport, snapshot: snapshot2 = () => ({}), origin, rate = 0, timeout = 2e4, trace, clock } = {}) {
      if (!transport) throw new TypeError("RequestBroker 需要 transport");
      this.transport = transport, this.snapshot = snapshot2, this.origin = nowOrigin(origin), this.rate = Math.max(0, Number(rate) || 0), this.timeout = Math.max(1, Number(timeout) || 2e4), this._hasTrace = typeof trace == "function", this.trace = this._hasTrace ? trace : () => {
      }, this.clock = typeof clock == "function" ? clock : () => Date.now(), this._timingClock = typeof clock == "function" ? clock : () => globalThis.performance?.now?.() ?? Date.now(), this._traceLastNow = 0, this._queue = Promise.resolve(), this._last = 0, this._inflight = /* @__PURE__ */ new WeakMap(), this._requestSequence = 0, this._traceId = Math.random().toString(36).slice(2, 12);
    }
    _emit(ev) {
      if (this._hasTrace)
        try {
          this.trace(sanitizeDiagnostic(ev));
        } catch {
        }
    }
    _require(owner, capability, purpose) {
      let ctx = owner?.require ? owner : owner?.context?.require ? owner.context : null;
      if (!ctx) throw errorWith("capability.denied", "调用方没有能力上下文", { owner: String(owner || "unknown"), capability, purpose: String(purpose || "") });
      return ctx.require(capability, purpose), ctx;
    }
    _routeCheck(intent, snapshot2) {
      if (intent.routeScope == null) return;
      let expected = typeof intent.routeScope == "object" ? intent.routeScope.fingerprint ?? intent.routeScope.routeFingerprint ?? intent.routeScope.route : intent.routeScope, current = routeFingerprint(snapshot2);
      if (String(expected ?? "") !== String(current ?? "")) throw errorWith("route.scope-mismatch", "请求目标已离开原路由", { expected: String(expected ?? ""), current: String(current ?? "") });
    }
    _enqueue(task, signal) {
      if (!this.rate) return task();
      let run = this._queue.then(async () => {
        if (signal?.aborted) throw errorWith("request.aborted", "请求已取消");
        let wait = this.rate - (this.clock() - this._last);
        if (wait > 0 && await new Promise((resolve, reject) => {
          let settled = !1, finish = (fn, v) => {
            settled || (settled = !0, clearTimeout(timer), signal?.removeEventListener("abort", stop), fn(v));
          }, timer = setTimeout(() => finish(resolve), wait), stop = () => finish(reject, errorWith("request.aborted", "请求已取消"));
          signal?.addEventListener("abort", stop, { once: !0 });
        }), signal?.aborted) throw errorWith("request.aborted", "请求已取消");
        return this._last = this.clock(), task();
      });
      return this._queue = run.then(() => {
      }, () => {
      }), run;
    }
    async _transport(url, options) {
      if (typeof this.transport == "function") return this.transport(url, options);
      if (typeof this.transport.raw == "function") return this.transport.raw(url, options);
      if (typeof this.transport.request == "function") return this.transport.request({ url, ...options });
      throw new TypeError("RequestBroker transport 不支持 raw/request");
    }
    _send(context, url, options, route) {
      let signal = options.signal;
      if (signal.aborted) return Promise.reject(errorWith("request.aborted", "请求已取消"));
      let key = readKey(url, options, route);
      if (key === null) return withAbort(this._enqueue(() => this._transport(url, options), signal), signal);
      let entries = this._inflight.get(context);
      entries || (entries = /* @__PURE__ */ new Map(), this._inflight.set(context, entries));
      let entry = entries.get(key);
      if (!entry) {
        entry = { controller: new AbortController(), users: 0, settled: !1, promise: null }, entries.set(key, entry);
        let shared = { ...options, signal: entry.controller.signal };
        entry.promise = this._enqueue(() => this._transport(url, shared), shared.signal).finally(() => {
          entry.settled = !0, entries.get(key) === entry && entries.delete(key);
        });
      }
      return entry.users++, new Promise((resolve, reject) => {
        let settled = !1, finish = (fn, value) => {
          settled || (settled = !0, signal.removeEventListener("abort", stop), entry.users--, !entry.users && !entry.settled && (entries.get(key) === entry && entries.delete(key), entry.controller.abort()), fn(value));
        }, stop = () => finish(reject, errorWith("request.aborted", "请求已取消"));
        signal.addEventListener("abort", stop, { once: !0 }), entry.promise.then((v) => finish(resolve, v), (e) => finish(reject, e)), signal.aborted && stop();
      });
    }
    async request(intent = {}) {
      let method = String(intent.method || "GET").toUpperCase();
      if (!METHODS.has(method)) throw errorWith("request.invalid-method", `不支持的请求方法 ${method}`);
      let url;
      try {
        if (url = new URL(String(intent.path ?? ""), this.origin), !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) throw new Error("invalid");
      } catch {
        throw errorWith("request.invalid-url", "请求 URL 无效");
      }
      let external = url.origin !== this.origin;
      if (external && !intent.external) throw errorWith("request.cross-origin", "跨域请求必须显式 external:true");
      let snapshot2 = snapshotValue(this.snapshot);
      this._routeCheck(intent, snapshot2);
      let purpose = String(intent.purpose || "网络请求").slice(0, 120), context = this._require(intent.owner || intent.context, external ? "net" : IDEMPOTENT.has(method) ? "read" : "write", purpose), signal = intent.signal || context.signal, start = this._now(), durationMs = () => Math.max(0, this._now() - start), trace = this._hasTrace ? { owner: context.owner, purpose, method, path: url.pathname, correlationId: `request-${this._traceId}-${++this._requestSequence}` } : null;
      if (signal?.aborted)
        throw trace && (this._emit({ kind: "request.start", ...trace }), this._emit({ kind: "request.error", ...trace, durationMs: durationMs(), code: "request.aborted" })), errorWith("request.aborted", "请求已取消");
      let headers = intent.headers ? { ...intent.headers } : {}, body = intent.body;
      if (!external && !IDEMPOTENT.has(method) && intent.csrfMode !== "none" && !hasFormToken(body)) {
        let token = snapshot2?.csrf?.token ?? snapshot2?.csrf;
        if (token == null || String(token) === "") throw errorWith("csrf.missing", "当前页面没有可用 CSRF token");
        body = addCsrf(body, String(token), headers);
      }
      let timeout = Math.max(1, Number(intent.timeout ?? this.timeout) || this.timeout), controller = new AbortController(), relay = () => controller.abort();
      signal?.addEventListener("abort", relay, { once: !0 });
      let timedOut = !1, timer = setTimeout(() => {
        timedOut = !0, controller.abort();
      }, timeout);
      trace && this._emit({ kind: "request.start", ...trace });
      try {
        if (signal?.aborted) throw errorWith("request.aborted", "请求已取消");
        let result = await this._send(context, url.href, {
          method,
          body,
          headers,
          external,
          signal: controller.signal,
          timeout,
          ...intent.redirect === "error" ? { redirect: "error" } : {},
          retry: intent.retryPolicy?.retries ?? intent.retry ?? (IDEMPOTENT.has(method) ? 2 : 0),
          backoff: intent.backoff,
          queue: intent.queue,
          onChunk: intent.onChunk
        }, routeFingerprint(snapshot2)), envelope = normalizeResponse(result, normalizeRepresentations(intent.response ?? intent.representations), url.href);
        return trace && this._emit({ kind: "request.finish", ...trace, durationMs: durationMs(), status: envelope.status, ok: envelope.ok }), envelope;
      } catch (cause) {
        let code = timedOut ? "request.timeout" : signal?.aborted || cause?.code === "request.aborted" || cause?.name === "AbortError" ? "request.aborted" : cause?.code || "request.failed", safeCause = sanitizeDiagnostic(cause), fallback = code === "request.timeout" ? "请求超时" : code === "request.aborted" ? "请求已取消" : "请求失败";
        throw trace && this._emit({ kind: "request.error", ...trace, durationMs: durationMs(), code }), errorWith(code, typeof safeCause?.message == "string" && safeCause.message ? safeCause.message : fallback);
      } finally {
        clearTimeout(timer), signal?.removeEventListener("abort", relay);
      }
    }
    _now() {
      try {
        let v = this._timingClock();
        typeof v == "number" && Number.isFinite(v) && (this._traceLastNow = Math.max(this._traceLastNow, v));
      } catch {
      }
      return this._traceLastNow;
    }
  };

  // src/logging/sanitize.js
  var REDACTED = "[redacted]", UNAVAILABLE = "[unavailable]", SENSITIVE = /body|prompt|content|config|headers?|cookies?|credentials?|password|passwd|secret|key|token|authorization/i, SCRUB_TRIGGER = /[:=?#@\\"'/]|\b(?:Bearer|Basic|Digest|Negotiate)\s|(?:sk-|gh[pousr]_|github_pat_|AKIA|AIza)/i, AUTH_HDR_RE = /\bAuthorization\s*:/i, AUTH_SCHEME_RE = /\b(?:Bearer|Basic|Digest|Negotiate)\s/i, COOKIE_HDR_RE = /\b(?:Cookie|Set-Cookie)\s*:/i, TOKEN_PREFIX_RE = /(?:sk-|gh[pousr]_|github_pat_|AKIA|AIza)/i, AUTH_HDR_GLOBAL = /\bAuthorization\s*:\s*[^\r\n]*/gi, JSON_KEY_GLOBAL = /"(?:\\.|[^"\\])*"(?=\s*:)/g, AUTH_SCHEME_1 = /\b(?:Bearer|Basic|Digest|Negotiate)\s+(?:[a-z0-9_.-]+\s*=|["'])[^\r\n]*/gi, AUTH_SCHEME_2 = /\b(?:Bearer|Basic|Digest|Negotiate)\s+[^\s,;"'<>]+/gi, COOKIE_HDR_GLOBAL = /\b(?:Cookie|Set-Cookie)\s*:[^\r\n]*/gi, TOKEN_PREFIX_GLOBAL = /\b(?:sk-(?:(?:proj|ant)-)?[a-z0-9_-]{8,}|gh[pousr]_[a-z0-9]{8,}|github_pat_[a-z0-9_]{8,}|AKIA[A-Z0-9]{16}|AIza[a-z0-9_-]{20,})\b/gi, USERINFO_GLOBAL = /((?:[a-z][a-z0-9+.-]*:)?\/\/)[^\s/\?#]+@/gi, QUERY_URL_GLOBAL = /(?:[a-z][a-z0-9+.-]*:\/\/|\/\/|\.\.?\/|\/|\b[a-z0-9_.~%-]+)[^\s<>"'`]*[?#][^\s<>"'`]*/gi, QUERY_BARE_GLOBAL = /(^|[\s("'])([?#])[^\s<>"'`]*/g, VALUE_LIMITS = Object.freeze({ depth: 5, breadth: 30, nodes: 200, string: 1600, bytes: 4096 });
  function ownValue(value, key) {
    try {
      if (value === null || typeof value != "object" && typeof value != "function") return;
      let d = Object.getOwnPropertyDescriptor(value, key);
      return d && "value" in d ? d.value : void 0;
    } catch {
      return;
    }
  }
  function safeArrayLength(value) {
    let len = ownValue(value, "length");
    return typeof len == "number" && Number.isSafeInteger(len) && len >= 0 ? len : null;
  }
  function serializedBytes(value) {
    try {
      let text2 = JSON.stringify(value);
      if (text2 === void 0) return 0;
      let bytes = 0;
      for (let i = 0; i < text2.length; i++) {
        let u = text2.charCodeAt(i);
        u < 128 ? bytes++ : u < 2048 ? bytes += 2 : u >= 55296 && u <= 56319 && text2.charCodeAt(i + 1) >= 56320 && text2.charCodeAt(i + 1) <= 57343 ? (bytes += 4, i++) : bytes += 3;
      }
      return bytes;
    } catch {
      return 1 / 0;
    }
  }
  function cut(text2, limit) {
    let end = text2.length <= limit ? text2 : text2.slice(0, limit);
    if (!end.length) return end;
    let last = end.charCodeAt(end.length - 1);
    return last >= 55296 && last <= 56319 ? end.slice(0, -1) : end;
  }
  var ASSIGN_LABELS_RE = /(?:\\*["'])?[a-z0-9_.-]*(?:body|prompt|content|config|headers?|cookies?|credentials?|password|passwd|secret|key|token|authorization)[a-z0-9_.-]*(?:\\*["'])?\s*[:=]\s*/gi;
  function scrubAssignments(text2) {
    ASSIGN_LABELS_RE.lastIndex = 0;
    let result = "", copied = 0, match;
    for (; match = ASSIGN_LABELS_RE.exec(text2); ) {
      let end = ASSIGN_LABELS_RE.lastIndex, start = text2[end];
      if (start === "{" || start === "[") {
        let closing = [start === "{" ? "}" : "]"], quote = null;
        for (end++; end < text2.length && closing.length; end++) {
          let ch = text2[end];
          quote ? ch === "\\" ? end++ : ch === quote && (quote = null) : ch === '"' || ch === "'" ? quote = ch : ch === "{" || ch === "[" ? closing.push(ch === "{" ? "}" : "]") : ch === closing[closing.length - 1] && closing.pop();
        }
      } else if (start === '"' || start === "'") {
        for (end++; end < text2.length; end++)
          if (text2[end] === "\\") end++;
          else if (text2[end] === start) {
            end++;
            break;
          }
      } else for (; end < text2.length && !/[\s,;&}\]\r\n]/.test(text2[end]); ) end++;
      result += text2.slice(copied, match.index) + match[0] + REDACTED, copied = end, ASSIGN_LABELS_RE.lastIndex = end;
    }
    return copied === 0 ? text2 : result + text2.slice(copied);
  }
  function scrub(text2) {
    if (!text2) return "";
    let out = text2.length > 65536 ? text2.slice(0, 65536) : text2;
    if (!SCRUB_TRIGGER.test(out)) return out;
    let hasColon = out.indexOf(":") !== -1, hasEq = out.indexOf("=") !== -1;
    hasColon && AUTH_HDR_RE.test(out) && (out = out.replace(AUTH_HDR_GLOBAL, `Authorization: ${REDACTED}`)), hasColon && out.indexOf('"') !== -1 && (out = out.replace(JSON_KEY_GLOBAL, (k) => {
      try {
        return JSON.stringify(JSON.parse(k));
      } catch {
        return k;
      }
    }));
    let hasBackslash = out.indexOf("\\") !== -1;
    return (hasColon || hasEq) && SENSITIVE.test(out) ? (out = scrubAssignments(out), hasBackslash && (out = out.replace(/\\+(["'])/g, "$1"), out = scrubAssignments(out))) : hasBackslash && (out = out.replace(/\\+(["'])/g, "$1")), AUTH_SCHEME_RE.test(out) && (out = out.replace(AUTH_SCHEME_1, REDACTED).replace(AUTH_SCHEME_2, REDACTED)), hasColon && COOKIE_HDR_RE.test(out) && (out = out.replace(COOKIE_HDR_GLOBAL, `Cookie: ${REDACTED}`)), TOKEN_PREFIX_RE.test(out) && (out = out.replace(TOKEN_PREFIX_GLOBAL, REDACTED)), out.indexOf("@") !== -1 && out.indexOf("//") !== -1 && (out = out.replace(USERINFO_GLOBAL, `$1${REDACTED}@`)), (out.indexOf("?") !== -1 || out.indexOf("#") !== -1) && (out = out.replace(QUERY_URL_GLOBAL, (u) => u.split(/[?#]/, 1)[0] + REDACTED).replace(QUERY_BARE_GLOBAL, `$1${REDACTED}`)), out;
  }
  function errorName(value) {
    for (let i = 0, proto = Object.getPrototypeOf(value); proto && i < 4; i++, proto = Object.getPrototypeOf(proto)) {
      let name = ownValue(proto, "name");
      if (typeof name == "string" && /^(?:Error|EvalError|RangeError|ReferenceError|SyntaxError|TypeError|URIError|AggregateError)$/.test(name)) return name;
    }
    return null;
  }
  function plain(value) {
    let proto = Object.getPrototypeOf(value);
    return proto === null || proto === Object.prototype || Object.getPrototypeOf(proto) === null && typeof ownValue(proto, "constructor") == "function";
  }
  function safeJsonStringify(value) {
    let seen = /* @__PURE__ */ new WeakSet(), nodes = 0, copy2 = (input, depth) => {
      if (++nodes > 1e5 || depth > 20) throw new Error("Oversized stored value");
      if (input == null || typeof input == "string" || typeof input == "boolean" || typeof input == "number") return input;
      if (typeof input != "object" || seen.has(input)) throw new Error("Unsupported stored value");
      seen.add(input);
      let array = Array.isArray(input);
      if (!array && !plain(input)) throw new Error("Unsupported stored object");
      let output = array ? [] : {}, length = array ? safeArrayLength(input) : 0;
      if (array && (length === null || length > 1e3)) throw new Error("Unsupported stored array length");
      if (array)
        for (let i = 0; i < length; i++) {
          let key = String(i), d = Object.getOwnPropertyDescriptor(input, key);
          if (!d || !("value" in d) || typeof d.value == "function") throw new Error("Unsafe stored property");
          output[i] = copy2(d.value, depth + 1);
        }
      else {
        let keys = Object.keys(input);
        for (let i = 0; i < keys.length; i++) {
          let key = keys[i], d = Object.getOwnPropertyDescriptor(input, key);
          if (!d || !("value" in d) || typeof d.value == "function") throw new Error("Unsafe stored property");
          Object.defineProperty(output, key, { value: copy2(d.value, depth + 1), enumerable: !0, writable: !0, configurable: !0 });
        }
      }
      return output;
    };
    try {
      return JSON.stringify(copy2(value, 0));
    } catch {
      return null;
    }
  }
  function fit(value, limit) {
    if (serializedBytes(value) <= limit) return value;
    if (typeof value == "string") {
      let low = 0, high = value.length;
      for (; low < high; ) {
        let mid = Math.ceil((low + high) / 2);
        serializedBytes(cut(value, mid)) <= limit ? low = mid : high = mid - 1;
      }
      return cut(value, low);
    }
    if (!value || typeof value != "object") return "[truncated]";
    let result = Array.isArray(value) ? [] : {}, used = 2, keys = Object.keys(value), count2 = 0;
    for (let i = 0; i < keys.length; i++) {
      let key = keys[i], overhead = (count2 ? 1 : 0) + (Array.isArray(value) ? 0 : serializedBytes(key) + 1);
      if (limit - used - overhead < 16) break;
      let part = fit(value[key], limit - used - overhead);
      Object.defineProperty(result, key, { value: part, enumerable: !0, configurable: !0, writable: !0 }), used += overhead + serializedBytes(part), count2++;
    }
    return result;
  }
  function sanitizeLogValue(value) {
    let seen = null, nodes = 0, estBytes = 0, visit = (input, depth) => {
      if (++nodes > VALUE_LIMITS.nodes || depth > VALUE_LIMITS.depth)
        return estBytes += 16, "[truncated]";
      if (input == null || typeof input == "boolean")
        return estBytes += 6, input;
      if (typeof input == "number")
        return estBytes += 24, Number.isFinite(input) ? input : null;
      if (typeof input == "bigint") {
        let s = cut(input.toString(), VALUE_LIMITS.string);
        return estBytes += s.length + 4, s;
      }
      if (typeof input == "string") {
        let len = input.length;
        if (len > 1 && len <= 65536) {
          let c0 = input.charCodeAt(0);
          if (c0 === 123 || c0 === 91 || c0 <= 32) {
            let trimmed = input.trim();
            if (trimmed.length <= 65536 && (trimmed.startsWith("{") && trimmed.endsWith("}") || trimmed.startsWith("[") && trimmed.endsWith("]")))
              try {
                let s2 = cut(JSON.stringify(visit(JSON.parse(trimmed), depth + 1)), VALUE_LIMITS.string);
                return estBytes += s2.length * 6 + 4, s2;
              } catch {
              }
          }
        }
        let s = cut(scrub(input), VALUE_LIMITS.string);
        return estBytes += s.length * 6 + 4, s;
      }
      if (typeof input != "object")
        return estBytes += 18, "[unsupported]";
      if (seen === null) seen = /* @__PURE__ */ new WeakSet();
      else if (seen.has(input))
        return estBytes += 14, "[circular]";
      seen.add(input);
      try {
        let proto = Object.getPrototypeOf(input), isPlainObj = proto === Object.prototype || proto === null, array = !isPlainObj && Array.isArray(input);
        if (!isPlainObj && !array) {
          let name = errorName(input);
          if (name) {
            let msg = sanitizeLogText(ownValue(input, "message"), 1600), stk = sanitizeLogText(ownValue(input, "stack"), 2400);
            return estBytes += 48 + (name.length + msg.length + stk.length) * 6, { name, message: msg, stack: stk };
          }
          if (!plain(input))
            return estBytes += 18, "[unsupported]";
        }
        if (array) {
          let length = safeArrayLength(input);
          if (length === null)
            return estBytes += 16, UNAVAILABLE;
          let n2 = Math.min(length, VALUE_LIMITS.breadth), result2 = new Array(n2);
          estBytes += 2 + n2;
          for (let i = 0; i < n2; i++) {
            let d = Object.getOwnPropertyDescriptor(input, String(i)), child = d && "value" in d ? visit(d.value, depth + 1) : UNAVAILABLE;
            result2[i] = child === void 0 ? null : child;
          }
          return result2;
        }
        let result = {}, keys = Object.keys(input), n = Math.min(keys.length, VALUE_LIMITS.breadth);
        estBytes += 2;
        for (let i = 0; i < n; i++) {
          let key = keys[i];
          if (key === "toJSON") continue;
          let d = Object.getOwnPropertyDescriptor(input, key), child = SENSITIVE.test(key) ? (estBytes += 14, REDACTED) : d && "value" in d ? visit(d.value, depth + 1) : (estBytes += 16, UNAVAILABLE);
          if (child === void 0) continue;
          let safeKey = key.length <= 120 && !SCRUB_TRIGGER.test(key) ? key : cut(scrub(key), 120);
          estBytes += safeKey.length * 6 + 6, safeKey === "__proto__" ? Object.defineProperty(result, safeKey, { value: child, enumerable: !0, writable: !0, configurable: !0 }) : result[safeKey] = child;
        }
        return result;
      } catch {
        return estBytes += 16, UNAVAILABLE;
      }
    };
    try {
      let out = visit(value, 0);
      return estBytes <= VALUE_LIMITS.bytes ? out : fit(out, VALUE_LIMITS.bytes);
    } catch {
      return UNAVAILABLE;
    }
  }
  function sanitizeLogText(value, limit = 1600) {
    try {
      if (value == null || value === "") return "";
      let t = typeof value, text2 = t === "string" ? value : t === "number" || t === "boolean" || t === "bigint" ? String(value) : JSON.stringify(sanitizeLogValue(value));
      if (!text2) return "";
      let first = text2.charCodeAt(0);
      if (first === 123 || first === 91 || first <= 32) {
        let trimmed = text2.trim();
        if (trimmed.length <= 65536 && (trimmed.startsWith("{") && trimmed.endsWith("}") || trimmed.startsWith("[") && trimmed.endsWith("]")))
          try {
            return cut(JSON.stringify(sanitizeLogValue(JSON.parse(trimmed))), limit);
          } catch {
          }
      }
      return cut(scrub(text2), limit);
    } catch {
      return UNAVAILABLE;
    }
  }

  // src/runtime/action-broker.js
  var actionError = (code, message, fields2 = {}) => Object.assign(new Error(message || code), { code }, fields2), contextOf = (owner) => owner?.require ? owner : owner?.context?.require ? owner.context : null, randomPart = () => {
    try {
      return crypto.randomUUID();
    } catch {
      return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }
  }, getAction = (actions, id2) => actions instanceof Map ? actions.get(id2) : actions && typeof actions == "object" ? actions[id2] : null;
  function assertSerializable(value, seen = /* @__PURE__ */ new WeakSet()) {
    if (!(value == null || typeof value == "string" || typeof value == "number" || typeof value == "boolean")) {
      if (typeof value == "bigint" || typeof value == "function" || typeof value == "symbol" || value instanceof WeakMap || value instanceof WeakSet)
        throw actionError("action.args-invalid", "动作参数不可序列化");
      if (typeof value == "object") {
        if (seen.has(value)) throw actionError("action.args-invalid", "动作参数不能包含循环引用");
        if (seen.add(value), Array.isArray(value)) for (let item of value) assertSerializable(item, seen);
        else for (let [key, item] of Object.entries(value)) {
          if (!/^[\w.-]{1,80}$/.test(key)) throw actionError("action.args-invalid", "动作参数字段名不合法");
          assertSerializable(item, seen);
        }
        seen.delete(value);
      }
    }
  }
  function validateSchema(schema, args) {
    if (!schema) return !0;
    if (typeof schema == "function") return schema(args) !== !1;
    if (typeof schema.validate == "function") return schema.validate(args) !== !1;
    if (schema.type && schema.type !== "object" || Array.isArray(schema.required) && schema.required.some((k) => args?.[k] == null || args[k] === "")) return !1;
    if (schema.properties && args && typeof args == "object") {
      for (let [k, rule] of Object.entries(schema.properties))
        if (!(args[k] == null || !rule) && (rule.type === "string" && typeof args[k] != "string" || rule.type === "number" && (typeof args[k] != "number" || !Number.isFinite(args[k])) || rule.enum && !rule.enum.includes(args[k])))
          return !1;
    }
    return !0;
  }
  function targetAllowed(provider, targetScope, allowlist) {
    let rule = provider?.targetScope ?? allowlist;
    return rule ? typeof rule == "function" ? rule(targetScope) !== !1 : Array.isArray(rule) ? rule.some((item) => JSON.stringify(item) === JSON.stringify(targetScope)) : typeof rule == "object" && !!targetScope && typeof targetScope == "object" && Object.entries(rule).every(([k, v]) => targetScope[k] === v) : !0;
  }
  function classifyExecution(result) {
    if (result && ["success", "failure", "unknown"].includes(result.kind)) return result.kind;
    let status = Number(result?.status);
    if (Number.isFinite(status) && status >= 500) return "unknown";
    if (Number.isFinite(status) && (status < 200 || status >= 300)) return "failure";
    let json = result?.json ?? result?.data;
    return json && (json.ok === !1 || json.ok === 0 || json.ok === "0") ? "failure" : json && (json.ok === !0 || json.ok === 1 || json.ok === "1") || result?.ok === !0 ? "success" : "unknown";
  }
  var classifyCheck = (r) => r && ["confirmed", "not-confirmed", "unknown"].includes(r.kind) ? r.kind : r?.ok === !0 ? "confirmed" : r?.ok === !1 ? "not-confirmed" : "unknown";
  function legacyOutcome(result) {
    let outcome = ownValue(result, "outcome") ?? ownValue(result, "kind");
    if (["success", "failure", "unknown"].includes(outcome)) return outcome;
    let status = ownValue(result, "status");
    if (typeof status == "number" && Number.isFinite(status)) {
      if (status >= 500) return "unknown";
      if (status < 200 || status >= 300) return "failure";
    }
    let ok = ownValue(result, "ok");
    return ok === !0 ? "success" : ok === !1 ? "failure" : "unknown";
  }
  var ActionBroker = class {
    constructor({ actions = /* @__PURE__ */ new Map(), providers, snapshot: snapshot2 = () => ({}), request = null, trace = () => {
    }, scopeTtlMs = 6e4, clock = () => Date.now(), targetAllowlist = null, maxRecords = 256 } = {}) {
      this.actions = providers || actions, this.snapshot = snapshot2, this.request = request, this.trace = typeof trace == "function" ? trace : () => {
      }, this.scopeTtlMs = Math.max(1, Number(scopeTtlMs) || 6e4), this.clock = typeof clock == "function" ? clock : () => Date.now();
      let limit = Number(maxRecords);
      this.maxRecords = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 256, this.targetAllowlist = targetAllowlist, this._counter = 0, this._pending = /* @__PURE__ */ new Map(), this._confirmed = /* @__PURE__ */ new WeakMap(), this._idempotency = /* @__PURE__ */ new Map();
    }
    register(actionId, provider) {
      let id2 = String(actionId || "");
      if (!id2 || !provider || typeof provider.execute != "function") throw actionError("action.invalid-provider", "动作提供方无效");
      if (!(this.actions instanceof Map)) throw actionError("action.registry-immutable", "当前动作目录不可注册");
      if (this.actions.has(id2)) throw actionError("action.duplicate", "动作已注册");
      return this.actions.set(id2, provider), () => {
        this.actions.get(id2) === provider && this.actions.delete(id2);
      };
    }
    _emit(event) {
      try {
        this.trace(sanitizeDiagnostic({ ...event, ...event.idempotencyKey ? { correlationId: event.idempotencyKey } : {} }));
      } catch {
      }
    }
    _retireRecord(record2) {
      record2 && (this._pending.delete(record2.nonce), this._idempotency.delete(record2.idempotencyKey), record2.owner = record2.provider = record2.targetScope = record2.args = null);
    }
    _pruneRecords(now = this.clock()) {
      for (let r of this._idempotency.values()) now >= r.expiresAt && this._retireRecord(r);
      for (; this._idempotency.size > this.maxRecords; ) this._retireRecord(this._idempotency.values().next().value);
    }
    _getRecord(item) {
      return !item || typeof item != "object" ? null : item.__actionBroker === this ? item : this._pending.get(item.nonce) || this._idempotency.get(item.idempotencyKey) || null;
    }
    _routeCheck(record2, phase) {
      if (String(routeFingerprint(snapshotValue(this.snapshot)) ?? "") !== String(record2.routeFingerprint ?? ""))
        throw actionError("action.route-mismatch", `动作在 ${phase} 阶段离开了原路由`);
    }
    _targetCheck(record2) {
      if (!targetAllowed(record2.provider, record2.targetScope, this.targetAllowlist)) throw actionError("action.target-denied", "动作目标不在本地允许范围");
    }
    prepare({ owner, actionId, summary = "", targetScope = null, routeFingerprint: requestedRoute, args = {}, schema } = {}) {
      this._pruneRecords();
      let id2 = String(actionId || ""), provider = getAction(this.actions, id2);
      if (!provider || typeof provider.execute != "function") throw actionError("action.unknown", "动作不存在");
      if (assertSerializable(args), !validateSchema(schema || provider.schema, args)) throw actionError("action.schema-invalid", "动作参数不符合 schema");
      let currentRoute = routeFingerprint(snapshotValue(this.snapshot));
      if (requestedRoute != null && String(requestedRoute) !== String(currentRoute ?? "")) throw actionError("action.route-mismatch", "动作目标已离开原路由");
      if (!targetAllowed(provider, targetScope, this.targetAllowlist)) throw actionError("action.target-denied", "动作目标不在本地允许范围");
      let createdAt = this.clock(), nonce = `scope-${++this._counter}-${randomPart()}`, idempotencyKey = `action-${id2}-${this._counter}-${randomPart()}`, record2 = {
        __actionBroker: this,
        owner,
        provider,
        actionId: id2,
        summary: String(summary || "").slice(0, 240),
        targetScope: clone(targetScope),
        routeFingerprint: currentRoute,
        args: clone(args),
        nonce,
        idempotencyKey,
        createdAt,
        expiresAt: createdAt + this.scopeTtlMs,
        nonceUsed: !1,
        confirmed: !1,
        executed: !1
      };
      return this._pending.set(nonce, record2), this._idempotency.set(idempotencyKey, record2), this._pruneRecords(createdAt), Object.freeze({
        actionId: id2,
        summary: record2.summary,
        targetScope: clone(record2.targetScope),
        routeFingerprint: record2.routeFingerprint,
        args: clone(record2.args),
        nonce,
        idempotencyKey,
        createdAt,
        expiresAt: record2.expiresAt
      });
    }
    async confirm(pending, { nonce, userConfirmed = !1 } = {}) {
      let record2 = this._pending.get(pending?.nonce);
      if (!record2 || record2 !== this._getRecord(pending)) throw actionError("action.pending-invalid", "动作 scope 无效");
      if (record2.nonceUsed) throw actionError("action.nonce-used", "动作确认 nonce 已使用");
      if (String(nonce || "") !== record2.nonce) throw actionError("action.nonce-invalid", "动作确认 nonce 无效");
      if (this.clock() > record2.expiresAt)
        throw record2.nonceUsed = !0, this._retireRecord(record2), actionError("action.scope-expired", "动作确认 scope 已过期");
      if (!userConfirmed) throw actionError("action.confirmation-required", "动作需要用户明确确认");
      let context = contextOf(record2.owner);
      if (!context) throw actionError("capability.denied", "动作没有能力上下文", { capability: "write" });
      context.require("write", `确认动作 ${record2.actionId}`), this._routeCheck(record2, "confirm"), this._targetCheck(record2), record2.nonceUsed = record2.confirmed = !0;
      let confirmedAt = this.clock();
      record2.expiresAt = confirmedAt + this.scopeTtlMs;
      let confirmed = Object.freeze({
        actionId: record2.actionId,
        summary: record2.summary,
        targetScope: clone(record2.targetScope),
        routeFingerprint: record2.routeFingerprint,
        args: clone(record2.args),
        nonce: record2.nonce,
        idempotencyKey: record2.idempotencyKey,
        confirmedAt
      });
      return this._confirmed.set(confirmed, record2), this._emit({ kind: "confirm", owner: context.owner, actionId: record2.actionId, idempotencyKey: record2.idempotencyKey }), confirmed;
    }
    async execute(confirmed) {
      let record2 = this._confirmed.get(confirmed) || this._getRecord(confirmed);
      if (!record2 || !record2.confirmed) throw actionError("action.confirmation-required", "动作尚未确认");
      if (record2.executed) throw actionError("action.duplicate", "动作幂等键已执行");
      if (this.clock() > record2.expiresAt)
        throw this._retireRecord(record2), actionError("action.scope-expired", "动作执行 scope 已过期");
      if (this._idempotency.get(record2.idempotencyKey) !== record2) throw actionError("action.pending-invalid", "动作 scope 已失效");
      let context = contextOf(record2.owner);
      if (!context) throw actionError("capability.denied", "动作没有能力上下文", { capability: "write" });
      context.require("write", `执行动作 ${record2.actionId}`), this._routeCheck(record2, "execute"), this._targetCheck(record2), record2.executed = !0;
      let meta = { actionId: record2.actionId, idempotencyKey: record2.idempotencyKey, targetScope: clone(record2.targetScope), routeFingerprint: record2.routeFingerprint, owner: context.owner, request: this.request, signal: context.signal }, result, thrown = null;
      try {
        result = await record2.provider.execute(clone(record2.args), meta);
      } catch (error) {
        thrown = error;
      }
      let kind = thrown ? /network|timeout|abort|unknown|fetch/i.test(String(thrown.code || "")) ? "unknown" : "failure" : classifyExecution(result), rawStatus = Number(result?.status), receipt = Object.freeze({
        actionId: record2.actionId,
        idempotencyKey: record2.idempotencyKey,
        owner: context.owner,
        targetScope: sanitizeDiagnostic(record2.targetScope),
        routeFingerprint: record2.routeFingerprint,
        status: Number.isFinite(rawStatus) ? rawStatus : 0,
        kind,
        at: this.clock()
      });
      return this._emit({ kind: "execute", owner: context.owner, actionId: record2.actionId, idempotencyKey: record2.idempotencyKey, outcome: kind }), this._pending.delete(record2.nonce), record2.args = null, record2.expiresAt = this.clock() + this.scopeTtlMs, { kind, receipt };
    }
    async check(receipt) {
      this._pruneRecords();
      let record2 = this._idempotency.get(receipt?.idempotencyKey);
      if (!record2 || record2.idempotencyKey !== receipt.idempotencyKey || !record2.executed) throw actionError("action.receipt-invalid", "动作回执无效");
      let context = contextOf(record2.owner);
      if (!context) throw actionError("capability.denied", "动作没有能力上下文", { capability: "read" });
      if (context.require("read", `只读检查动作 ${record2.actionId}`), typeof record2.provider.check != "function") throw actionError("action.check-unavailable", "动作没有只读结果检查器");
      let result;
      try {
        result = await record2.provider.check({ ...receipt }, {
          actionId: record2.actionId,
          targetScope: clone(record2.targetScope),
          routeFingerprint: record2.routeFingerprint,
          owner: context.owner,
          request: this.request,
          signal: context.signal,
          readOnly: !0
        });
      } catch {
        result = { kind: "unknown" };
      }
      let kind = classifyCheck(result);
      return this._emit({ kind: "check", owner: context.owner, actionId: record2.actionId, idempotencyKey: record2.idempotencyKey, outcome: kind }), kind !== "unknown" && this._retireRecord(record2), { kind };
    }
    async legacy(owner, actionId, execute) {
      let context = contextOf(owner);
      if (!context) throw actionError("capability.denied", "动作没有能力上下文", { capability: "write" });
      if (context.require("write", `兼容动作 ${String(actionId || "")}`), typeof execute != "function") throw actionError("action.invalid-provider", "兼容动作没有执行器");
      let metadata = { owner: context.owner, actionId: String(actionId || ""), correlationId: `legacy-${++this._counter}-${randomPart()}` };
      this._emit({ kind: "legacy-execute", ...metadata });
      try {
        let result = await execute(), status = ownValue(result, "status");
        return this._emit({ kind: "legacy-result", ...metadata, outcome: legacyOutcome(result), ...typeof status == "number" && Number.isFinite(status) ? { status } : {} }), result;
      } catch (error) {
        throw this._emit({
          kind: "legacy-error",
          ...metadata,
          outcome: "failure",
          code: sanitizeLogText(ownValue(error, "code"), 120),
          message: sanitizeLogText(ownValue(error, "message") ?? (typeof error == "string" ? error : "Legacy action failed"))
        }), error;
      }
    }
  };

  // src/ui.js
  var MAX_SHELL_WINDOWS = 12, CSS = `
@keyframes lsb-ui-mask-in{from{opacity:0}to{opacity:1}}
@keyframes lsb-ui-panel-in{from{opacity:0;transform:translate(-50%,calc(-50% + 8px)) scale(.975)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes lsb-ui-view-in{from{opacity:.72}to{opacity:1}}
@keyframes lsb-ui-view-in-alt{from{opacity:.72}to{opacity:1}}
.lsb-toast-host{position:fixed;right:16px;bottom:16px;z-index:99999;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.lsb-toast{pointer-events:auto;min-width:180px;max-width:320px;padding:9px 12px;border:1px solid var(--line,#ddd);border-radius:8px;background:var(--panel,#fff);color:var(--text,#222);font-size:13px;box-shadow:0 6px 18px var(--shadow-medium,rgba(0,0,0,.18));opacity:0;transform:translateY(8px) scale(.97);transition:opacity 180ms cubic-bezier(.4,0,1,1),transform 180ms cubic-bezier(.4,0,1,1)}
.lsb-toast.is-in{opacity:1;transform:none;transition:opacity 240ms cubic-bezier(.16,1,.3,1),transform 260ms cubic-bezier(.16,1,.3,1)}
.lsb-toast.is-err{border-color:var(--danger,#e07a7a)}
.lsb-toast.is-ok{border-color:var(--success,#7bc4b8)}
.lsb-toast-title{font-weight:600;margin-bottom:2px}
.lsb-launcher{position:fixed;right:16px;bottom:74px;z-index:99998;width:38px;height:38px;border-radius:50%;border:1px solid var(--line,#ddd);background:var(--panel,#fff);color:var(--brand,#5eaaa0);cursor:pointer;font-size:15px;font-weight:700;box-shadow:0 4px 12px var(--shadow-base,rgba(0,0,0,.15));transition:border-color 160ms cubic-bezier(.22,1,.36,1),box-shadow 200ms cubic-bezier(.16,1,.3,1),transform 160ms cubic-bezier(.16,1,.3,1)}
.lsb-launcher:hover{border-color:var(--brand,#5eaaa0);transform:translateY(-1px)}
.lsb-launcher:active{transform:scale(.94)}
.lsb-launcher:focus-visible,.lsb-btn:focus-visible,.lsb-tab:focus-visible,.lsb-op:focus-visible,.lsb-panel-close:focus-visible{outline:0;box-shadow:0 0 0 3px var(--focus-ring,rgba(94,170,160,.28))}
.lsb-mask{position:fixed;inset:0;z-index:99998;background:var(--backdrop,rgba(0,0,0,.45));overscroll-behavior:contain;animation:lsb-ui-mask-in 200ms cubic-bezier(.16,1,.3,1) both}
.lsb-panel{position:fixed;z-index:99999;left:50%;top:50%;transform:translate(-50%,-50%);width:min(720px,94vw);max-height:82vh;display:flex;flex-direction:column;border:1px solid var(--line,#ddd);border-radius:10px;background:var(--panel,#fff);color:var(--text,#222);font-size:13px;overflow:hidden;overscroll-behavior:contain;box-shadow:0 18px 48px var(--shadow-medium,rgba(0,0,0,.3));animation:lsb-ui-panel-in 240ms cubic-bezier(.16,1,.3,1) both}
.lsb-panel-settings{height:min(640px,82vh)}
.lsb-panel-head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line-soft,#eee)}
.lsb-panel-head strong{font-size:14px}
.lsb-panel-head .lsb-ver{color:var(--text-muted,#888);font-size:11px}
.lsb-panel-close{margin-left:auto;border:0;background:transparent;color:var(--text-muted,#888);font-size:18px;cursor:pointer;line-height:1;transition:color 150ms cubic-bezier(.22,1,.36,1),transform 130ms cubic-bezier(.22,1,.36,1)}
.lsb-panel-close:hover{color:var(--text,#222)}
.lsb-panel-close:active{transform:scale(.9)}
.lsb-panel-body{display:flex;min-height:0;flex:1}
.lsb-tabs{flex:0 0 168px;border-right:1px solid var(--line-soft,#eee);overflow:auto;overscroll-behavior:contain;padding:6px}
.lsb-tab{display:block;width:100%;text-align:left;padding:7px 9px;margin-bottom:2px;border:0;border-radius:6px;background:transparent;color:var(--text,#222);cursor:pointer;font-size:13px;transition:background-color 150ms cubic-bezier(.22,1,.36,1),color 150ms cubic-bezier(.22,1,.36,1),transform 130ms cubic-bezier(.22,1,.36,1)}
.lsb-tab:active{transform:scale(.98)}
.lsb-tab:hover{background:var(--bg,#f6f6f6)}
.lsb-tab.is-active{background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0);font-weight:600}
.lsb-view{flex:1;min-width:0;overflow:auto;overscroll-behavior:contain;padding:12px 14px}
.lsb-view[data-lsb-view-enter]{animation:lsb-ui-view-in 160ms cubic-bezier(.16,1,.3,1) both}
.lsb-view[data-lsb-view-enter="b"]{animation-name:lsb-ui-view-in-alt}
.lsb-row{display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--line-soft,#f0f0f0)}
.lsb-row:last-child{border-bottom:0}
.lsb-row-main{min-width:0;flex:1}
.lsb-row-name{font-weight:600}
.lsb-row-desc{color:var(--text-muted,#888);font-size:12px;margin-top:2px;word-break:break-word}
.lsb-badge{display:inline-block;padding:0 5px;border-radius:4px;background:var(--bg,#eee);color:var(--text-muted,#888);font-size:11px;margin-left:6px}
.lsb-badge.is-on{background:var(--success-soft,#e6f6f3);color:var(--success,#3aa08f)}
.lsb-badge.is-err{background:var(--danger-soft,#fdecec);color:var(--danger,#d55)}
.lsb-btn{padding:4px 10px;border:1px solid var(--line,#ddd);border-radius:6px;background:var(--bg,#fafafa);color:var(--text,#222);cursor:pointer;font-size:12px;transition:background-color 150ms cubic-bezier(.22,1,.36,1),border-color 150ms cubic-bezier(.22,1,.36,1),color 150ms cubic-bezier(.22,1,.36,1),transform 130ms cubic-bezier(.22,1,.36,1)}
.lsb-btn:active{transform:scale(.97)}
.lsb-btn:hover{border-color:var(--brand,#5eaaa0);color:var(--brand,#5eaaa0)}
.lsb-btn.is-primary{background:var(--brand,#5eaaa0);border-color:var(--brand,#5eaaa0);color:#fff}
.lsb-field{display:block;margin-bottom:10px}
.lsb-field>span{display:block;margin-bottom:4px;color:var(--text-muted,#888);font-size:12px}
.lsb-field input[type=text],.lsb-field input[type=number],.lsb-field select,.lsb-field textarea{width:100%;box-sizing:border-box;padding:5px 7px;border:1px solid var(--line,#ddd);border-radius:6px;background:var(--bg,#fff);color:var(--text,#222);font-size:13px;transition:border-color 150ms cubic-bezier(.22,1,.36,1)}
.lsb-actions{display:flex;gap:8px;justify-content:flex-end;padding:10px 12px;border-top:1px solid var(--line-soft,#eee)}
.lsb-ops{display:inline-flex;gap:6px;align-items:center;margin-left:6px}
.lsb-op{border:0;background:transparent;color:var(--text-muted,#888);cursor:pointer;font-size:12px;padding:1px 4px;border-radius:4px;transition:background-color 150ms cubic-bezier(.22,1,.36,1),color 150ms cubic-bezier(.22,1,.36,1),transform 130ms cubic-bezier(.22,1,.36,1)}
.lsb-op:active{transform:scale(.95)}
.lsb-op:hover{color:var(--brand,#5eaaa0);background:var(--brand-soft,#eef6f5)}
.lsb-empty{color:var(--text-muted,#888);padding:14px 0}
@media(max-width:600px){.lsb-panel-settings .lsb-panel-body{flex-direction:column}.lsb-panel-settings .lsb-tabs:not([hidden]){flex:0 0 auto;display:flex;gap:4px;border-right:0;border-bottom:1px solid var(--line-soft,#eee);overflow-x:auto;padding:5px}.lsb-panel-settings .lsb-tab{flex:0 0 auto;width:auto;margin:0;white-space:nowrap}.lsb-panel-settings .lsb-view{padding:10px;min-height:0}.lsb-panel-head strong{min-width:0;overflow-wrap:anywhere}}
@media(prefers-reduced-motion:reduce){.lsb-mask,.lsb-panel,.lsb-view[data-lsb-view-enter],.lsb-toast,.lsb-launcher,.lsb-panel-close,.lsb-tab,.lsb-btn,.lsb-op,.lsb-field input,.lsb-field select,.lsb-field textarea{animation:none!important;transition:none!important}}
`;
  function trapOverscroll(root) {
    root.addEventListener("wheel", (e) => {
      let scroller = e.target?.closest?.(".lsb-view, .lsb-tabs");
      if (scroller && root.contains(scroller)) {
        let top = scroller.scrollTop, max = scroller.scrollHeight - scroller.clientHeight;
        if (e.deltaY < 0 && top > 0 || e.deltaY > 0 && top < max - 0.5) return;
      }
      e.preventDefault();
    }, { passive: !1 });
  }
  var UI = class {
    constructor({ title: title2 = "LINUX.SB · 氢", version = "", onError } = {}) {
      this.title = title2, this.version = version, this._onError = typeof onError == "function" ? onError : null, this._tabs = [], this._tabsById = /* @__PURE__ */ new Map(), this._tabsVersion = 0, this._shellAsideViews = [], this._shellAsideController = null, this._shellWindows = [], this._shellWindowController = null, this._shellScrollRootController = null, this._panel = this._active = this._renderDisposer = this._renderOwner = this._toastHost = this._launcher = null, this._renderTransition = 0, this._closingPanel = this._styleDone = !1, this._postOpsCache = /* @__PURE__ */ new WeakMap(), this._postHostCache = /* @__PURE__ */ new WeakMap();
    }
    injectStyle(css, id2) {
      let key = id2 || uid("lsb-style");
      if (document.getElementById(key)) return;
      let el = document.createElement("style");
      el.id = key, el.textContent = css, document.head.appendChild(el);
    }
    ensureBase() {
      this._styleDone || (this.injectStyle(CSS, "lsb-base-style"), this._styleDone = !0);
    }
    toast(message, { type = "info", title: title2 = "", timeout = 2600 } = {}) {
      this.ensureBase(), this._toastHost || (this._toastHost = document.createElement("div"), this._toastHost.className = "lsb-toast-host", document.body.appendChild(this._toastHost));
      let el = document.createElement("div");
      if (el.className = `lsb-toast${type === "error" ? " is-err" : type === "success" ? " is-ok" : ""}`, title2) {
        let titleEl = document.createElement("div");
        titleEl.className = "lsb-toast-title", titleEl.textContent = title2, el.appendChild(titleEl);
      }
      let bodyEl = document.createElement("div");
      bodyEl.textContent = message, el.appendChild(bodyEl), this._toastHost.appendChild(el), requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-in")));
      let close = () => {
        el.classList.remove("is-in"), setTimeout(() => el.remove(), 240);
      };
      return timeout && setTimeout(close, timeout), el.addEventListener("click", close), close;
    }
    confirm(message, { title: title2 = "确认" } = {}) {
      return new Promise((resolve) => {
        this.ensureBase();
        let mask = document.createElement("div");
        mask.className = "lsb-mask";
        let box = document.createElement("div");
        box.className = "lsb-panel", box.style.width = "min(400px,92vw)", box.innerHTML = `<div class="lsb-panel-head"><strong>${esc(title2)}</strong></div><div class="lsb-view">${esc(message)}</div><div class="lsb-actions"><button class="lsb-btn" data-no>取消</button><button class="lsb-btn is-primary" data-yes>确定</button></div>`;
        let done = (v) => {
          mask.remove(), box.remove(), resolve(v);
        };
        box.querySelector("[data-yes]").onclick = () => done(!0), box.querySelector("[data-no]").onclick = mask.onclick = () => done(!1), document.body.append(mask, box);
      });
    }
    _insertSorted(list, item, labelKey) {
      let lo = 0, hi = list.length;
      for (; lo < hi; ) {
        let mid = lo + hi >>> 1, cur = list[mid];
        (cur.order - item.order || cur[labelKey].localeCompare(item[labelKey], "zh-CN")) <= 0 ? lo = mid + 1 : hi = mid;
      }
      list.splice(lo, 0, item);
    }
    registerTab({ id: id2, name, order: order2 = 100, render, owner = "core" }) {
      let tid = id2 || uid("tab"), tab = this._tabsById.get(tid);
      if (tab) {
        let orderChanged = tab.order !== order2 || tab.name !== name;
        if (Object.assign(tab, { name, order: order2, render, owner }), orderChanged) {
          let idx = this._tabs.indexOf(tab);
          idx !== -1 && this._tabs.splice(idx, 1), this._insertSorted(this._tabs, tab, "name"), this._tabsVersion++;
        }
      } else
        tab = { id: tid, name, order: order2, render, owner }, this._insertSorted(this._tabs, tab, "name"), this._tabsById.set(tid, tab), this._tabsVersion++;
      return this._panel && (this._activeTab === tab ? this.showTab(tab) : this._renderTabs()), () => {
        let idx = this._tabs.indexOf(tab);
        if (idx === -1) return;
        let active = this._activeTab === tab;
        this._tabs.splice(idx, 1), this._tabsById.get(tid) === tab && this._tabsById.delete(tid), this._tabsVersion++, this._panel && (active ? this.showTab(this._tabs[0]?.id) : this._renderTabs());
      };
    }
    panelCatalog() {
      return this._tabs.map((tab) => ({ id: String(tab.id), label: String(tab.name || tab.id) }));
    }
    registerShellAsideView({ id: id2, label, order: order2 = 100, visible, render, windowId = "site" }) {
      if (!id2 || typeof render != "function") throw new Error("侧栏视图需要 id/render");
      let record2 = {
        id: String(id2),
        label: String(label || id2),
        order: Number.isFinite(Number(order2)) ? Number(order2) : 100,
        visible: typeof visible == "function" ? visible : () => !0,
        render,
        windowId: String(windowId || "site")
      }, oldIdx = this._shellAsideViews.findIndex((item) => item.id === record2.id);
      return oldIdx !== -1 && this._shellAsideViews.splice(oldIdx, 1), this._insertSorted(this._shellAsideViews, record2, "label"), () => {
        this._shellAsideViews = this._shellAsideViews.filter((item) => item !== record2);
      };
    }
    shellAsideViews(context = {}) {
      return this._shellAsideViews.filter((item) => {
        try {
          return item.visible(context) !== !1;
        } catch {
          return !1;
        }
      });
    }
    registerShellAsideController(fn) {
      if (typeof fn != "function") throw new Error("侧栏控制器需要函数");
      return this._shellAsideController = fn, () => {
        this._shellAsideController === fn && (this._shellAsideController = null);
      };
    }
    shellAsideSelect(id2) {
      let wanted = String(id2 || ""), next = wanted === "site" || this._shellAsideViews.some((v) => v.id === wanted) ? wanted : "site";
      if (typeof this._shellAsideController != "function") return next;
      try {
        let selected2 = this._shellAsideController(next);
        return selected2 === "site" || this._shellAsideViews.some((v) => v.id === selected2) ? String(selected2) : next;
      } catch {
        return next;
      }
    }
    registerShellWindow({ id: id2, label, order: order2 = 100, visible, render, host, defaultRect, windowId } = {}) {
      let wid = String(id2 || "");
      if (!/^[a-z][a-z0-9-]{0,63}$/.test(wid)) throw new Error("氢壳窗口需要有效 id");
      if (typeof render != "function" && !host) throw new Error("氢壳窗口需要 render 或 host");
      let record2 = {
        id: wid,
        label: String(label || wid),
        order: Number.isFinite(Number(order2)) ? Number(order2) : 100,
        visible: typeof visible == "function" ? visible : () => !0,
        render: typeof render == "function" ? render : null,
        host: host || null,
        defaultRect: defaultRect && typeof defaultRect == "object" ? { ...defaultRect } : null,
        windowId: String(windowId || wid)
      }, oldIdx = this._shellWindows.findIndex((item) => item.id === wid);
      if (oldIdx !== -1 && this._shellWindows.splice(oldIdx, 1), oldIdx === -1 && this._shellWindows.length >= MAX_SHELL_WINDOWS) throw new Error("氢壳窗口数量超过上限");
      return this._insertSorted(this._shellWindows, record2, "label"), () => {
        this._shellWindows = this._shellWindows.filter((item) => item !== record2);
      };
    }
    shellWindows(context = {}) {
      return this._shellWindows.filter((item) => {
        try {
          return item.visible(context) !== !1;
        } catch {
          return !1;
        }
      }).map((item) => ({ ...item, defaultRect: item.defaultRect ? { ...item.defaultRect } : null }));
    }
    registerShellWindowController(fn) {
      if (typeof fn != "function") throw new Error("氢壳窗口控制器需要函数");
      return this._shellWindowController = fn, () => {
        this._shellWindowController === fn && (this._shellWindowController = null);
      };
    }
    _shellWindowCall(action, value) {
      if (typeof this._shellWindowController != "function") return null;
      try {
        return this._shellWindowController(action, value);
      } catch {
        return null;
      }
    }
    shellWindowFocus(id2) {
      let r = this._shellWindowCall("focus", String(id2 || ""));
      return r == null ? "" : String(r);
    }
    shellWindowArrange() {
      return this._shellWindowCall("arrange");
    }
    shellWindowReset(id2) {
      return this._shellWindowCall("reset", id2 == null ? "" : String(id2));
    }
    shellWindowLayout() {
      return this._shellWindowCall("layout");
    }
    registerShellScrollRoot(fn) {
      if (typeof fn != "function") throw new Error("氢壳滚动根控制器需要函数");
      return this._shellScrollRootController = fn, () => {
        this._shellScrollRootController === fn && (this._shellScrollRootController = null);
      };
    }
    registerShellScrollRootController(fn) {
      return this.registerShellScrollRoot(fn);
    }
    shellScrollRoot() {
      if (typeof this._shellScrollRootController != "function") return null;
      try {
        return this._shellScrollRootController() || null;
      } catch {
        return null;
      }
    }
    mountLauncher() {
      if (this.ensureBase(), this._launcher) return;
      let btn = document.createElement("button");
      btn.className = "lsb-launcher", btn.type = "button", btn.title = this.title, btn.textContent = "H", btn.onclick = () => this.openPanel(), document.body.appendChild(btn), this._launcher = btn;
    }
    menuCommand(title2, fn) {
      let reg = typeof GM_registerMenuCommand == "function" && GM_registerMenuCommand || typeof globalThis.GM_registerMenuCommand == "function" && globalThis.GM_registerMenuCommand;
      if (typeof reg != "function") return () => {
      };
      let id2 = reg(String(title2), fn);
      return () => {
        let unreg = typeof GM_unregisterMenuCommand == "function" && GM_unregisterMenuCommand || typeof globalThis.GM_unregisterMenuCommand == "function" && globalThis.GM_unregisterMenuCommand;
        if (typeof unreg == "function" && id2 != null) try {
          unreg(id2);
        } catch {
        }
      };
    }
    _mountPanel(title2 = this.title) {
      this.ensureBase();
      let mask = document.createElement("div");
      mask.className = "lsb-mask";
      let panel = document.createElement("div");
      panel.className = "lsb-panel lsb-panel-settings", panel.innerHTML = `<div class="lsb-panel-head"><strong>${esc(title2)}</strong><span class="lsb-ver">v${esc(this.version)}</span><button class="lsb-panel-close" title="关闭">×</button></div><div class="lsb-panel-body"><div class="lsb-tabs"></div><div class="lsb-view"></div></div>`;
      let close = () => this.closePanel();
      panel.querySelector(".lsb-panel-close").onclick = mask.onclick = close;
      let onKey = (e) => {
        e.key === "Escape" && close();
      };
      document.addEventListener("keydown", onKey), this._panel = {
        mask,
        panel,
        tabsHost: panel.querySelector(".lsb-tabs"),
        view: panel.querySelector(".lsb-view"),
        onKey,
        tabButtons: /* @__PURE__ */ new Map(),
        tabsVersion: -1,
        activeBtn: null
      }, document.body.append(mask, panel), trapOverscroll(mask), trapOverscroll(panel);
    }
    openPanel(tabId) {
      if (!this._closingPanel) {
        if (this._panel) {
          tabId && this.showTab(tabId);
          return;
        }
        this._mountPanel(), this.showTab(tabId || this._tabs[0]?.id);
      }
    }
    openSettingsPanel({ id: id2, name, render, owner = "core" }) {
      if (this._closingPanel) return;
      if (!id2 || typeof render != "function") throw new Error("插件设置面板需要 id/render");
      let transition = ++this._renderTransition;
      if (this._closePanel(transition), transition !== this._renderTransition) return;
      this._mountPanel(`${name || id2} · 设置`);
      let panel = this._panel;
      panel.tabsHost.hidden = !0, this._active = `__settings__:${id2}`, this._activeTab = null;
      let heading = document.createElement("h2");
      heading.textContent = `${name || id2} 设置`, heading.style.margin = "0 0 12px", panel.view.appendChild(heading);
      try {
        this._keepRenderCleanup(render(panel.view), owner, transition, panel);
      } catch (e) {
        transition === this._renderTransition && panel === this._panel && (panel.view.innerHTML = '<div class="lsb-empty">面板渲染失败。</div>'), this._reportRenderError(e, owner, "ui-settings-render");
      }
    }
    closePanel() {
      if (!this._closingPanel) {
        this._closingPanel = !0;
        try {
          this._closePanel(++this._renderTransition);
        } finally {
          this._closingPanel = !1;
        }
      }
    }
    _closePanel(transition) {
      let panel = this._panel;
      this._disposeRender(), !(!panel || transition !== this._renderTransition || panel !== this._panel) && (document.removeEventListener("keydown", panel.onKey), panel.mask.remove(), panel.panel.remove(), this._panel = this._activeTab = null);
    }
    _disposeRender() {
      let cleanup = this._renderDisposer, owner = this._renderOwner;
      this._renderDisposer = this._renderOwner = null, this._runRenderCleanup(cleanup, owner);
    }
    _runRenderCleanup(cleanup, owner) {
      try {
        cleanup?.();
      } catch (error) {
        this._reportRenderError(error, owner, "ui-render-dispose");
      }
    }
    _keepRenderCleanup(cleanup, owner, transition, panel) {
      typeof cleanup == "function" && (transition !== this._renderTransition || panel !== this._panel ? this._runRenderCleanup(cleanup, owner) : (this._renderDisposer = cleanup, this._renderOwner = owner));
    }
    _reportRenderError(error, owner, phase) {
      try {
        this._onError?.(error, { owner: owner || "core", phase });
      } catch {
      }
    }
    _renderTabs() {
      let p = this._panel, host = p?.tabsHost;
      if (!host) return;
      if (p.tabsVersion !== this._tabsVersion) {
        p.tabsVersion = this._tabsVersion, p.tabButtons.clear(), p.activeBtn = null;
        let frag = document.createDocumentFragment();
        for (let t of this._tabs) {
          let b = document.createElement("button"), active = t === this._activeTab;
          b.className = active ? "lsb-tab is-active" : "lsb-tab", b.type = "button", b.textContent = t.name, b.onclick = () => this.showTab(t), active && (p.activeBtn = b), p.tabButtons.set(t, b), frag.appendChild(b);
        }
        host.replaceChildren(frag);
        return;
      }
      let nextBtn = p.tabButtons.get(this._activeTab) || null;
      p.activeBtn !== nextBtn && (p.activeBtn?.classList.remove("is-active"), nextBtn?.classList.add("is-active"), p.activeBtn = nextBtn);
    }
    showTab(idOrTab) {
      if (this._closingPanel) return;
      let byObj = typeof idOrTab == "object" && idOrTab && this._tabsById.get(idOrTab.id) === idOrTab, id2 = byObj ? idOrTab.id : idOrTab;
      if (!this._panel) return this.openPanel(id2);
      let transition = ++this._renderTransition, panel = this._panel, tab = byObj ? idOrTab : this._tabsById.get(id2) || this._tabs[0];
      if (this._disposeRender(), transition !== this._renderTransition || panel !== this._panel) return;
      if (panel.view.replaceChildren(), panel.view.dataset.lsbViewEnter = panel.view.dataset.lsbViewEnter === "a" ? "b" : "a", this._active = tab?.id || null, this._activeTab = tab || null, this._renderTabs(), !tab) {
        panel.view.innerHTML = '<div class="lsb-empty">还没有插件注册设置页。</div>';
        return;
      }
      let { render, owner } = tab;
      try {
        this._keepRenderCleanup(render(panel.view), owner, transition, panel);
      } catch (e) {
        transition === this._renderTransition && panel === this._panel && (panel.view.innerHTML = '<div class="lsb-empty">面板渲染失败。</div>'), this._reportRenderError(e, owner, "ui-tab-render");
      }
    }
    buildForm(container, schema, values, onSave) {
      let form = document.createElement("div"), inputs = {};
      for (let key in schema || {}) {
        if (!Object.prototype.hasOwnProperty.call(schema, key)) continue;
        let rawSpec = schema[key], spec = typeof rawSpec == "object" && rawSpec ? rawSpec : { default: rawSpec }, cur = values?.[key] ?? spec.default, label = document.createElement("label");
        label.className = "lsb-field";
        let labelText = spec.label || key, input;
        if (spec.type === "switch" || typeof cur == "boolean") {
          input = document.createElement("input"), input.type = "checkbox", input.checked = !!cur, label.style.cssText = "display:flex;align-items:center;gap:8px";
          let t = document.createElement("span");
          t.textContent = labelText, t.style.margin = "0", label.append(input, t);
        } else {
          let span = document.createElement("span");
          if (span.textContent = labelText, label.appendChild(span), spec.type === "select") {
            input = document.createElement("select");
            let curStr = String(cur);
            for (let opt of spec.options || []) {
              let o = document.createElement("option"), isObj = typeof opt == "object" && opt !== null, val = isObj ? opt.value : opt;
              o.value = val, o.textContent = isObj ? opt.label : opt, String(val) === curStr && (o.selected = !0), input.appendChild(o);
            }
          } else spec.type === "textarea" ? (input = document.createElement("textarea"), input.rows = spec.rows || 4, input.value = cur ?? "") : (input = document.createElement("input"), input.type = spec.type === "number" ? "number" : spec.type === "password" ? "password" : "text", input.value = cur ?? "");
          label.appendChild(input);
        }
        if (spec.desc) {
          let d = document.createElement("div");
          d.className = "lsb-row-desc", d.textContent = spec.desc, label.appendChild(d);
        }
        inputs[key] = { input, spec }, form.appendChild(label);
      }
      let bar = document.createElement("div");
      bar.style.cssText = "display:flex;gap:8px;justify-content:flex-end";
      let save = document.createElement("button");
      return save.className = "lsb-btn is-primary", save.textContent = "保存", save.onclick = () => {
        let out = {};
        for (let k in inputs) {
          if (!Object.prototype.hasOwnProperty.call(inputs, k)) continue;
          let { input, spec } = inputs[k];
          out[k] = input.type === "checkbox" ? input.checked : spec.type === "number" ? Number(input.value) : input.value;
        }
        onSave(out), this.toast("已保存", { type: "success" });
      }, bar.appendChild(save), container.append(form, bar), inputs;
    }
    addPostAction(postEl, { label, title: title2, onClick, icon = "" }) {
      let ops = this._postOpsCache.get(postEl);
      if (!ops || ops.parentNode === null || !postEl.contains(ops)) {
        if (ops = postEl.getElementsByClassName ? postEl.getElementsByClassName("post-ops")[0] : postEl.querySelector(".post-ops"), !ops) return null;
        this._postOpsCache.set(postEl, ops);
      }
      let host = this._postHostCache.get(ops);
      if (!host || host.parentNode !== ops) {
        let last = ops.lastElementChild;
        host = last && last.classList.contains("lsb-ops") ? last : ops.getElementsByClassName ? ops.getElementsByClassName("lsb-ops")[0] : ops.querySelector(".lsb-ops"), host || (host = document.createElement("span"), host.className = "lsb-ops", ops.appendChild(host)), this._postHostCache.set(ops, host);
      }
      let btn = document.createElement("button");
      return btn.type = "button", btn.className = "lsb-op", btn.title = title2 || label, icon ? btn.innerHTML = `${icon}${esc(label)}` : btn.textContent = label, btn.onclick = (e) => {
        e.preventDefault(), onClick(e);
      }, host.appendChild(btn), btn;
    }
    addTopLink({ label, href = "#", onClick, title: title2 }) {
      let topMenus = document.getElementsByClassName("themes-top-menu"), nav = (topMenus.length ? topMenus[0].getElementsByClassName("forum-nav")[0] : null) || document.getElementsByClassName("forum-nav")[0] || null;
      if (!nav) return null;
      let a = document.createElement("a");
      return a.className = "forum-link forum-enhancements-custom-top-link lsb-top-link", a.href = href, a.textContent = label, title2 && (a.title = title2), onClick && (a.onclick = (e) => {
        e.preventDefault(), onClick(e);
      }), nav.appendChild(a), a;
    }
  };

  // src/dom.js
  var SINGLE_CLASS_RE = /^\.([a-zA-Z_-][a-zA-Z0-9_-]*)$/, LIST_ITEM_SELECTOR = "ul.post-list > li.post-item:not(.post-entry):not(.topic-collections-collection-row)", NOTIFY_LINK_SELECTOR = 'a[href*="tab=notifications"], a.nav-mine';
  function targetTagOf(selector) {
    let tag = null;
    for (let raw of String(selector).split(",")) {
      let part = raw.trim();
      if (!part) return null;
      let depth = 0, lastSep = -1;
      for (let j = 0; j < part.length; j++) {
        let ch = part.charCodeAt(j);
        ch === 40 || ch === 91 ? depth++ : ch === 41 || ch === 93 ? depth-- : depth === 0 && (ch === 32 || ch === 9 || ch === 62 || ch === 43 || ch === 126) && (lastSep = j);
      }
      let m = part.slice(lastSep + 1).match(/^([a-zA-Z][a-zA-Z0-9-]*)(?=$|[.#[:])/);
      if (!m) return null;
      let upper = m[1].toUpperCase();
      if (tag === null) tag = upper;
      else if (tag !== upper) return null;
    }
    return tag;
  }
  function hasClassToken3(cn, tok) {
    if (typeof cn != "string") return !1;
    let len = tok.length;
    if (cn.length < len) return !1;
    let pos = cn.indexOf(tok);
    for (; pos !== -1; ) {
      if ((pos === 0 || cn.charCodeAt(pos - 1) <= 32) && (pos + len === cn.length || cn.charCodeAt(pos + len) <= 32)) return !0;
      pos = cn.indexOf(tok, pos + 1);
    }
    return !1;
  }
  var FAST_SKIP_TAGS = /* @__PURE__ */ new Set(["HEAD", "SCRIPT", "STYLE", "SVG", "svg", "NOSCRIPT", "TEMPLATE"]);
  function findPostListsFast(root) {
    let out = [], start = root?.nodeType === 9 ? root.body || root.documentElement : root;
    if (!start || start.nodeType !== 1) return out;
    let walk = (el) => {
      let tag = el.tagName;
      if (!FAST_SKIP_TAGS.has(tag) && !(tag === "DIV" && el.id === "lsb-shell")) {
        if (tag === "UL" && hasClassToken3(el.className, "post-list")) {
          out.push(el);
          return;
        }
        if (!(tag === "LI" && hasClassToken3(el.className, "post-item")))
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c);
      }
    };
    return walk(start), out;
  }
  function findPostEntriesFast(root) {
    let out = [], start = root?.nodeType === 9 ? root.body || root.documentElement : root;
    if (!start || start.nodeType !== 1) return out;
    let walk = (el) => {
      let tag = el.tagName;
      if (!FAST_SKIP_TAGS.has(tag) && !(tag === "DIV" && el.id === "lsb-shell")) {
        if (tag === "LI") {
          let cn = el.className;
          if (hasClassToken3(cn, "post-entry")) {
            out.push(el);
            return;
          }
          if (hasClassToken3(cn, "post-item")) return;
        }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c);
      }
    };
    return walk(start), out;
  }
  function dispatchRules(rules, el) {
    let list = Array.isArray(rules) ? rules : rules._arr || (rules._arr = [...rules]);
    for (let i = 0; i < list.length; i++) {
      let rule = list[i];
      if (!rule.seen.has(el)) {
        rule.seen.add(el);
        try {
          rule.fn(el);
        } catch (e) {
          console.error(`[LSB dom] ${rule.owner} onEach(${rule.selector})`, e);
        }
      }
    }
  }
  var DomWatcher = class {
    constructor(bus) {
      this.bus = bus, this._observer = null, this._groups = /* @__PURE__ */ new Map(), this._classGroups = /* @__PURE__ */ new Map(), this._owners = /* @__PURE__ */ new Map(), this._scanCount = 0, this._postEntryGroup = null, this._listItemGroup = null, this._notifyLinkGroup = null, this._notify = throttle(() => this.bus.emit("dom:changed", null, { source: "core" }), 120);
    }
    get scanCount() {
      return this._scanCount;
    }
    start(root = document.body) {
      this._observer || !root || (this._observer = new MutationObserver((records) => this._onMutations(records)), this._observer.observe(root, { childList: !0, subtree: !0 }), this._groups.size && this._scan(root));
    }
    stop() {
      this._observer?.disconnect(), this._observer = null;
    }
    _onMutations(records) {
      if (!records.length) return;
      let hasGroups = this._groups.size > 0, wantPosts = this._postEntryGroup !== null || !this.bus.hasListeners || this.bus.hasListeners("dom:posts-added"), wantList = this._listItemGroup !== null || !this.bus.hasListeners || this.bus.hasListeners("dom:list-added");
      if (!hasGroups && !wantPosts && !wantList) {
        (!this.bus.hasListeners || this.bus.hasListeners("dom:changed")) && this._notify();
        return;
      }
      let roots = null;
      if (records.length === 1 && records[0].addedNodes.length === 1) {
        let n = records[0].addedNodes[0];
        n.nodeType === 1 && (roots = [n]);
      } else {
        let added = null, first = null;
        for (let i = 0; i < records.length; i++) {
          let nodes = records[i].addedNodes;
          for (let j = 0; j < nodes.length; j++) {
            let n = nodes[j];
            n.nodeType === 1 && (first === null ? first = n : added === null ? added = /* @__PURE__ */ new Set([first, n]) : added.add(n));
          }
        }
        if (added !== null) {
          roots = [];
          for (let node of added) {
            let nested = !1;
            for (let p = node.parentNode; p; p = p.parentNode)
              if (added.has(p)) {
                nested = !0;
                break;
              }
            nested || roots.push(node);
          }
        } else first !== null && (roots = [first]);
      }
      if (roots !== null) {
        let useClassMap = this._groups.size > 1 && this._classGroups.size > 1, classMap = useClassMap ? this._classGroups : null, wantNotify = this._notifyLinkGroup !== null, needWalk = wantPosts || wantList || wantNotify || useClassMap, posts = null, items = null, postEntriesAll = this._postEntryGroup !== null ? [] : null, listItemsDirect = this._listItemGroup !== null ? [] : null, notifyLinks = wantNotify ? [] : null;
        if (needWalk) {
          let dispatchClassString = (cn, el) => {
            if (cn.indexOf(" ") === -1 && cn.indexOf("	") === -1 && cn.indexOf(`
`) === -1) {
              let g = classMap.get(cn);
              g && dispatchRules(g.rules, el);
              return;
            }
            let len = cn.length, start = -1;
            for (let k = 0; k <= len; k++)
              if ((k < len ? cn.charCodeAt(k) : 32) <= 32) {
                if (start !== -1) {
                  let g = classMap.get(cn.slice(start, k));
                  g && dispatchRules(g.rules, el), start = -1;
                }
              } else start === -1 && (start = k);
          }, walkAdded = (el) => {
            let tag = el.tagName;
            if (classMap !== null) {
              let cn = el.className;
              if (wantNotify && tag === "A" && (typeof cn == "string" && cn.length > 0 && hasClassToken3(cn, "nav-mine") || (el.getAttribute("href") || "").includes("tab=notifications")) && notifyLinks.push(el), typeof cn == "string" && cn.length > 0) {
                if ((wantPosts || wantList) && tag === "LI") {
                  if (wantPosts && hasClassToken3(cn, "post-entry"))
                    postEntriesAll !== null && postEntriesAll.push(el), hasClassToken3(cn, "reply-pin-duplicate") || (posts || (posts = [])).push(el);
                  else if (wantList && hasClassToken3(cn, "post-item") && !hasClassToken3(cn, "topic-collections-collection-row") && ((items || (items = [])).push(el), listItemsDirect !== null)) {
                    let pe = el.parentElement;
                    pe && pe.tagName === "UL" && hasClassToken3(pe.className, "post-list") && listItemsDirect.push(el);
                  }
                }
                dispatchClassString(cn, el);
              } else if (typeof cn != "string") {
                let cl = el.classList;
                if (cl && cl.length) for (let k = 0; k < cl.length; k++) {
                  let g = classMap.get(cl[k]);
                  g && dispatchRules(g.rules, el);
                }
              }
            } else if (tag === "LI") {
              if (wantPosts || wantList) {
                let cn = el.className;
                if (typeof cn == "string" && cn.length > 0) {
                  if (wantPosts && hasClassToken3(cn, "post-entry"))
                    postEntriesAll !== null && postEntriesAll.push(el), hasClassToken3(cn, "reply-pin-duplicate") || (posts || (posts = [])).push(el);
                  else if (wantList && hasClassToken3(cn, "post-item") && !hasClassToken3(cn, "topic-collections-collection-row") && ((items || (items = [])).push(el), listItemsDirect !== null)) {
                    let pe = el.parentElement;
                    pe && pe.tagName === "UL" && hasClassToken3(pe.className, "post-list") && listItemsDirect.push(el);
                  }
                }
              }
            } else if (wantNotify && tag === "A") {
              let cn = el.className;
              (typeof cn == "string" && cn.length > 0 && hasClassToken3(cn, "nav-mine") || (el.getAttribute("href") || "").includes("tab=notifications")) && notifyLinks.push(el);
            }
            for (let c = el.firstElementChild; c; c = c.nextElementSibling) walkAdded(c);
          };
          for (let i = 0; i < roots.length; i++) walkAdded(roots[i]);
        }
        hasGroups && this._scanBatch(roots, postEntriesAll, listItemsDirect, useClassMap, notifyLinks), posts !== null && posts.length && this.bus.emit("dom:posts-added", posts, { raw: !0, source: "core" }), items !== null && items.length && this.bus.emit("dom:list-added", items, { raw: !0, source: "core" });
      }
      (!this.bus.hasListeners || this.bus.hasListeners("dom:changed")) && this._notify();
    }
    _scanBatch(nodes, postEntriesAll = null, listItemsDirect = null, classMapDone = !1, notifyLinks = null) {
      if (postEntriesAll !== null && postEntriesAll.length && this._postEntryGroup)
        for (let i = 0; i < postEntriesAll.length; i++) dispatchRules(this._postEntryGroup.rules, postEntriesAll[i]);
      if (listItemsDirect !== null && listItemsDirect.length && this._listItemGroup)
        for (let i = 0; i < listItemsDirect.length; i++) dispatchRules(this._listItemGroup.rules, listItemsDirect[i]);
      if (notifyLinks !== null && notifyLinks.length && this._notifyLinkGroup)
        for (let i = 0; i < notifyLinks.length; i++) dispatchRules(this._notifyLinkGroup.rules, notifyLinks[i]);
      let useClassMap = classMapDone || this._groups.size > 1 && this._classGroups.size > 1, fastHandled = (g) => g.fastKind ? g.fastKind === "post-entry" ? postEntriesAll !== null : g.fastKind === "list-item" ? listItemsDirect !== null : g.fastKind === "notify-link" ? notifyLinks !== null : !1 : !1, hasGeneral = !1;
      for (let g of this._groups.values())
        if (!(fastHandled(g) || useClassMap && g.singleClass)) {
          hasGeneral = !0;
          break;
        }
      if (!hasGeneral && (classMapDone || !useClassMap)) {
        this._scanCount += nodes.length;
        return;
      }
      for (let i = 0; i < nodes.length; i++) {
        let root = nodes[i];
        if (this._scanCount++, useClassMap && !classMapDone && this._scanClassGroups(root), hasGeneral)
          for (let [selector, group] of this._groups)
            fastHandled(group) || useClassMap && group.singleClass || this._applySelector(selector, group, group.rules, root);
      }
    }
    _scanClassGroups(root) {
      let check = (el) => {
        let cn = el.className;
        if (typeof cn == "string" && cn.length > 0)
          if (cn.indexOf(" ") === -1 && cn.indexOf("	") === -1 && cn.indexOf(`
`) === -1) {
            let g = this._classGroups.get(cn);
            g && dispatchRules(g.rules, el);
          } else
            for (let i = 0; i < el.classList.length; i++) {
              let g = this._classGroups.get(el.classList[i]);
              g && dispatchRules(g.rules, el);
            }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) check(c);
      };
      root.nodeType === 1 && check(root);
    }
    onEach(selector, fn, { owner = "anonymous" } = {}) {
      let rule = { selector, fn, owner, seen: /* @__PURE__ */ new WeakSet() }, group = this._groups.get(selector);
      if (!group) {
        let tag = targetTagOf(selector), singleClass = SINGLE_CLASS_RE.exec(selector)?.[1] || null, fastKind = selector === "li.post-entry" ? "post-entry" : selector === LIST_ITEM_SELECTOR ? "list-item" : selector === NOTIFY_LINK_SELECTOR ? "notify-link" : null, rules = /* @__PURE__ */ new Set();
        rules._arr = null, group = { selector, tag, tagLower: tag?.toLowerCase() || null, singleClass, fastKind, rules }, this._groups.set(selector, group), singleClass && this._classGroups.set(singleClass, group), fastKind === "post-entry" ? this._postEntryGroup = group : fastKind === "list-item" ? this._listItemGroup = group : fastKind === "notify-link" && (this._notifyLinkGroup = group);
      }
      group.rules.add(rule), group.rules._arr = null;
      let ob = this._owners.get(owner);
      return ob || (ob = /* @__PURE__ */ new Set(), this._owners.set(owner, ob)), ob.add(rule), this._applySelector(selector, group, [rule], document), () => this._removeRule(rule);
    }
    _dropFromGroup(rule) {
      let group = this._groups.get(rule.selector);
      group && (group.rules.delete(rule), group.rules._arr = null, group.rules.size || (this._groups.delete(rule.selector), group.singleClass && this._classGroups.delete(group.singleClass), group === this._postEntryGroup ? this._postEntryGroup = null : group === this._listItemGroup ? this._listItemGroup = null : group === this._notifyLinkGroup && (this._notifyLinkGroup = null)));
    }
    _removeRule(rule) {
      this._dropFromGroup(rule);
      let ob = this._owners.get(rule.owner);
      ob && (ob.delete(rule), ob.size || this._owners.delete(rule.owner));
    }
    offOwner(owner) {
      let ob = this._owners.get(owner);
      if (ob) {
        for (let rule of ob) this._dropFromGroup(rule);
        this._owners.delete(owner);
      }
    }
    _scan(root) {
      this._scanCount++;
      for (let [selector, group] of this._groups) this._applySelector(selector, group, group.rules, root);
    }
    _applySelector(selector, group, rules, root) {
      let nodes = null;
      if (group.fastKind === "list-item" && typeof root.getElementsByClassName == "function") {
        let out = [], isListLi = (el) => {
          if (el.tagName !== "LI") return !1;
          let cn = el.className;
          return hasClassToken3(cn, "post-item") && !hasClassToken3(cn, "post-entry") && !hasClassToken3(cn, "topic-collections-collection-row");
        };
        if (root.nodeType === 1 && isListLi(root) && root.parentElement?.tagName === "UL" && hasClassToken3(root.parentElement.className, "post-list")) out.push(root);
        else {
          let uls = findPostListsFast(root);
          for (let i = 0; i < uls.length; i++)
            for (let el = uls[i].firstElementChild; el; el = el.nextElementSibling) isListLi(el) && out.push(el);
        }
        out.length && (nodes = out);
      } else if (group.fastKind === "post-entry" && typeof root.getElementsByClassName == "function") {
        let out = findPostEntriesFast(root);
        out.length && (nodes = out);
      } else if (group.fastKind === "notify-link" && root.nodeType === 1 && !root.firstElementChild)
        root.tagName === "A" && (hasClassToken3(root.className, "nav-mine") || (root.getAttribute("href") || "").includes("tab=notifications")) && (nodes = [root]);
      else {
        let isEl = root.nodeType === 1, selfMatches = isEl && (!group.tag || root.tagName === group.tag) && !!root.matches?.(selector), canQueryDesc = isEl ? !!root.firstElementChild : !!root.querySelectorAll;
        if (canQueryDesc && group.tagLower && isEl && root.getElementsByTagName && (canQueryDesc = root.getElementsByTagName(group.tagLower).length > 0), canQueryDesc) {
          let found = root.querySelectorAll(selector);
          selfMatches ? nodes = [root, ...found] : found.length && (nodes = found);
        } else selfMatches && (nodes = [root]);
      }
      if (!nodes) return;
      let ruleList = Array.isArray(rules) ? rules : [...rules];
      for (let rule of ruleList)
        for (let i = 0; i < nodes.length; i++) {
          let el = nodes[i];
          if (!rule.seen.has(el)) {
            rule.seen.add(el);
            try {
              rule.fn(el);
            } catch (e) {
              console.error(`[LSB dom] ${rule.owner} onEach(${rule.selector})`, e);
            }
          }
        }
    }
  };

  // src/channel.js
  var Channel = class {
    constructor(bus, { name = "lsb-base", store = null } = {}) {
      this.bus = bus, this.name = name, this.store = store, this.id = Math.random().toString(36).slice(2, 10), this._bc = null, this._unsub = null, this._seq = 0, this._start();
    }
    _start() {
      if (typeof BroadcastChannel == "function") {
        this._bc = new BroadcastChannel(this.name), this._bc.onmessage = (ev) => this._dispatch(ev.data, !0);
        return;
      }
      if (typeof GM_addValueChangeListener == "function" && this.store) {
        let key = "__channel", id2 = GM_addValueChangeListener(`lsb_base:__core:${key}`, (_k, _o, val, remote) => {
          remote && this._dispatch(val, !1);
        });
        this._unsub = () => {
          typeof GM_removeValueChangeListener == "function" && GM_removeValueChangeListener(id2);
        }, this._fallbackKey = key;
      }
    }
    _dispatch(msg, alreadyCloned = !1) {
      !msg || msg.from === this.id || !msg.plugin || this.bus.emit(`tab:${msg.plugin}:${msg.event}`, msg.payload, { source: `tab:${msg.from}`, raw: alreadyCloned });
    }
    post({ plugin, event, payload }) {
      let msg = { plugin, event, payload, from: this.id, ts: Date.now(), seq: ++this._seq };
      if (this._bc) return this._bc.postMessage(msg);
      this._fallbackKey && this.store && this.store.set(this._fallbackKey, msg);
    }
    close() {
      this._bc?.close(), this._unsub?.();
    }
  };

  // src/core/migration.js
  var MIGRATION_LIMIT = 8 * 1024 * 1024, MIGRATION_CATEGORIES = Object.freeze(["preferences", "reading", "notes", "watches"]), prefix = RAW_PREFIX + ":", watchKey = prefix + "points-title-workbench-extra:quotes-watchlist:v1", skinKey = prefix + "skin:__config", resumeKey = prefix + "resume-reading:__config", posKey = prefix + "resume-reading:positions", own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), record = (x) => x !== null && typeof x == "object" && !Array.isArray(x) && Object.prototype.toString.call(x) === "[object Object]", int = (x, min = 0) => Number.isSafeInteger(x) && x >= min, id = (x) => typeof x == "string" && /^[1-9]\d{0,15}$/.test(x) && int(Number(x), 1), notePattern = /^lsb_base:social-tools:(note|note-tags):([1-9]\d*):([1-9]\d*)$/, metaPattern = /^lsb_base:reading-center:reading-meta:([1-9]\d*)$/, bad = () => {
    throw new Error("备份数据格式无效或超出限制");
  }, string = (n) => (x) => typeof x == "string" && x.length <= n, bool = (x) => typeof x == "boolean", range = (min, max) => (x) => typeof x == "number" && x >= min && x <= max, oneOf = (...xs) => (x) => xs.includes(x), stamp = (x) => typeof x == "number" && Number.isFinite(x) && x > 0, count = (x) => int(x), positive = (x) => int(x, 1), nullable = (check) => (x) => x === null || check(x), title = string(500), schemas = {
    [skinKey]: {
      uiMode: oneOf("legacy", "ios27"),
      shell: bool,
      topicSpa: bool,
      glass: bool,
      glassOpacity: range(0.35, 1),
      glassBlur: range(0, 32),
      baseFontSize: range(12, 32),
      typography: bool,
      compactPostImages: bool,
      density: oneOf("紧凑", "舒适"),
      codeblock: bool,
      floors: bool,
      measure: bool
    },
    [resumeKey]: { minAsk: count, keepDays: positive, cap: positive }
  }, readingMaps = {
    [prefix + "reading-center:later"]: [{ title, addedAt: stamp }, ["title", "addedAt"], 500],
    [prefix + "reading-center:held-topics"]: [{ title, addedAt: stamp, baseline: count, latest: count }, ["title", "addedAt", "baseline", "latest"], 500],
    [posKey]: [{ title, f: count, p: positive, ts: stamp, observedReplies: count, observedAt: stamp }, ["f", "ts"], 2e3]
  }, metaSchema = { group: (x) => string(40)(x) && x !== "*", priority: oneOf("normal", "high", "low"), replies: nullable(count), observedAt: nullable(stamp) }, tags = (x) => Array.isArray(x) && x.length <= 10 && x.every(string(20)) && new Set(x).size === x.length, watchRule = {
    key: (x) => string(160)(x) && x.lastIndexOf("@") > 0 && !/[\x00-\x1f]/.test(x),
    below: nullable(range(Number.MIN_VALUE, Number.MAX_SAFE_INTEGER)),
    above: nullable(range(Number.MIN_VALUE, Number.MAX_SAFE_INTEGER)),
    enabled: bool
  };
  function category(k) {
    if (own(schemas, k)) return "preferences";
    if (own(readingMaps, k) || metaPattern.test(k)) return "reading";
    if (notePattern.test(k)) return "notes";
    if (k === watchKey) return "watches";
  }
  function selected(c) {
    return (!Array.isArray(c) || c.some((x) => !MIGRATION_CATEGORIES.includes(x)) || new Set(c).size !== c.length) && bad(), c;
  }
  function fields(x, schema, required, strict) {
    (!record(x) || required.some((k) => !own(x, k))) && bad();
    let result = {};
    for (let [key, val] of Object.entries(x))
      own(schema, key) && schema[key](val) ? result[key] = val : (strict || own(schema, key)) && bad();
    return result;
  }
  function itemList(entries, limit, map) {
    return entries.length > limit && bad(), entries.map(map);
  }
  function clean(key, value, strict) {
    let note = key.match(notePattern), meta = key.match(metaPattern);
    if (note)
      return (!id(note[2]) || !id(note[3]) || note[2] === note[3] || !(note[1] === "note" ? string(200) : tags)(value)) && bad(), value;
    if (meta)
      return id(meta[1]) || bad(), fields(value, metaSchema, [], strict);
    if (own(schemas, key)) return fields(value, schemas[key], [], strict);
    if (key === watchKey) {
      Array.isArray(value) || bad();
      let rows = itemList(value, 100, (row) => fields(row, watchRule, Object.keys(watchRule), strict));
      return (new Set(rows.map((r) => r.key)).size !== rows.length || rows.some((r) => r.below != null && r.above != null && r.above <= r.below)) && bad(), rows;
    }
    let [schema, required, limit] = readingMaps[key];
    return record(value) || bad(), Object.fromEntries(itemList(Object.entries(value), limit, ([k, v]) => {
      id(k) || bad();
      let x = fields(v, schema, required, strict);
      return x.latest < x.baseline && bad(), [k, x];
    }));
  }
  function validateJSON(input) {
    let nodes = 0, chars = 0;
    function check(x, depth) {
      if ((++nodes > 3e5 || depth > 24 || chars > MIGRATION_LIMIT) && bad(), !(x === null || typeof x == "boolean" || typeof x == "number" && Number.isFinite(x))) {
        if (typeof x == "string") {
          chars += x.length;
          return;
        }
        !Array.isArray(x) && !record(x) && bad(), Array.isArray(x) && x.length > 3e5 && bad();
        for (let [k, v] of Object.entries(x))
          (k === "__proto__" || k === "prototype" || k === "constructor") && bad(), chars += k.length, check(v, depth + 1);
      }
    }
    check(input, 0), new Blob([JSON.stringify(input)]).size > MIGRATION_LIMIT && bad();
  }
  function exportMigration(categories = ["preferences"], owner = "") {
    let chosen = selected(categories);
    if (chosen.includes("notes") && !id(owner)) throw new Error("请登录当前账号后再备份备注");
    let data = /* @__PURE__ */ Object.create(null), omitted = 0, badNotes = /* @__PURE__ */ new Set();
    for (let key of rawKeys()) {
      let kind = category(key), note = kind === "notes" ? key.match(notePattern) : null;
      if (!(!chosen.includes(kind) || note && note[2] !== owner))
        try {
          let val = rawMigrationRead(key);
          val !== void 0 && (data[key] = clean(key, val, !1));
        } catch {
          omitted++, note && badNotes.add(note[3]);
        }
    }
    for (let key of Object.keys(data)) {
      let note = key.match(notePattern);
      note && badNotes.has(note[3]) && (delete data[key], omitted++);
    }
    if (Object.keys(data).length > 4e3) throw new Error("备份项目超过 4000 个键，请分组导出");
    let payload = {
      app: "lsb",
      schemaVersion: 2,
      exportedAt: Date.now(),
      categories: [...chosen],
      ...chosen.includes("notes") ? { ownerUid: owner } : {},
      count: Object.keys(data).length,
      data
    };
    return validateJSON(payload), { payload, omitted };
  }
  function packed(x) {
    return JSON.stringify(x, (_, v) => record(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);
  }
  function rollback(steps) {
    let rolledBack = 0, unrestored = 0;
    for (let { key, before, after } of steps.reverse())
      try {
        let current = packed(rawMigrationRead(key));
        if (current === before) continue;
        if (current !== after) {
          unrestored++;
          continue;
        }
        rawMigrationWrite(key, before === void 0 ? void 0 : JSON.parse(before)), packed(rawMigrationRead(key)) === before ? rolledBack++ : unrestored++;
      } catch {
        unrestored++;
      }
    return { rolledBack, unrestored };
  }
  function planMigration(payload, { categories = ["preferences"], legacy = !1, merge = !0 } = {}, owner = "") {
    if ((!record(payload) || payload.app !== "lsb" || !record(payload.data) || Object.keys(payload.data).length > 4e3) && bad(), validateJSON(payload), payload.schemaVersion !== 2 && (own(payload, "schemaVersion") || !legacy))
      throw new Error(own(payload, "schemaVersion") ? "不支持此备份版本" : "旧版备份请启用兼容模式后预览");
    let oldFormat = payload.schemaVersion !== 2, overwrite = oldFormat && !merge, summary = { inserted: 0, replaced: 0, conflicts: 0, unchanged: 0, skipped: 0, writes: 0, entries: [], legacy: oldFormat }, steps = [], notes = /* @__PURE__ */ new Map(), excludedNotes = /* @__PURE__ */ new Set(), track = (type, label) => {
      summary[type]++, summary.entries.length < 60 && summary.entries.push({ type, label });
    }, stage = (key, current, next) => {
      current !== void 0 && validateJSON(current);
      let before = packed(current), after = packed(next);
      steps.push({ key, before, after });
    };
    function mergeRows(key, value, current, asList = !1) {
      if (current !== void 0 && !(asList ? Array.isArray(current) : record(current))) throw new Error("目标库中的数据格式异常，未执行迁移");
      if (asList && current?.some((row) => !record(row) || typeof row.key != "string")) throw new Error("目标行情关注规则格式异常");
      let destination = new Map(asList ? (current ?? []).map((v) => [v.key, v]) : Object.entries(current ?? {})), incoming = asList ? value.map((v) => [v.key, v]) : Object.entries(value), cap = asList ? 100 : readingMaps[key]?.[2] ?? 1 / 0, changed = !1;
      for (let [k, v] of incoming) {
        let label = key.slice(prefix.length) + " / " + k;
        destination.has(k) ? packed(v) === packed(destination.get(k)) ? track("unchanged", label) : overwrite ? (destination.set(k, v), track("replaced", label), changed = !0) : track("conflicts", label) : destination.size >= cap ? track("skipped", label) : (destination.set(k, v), track("inserted", label), changed = !0);
      }
      changed && stage(key, current, asList ? [...destination.values()] : Object.fromEntries(destination));
    }
    let available = oldFormat ? MIGRATION_CATEGORIES : selected(payload.categories), want = oldFormat ? available : selected(categories);
    !oldFormat && (available.includes("notes") !== own(payload, "ownerUid") || available.includes("notes") && !id(payload.ownerUid)) && bad();
    for (let [key, val] of Object.entries(payload.data)) {
      let kind = category(key), note = key.match(notePattern);
      if (oldFormat && (!kind || note && note[2] !== owner)) {
        track("skipped", "非支持项或不属于当前账号的旧键");
        continue;
      }
      (!available.includes(kind) || !oldFormat && note && note[2] !== payload.ownerUid) && bad();
      let value;
      try {
        value = clean(key, val, !oldFormat);
      } catch (e) {
        if (!oldFormat) throw e;
        note && notes.set(note[3], null), track("skipped", "旧版记录格式无效");
        continue;
      }
      if (note && (!want.includes("notes") || !oldFormat && payload.ownerUid !== owner)) {
        excludedNotes.has(note[3]) || (excludedNotes.add(note[3]), track("skipped", "未选备注或 UID 不匹配"));
        continue;
      }
      if (note) {
        notes.has(note[3]) || notes.set(note[3], []), notes.get(note[3])?.push([key, value]);
        continue;
      }
      if (!want.includes(kind)) {
        track("skipped", kind + " 未选择");
        continue;
      }
      let current = rawMigrationRead(key);
      if (key === watchKey || own(readingMaps, key) || own(schemas, key)) mergeRows(key, value, current, key === watchKey);
      else {
        let label = key.slice(prefix.length);
        current === void 0 ? (track("inserted", label), stage(key, current, value)) : packed(current) === packed(value) ? track("unchanged", label) : overwrite ? (track("replaced", label), stage(key, current, value)) : track("conflicts", label);
      }
    }
    for (let [target, rows] of notes) {
      if (!rows) continue;
      let label = "备注 UID " + target, observed = ["note", "note-tags"].map((type) => prefix + "social-tools:" + type + ":" + owner + ":" + target).map((k) => [k, rawMigrationRead(k)]);
      if (observed.every(([, v]) => v === void 0)) {
        track("inserted", label);
        for (let [key, val] of rows) stage(key, void 0, val);
        for (let [key] of observed) rows.some(([k]) => k === key) || steps.push({ key, guard: !0 });
      } else {
        let matches = observed.every(([k, v]) => packed(v) === packed(rows.find(([key]) => key === k)?.[1]));
        track(matches ? "unchanged" : "conflicts", label);
      }
    }
    return summary.writes = steps.filter((s) => !s.guard).length, { summary, steps, owner };
  }
  function applyMigration(plan, owner) {
    if (plan.owner !== owner) throw new Error("当前账号已变，请重新预览");
    if (!rawMigrationCanDelete() && plan.steps.some((s) => s.before === void 0 && !s.guard)) throw new Error("当前存储不支持回退新增键，未执行迁移");
    if (plan.steps.some((s) => packed(rawMigrationRead(s.key)) !== s.before)) throw new Error("本地数据在预览后已变化，请重新预览");
    let touched = [], skipped = plan.summary.skipped + plan.summary.conflicts;
    try {
      for (let step of plan.steps)
        if (!step.guard) {
          if (packed(rawMigrationRead(step.key)) !== step.before) throw new Error("storage changed");
          if (touched.push(step), rawMigrationWrite(step.key, JSON.parse(step.after)), packed(rawMigrationRead(step.key)) !== step.after) throw new Error("readback mismatch");
        }
      if (plan.steps.some((s) => packed(rawMigrationRead(s.key)) !== s.after)) throw new Error("storage changed");
    } catch {
      return { imported: 0, skipped, failed: !0, ...rollback(touched) };
    }
    return { imported: touched.length, skipped, failed: !1, rolledBack: 0, unrestored: 0 };
  }

  // src/election.js
  var Election = class {
    constructor(tabs, { onPromote, onDemote, jitter = 800, id: id2 = null, beatMs = 1e4, leaderTimeoutMs = 3e4, scope = "" } = {}) {
      this.tabs = tabs, this.onPromote = onPromote, this.onDemote = onDemote, this.jitter = Math.max(0, Number(jitter) || 0), this.beatMs = Math.max(200, Number(beatMs) || 1e4), this.leaderTimeoutMs = Math.max(this.beatMs * 2, Number(leaderTimeoutMs) || 3e4), this.id = id2 || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, this.scope = String(scope), this.role = "pending", this.lastBeat = Date.now(), this.lastLeaderBeat = 0, this.leaderId = null, this._beatTimer = this._promoteTimer = this._offBeat = null, this._lastAnnounce = 0;
    }
    start() {
      this._offBeat = this.tabs.on("beat", (msg) => this._onBeat(msg)), this._beatTimer = setInterval(() => {
        this._announce(), this._maybeElect();
      }, this.beatMs), this._beatTimer?.unref?.(), this._announce(), this._scheduleElection();
    }
    _yieldsTo(otherId) {
      return String(this.id) > String(otherId);
    }
    _onBeat(msg) {
      let from = msg?.id;
      if (!(!from || from === this.id || String(msg.scope || "") !== this.scope)) {
        if (msg.role === "leaving") {
          this.leaderId === from && (this.leaderId = null, this.lastLeaderBeat = 0, this._scheduleElection());
          return;
        }
        if (this.lastBeat = Date.now(), msg.role === "leader") {
          this.lastLeaderBeat = Date.now(), this.role === "leader" ? this._yieldsTo(from) ? (this.leaderId = from, this.demote()) : this._forceAnnounce() : (this.leaderId = from, this._cancelElection(), this.role === "pending" && this.demote());
          return;
        }
        this.role === "leader" && this._forceAnnounce();
      }
    }
    _announce() {
      let now = Date.now();
      now - this._lastAnnounce < 50 || (this._lastAnnounce = now, this.tabs.post("beat", { id: this.id, role: this.role, scope: this.scope }));
    }
    _forceAnnounce() {
      this._lastAnnounce = 0, this._announce();
    }
    _maybeElect() {
      this.role !== "leader" && Date.now() - this.lastLeaderBeat > this.leaderTimeoutMs && this._scheduleElection();
    }
    _scheduleElection() {
      this._promoteTimer || (this._promoteTimer = setTimeout(() => {
        this._promoteTimer = null, this.role !== "leader" && Date.now() - this.lastLeaderBeat > this.leaderTimeoutMs && this.promote();
      }, this.jitter ? Math.random() * this.jitter : 0), this._promoteTimer?.unref?.());
    }
    _cancelElection() {
      this._promoteTimer && (clearTimeout(this._promoteTimer), this._promoteTimer = null);
    }
    promote() {
      if (this.role !== "leader") {
        this.role = "leader", this.leaderId = this.id, this._forceAnnounce();
        try {
          this.onPromote?.();
        } catch (e) {
          console.error("[LSB election] onPromote", e);
        }
      }
    }
    demote() {
      if (this.role !== "follower") {
        this.role = "follower", this._forceAnnounce();
        try {
          this.onDemote?.();
        } catch (e) {
          console.error("[LSB election] onDemote", e);
        }
      }
    }
    stop() {
      this.isLeader && this.tabs.post("beat", { id: this.id, role: "leaving", scope: this.scope }), clearInterval(this._beatTimer), this._beatTimer = null, this._cancelElection(), this._offBeat?.(), this._offBeat = null;
    }
    setScope(scope) {
      let next = String(scope || "");
      next !== this.scope && (this.isLeader && this.tabs.post("beat", { id: this.id, role: "leaving", scope: this.scope }), this._cancelElection(), this.scope = next, this.role = "pending", this.leaderId = null, this.lastLeaderBeat = 0, this._forceAnnounce(), this._scheduleElection());
    }
    get isLeader() {
      return this.role === "leader";
    }
    state() {
      return {
        id: this.id,
        role: this.role,
        scope: this.scope,
        leaderId: this.leaderId,
        sinceLeaderBeat: this.lastLeaderBeat ? Date.now() - this.lastLeaderBeat : null,
        beatMs: this.beatMs,
        leaderTimeoutMs: this.leaderTimeoutMs
      };
    }
  };

  // src/core/core-version.js
  var VERSION = "2.4.27";

  // src/core/permissions.js
  var PERMISSIONS = {
    read: "读取页面结构与站内 GET 请求",
    write: "代表当前用户发起写操作（回复/点赞/收藏等）",
    storage: "持久化自己的数据",
    ui: "注册面板、注入界面元素",
    net: "访问站外域名（需脚本自身 @connect）",
    admin: "全库数据导出/导入（数据主权，仅迁移类工具应申请）",
    events: "订阅与广播事件"
  }, DEFAULT_PERMISSIONS = ["read", "storage", "ui", "events"], IDEMPOTENT_METHODS = /* @__PURE__ */ new Set(["GET", "HEAD", "OPTIONS"]);
  function isIdempotent(method) {
    return IDEMPOTENT_METHODS.has(String(method || "GET").toUpperCase());
  }

  // src/ai/trace.js
  var TRACE_STAGES = Object.freeze(["scope", "read", "answer"]), TRACE_STATES = Object.freeze(["pending", "active", "complete", "failed", "unknown", "skipped"]), TRACE_EVIDENCE = Object.freeze(["verified", "partial", "unverified"]), STAGE_SET = new Set(TRACE_STAGES), STATE_SET = new Set(TRACE_STATES), EVIDENCE_SET = new Set(TRACE_EVIDENCE);

  // src/shell/layout.js
  var layout_exports = {};
  __export(layout_exports, {
    GRID: () => GRID,
    LAYOUT_VERSION: () => LAYOUT_VERSION,
    SNAP_THRESHOLD: () => SNAP_THRESHOLD,
    WINDOW_LIMIT: () => WINDOW_LIMIT,
    arrangeShellWindows: () => arrangeShellWindows,
    defaultShellLayout: () => defaultShellLayout,
    layoutStorageKey: () => layoutStorageKey,
    migrateLegacyShellLayout: () => migrateLegacyShellLayout,
    sanitizeShellLayout: () => sanitizeShellLayout,
    snapRect: () => snapRect,
    widthBucket: () => widthBucket
  });
  var GRID = 12, SNAP_THRESHOLD = 12, WINDOW_LIMIT = 12, LAYOUT_VERSION = 1, DEFAULT_MIN = Object.freeze({ width: 240, height: 160 }), WORKSPACE_MARGIN = 12, WORKSPACE_GAP = 12, FREE_DRAG_SPACE = 96, finite = (v, fb = 0) => Number.isFinite(Number(v)) ? Number(v) : fb, positive2 = (v, fb) => {
    let n = finite(v, fb);
    return n > 0 ? n : fb;
  }, integer = (v, fb = 0) => Math.round(finite(v, fb)), clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi)), validId = (id2) => /^[a-z][a-z0-9-]{0,63}$/.test(String(id2 || "")), snapValue = (v, g) => Math.round(v / g) * g;
  function copy(v) {
    if (v === null || typeof v != "object") return v;
    if (Array.isArray(v)) return v.map(copy);
    let out = {};
    for (let [k, item] of Object.entries(v)) out[k] = copy(item);
    return out;
  }
  var normalizeViewport = (vp = {}) => ({ width: Math.max(1, integer(vp.width, 1)), height: Math.max(1, integer(vp.height, 1)) }), normalizeMin = (item = {}) => {
    let s = item.min || item.defaultRect || {};
    return { width: Math.max(1, integer(s.width, DEFAULT_MIN.width)), height: Math.max(1, integer(s.height, DEFAULT_MIN.height)) };
  };
  function normalizeRegistry(registry = []) {
    let seen = /* @__PURE__ */ new Set();
    return (Array.isArray(registry) ? registry : []).map((item, index) => {
      let id2 = String(item?.id || "");
      if (!validId(id2) || seen.has(id2)) return null;
      seen.add(id2);
      let min = normalizeMin(item), dr = item?.defaultRect || {};
      return {
        ...item,
        id: id2,
        order: finite(item?.order, index),
        min,
        defaultRect: { x: finite(dr.x, 0), y: finite(dr.y, 0), width: positive2(dr.width, min.width), height: positive2(dr.height, min.height) }
      };
    }).filter(Boolean).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).slice(0, 12);
  }
  var boundsFor = (vp) => {
    let s = normalizeViewport(vp);
    return { x: 0, y: 0, width: s.width, height: s.height };
  }, preferredWindowHeight = (item, b) => {
    let min = normalizeMin(item).height;
    return clamp(positive2(item?.defaultRect?.height, b.height), min, Math.max(min, b.height - WORKSPACE_MARGIN * 2 - FREE_DRAG_SPACE));
  };
  function rectFrom(raw, item, b) {
    let min = item?.min || DEFAULT_MIN, s = raw || item?.defaultRect || {}, minW = Math.min(min.width, b.width), minH = Math.min(min.height, b.height), width = clamp(integer(s.width, item?.defaultRect?.width || minW), minW, b.width), height = clamp(integer(s.height, item?.defaultRect?.height || minH), minH, b.height);
    return {
      x: clamp(integer(s.x, item?.defaultRect?.x || 0), b.x, b.x + b.width - width),
      y: clamp(integer(s.y, item?.defaultRect?.y || 0), b.y, b.y + b.height - height),
      width,
      height
    };
  }
  function widthBucket(width) {
    let n = finite(width);
    return n >= 1100 ? "wide" : n >= 700 ? "medium" : "narrow";
  }
  function layoutStorageKey(origin, bucket) {
    let safe = bucket === "wide" || bucket === "medium" || bucket === "narrow" ? bucket : widthBucket(0);
    return `layout:v1:${encodeURIComponent(String(origin || ""))}:${safe}`;
  }
  function arrangeRects(registry, viewport) {
    let b = boundsFor(viewport), visible = registry.filter((i) => i.visible !== !1), result = {};
    if (!visible.length) return result;
    let byId = new Map(visible.map((i) => [i.id, i])), nav = byId.get("nav"), content = byId.get("content"), site = byId.get("site"), navW = nav ? clamp(integer(nav.defaultRect.width, 240), nav.min.width, b.width) : 0, siteW = site ? clamp(integer(site.defaultRect.width, 280), site.min.width, b.width) : 0, baseY = b.y + WORKSPACE_MARGIN, baseX = b.x + WORKSPACE_MARGIN, right = b.x + b.width - WORKSPACE_MARGIN;
    nav && (result.nav = { x: baseX, y: baseY, width: navW, height: preferredWindowHeight(nav, b) });
    let contentX = nav ? baseX + navW + WORKSPACE_GAP : baseX, siteX = site ? right - siteW : right, availW = Math.max(content?.min.width || DEFAULT_MIN.width, (site ? siteX - WORKSPACE_GAP : right) - contentX);
    content && (result.content = { x: contentX, y: baseY, width: Math.min(availW, Math.max(content.min.width, site ? siteX - WORKSPACE_GAP - contentX : availW)), height: preferredWindowHeight(content, b) }), site && (result.site = { x: siteX, y: baseY, width: siteW, height: preferredWindowHeight(site, b) });
    let nextY = baseY + Math.min(Math.max(1, b.height - WORKSPACE_MARGIN * 2), 240) + WORKSPACE_GAP;
    for (let item of visible.filter((i) => !["nav", "content", "site"].includes(i.id))) {
      let width = clamp(integer(item.defaultRect.width, Math.min(360, b.width - WORKSPACE_MARGIN * 2)), item.min.width, b.width), height = clamp(integer(item.defaultRect.height, 240), item.min.height, b.height), x = clamp(integer(item.defaultRect.x, baseX), b.x, b.x + b.width - width), y = clamp(integer(item.defaultRect.y, nextY), b.y, b.y + b.height - height);
      result[item.id] = { x, y, width, height }, nextY = y + height + WORKSPACE_GAP;
    }
    return result;
  }
  function defaultShellLayout({ width, height, registry = [] } = {}) {
    let viewport = normalizeViewport({ width, height }), normalized = normalizeRegistry(registry), rects = arrangeRects(normalized, viewport), b = boundsFor(viewport), windows = {};
    for (let item of normalized)
      item.visible !== !1 && rects[item.id] && (windows[item.id] = { ...rectFrom(rects[item.id], item, b), visible: !0, collapsed: !1, overrides: {} });
    return { version: 1, viewport, windows, zOrder: Object.keys(windows), updatedAt: 0 };
  }
  function sanitizeShellLayout(raw, { width, height, registry = [] } = {}) {
    let viewport = normalizeViewport({ width, height }), normalized = normalizeRegistry(registry), byId = new Map(normalized.map((i) => [i.id, i])), b = boundsFor(viewport), windows = {};
    for (let [id2, st] of Object.entries(raw && typeof raw.windows == "object" ? raw.windows : {})) {
      let item = byId.get(id2);
      if (!item || item.visible === !1) continue;
      let s = st && typeof st == "object" ? st : {};
      windows[id2] = { ...rectFrom(s, item, b), visible: s.visible !== !1, collapsed: s.collapsed === !0, overrides: s.overrides && typeof s.overrides == "object" ? copy(s.overrides) : {} };
    }
    let zOrder = [];
    for (let id2 of Array.isArray(raw?.zOrder) ? raw.zOrder : []) Object.prototype.hasOwnProperty.call(windows, id2) && !zOrder.includes(id2) && zOrder.push(id2);
    for (let id2 of Object.keys(windows)) !zOrder.includes(id2) && windows[id2].visible && zOrder.push(id2);
    return { version: 1, viewport, windows, zOrder, updatedAt: finite(raw?.updatedAt, 0), ...raw?.compat && typeof raw.compat == "object" ? { compat: copy(raw.compat) } : {} };
  }
  function arrangeShellWindows(layout, registry = [], viewport = {}) {
    let normalized = normalizeRegistry(registry), size = normalizeViewport(viewport), clean2 = sanitizeShellLayout(layout, { ...size, registry: normalized }), defaults = defaultShellLayout({ ...size, registry: normalized }), windows = {};
    for (let item of normalized) {
      let fallback = defaults.windows[item.id], prev = clean2.windows[item.id];
      fallback && (windows[item.id] = { ...fallback, ...prev ? { visible: prev.visible, collapsed: prev.collapsed, overrides: copy(prev.overrides) } : {} });
    }
    return { ...defaults, windows, zOrder: Object.keys(windows), updatedAt: clean2.updatedAt };
  }
  function candidatesFor(value, candidates, threshold) {
    let best = value, distance = threshold + 1;
    for (let c of candidates) {
      let d = Math.abs(c - value);
      d <= threshold && d < distance && (best = c, distance = d);
    }
    return best;
  }
  function snapRect(rect, { bounds, others = [], grid = 12, threshold = 12, min = DEFAULT_MIN } = {}) {
    let sb = { x: finite(bounds?.x, 0), y: finite(bounds?.y, 0), width: Math.max(1, finite(bounds?.width, 1)), height: Math.max(1, finite(bounds?.height, 1)) }, minW = Math.min(Math.max(1, integer(min.width, DEFAULT_MIN.width)), sb.width), minH = Math.min(Math.max(1, integer(min.height, DEFAULT_MIN.height)), sb.height), width = clamp(integer(rect?.width, minW), minW, sb.width), height = clamp(integer(rect?.height, minH), minH, sb.height), xC = [sb.x, sb.x + sb.width - width], yC = [sb.y, sb.y + sb.height - height];
    for (let o of Array.isArray(others) ? others : [])
      !o || typeof o != "object" || (xC.push(finite(o.x, 0) - width, finite(o.x, 0) + finite(o.width, 0)), yC.push(finite(o.y, 0) - height, finite(o.y, 0) + finite(o.height, 0)));
    return {
      x: clamp(candidatesFor(snapValue(finite(rect?.x, sb.x), grid), xC.map((c) => snapValue(c, grid)), threshold), sb.x, sb.x + sb.width - width),
      y: clamp(candidatesFor(snapValue(finite(rect?.y, sb.y), grid), yC.map((c) => snapValue(c, grid)), threshold), sb.y, sb.y + sb.height - height),
      width,
      height
    };
  }
  function migrateLegacyShellLayout({ viewport = {}, legacy = {}, registry = [] } = {}) {
    let size = normalizeViewport(viewport), normalized = normalizeRegistry(registry), initial = defaultShellLayout({ ...size, registry: normalized }), b = boundsFor(size), byId = new Map(normalized.map((i) => [i.id, i])), rail = Math.max(0, finite(legacy.rail, 240)), aside = Math.max(0, finite(legacy.aside, 280));
    if (byId.has("nav") && (initial.windows.nav = { ...initial.windows.nav, ...rectFrom({ x: WORKSPACE_MARGIN, y: WORKSPACE_MARGIN, width: rail, height: preferredWindowHeight(byId.get("nav"), b) }, byId.get("nav"), b) }), byId.has("site") && (initial.windows.site = { ...initial.windows.site, ...rectFrom({ x: b.width - aside - WORKSPACE_MARGIN, y: WORKSPACE_MARGIN, width: aside, height: preferredWindowHeight(byId.get("site"), b) }, byId.get("site"), b) }), byId.has("content")) {
      let left = initial.windows.nav?.x + initial.windows.nav?.width + WORKSPACE_GAP || WORKSPACE_MARGIN, right = initial.windows.site?.x - WORKSPACE_GAP || b.width - WORKSPACE_MARGIN;
      initial.windows.content = { ...initial.windows.content, ...rectFrom({ x: left, y: WORKSPACE_MARGIN, width: Math.max(1, right - left), height: preferredWindowHeight(byId.get("content"), b) }, byId.get("content"), b) };
    }
    return initial.compat = { ...initial.compat || {}, asideActiveId: validId(legacy.asideActiveId) ? String(legacy.asideActiveId) : "site" }, initial;
  }

  // src/shell/scroll.js
  var finite2 = (v, fb = 0) => {
    let n = Number(v);
    return Number.isFinite(n) ? n : fb;
  }, readAxis = (root, axis) => root ? finite2(root[axis], 0) : 0, writeAxis = (root, axis, v) => {
    if (root)
      try {
        root[axis] = Math.max(0, finite2(v, 0));
      } catch {
      }
  };
  function dispatchScroll(win) {
    try {
      let ev = typeof win.Event == "function" ? new win.Event("scroll", { bubbles: !1, cancelable: !1 }) : { type: "scroll" };
      win.dispatchEvent?.(ev);
    } catch {
    }
  }
  var readShellScroll = (root) => ({ x: readAxis(root, "scrollLeft"), y: readAxis(root, "scrollTop") });
  function writeShellScroll(root, x = 0, y = 0) {
    return writeAxis(root, "scrollLeft", x), writeAxis(root, "scrollTop", y), readShellScroll(root);
  }
  function installShellScrollBridge(options = {}) {
    let win = options.win || options.windowRef || globalThis.window, root = options.root, shouldDispatch = options.dispatch !== !1;
    if (!win || !root)
      return {
        root: root || null,
        read: () => readShellScroll(root),
        scrollTo: (x, y) => writeShellScroll(root, x, y),
        dispose: () => {
        },
        restore: () => {
        },
        getRoot: () => root || null,
        getTop: () => readAxis(root, "scrollTop"),
        patched: !1
      };
    let initX = finite2(win.scrollX ?? win.pageXOffset, 0), initY = finite2(win.scrollY ?? win.pageYOffset, 0), carried = !1;
    initX > 0 && readAxis(root, "scrollLeft") === 0 && (writeAxis(root, "scrollLeft", initX), carried = !0), initY > 0 && readAxis(root, "scrollTop") === 0 && (writeAxis(root, "scrollTop", initY), carried = !0);
    let origTo = win.scrollTo, origBy = win.scrollBy, origX = Object.getOwnPropertyDescriptor(win, "scrollX"), origY = Object.getOwnPropertyDescriptor(win, "scrollY"), disposed = !1, defineAxis = (name, axis, desc) => {
      try {
        return Object.defineProperty(win, name, { configurable: !0, enumerable: desc?.enumerable ?? !0, get: () => readAxis(root, axis) }), !0;
      } catch {
        return !1;
      }
    }, ownX = defineAxis("scrollX", "scrollLeft", origX), ownY = defineAxis("scrollY", "scrollTop", origY), onRootScroll = () => {
      !disposed && shouldDispatch && dispatchScroll(win);
    };
    root.addEventListener?.("scroll", onRootScroll);
    let scrollTo = (xOrOpt = 0, y = 0) => {
      if (disposed) return readShellScroll(root);
      let obj = xOrOpt && typeof xOrOpt == "object", left = obj ? xOrOpt.left ?? xOrOpt.x ?? 0 : xOrOpt, top = obj ? xOrOpt.top ?? xOrOpt.y ?? 0 : y;
      return writeAxis(root, "scrollLeft", left), writeAxis(root, "scrollTop", top), shouldDispatch && dispatchScroll(win), readShellScroll(root);
    }, scrollBy = (xOrOpt = 0, y = 0) => {
      let cur = readShellScroll(root), obj = xOrOpt && typeof xOrOpt == "object", dx = finite2(obj ? xOrOpt.left ?? xOrOpt.x : xOrOpt, 0), dy = finite2(obj ? xOrOpt.top ?? xOrOpt.y : y, 0);
      return scrollTo(cur.x + dx, cur.y + dy);
    };
    try {
      win.scrollTo = scrollTo;
    } catch {
    }
    try {
      win.scrollBy = scrollBy;
    } catch {
    }
    carried && shouldDispatch && dispatchScroll(win);
    let restoreAxis = (own2, name, desc) => {
      if (own2)
        try {
          desc ? Object.defineProperty(win, name, desc) : delete win[name];
        } catch {
        }
    };
    return {
      root,
      read: () => readShellScroll(root),
      getRoot: () => root,
      getTop: () => readAxis(root, "scrollTop"),
      scrollTo,
      scrollBy,
      patched: ownX || ownY,
      dispose() {
        if (!disposed) {
          disposed = !0, root.removeEventListener?.("scroll", onRootScroll);
          try {
            win.scrollTo === scrollTo && (win.scrollTo = origTo);
          } catch {
          }
          try {
            win.scrollBy === scrollBy && (win.scrollBy = origBy);
          } catch {
          }
          restoreAxis(ownX, "scrollX", origX), restoreAxis(ownY, "scrollY", origY);
        }
      },
      restore() {
        this.dispose();
      }
    };
  }

  // src/shell/style.js
  var style_exports = {};
  __export(style_exports, {
    TOKEN_SCHEMA: () => TOKEN_SCHEMA,
    mergeShellTokens: () => mergeShellTokens,
    moduleInspectorModel: () => moduleInspectorModel,
    sanitizeTokenValue: () => sanitizeTokenValue,
    tokenCss: () => tokenCss
  });
  var COLOR_RE = /^(?:#[0-9a-f]{3,8}|(?:rgb|hsl)a?\(\s*[\d.%\s,+-]+\))$/i, FONT_RE = /^(?=[^;\r\n]*[\p{L}\p{N}])[\p{L}\p{N}\s"'_,.+-]{1,160}$/u, DENSITIES = /* @__PURE__ */ new Set(["舒适", "紧凑"]), TOKEN_SCHEMA = Object.freeze({
    baseFontSize: { css: "--lsb-shell-font-size", kind: "length", min: 12, max: 32 },
    fontFamily: { css: "--lsb-shell-font-family", kind: "font" },
    textColor: { css: "--lsb-shell-text", kind: "color" },
    panelColor: { css: "--lsb-shell-panel", kind: "color" },
    accentColor: { css: "--lsb-shell-accent", kind: "color" },
    glassOpacity: { css: "--lsb-shell-glass-opacity", kind: "number", min: 0.35, max: 1 },
    glassBlur: { css: "--lsb-shell-glass-blur", kind: "length", min: 0, max: 32 },
    density: { css: "--lsb-shell-density", kind: "density" }
  }), num2 = (v) => {
    let n = Number(v);
    return Number.isFinite(n) ? n : null;
  }, clamp2 = (v, min, max) => Math.min(Math.max(v, min), max), cleanStr = (v, max = 160) => {
    let s = String(v ?? "").trim();
    return s && s.length <= max ? s : null;
  };
  function sanitizeTokenValue(name, value) {
    let spec = TOKEN_SCHEMA[name];
    if (!spec || value == null || value === "") return null;
    if (spec.kind === "length") {
      let n = num2(String(value).replace(/px$/i, ""));
      return n == null ? null : `${Math.round(clamp2(n, spec.min, spec.max) * 10) / 10}px`;
    }
    if (spec.kind === "number") {
      let n = num2(value);
      return n == null ? null : String(Math.round(clamp2(n, spec.min, spec.max) * 100) / 100);
    }
    if (spec.kind === "color") {
      let s = cleanStr(value, 80);
      return s && COLOR_RE.test(s) ? s : null;
    }
    if (spec.kind === "font") {
      let s = cleanStr(value);
      return s && FONT_RE.test(s) && !/(?:url|expression|var\s*\()/i.test(s) ? s : null;
    }
    return spec.kind === "density" && DENSITIES.has(String(value)) ? String(value) : null;
  }
  function mergeShellTokens(globalTokens = {}, overrides = {}) {
    let result = {};
    for (let name of Object.keys(TOKEN_SCHEMA))
      result[name] = sanitizeTokenValue(name, overrides?.[name]) ?? sanitizeTokenValue(name, globalTokens?.[name]) ?? null;
    return result;
  }
  function tokenCss(tokens = {}) {
    let out = [];
    for (let [name, spec] of Object.entries(TOKEN_SCHEMA)) {
      let v = sanitizeTokenValue(name, tokens?.[name]);
      v != null && out.push(`${spec.css}:${v}`);
    }
    return out.join(";");
  }
  function moduleInspectorModel(layout = {}, id2 = "") {
    let state = layout?.windows?.[id2] && typeof layout.windows[id2] == "object" ? layout.windows[id2] : {}, overrides = state.overrides && typeof state.overrides == "object" ? state.overrides : {}, values = {}, inherited = {};
    for (let name of Object.keys(TOKEN_SCHEMA)) {
      let v = sanitizeTokenValue(name, overrides[name]);
      values[name] = v, inherited[name] = v == null;
    }
    return {
      id: String(id2 || ""),
      values,
      inherited,
      visible: state.visible !== !1,
      collapsed: state.collapsed === !0,
      rect: { x: Number(state.x) || 0, y: Number(state.y) || 0, width: Number(state.width) || 0, height: Number(state.height) || 0 }
    };
  }

  // src/shell/media.js
  var media_exports = {};
  __export(media_exports, {
    FONT_MAX_BYTES: () => FONT_MAX_BYTES,
    IMAGE_MAX_BYTES: () => IMAGE_MAX_BYTES,
    MEDIA_DB_NAME: () => MEDIA_DB_NAME,
    VIDEO_MAX_BYTES: () => VIDEO_MAX_BYTES,
    clearMedia: () => clearMedia,
    isHttpsUrl: () => isHttpsUrl,
    loadFontFace: () => loadFontFace,
    mediaRecordKey: () => mediaRecordKey,
    openMediaDb: () => openMediaDb,
    readMedia: () => readMedia,
    validateMediaDescriptor: () => validateMediaDescriptor,
    validateMediaFile: () => validateMediaFile,
    writeMedia: () => writeMedia
  });
  var MEDIA_DB_NAME = "lsb_skin_media", VIDEO_MAX_BYTES = 52428800, IMAGE_MAX_BYTES = 20971520, FONT_MAX_BYTES = 10485760, memory = /* @__PURE__ */ new Map();
  function kindMeta(kind) {
    return kind === "image" || kind === "images" ? { store: "images", kind: "image", limit: 20971520 } : kind === "font" || kind === "fonts" ? { store: "fonts", kind: "font", limit: 10485760 } : { store: "videos", kind: "video", limit: 52428800 };
  }
  var memoryKey = (kind, key) => `${kindMeta(kind).store}:${String(key || "")}`;
  function validMime(kind, rawType) {
    let type = String(rawType || "").toLowerCase();
    return type ? kind === "video" ? type.startsWith("video/") : kind === "image" ? type.startsWith("image/") : /^(?:font|application)\//.test(type) || /(?:woff2?|ttf|otf)/.test(type) : !0;
  }
  function isHttpsUrl(value) {
    try {
      let s = String(value || "");
      return new URL(s, "https://linux.sb/").protocol === "https:" && /^https:\/\//i.test(s.trim());
    } catch {
      return !1;
    }
  }
  function validateMediaFile(file, { kind = "video" } = {}) {
    let meta = kindMeta(kind), size = Number(file?.size);
    return !Number.isFinite(size) || size < 0 ? { ok: !1, reason: "invalid-size" } : size > meta.limit ? { ok: !1, reason: "too-large", limit: meta.limit } : validMime(meta.kind, file?.type) ? { ok: !0, kind: meta.kind, limit: meta.limit } : { ok: !1, reason: "invalid-type" };
  }
  function validateMediaDescriptor(kind, descriptor = {}) {
    let meta = kindMeta(kind), item = descriptor && typeof descriptor == "object" ? descriptor : {}, source = String(item.source || item.url || "").trim();
    if (source)
      return isHttpsUrl(source) ? { ok: !0, kind: meta.kind, source } : { ok: !1, kind: meta.kind, reason: "https-required" };
    let size = Number(item.size);
    return !Number.isFinite(size) || size < 0 ? { ok: !1, kind: meta.kind, reason: "invalid-size", limit: meta.limit } : size > meta.limit ? { ok: !1, kind: meta.kind, reason: "too-large", limit: meta.limit } : validMime(meta.kind, item.mime || item.type) ? { ok: !0, kind: meta.kind, size, limit: meta.limit } : { ok: !1, kind: meta.kind, reason: "invalid-type", limit: meta.limit };
  }
  var mediaRecordKey = (origin, name) => `${String(origin || "")}:${String(name || "")}`;
  function openMediaDb(indexedDBRef = globalThis.indexedDB, name = MEDIA_DB_NAME) {
    let memoryDb = () => ({ memory: !0, name });
    return indexedDBRef?.open ? new Promise((resolve) => {
      let req;
      try {
        req = indexedDBRef.open(name, 2);
      } catch {
        resolve(memoryDb());
        return;
      }
      req.onupgradeneeded = () => {
        let db = req.result;
        for (let s of ["videos", "images", "fonts"]) db.objectStoreNames.contains(s) || db.createObjectStore(s);
      }, req.onsuccess = () => resolve(req.result), req.onerror = () => resolve(memoryDb());
    }) : Promise.resolve(memoryDb());
  }
  var optionsFrom = (first, second) => first && typeof first == "object" && ("kind" in first || "key" in first || "value" in first) ? first : { ...second || {}, db: first };
  function idbOp(db, kind, mode, op, errCode, onOk) {
    let store = kindMeta(kind).store;
    return new Promise((resolve, reject) => {
      try {
        let req = op(db.transaction(store, mode).objectStore(store));
        req.onsuccess = () => resolve(onOk(req.result)), req.onerror = () => reject(req.error || new Error(errCode));
      } catch (e) {
        reject(e);
      }
    });
  }
  async function readMedia(first, second) {
    let { db, kind = "video", key } = optionsFrom(first, second);
    return key ? !db || db.memory ? memory.get(memoryKey(kind, key)) ?? null : idbOp(db, kind, "readonly", (s) => s.get(String(key)), "media-read-failed", (r) => r ?? null) : null;
  }
  async function writeMedia(first, second) {
    let { db, kind = "video", key, value } = optionsFrom(first, second);
    if (!key) throw new Error("media-key-required");
    return !db || db.memory ? (memory.set(memoryKey(kind, key), value), value) : idbOp(db, kind, "readwrite", (s) => s.put(value, String(key)), "media-write-failed", () => value);
  }
  async function clearMedia(first, second) {
    let { db, kind = "video", key } = optionsFrom(first, second);
    if (key) {
      if (!db || db.memory) {
        memory.delete(memoryKey(kind, key));
        return;
      }
      return idbOp(db, kind, "readwrite", (s) => s.delete(String(key)), "media-clear-failed", () => {
      });
    }
  }
  async function loadFontFace({ family, source, document: docRef = globalThis.document, FontFaceCtor = globalThis.FontFace, URLCtor = globalThis.URL } = {}) {
    if (!family || !source || typeof FontFaceCtor != "function" || !docRef?.fonts?.add) throw new Error("font-face-unavailable");
    let objectUrl = "", fontSource = source;
    if (typeof Blob < "u" && source instanceof Blob) {
      if (!URLCtor?.createObjectURL) throw new Error("font-object-url-unavailable");
      objectUrl = URLCtor.createObjectURL(source), fontSource = `url(${objectUrl})`;
    }
    try {
      let face = new FontFaceCtor(String(family), fontSource);
      return await face.load(), docRef.fonts.add(face), face.dispose = () => {
        try {
          docRef.fonts.delete?.(face);
        } catch {
        }
        objectUrl && URLCtor.revokeObjectURL?.(objectUrl);
      }, face;
    } catch (e) {
      throw objectUrl && URLCtor.revokeObjectURL?.(objectUrl), e;
    }
  }

  // src/core/api-factory.js
  function createPluginApi(rec, core) {
    let need = (p, what) => {
      if (rec.context) return rec.context.require(p, what);
      if (!rec.permissions.includes(p)) throw new Error(`插件 ${rec.id} 未声明 '${p}' 权限，无法 ${what}`);
    }, own2 = (fn) => (rec.disposers.push(fn), fn), wrapApi = (perm, mod, entries) => Object.freeze(Object.fromEntries(entries.map(([k, what]) => [k, (...a) => (need(perm, what), mod[k](...a))]))), requestOpts = (opts) => ({ ...opts && typeof opts == "object" ? opts : {}, signal: opts?.signal || rec.abortController?.signal }), store = makeStore(rec.id), emitOpts = { source: rec.id }, pluginEventPrefix = `plugin:${rec.id}:`, migrationPlan, migrationOwner = () => {
      let uid2 = core.snapshot.me?.uid;
      return !core.snapshot.me?.guest && Number.isSafeInteger(Number(uid2)) && Number(uid2) > 0 ? String(uid2) : "";
    }, loggingContext = rec.context, loggingActive = () => loggingContext && !loggingContext.disposed && !loggingContext.signal.aborted, brokerReq = (path, opts, defaultPurpose, response) => core.requestBroker.request({
      owner: rec.context,
      purpose: opts.purpose || defaultPurpose,
      path,
      ...opts,
      signal: opts.signal || rec.abortController?.signal,
      response
    }), brokerRaw = (path, opts = {}) => brokerReq(path, opts, `插件 ${rec.id} 网络请求`, ["text"]).then((env) => {
      let url = "";
      try {
        url = new URL(String(path), core.net.origin).href;
      } catch {
      }
      let { finalUrl, ...res } = env;
      return { ...res, ...finalUrl || url ? { url: finalUrl || url } : {} };
    }), brokerDoc = async (path, opts = {}) => {
      let env = await brokerReq(path, opts, `插件 ${rec.id} 读取页面`, ["text"]);
      if (!env.ok) throw new Error(`${String(path)} → HTTP ${env.status}`);
      let doc = new DOMParser().parseFromString(env.text || "", "text/html"), csrf = readCsrf(doc);
      return csrf && core.net.setCsrf(csrf), doc;
    }, brokerJson = async (path, opts = {}) => {
      let env = await brokerReq(path, opts, `插件 ${rec.id} 读取 JSON`, ["json", "text"]);
      if (env.json === null && env.text && !/^\s*(?:null|false|0)\s*$/.test(env.text))
        try {
          return JSON.parse(env.text);
        } catch {
          throw new Error(`${String(path)} 返回非 JSON（HTTP ${env.status}）`);
        }
      return env.json;
    }, api = {
      base: { version: VERSION, id: rec.id, debug: core.debug },
      runtime: {
        context: () => rec.context?.summary() || { owner: rec.id, capabilities: Object.freeze([]) },
        nativeListOwned: () => nativeListOwned(),
        nativeListConfig: () => nativeListConfig()
      },
      get page() {
        return core.snapshot.page;
      },
      get me() {
        return core.snapshot.me;
      },
      get forums() {
        return core.snapshot.forums;
      },
      get snapshot() {
        return core.snapshot;
      },
      get signal() {
        return rec.abortController?.signal || null;
      },
      on: (ev, fn) => (need("events", "订阅事件"), own2(core.bus.on(ev, fn, { owner: rec.id }))),
      once: (ev, fn) => (need("events", "订阅事件"), own2(core.bus.once(ev, fn, { owner: rec.id }))),
      emit: (ev, payload, opts) => (need("events", "广播事件"), core.bus.emit(pluginEventPrefix + ev, payload, opts === void 0 ? emitOpts : { ...opts, source: rec.id })),
      emitGlobal: (ev, payload, opts) => (need("events", "广播事件"), core.bus.emit(ev, payload, opts === void 0 ? emitOpts : { ...opts, source: rec.id })),
      handle: (name, fn, opts) => (need("events", "注册 RPC"), own2(core.bus.handle(name, fn, opts && typeof opts == "object" ? { owner: rec.id, fallback: !!opts.fallback, onYield: opts.onYield } : { owner: rec.id }))),
      request: (name, payload, opts) => (need("events", "调用 RPC"), core.bus.request(name, payload, opts)),
      hasHandler: (name) => core.bus.hasHandler(name),
      plugin(id2) {
        if (!(rec.requires.plugins || {})[id2] && id2 !== rec.id) throw new Error(`插件 ${rec.id} 未在 requires.plugins 声明依赖 ${id2}`);
        return core.plugins.get(id2)?.exports ?? null;
      },
      store: {
        get: (k, d) => (need("storage", "读取存储"), store.get(k, d)),
        set: (k, v) => (need("storage", "写入存储"), store.set(k, v)),
        del: (k) => (need("storage", "删除存储"), store.del(k)),
        update: (k, fn, d) => (need("storage", "更新存储"), store.update(k, fn, d)),
        keys: () => (need("storage", "列出存储"), store.keys()),
        clear: () => (need("storage", "清空存储"), store.clear()),
        watch: (fn) => (need("storage", "监听存储"), own2(store.watch(fn)))
      },
      config: () => (need("storage", "读取配置"), store.config(rec.configSchema || {})),
      saveConfig: (patch) => {
        need("storage", "保存配置");
        let v = store.saveConfig(patch);
        return core.bus.emit(`config:changed:${rec.id}`, v, { source: "core" }), v;
      },
      net: {
        doc: (path, opts) => (need("read", "发起站内请求"), brokerDoc(path, requestOpts(opts))),
        json: (path, opts) => (need("read", "发起站内请求"), brokerJson(path, requestOpts(opts))),
        search: (query, field, opts) => (need("read", "执行站内搜索"), core.net.search(query, field, requestOpts(opts))),
        classifyWrite: (response, opts) => (need("read", "解析站内写入响应"), core.net.classifyWrite(response, opts)),
        raw: (path, opts) => (opts?.external || !core.net.isSameOrigin(path) ? need("net", "访问站外域名") : isIdempotent(opts?.method) ? need("read", "发起站内请求") : need("write", `对站内发起 ${String(opts?.method || "GET").toUpperCase()} 请求`), brokerRaw(path, requestOpts(opts))),
        async *pages(pathFn, maxPage = 1, opts = {}) {
          need("read", "发起站内请求");
          let scopedOpts = requestOpts(opts);
          for (let p = 1; p <= maxPage; p++)
            throwIfAborted(scopedOpts.signal), yield { page: p, doc: await core.net.doc(typeof pathFn == "function" ? pathFn(p) : pathFn, scopedOpts) };
        }
      },
      actions: new Proxy({}, {
        get: (_t, key) => (...args) => {
          need("write", `执行写操作 ${String(key)}`);
          let fn = core.actions[key];
          if (typeof fn != "function") throw new Error(`未知动作 actions.${String(key)}`);
          return core.actionBroker.legacy(rec.context, key, () => fn.apply(core.actions, args));
        }
      }),
      parse: {
        forums: readForums,
        list: parseList,
        listPages,
        listItem: parseListItem,
        topicTitle: readTopicTitle,
        topic: parseTopic,
        userReplies: parseUserReplies,
        post: parsePost,
        user: parseUser,
        notifications: parseNotifications,
        likeTargets: parseLikeTargets,
        topicFavoriteState: parseTopicFavoriteState,
        detectPage,
        snapshot
      },
      routes: ROUTES,
      sel: SEL,
      ui: {
        toast: (msg, opts) => (need("ui", "弹提示"), core.ui.toast(msg, opts)),
        confirm: (msg, opts) => (need("ui", "弹确认框"), core.ui.confirm(msg, opts)),
        style: (css) => (need("ui", "注入样式"), core.ui.injectStyle(css, `lsb-style-${rec.id}`)),
        showTab: (id2) => {
          need("ui", "切换面板页"), core.ui.showTab(id2);
        },
        buildForm: (host, schema, values, onSave) => (need("ui", "生成设置表单"), core.ui.buildForm(host, schema, values, onSave)),
        tab: (opt) => (need("ui", "注册设置页"), own2(core.ui.registerTab({ id: opt.id || rec.id, name: opt.name || rec.name, order: opt.order, render: opt.render, owner: rec.id }))),
        openPanel: (id2) => (need("ui", "打开面板"), core.ui.openPanel(id2)),
        panels: () => (need("ui", "读取面板目录"), core.ui.panelCatalog()),
        settingsPlugins: () => (need("ui", "读取插件设置目录"), [...core.plugins.values()].filter((p) => !!p.configSchema).map(({ id: id2, name, state }) => ({ id: id2, name, state }))),
        openPluginSettings: (id2) => {
          need("ui", "打开插件设置");
          let pluginId = String(id2 || ""), plugin = core.plugins.get(pluginId);
          if (!plugin) throw new Error(`插件 ${pluginId || "(空)"} 不存在`);
          if (!plugin.configSchema) throw new Error(`插件 ${pluginId} 未声明配置项`);
          core.ui.openSettingsPanel({
            id: plugin.id,
            name: plugin.name,
            owner: plugin.id,
            render: (host) => typeof plugin.configTabRenderer == "function" ? plugin.configTabRenderer(host) : core._renderConfigForm(plugin, host)
          });
        },
        menuCommand: (title2, fn) => (need("ui", "注册油猴菜单"), core.ui.menuCommand(title2, fn)),
        postAction: (postEl, opt) => (need("ui", "注入楼层按钮"), core.ui.addPostAction(postEl, opt)),
        topLink: (opt) => (need("ui", "注入顶栏"), core.ui.addTopLink(opt)),
        configTab: (opt = {}) => {
          need("ui", "注册设置页");
          let render = (host) => {
            if (!rec.configSchema) {
              host.innerHTML = '<div class="lsb-empty">该插件未声明配置项。</div>';
              return;
            }
            if (core.ui.buildForm(host, rec.configSchema, store.config(rec.configSchema), (v) => api.saveConfig(v)), opt.render) return opt.render(host);
          };
          return rec.configSchema && (rec.configTabRenderer = render), core.ui.registerTab({ id: opt.id || rec.id, name: opt.name || rec.name, order: opt.order, render, owner: rec.id });
        },
        shellAsideView: (opt) => (need("ui", "注册侧栏视图"), own2(core.ui.registerShellAsideView(opt))),
        shellAsideViews: (ctx) => (need("ui", "读取侧栏视图"), core.ui.shellAsideViews(ctx)),
        shellAsideController: (fn) => (need("ui", "注册侧栏控制器"), own2(core.ui.registerShellAsideController(fn))),
        shellAsideSelect: (id2) => (need("ui", "切换侧栏视图"), core.ui.shellAsideSelect(id2)),
        shellWindowRegister: (opt) => (need("ui", "注册氢壳窗口"), own2(core.ui.registerShellWindow(opt))),
        shellWindows: (ctx) => (need("ui", "读取氢壳窗口"), core.ui.shellWindows(ctx)),
        shellWindowController: (fn) => (need("ui", "注册氢壳窗口控制器"), own2(core.ui.registerShellWindowController(fn))),
        shellWindowFocus: (id2) => (need("ui", "聚焦氢壳窗口"), core.ui.shellWindowFocus(id2)),
        shellWindowArrange: () => (need("ui", "整理氢壳窗口"), core.ui.shellWindowArrange()),
        shellWindowReset: (id2) => (need("ui", "重置氢壳窗口"), core.ui.shellWindowReset(id2)),
        shellWindowLayout: () => (need("ui", "读取氢壳布局"), core.ui.shellWindowLayout()),
        shellScrollRootController: (fn) => (need("ui", "注册氢壳滚动根"), own2(core.ui.registerShellScrollRoot(fn))),
        shellScrollRoot: () => (need("ui", "读取氢壳滚动根"), core.ui.shellScrollRoot()),
        shellScrollBridge: (options) => {
          need("ui", "安装氢壳滚动桥");
          let b = installShellScrollBridge(options);
          return own2(() => b.dispose()), b;
        },
        shellStyle: wrapApi("ui", style_exports, ["sanitizeTokenValue", "mergeShellTokens", "tokenCss", "moduleInspectorModel"].map((k) => [k, "读取氢壳样式函数"])),
        shellMedia: wrapApi("ui", media_exports, [
          ["isHttpsUrl", "读取氢壳媒体函数"],
          ["validateMediaFile", "读取氢壳媒体函数"],
          ["validateMediaDescriptor", "读取氢壳媒体描述"],
          ["openMediaDb", "打开氢壳媒体存储"],
          ["readMedia", "读取氢壳媒体存储"],
          ["writeMedia", "写入氢壳媒体存储"],
          ["clearMedia", "删除氢壳媒体存储"],
          ["loadFontFace", "加载氢壳字体"]
        ]),
        shellLayout: wrapApi("ui", layout_exports, ["widthBucket", "layoutStorageKey", "snapRect", "sanitizeShellLayout", "defaultShellLayout", "arrangeShellWindows", "migrateLegacyShellLayout"].map((k) => [k, "读取氢壳布局函数"]))
      },
      admin: {
        exportAll: () => {
          need("admin", "导出全部数据");
          let owner = migrationOwner(), { payload: { app, exportedAt, count: count2, data } } = exportMigration(MIGRATION_CATEGORIES.filter((x) => x !== "notes" || owner), owner);
          return { app, version: VERSION, exportedAt, count: count2, data };
        },
        importAll: (payload, opts = {}) => (need("admin", "导入旧备份"), applyMigration(planMigration(payload, { merge: opts?.merge === !0, legacy: !0 }, migrationOwner()), migrationOwner())),
        exportMigration: (categories) => (need("admin", "选择性备份"), exportMigration(categories, migrationOwner())),
        previewMigration: (payload, opts) => (need("admin", "预览迁移"), migrationPlan = null, migrationPlan = planMigration(payload, opts, migrationOwner()), Object.freeze(migrationPlan.summary)),
        applyMigration: (preview) => {
          if (need("admin", "执行迁移"), !migrationPlan || migrationPlan.summary !== preview) throw new Error("请重新预览后再导入");
          let plan = migrationPlan;
          return migrationPlan = null, applyMigration(plan, migrationOwner());
        },
        cancelMigration: () => {
          need("admin", "关闭迁移预览"), migrationPlan = null;
        }
      },
      dom: {
        each: (sel, fn) => (need("read", "监听 DOM"), own2(core.dom.onEach(sel, fn, { owner: rec.id }))),
        posts: () => {
          if (typeof document > "u" || !document?.body) return [];
          let out = [], walk = (el) => {
            let tag = el.tagName;
            if (!(tag === "SCRIPT" || tag === "STYLE" || tag === "SVG" || tag === "svg" || tag === "DIV" && el.id === "lsb-shell")) {
              if (tag === "LI") {
                if (el.classList.contains("post-entry")) {
                  out.push(el);
                  return;
                }
                if (el.classList.contains("post-item")) return;
              }
              for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c);
            }
          };
          return walk(document.body), out;
        },
        items: () => {
          if (typeof document > "u" || !document?.body) return [];
          let out = [], walk = (el) => {
            let tag = el.tagName;
            if (!(tag === "SCRIPT" || tag === "STYLE" || tag === "SVG" || tag === "svg" || tag === "DIV" && el.id === "lsb-shell")) {
              if (tag === "UL" && el.classList.contains("post-list")) {
                for (let li = el.firstElementChild; li; li = li.nextElementSibling) {
                  if (li.tagName !== "LI") continue;
                  let cl = li.classList;
                  cl.contains("post-item") && !cl.contains("post-entry") && !cl.contains("topic-collections-collection-row") && out.push(li);
                }
                return;
              }
              if (!(tag === "LI" && el.classList.contains("post-item")))
                for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c);
            }
          };
          return walk(document.body), out;
        }
      },
      tabs: {
        post: (event, payload) => {
          need("events", "跨标签广播"), core.channel?.post({ plugin: rec.id, event, payload });
        },
        on: (event, fn) => (need("events", "跨标签订阅"), own2(core.bus.on(`tab:${rec.id}:${event}`, fn, { owner: rec.id })))
      },
      election: (opts = {}) => {
        need("events", "参与选主");
        let el = new Election(api.tabs, {
          onPromote: opts.onPromote,
          onDemote: opts.onDemote,
          jitter: opts.jitter ?? 800,
          id: core.channel?.id ? `${core.channel.id}:${rec.id}` : void 0,
          beatMs: opts.beatMs,
          leaderTimeoutMs: opts.leaderTimeoutMs,
          scope: opts.scope
        });
        return el.start(), own2(() => el.stop()), el;
      },
      util: { esc, num, text, sleep, throttle, clone, satisfies },
      logger: core._pluginLogger(rec, loggingContext),
      log: (...a) => loggingActive() ? core.log(rec.id, ...a) : null,
      error: (msg) => loggingActive() ? core._reportError(rec.id, msg, "module-error") : null,
      track: (event, detail) => loggingActive() ? core._writeLog("info", rec.id, event, detail, { event, kind: "track" }) : null,
      onDispose: (fn) => own2(fn)
    };
    return api;
  }

  // src/check-update.js
  var SCRIPTS = [
    { id: "hydrogen", gfId: 592914, label: "氢", installUrl: "https://greasyfork.org/zh-CN/scripts/592914-linux-sb-%E6%B0%A2-beta" },
    { id: "oxygen", gfId: 592915, label: "氧", installUrl: "https://greasyfork.org/zh-CN/scripts/592915-linux-sb-%E6%B0%A7-beta" },
    { id: "lts", gfId: 593319, label: "LTS", installUrl: "https://greasyfork.org/zh-CN/scripts/593319-linux-sb-lts" }
  ], gfJsonUrl = (gfId) => `https://greasyfork.org/zh-CN/scripts/${gfId}.json`;
  function parseStoreScript(json) {
    if (!json || typeof json != "object") return null;
    let version = typeof json.version == "string" ? json.version.trim() : "";
    return version ? { version, url: typeof json.url == "string" ? json.url.trim() : "" } : null;
  }
  function classifyVersion(local, store) {
    if (!parseVersion(local) || !parseVersion(store)) return "invalid";
    let cmp = compareVersion(local, store);
    return cmp < 0 ? "behind" : cmp > 0 ? "ahead" : "equal";
  }
  function localOxygenVersion(plugins) {
    let suite = (plugins || []).find((p) => p.id === "suite");
    return suite?.version ? String(suite.version) : null;
  }
  var installHref = (parsed, fallback) => parsed?.url || fallback, hostWindow = () => typeof unsafeWindow < "u" ? unsafeWindow : typeof window < "u" ? window : globalThis, isLtsChannel = (win = hostWindow()) => !!win && win.__LSB_CHANNEL__ === "lts", ltsDisplayVersion = (win = hostWindow()) => typeof win?.__LSB_LTS_VERSION__ == "string" ? win.__LSB_LTS_VERSION__.trim() : "", isExtraChannel = (win = hostWindow()) => win?.__LSB_EXTRA_ALL_IN_ONE__ === !0, extraDisplayVersion = (pluginVersion) => typeof __LSB_EXTRA_VERSION__ == "string" ? __LSB_EXTRA_VERSION__ : typeof pluginVersion == "string" ? pluginVersion.trim() : "";

  // src/core/panels/log-tab.js
  var CSS2 = `
.lsb-log-panel{min-width:0;color:var(--text,#222)}
.lsb-log-heading{font-size:14px;margin:0 0 10px;font-weight:600}
.lsb-log-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.lsb-log-field{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:11px;color:var(--text-muted,#777)}
.lsb-log-field select,.lsb-log-field input{box-sizing:border-box;width:100%;min-width:0;height:30px;padding:4px 6px;border:1px solid var(--line,#ddd);border-radius:6px;background:var(--bg,#fff);color:var(--text,#222);font:12px system-ui,sans-serif}
.lsb-log-search{grid-column:1/-1}
.lsb-log-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:10px 0 8px}
.lsb-log-actions .lsb-btn{min-height:30px;white-space:nowrap;padding:4px 7px}
.lsb-log-actions [aria-pressed=true]{border-color:var(--brand,#5eaaa0);color:var(--brand,#5eaaa0)}
.lsb-log-status{font-size:11px;line-height:1.5;color:var(--text-muted,#777);padding:0 0 8px;overflow-wrap:anywhere}
.lsb-log-rows{max-height:46vh;overflow:auto;overscroll-behavior:contain;border-top:1px solid var(--line-soft,#eee);overflow-anchor:none}
.lsb-log-record{border-bottom:1px solid var(--line-soft,#eee);min-width:0;content-visibility:auto;contain-intrinsic-size:auto 56px}
.lsb-log-record summary{display:grid;grid-template-columns:14px minmax(0,1fr);gap:6px;padding:9px 0;cursor:pointer;list-style:none}
.lsb-log-record summary::-webkit-details-marker{display:none}
.lsb-log-record summary::before{content:'›';color:var(--text-muted,#777);font-size:16px;line-height:20px}
.lsb-log-record[open] summary::before{content:'⌄'}
.lsb-log-summary{min-width:0}
.lsb-log-meta{display:flex;align-items:baseline;flex-wrap:wrap;gap:5px;font-size:10px;color:var(--text-muted,#777)}
.lsb-log-meta time{font-variant-numeric:tabular-nums}
.lsb-log-level{font-weight:600;color:var(--brand,#3b9286)}
.lsb-log-level[data-level=warn]{color:var(--warning,#b7821a)}
.lsb-log-level[data-level=error]{color:var(--danger,#d55)}
.lsb-log-level[data-level=debug]{color:var(--text-muted,#777)}
.lsb-log-scope{overflow-wrap:anywhere}
.lsb-log-message{font-size:12px;line-height:1.5;overflow-wrap:anywhere;margin-top:3px;white-space:pre-wrap}
.lsb-log-detail{margin:0 0 10px 20px;min-width:0;font-size:11px}
.lsb-log-detail dl{display:grid;grid-template-columns:72px minmax(0,1fr);gap:4px 8px;margin:0}
.lsb-log-detail dt{color:var(--text-muted,#777)}
.lsb-log-detail dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
.lsb-log-detail pre{font:11px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 0;padding:0;color:var(--text,#222);background:transparent}
@media(min-width:700px){.lsb-log-filters{grid-template-columns:repeat(4,minmax(0,1fr))}}
`, LEVEL_NAMES = { debug: "调试", info: "信息", warn: "警告", error: "错误" }, TIME_WINDOWS = { hour: 36e5, day: 864e5, week: 6048e5 }, INVALID_DATE = Object.freeze({ text: "无效时间", iso: "" }), dateCache = /* @__PURE__ */ new Map(), pad2 = (n) => n < 10 ? "0" + n : "" + n, date = (ts) => {
    if (typeof ts != "number" || !Number.isFinite(ts)) return INVALID_DATE;
    let cached = dateCache.get(ts);
    if (cached) return cached;
    try {
      let v = new Date(ts);
      if (Number.isFinite(v.getTime())) {
        let result = { text: `${v.getFullYear()}/${v.getMonth() + 1}/${v.getDate()} ${pad2(v.getHours())}:${pad2(v.getMinutes())}:${pad2(v.getSeconds())}`, iso: v.toISOString() };
        return dateCache.size > 2048 && dateCache.clear(), dateCache.set(ts, result), result;
      }
    } catch {
    }
    return INVALID_DATE;
  }, rowTemplates = /* @__PURE__ */ new WeakMap();
  function getRowTemplate(doc) {
    let tpl = rowTemplates.get(doc);
    return tpl || (tpl = doc.createElement("details"), tpl.className = "lsb-log-record", tpl.innerHTML = '<summary><div class="lsb-log-summary"><div class="lsb-log-meta"><time></time><span class="lsb-log-level"></span><span class="lsb-log-scope"></span></div><div class="lsb-log-message" data-log-message></div></div></summary>', rowTemplates.set(doc, tpl)), tpl;
  }
  function buildDetailHtml(row, timeText) {
    let firstText = row.firstTs === row.ts ? timeText : date(row.firstTs).text;
    return `<dl>${[["事件", row.event], ["会话", row.sessionId], ["页面", row.page], ["关联 ID", row.correlationId], ["分类", row.kind], ["阶段", row.phase], ["位置", row.where], ["首次记录", firstText], ["重复次数", row.count]].filter(([, v]) => v !== void 0 && v !== "").map(([k, v]) => `<dt>${k}</dt><dd>${esc(String(v))}</dd>`).join("")}</dl>${row.data !== void 0 ? `<pre aria-label="结构化数据">${esc(JSON.stringify(row.data, null, 2))}</pre>` : ""}${row.stack ? `<pre aria-label="错误堆栈">${esc(row.stack)}</pre>` : ""}`;
  }
  function renderLogTab(host, core) {
    core.ui.injectStyle(CSS2, "lsb-log-style"), host.replaceChildren();
    let doc = host.ownerDocument, st = core._logViewState ||= { level: "", scope: "", time: "", session: "", q: "", paused: !1 }, root = doc.createElement("section");
    root.className = "lsb-log-panel", root.setAttribute("data-log-panel", ""), root.setAttribute("aria-label", "运行日志"), root.innerHTML = `<h2 class="lsb-log-heading">运行日志</h2><div class="lsb-log-filters"><label class="lsb-log-field">级别<select data-log-level aria-label="日志级别"><option value="">全部级别</option>${Object.entries(LEVEL_NAMES).map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label><label class="lsb-log-field">模块<select data-log-scope aria-label="日志模块"></select></label><label class="lsb-log-field">时间<select data-log-time aria-label="日志时间"><option value="">全部时间</option><option value="hour">最近 1 小时</option><option value="day">最近 24 小时</option><option value="week">最近 7 天</option></select></label><label class="lsb-log-field">会话<select data-log-session aria-label="日志会话"></select></label><label class="lsb-log-field lsb-log-search">搜索<input type="search" data-q aria-label="搜索日志" placeholder="搜索日志"></label></div><div class="lsb-log-actions"><button type="button" class="lsb-btn" data-log-pause title="暂停实时更新" aria-label="暂停实时更新" aria-pressed="false">⏸</button><button type="button" class="lsb-btn" data-export title="导出当前筛选的 JSON">↓ JSON</button><button type="button" class="lsb-btn" data-log-diagnostic title="导出当前筛选与运行环境的诊断 JSON">↓ 诊断</button><button type="button" class="lsb-btn" data-clear title="清空所有会话的错误记录">清空错误</button><button type="button" class="lsb-btn" data-log-clear-all title="清空所有会话的全部日志">清空全部</button></div><div class="lsb-log-status" data-log-status role="status" aria-live="polite"></div><div class="lsb-log-rows" data-log-rows aria-label="日志记录"></div>`, host.appendChild(root);
    let controls = { level: root.querySelector("[data-log-level]"), scope: root.querySelector("[data-log-scope]"), time: root.querySelector("[data-log-time]"), session: root.querySelector("[data-log-session]"), q: root.querySelector("[data-q]") }, rows = root.querySelector("[data-log-rows]"), status = root.querySelector("[data-log-status]"), pause = root.querySelector("[data-log-pause]"), expanded = /* @__PURE__ */ new Set(), urls = /* @__PURE__ */ new Map(), rowPool = /* @__PURE__ */ new Map(), template = getRowTemplate(doc), disposed = !1, timer = null, dataDirty = !0, cachedAll = null, cachedLogger = null, cachedQueryFn = null, lastDropdownAll = null, lastScopeSel = null, lastSessionSel = null, lastSessionId = null, lastPluginCount = -1, lastRenderedNodes = null, showingEmpty = !1, filters = () => ({
      ...st.level ? { levels: [st.level] } : {},
      ...st.scope ? { scope: st.scope } : {},
      ...st.session ? { sessionId: st.session } : {},
      ...TIME_WINDOWS[st.time] ? { since: Date.now() - TIME_WINDOWS[st.time] } : {},
      q: st.q
    }), options = (select, entries, value) => {
      let html = entries.map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
      select._logOptions !== html && (select.innerHTML = html, select._logOptions = html), select.value !== value && (select.value = value);
    }, ensureDetail = (entry) => {
      let stamp2 = `${entry.ts}:${entry.count}`;
      entry.detailEl && entry.detailStamp === stamp2 || (entry.detailEl || (entry.detailEl = doc.createElement("div"), entry.detailEl.className = "lsb-log-detail", entry.el.appendChild(entry.detailEl)), entry.detailEl.innerHTML = buildDetailHtml(entry.row, entry.timeText), entry.detailStamp = stamp2);
    }, getOrUpdateEntry = (row) => {
      let entry = rowPool.get(row.id);
      if (entry)
        if (entry.ts !== row.ts || entry.count !== row.count || entry.row.message !== row.message) {
          let time = date(row.ts);
          time.iso ? entry.timeEl.setAttribute("datetime", time.iso) : entry.timeEl.removeAttribute("datetime"), entry.timeEl.textContent = time.text, row.count > 1 ? (entry.countEl || (entry.countEl = doc.createElement("span"), entry.metaEl.appendChild(entry.countEl)), entry.countEl.textContent = `×${row.count}`) : entry.countEl && (entry.countEl.remove(), entry.countEl = null), entry.row.message !== row.message && (entry.msgEl.textContent = row.message), Object.assign(entry, { row, ts: row.ts, count: row.count, timeText: time.text, haystack: null });
        } else entry.row = row;
      else {
        let el = template.cloneNode(!0);
        el.setAttribute("data-log-row", row.id);
        let summary = el.firstChild.firstChild, metaEl = summary.firstChild, timeEl = metaEl.firstChild, levelEl = timeEl.nextSibling, scopeEl = levelEl.nextSibling, msgEl = summary.lastChild, time = date(row.ts);
        time.iso && timeEl.setAttribute("datetime", time.iso), timeEl.textContent = time.text, levelEl.setAttribute("data-level", row.level), levelEl.textContent = LEVEL_NAMES[row.level] || "", scopeEl.textContent = row.scope, msgEl.textContent = row.message;
        let countEl = null, detailEl = null;
        row.count > 1 && (countEl = doc.createElement("span"), countEl.textContent = `×${row.count}`, metaEl.appendChild(countEl)), row.kind && (detailEl = doc.createElement("div"), detailEl.className = "lsb-log-detail", detailEl.innerHTML = `<dl><dt>分类</dt><dd>${esc(String(row.kind))}</dd></dl>`, el.appendChild(detailEl)), entry = { el, timeEl, levelEl, scopeEl, msgEl, metaEl, countEl, detailEl, row, ts: row.ts, count: row.count, timeText: time.text, haystack: null, detailStamp: "" }, rowPool.set(row.id, entry);
      }
      let isOpen = expanded.has(row.id);
      return entry.el.open !== isOpen && (entry.el.open = isOpen), isOpen && ensureDetail(entry), entry;
    }, matchesQuery = (row, q) => {
      let entry = rowPool.get(row.id);
      if (entry?.haystack !== null && entry?.haystack !== void 0) return entry.haystack.includes(q);
      let haystack = JSON.stringify([row.message, row.scope, row.event, row.data, row.stack]).toLowerCase();
      return entry && (entry.haystack = haystack), haystack.includes(q);
    }, filterAll = (all) => {
      let since = TIME_WINDOWS[st.time] ? Date.now() - TIME_WINDOWS[st.time] : null, q = st.q ? sanitizeLogText(st.q, 1600).toLowerCase() : "";
      return !st.level && !st.scope && !st.session && since === null && !q ? all : all.filter((row) => (!st.level || row.level === st.level) && (!st.scope || row.scope === st.scope) && (!st.session || row.sessionId === st.session) && (since === null || row.ts >= since) && (!q || matchesQuery(row, q)));
    }, render = () => {
      if (disposed) return;
      timer !== null && (clearTimeout(timer), timer = null);
      let logger = core.logger, queryFn = logger.query;
      if ((dataDirty || cachedAll === null || logger !== cachedLogger || queryFn !== cachedQueryFn) && (cachedAll = logger.query(), cachedLogger = logger, cachedQueryFn = queryFn, dataDirty = !1, rowPool.size > cachedAll.length + 64)) {
        let liveIds = new Set(cachedAll.map((r) => r.id));
        for (let id2 of rowPool.keys()) liveIds.has(id2) || rowPool.delete(id2);
      }
      let all = cachedAll, shown = filterAll(all), health = logger.status();
      if (all !== lastDropdownAll || st.scope !== lastScopeSel || st.session !== lastSessionSel || health.sessionId !== lastSessionId || core.plugins.size !== lastPluginCount) {
        let scopeSet = new Set(core.plugins.keys()), sessionSet = /* @__PURE__ */ new Set([health.sessionId]);
        for (let r of all)
          scopeSet.add(r.scope), sessionSet.add(r.sessionId);
        st.scope && scopeSet.add(st.scope), st.session && sessionSet.add(st.session), options(controls.scope, [["", "全部模块"], ...[...scopeSet].sort().map((s) => [s, s])], st.scope), options(controls.session, [["", "全部会话"], ...[...sessionSet].map((s) => [s, s === health.sessionId ? "当前会话" : s === "legacy" ? "历史迁移" : s])], st.session), lastDropdownAll = all, lastScopeSel = st.scope, lastSessionSel = st.session, lastSessionId = health.sessionId, lastPluginCount = core.plugins.size;
      }
      let nextStatus = `${shown.length} / ${all.length} 条 · ${st.paused ? "已暂停" : "实时"} · 存储${health.persistence === "ok" ? "正常" : "不可用"} · 丢弃 ${health.dropped} 条`;
      if (status.textContent !== nextStatus && (status.textContent = nextStatus), !shown.length) {
        if (!showingEmpty) {
          let empty = doc.createElement("div");
          empty.className = "lsb-empty", empty.textContent = "暂无记录。", rows.replaceChildren(empty), lastRenderedNodes = null, showingEmpty = !0;
        }
        return;
      }
      let nextNodes = new Array(shown.length), same = !showingEmpty && lastRenderedNodes !== null && lastRenderedNodes.length === shown.length;
      for (let i = 0; i < shown.length; i++) {
        let el = getOrUpdateEntry(shown[i]).el;
        nextNodes[i] = el, same && lastRenderedNodes[i] !== el && (same = !1);
      }
      if (same) return;
      let scrollTop = rows.scrollTop, hostScroll = host.scrollTop;
      if (showingEmpty || !rows.firstChild) {
        let frag = doc.createDocumentFragment();
        for (let node of nextNodes) frag.appendChild(node);
        rows.replaceChildren(frag);
      } else {
        let keep = new Set(nextNodes);
        for (let child = rows.firstChild; child; ) {
          let next = child.nextSibling;
          keep.has(child) || rows.removeChild(child), child = next;
        }
        let cursor = rows.firstChild;
        for (let node of nextNodes)
          node === cursor ? cursor = cursor.nextSibling : rows.insertBefore(node, cursor);
      }
      lastRenderedNodes = nextNodes, showingEmpty = !1, rows.scrollTop = scrollTop, host.scrollTop = hostScroll;
    }, schedule = () => {
      dataDirty = !0, !disposed && !st.paused && timer === null && (timer = setTimeout(() => {
        timer = null, render();
      }, 150));
    };
    for (let [key, input] of Object.entries(controls))
      input.value = st[key] || "", input.addEventListener(key === "q" ? "input" : "change", () => {
        disposed || (st[key] = input.value, render());
      });
    rows.addEventListener("toggle", (event) => {
      let detail = event.target;
      if (disposed || !rows.contains(detail) || !detail.hasAttribute("data-log-row")) return;
      let id2 = detail.dataset.logRow;
      if (detail.open) {
        expanded.add(id2);
        let e = rowPool.get(id2);
        e && ensureDetail(e);
      } else expanded.delete(id2);
    }, !0);
    let pauseLabel = () => {
      let label = st.paused ? "恢复实时更新" : "暂停实时更新";
      pause.title = label, pause.setAttribute("aria-label", label), pause.setAttribute("aria-pressed", String(st.paused)), pause.textContent = st.paused ? "▶" : "⏸";
    };
    pause.onclick = () => {
      disposed || (st.paused = !st.paused, pauseLabel(), st.paused ? (timer !== null && (clearTimeout(timer), timer = null), status.textContent = status.textContent.replace("实时", "已暂停")) : (dataDirty = !0, render()));
    };
    let clear = async (errorsOnly) => {
      disposed || !await core.ui.confirm(errorsOnly ? "清空所有会话的错误记录？" : "清空所有会话的全部日志记录？") || disposed || (errorsOnly ? core.clearErrors() : core.logger.clear(), dataDirty = !0, render());
    };
    root.querySelector("[data-clear]").onclick = () => clear(!0), root.querySelector("[data-log-clear-all]").onclick = () => clear(!1);
    let revoke = (url) => {
      clearTimeout(urls.get(url)), urls.delete(url), URL.revokeObjectURL(url);
    }, download = (diagnostic) => {
      if (!disposed)
        try {
          let data = core.logger.export({
            filters: filters(),
            diagnostic,
            environment: { baseVersion: core.version, product: "release", plugins: [...core.plugins.values()].map(({ id: id2, version, state }) => ({ id: id2, version, state })) }
          }), url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
          urls.set(url, setTimeout(() => revoke(url), 4e3));
          let a = doc.createElement("a");
          a.href = url, a.download = `lsb-${diagnostic ? "diagnostic" : "logs"}-${Date.now()}.json`, a.click();
        } catch {
          core.ui.toast("日志导出失败", { type: "error" });
        }
    };
    root.querySelector("[data-export]").onclick = () => download(!1), root.querySelector("[data-log-diagnostic]").onclick = () => download(!0);
    let off = () => {
    }, storageChanged = (e) => {
      (e.key === null || e.key?.startsWith("lsb_base:__core:logs:v1:")) && schedule();
    }, win = doc.defaultView, dispose = () => {
      if (!disposed) {
        disposed = !0, off(), win?.removeEventListener("storage", storageChanged), timer !== null && clearTimeout(timer), timer = null, rowPool.clear(), cachedAll = lastRenderedNodes = null;
        for (let url of [...urls.keys()]) revoke(url);
      }
    };
    try {
      pauseLabel(), render(), off = core.bus.on("core:log-changed", schedule, { owner: uid("__core_log_view") }), win?.addEventListener("storage", storageChanged);
    } catch (error) {
      throw dispose(), error;
    }
    return dispose;
  }

  // src/core/panels/update-tab.js
  var BADGE_TEXT = {
    behind: "有更新",
    equal: "已是最新",
    ahead: "比商店新",
    missing: "未安装",
    invalid: "版本号无效",
    fail: "查询失败",
    unlisted: ""
  };
  function renderUpdateTab(host, core) {
    let wrap = document.createElement("div");
    host.appendChild(wrap);
    let lts = isLtsChannel();
    if (!lts && isExtraChannel()) {
      let version = extraDisplayVersion(core.plugins.get("points-title-workbench-extra")?.version), ver = version ? `<span class="lsb-badge">v${esc(version)}</span>` : "";
      wrap.innerHTML = `<div class="lsb-row" data-script="extra"><div class="lsb-row-main"><div class="lsb-row-name">H₂O Extra ${ver}<span class="lsb-badge">更新状态未知</span></div><div class="lsb-row-desc">未配置 Extra 专用更新来源，无法判断全家桶是否为最新版。请勿与氢、氧或 LTS 同时启用。</div></div></div>`;
      return;
    }
    let gen = 0, inflight = null, byId = (id2) => SCRIPTS.find((s) => s.id === id2), scripts = lts ? { lts: byId("lts") } : { hydrogen: byId("hydrogen"), oxygen: byId("oxygen") }, snapshot2 = () => {
      if (lts) return { lts: { local: ltsDisplayVersion() || VERSION, missing: !1 } };
      let ox = localOxygenVersion([...core.plugins.values()]);
      return { hydrogen: { local: VERSION, missing: !1 }, oxygen: { local: ox, missing: !ox } };
    }, paint = (states, { busy = !1 } = {}) => {
      let loc = snapshot2(), badgeCls = (s) => s === "behind" || s === "fail" || s === "invalid" ? "lsb-badge is-err" : s === "equal" ? "lsb-badge is-on" : "lsb-badge", desc = (id2, st) => {
        let local = loc[id2].local;
        return st?.status ? st.status === "missing" ? "" : st.status === "unlisted" ? "LTS 商店页公布后即可对照" : st.status === "behind" || st.status === "ahead" ? `本地 ${local} · 商店 ${st.store}` : st.status === "equal" ? `本地与商店同为 ${local}` : st.status === "invalid" ? [local, st.store].filter(Boolean).join(" · ") : st.status === "fail" ? st.connect ? id2 === "lts" ? "LTS 需要允许 greasyfork.org 跨域" : "氢需要允许 greasyfork.org 跨域" : "无法读取 Greasy Fork" : "" : local ? `本地 ${local}` : "";
      }, row = (id2) => {
        let st = states[id2] || (loc[id2].missing ? { status: "missing" } : null), local = loc[id2].local, bt = st?.status && BADGE_TEXT[st.status] || "", ver = local ? `<span class="lsb-badge">v${esc(local)}</span>` : "", bd = bt ? `<span class="${badgeCls(st.status)}">${esc(bt)}</span>` : "", d = desc(id2, st), sc = scripts[id2], inst = st && (st.status === "behind" || st.status === "missing") ? `<a class="lsb-btn is-primary" data-install href="${esc(st.status === "missing" ? sc.installUrl : installHref(st.parsed, sc.installUrl))}" target="_blank" rel="noopener noreferrer">打开安装页</a>` : "";
        return `<div class="lsb-row" data-script="${id2}"><div class="lsb-row-main"><div class="lsb-row-name">${esc(sc.label)} ${ver}${bd}</div>${d ? `<div class="lsb-row-desc">${esc(d)}</div>` : ""}</div>${inst}</div>`;
      }, rows = lts ? row("lts") : row("hydrogen") + row("oxygen"), footer = lts ? "安装仍由油猴接管。请只留 LINUX.SB（LTS），不要同时开氢或氧。" : "安装仍由油猴接管；两个都要装，先氢后氧。";
      wrap.innerHTML = `<div class="lsb-actions" style="border:0;padding:0 0 8px;justify-content:flex-start"><button class="lsb-btn is-primary" type="button" data-check${busy ? " disabled" : ""}>${busy ? "查询中…" : "对照 Greasy Fork"}</button></div>${rows}<div class="lsb-row-desc">${footer}</div>`;
      let btn = wrap.querySelector("[data-check]");
      btn && !busy && (btn.onclick = () => run());
    }, loadOne = async (script) => {
      try {
        let parsed = parseStoreScript(await core.net.json(gfJsonUrl(script.gfId), { external: !0 }));
        return parsed ? { parsed } : { error: "read" };
      } catch (e) {
        return { error: /域名未放行|跨域请求被拒绝/.test(String(e?.message || e)) ? "connect" : "read" };
      }
    }, fromLoad = (res, local) => {
      if (res.status !== "fulfilled") return { status: "fail", connect: !1 };
      let v = res.value;
      return v.error ? { status: "fail", connect: v.error === "connect" } : { status: classifyVersion(local, v.parsed.version), store: v.parsed.version, parsed: v.parsed };
    }, run = () => {
      if (lts && !scripts.lts.gfId) {
        paint({ lts: { status: "unlisted" } });
        return;
      }
      if (inflight) return inflight;
      let my = ++gen;
      return inflight = (async () => {
        let loc = snapshot2();
        paint(lts ? {} : { oxygen: loc.oxygen.missing ? { status: "missing" } : null }, { busy: !0 });
        let jobs = lts ? [loadOne(scripts.lts)] : loc.oxygen.missing ? [loadOne(scripts.hydrogen)] : [loadOne(scripts.hydrogen), loadOne(scripts.oxygen)], settled = await Promise.allSettled(jobs);
        if (my !== gen || !wrap.isConnected) return;
        let states = lts ? { lts: fromLoad(settled[0], loc.lts.local) } : { hydrogen: fromLoad(settled[0], loc.hydrogen.local), oxygen: loc.oxygen.missing ? { status: "missing" } : fromLoad(settled[1], loc.oxygen.local) };
        Object.values(states).some((s) => s.status === "fail") && core.log("core", "检查更新查询失败"), paint(states);
      })().finally(() => {
        inflight && my === gen && (inflight = null);
      }), inflight;
    };
    paint(lts ? scripts.lts.gfId ? {} : { lts: { status: "unlisted" } } : { oxygen: snapshot2().oxygen.missing ? { status: "missing" } : null });
  }

  // src/core/panels/plugin-list.js
  var STATE_LABELS = { active: "运行中", disabled: "已停用", error: "出错", skipped: "本页不适用", registered: "等待依赖" }, rowTemplates2 = /* @__PURE__ */ new WeakMap();
  function getRowTemplate2(doc) {
    let tpl = rowTemplates2.get(doc);
    return tpl || (tpl = doc.createElement("div"), tpl.className = "lsb-row", tpl.innerHTML = '<div class="lsb-row-main"><div class="lsb-row-name"> <span class="lsb-badge"></span><span class="lsb-badge"></span></div><div class="lsb-row-desc"></div><div class="lsb-row-desc"></div></div><button class="lsb-btn"></button>', rowTemplates2.set(doc, tpl)), tpl;
  }
  function renderPluginList(host, core) {
    let doc = host.ownerDocument || document;
    if (!core.plugins.size) {
      host._lsbPluginRows = null;
      let empty = doc.createElement("div");
      empty.className = "lsb-empty", empty.textContent = "尚未加载任何插件。安装依附脚本后会自动出现在这里。", host.replaceChildren(empty);
      return;
    }
    let tpl = getRowTemplate2(doc), pool = host._lsbPluginRows || (host._lsbPluginRows = /* @__PURE__ */ new Map()), nextRows = [], sameOrder = host.childElementCount === core.plugins.size, idx = 0;
    for (let rec of core.plugins.values()) {
      let entry = pool.get(rec.id), stateCls = rec.state === "active" ? "lsb-badge is-on" : rec.state === "error" ? "lsb-badge is-err" : "lsb-badge", stateLabel = STATE_LABELS[rec.state] || "", descText = rec.error ? `${rec.description || rec.id} · ${rec.error}` : rec.description || rec.id, btnText = rec.state === "disabled" ? "启用" : "停用", permText = `权限：${rec.permissions.join(" / ")}`, sig = `${rec.name}${rec.version}${rec.state}${descText}${permText}`;
      if (!entry) {
        let row = tpl.cloneNode(!0), main = row.firstChild, nameEl = main.firstChild;
        entry = {
          row,
          nameTextNode: nameEl.firstChild,
          verBadge: nameEl.childNodes[1],
          stateBadge: nameEl.childNodes[2],
          descEl: main.childNodes[1],
          permEl: main.childNodes[2],
          btn: row.lastChild,
          sig: ""
        }, entry.btn.setAttribute("data-plugin-toggle", rec.id), pool.set(rec.id, entry);
      }
      entry.sig !== sig && (entry.nameTextNode.nodeValue = `${rec.name} `, entry.verBadge.textContent = `v${rec.version}`, entry.stateBadge.className !== stateCls && (entry.stateBadge.className = stateCls), entry.stateBadge.textContent !== stateLabel && (entry.stateBadge.textContent = stateLabel), entry.descEl.textContent !== descText && (entry.descEl.textContent = descText), entry.permEl.textContent !== permText && (entry.permEl.textContent = permText), entry.btn.textContent !== btnText && (entry.btn.textContent = btnText), entry.sig = sig), sameOrder && host.children[idx] !== entry.row && (sameOrder = !1), nextRows.push(entry.row), idx++;
    }
    if (pool.size > core.plugins.size) for (let id2 of pool.keys()) core.plugins.has(id2) || pool.delete(id2);
    if (!sameOrder) {
      let frag = doc.createDocumentFragment();
      for (let i = 0; i < nextRows.length; i++) frag.appendChild(nextRows[i]);
      host.replaceChildren(frag);
    }
    host._lsbPluginListBound || (host._lsbPluginListBound = !0, host.addEventListener("click", (e) => {
      let btn = e.target?.closest?.("[data-plugin-toggle]");
      if (!btn || !host.contains(btn)) return;
      let id2 = btn.getAttribute("data-plugin-toggle"), c = host._lsbPluginListCore, rec = c?.plugins.get(id2);
      rec && (rec.state === "disabled" ? c.enable(id2) : c.disable(id2), c.ui.toast("设置已生效，刷新页面后完全应用", { type: "info" }), renderPluginList(host, c));
    })), host._lsbPluginListCore = core;
  }

  // src/core/panels/base-settings.js
  var SCHEMA = {
    rate: { type: "number", label: "请求最小间隔 (ms)", desc: "所有插件共享同一队列，过低会触发站点限流", default: 900 },
    urlPoll: { type: "number", label: "URL 变化轮询 (ms)", desc: "无限滚动时追踪 ?p= 变化；0 = 只靠 popstate 事件", default: 700 },
    launcher: { type: "switch", label: "显示右下角入口按钮", default: !0 },
    debug: { type: "switch", label: "控制台调试输出", default: !1 }
  };
  function renderBaseSettings(host, core) {
    let cur = {
      rate: coreStore.get("rate", 900),
      urlPoll: coreStore.get("urlPoll", 700),
      launcher: coreStore.get("launcher", !0),
      debug: coreStore.get("debug", !1)
    };
    core.ui.buildForm(host, SCHEMA, cur, (v) => {
      coreStore.set("rate", Math.max(200, Number(v.rate) || 900)), coreStore.set("urlPoll", Math.max(0, Number(v.urlPoll) || 0)), coreStore.set("launcher", !!v.launcher), coreStore.set("debug", !!v.debug), core.net.rate = coreStore.get("rate", 900), core.debug = !!v.debug;
    });
    let info = document.createElement("div");
    info.className = "lsb-row-desc", info.style.marginTop = "12px", info.textContent = `页面：${core.snapshot.page.type} · 站点版本：${core.snapshot.version || "未知"} · 身份：${core.snapshot.me.guest ? "访客" : core.snapshot.me.name || `uid ${core.snapshot.me.uid}`} · CSRF：${core.snapshot.csrf ? "已获取" : "无"}`, host.appendChild(info);
  }

  // src/logging/logger.js
  var PREFIX2 = "logs:v1:session:", CLEAR = "logs:v1:clear", ERRORS_CLEAR = "logs:v1:errors-clear", LEGACY = "legacy", READ_FAILED = Symbol("logging read failed"), MISSING = Symbol("missing logging value"), LEVELS = ["debug", "info", "warn", "error"], LIMITS = Object.freeze({ memory: 500, sessionRecords: 200, sessionBytes: 128 * 1024, shards: 8, ttlMs: 7 * 864e5, query: 1e3, recordBytes: 8192, batchMs: 300, dedupMs: 2e3, stormRecords: 100, stormMs: 1e4, data: VALUE_LIMITS }), fallbackSequence = 0;
  function identifier() {
    try {
      if (typeof globalThis.crypto?.randomUUID == "function") return globalThis.crypto.randomUUID();
    } catch {
    }
    return `${Date.now().toString(36)}-${(++fallbackSequence).toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
  var finite3 = (v) => typeof v == "number" && Number.isFinite(v) && v >= 0, timestamp = (v) => finite3(v) && v <= 864e13, generation = (v) => typeof v == "string" && v.length <= 200 ? v : "", order = (a, b) => b.ts - a.ts || b.id.localeCompare(a.id), isArray = (v) => {
    try {
      return Array.isArray(v);
    } catch {
      return !1;
    }
  };
  function matchesSnapshot(raw, snapshot2, overrideUpdatedAt) {
    let nodes = 0, seen = /* @__PURE__ */ new WeakSet(), matches = (value, expected, ordered, isRoot) => {
      if (++nodes > 1e5) return !1;
      if (expected === null || typeof expected != "object") return value === expected;
      if (!value || typeof value != "object" || seen.has(value)) return !1;
      let isArr = Array.isArray(expected);
      if (Array.isArray(value) !== isArr) return !1;
      seen.add(value);
      let proto = Object.getPrototypeOf(value);
      if ((isArr ? proto !== Array.prototype : proto !== null && proto !== Object.prototype) || Object.getOwnPropertySymbols(value).length) return !1;
      if (isArr) {
        let len = expected.length;
        if (value.length !== len) return !1;
        let actualKeys2 = Object.getOwnPropertyNames(value);
        if (actualKeys2.length !== len + 1) return !1;
        let lenDesc = Object.getOwnPropertyDescriptor(value, "length");
        if (!lenDesc || !("value" in lenDesc) || lenDesc.enumerable || ++nodes > 1e5) return !1;
        for (let i = 0; i < len; i++) {
          let key = String(i);
          if (ordered && actualKeys2[i] !== key) return !1;
          let prop = Object.getOwnPropertyDescriptor(value, key);
          if (!prop || !("value" in prop) || !prop.enumerable) return !1;
          let expItem = expected[i];
          if (expItem === null || typeof expItem != "object") {
            if (++nodes > 1e5 || prop.value !== expItem) return !1;
          } else if (!matches(prop.value, expItem, ordered, !1)) return !1;
        }
        return !0;
      }
      let keys = Object.getOwnPropertyNames(expected), actualKeys = Object.getOwnPropertyNames(value), kLen = keys.length;
      if (actualKeys.length !== kLen) return !1;
      if (ordered) {
        for (let i = 0; i < kLen; i++) if (actualKeys[i] !== keys[i]) return !1;
      }
      for (let i = 0; i < kLen; i++) {
        let key = keys[i], prop = Object.getOwnPropertyDescriptor(value, key);
        if (!prop || !("value" in prop) || !prop.enumerable) return !1;
        let expVal = isRoot && key === "updatedAt" && overrideUpdatedAt !== void 0 ? overrideUpdatedAt : expected[key];
        if (expVal === null || typeof expVal != "object") {
          if (++nodes > 1e5 || prop.value !== expVal) return !1;
        } else if (!matches(prop.value, expVal, ordered || key === "data", !1)) return !1;
      }
      return !0;
    };
    try {
      return matches(raw, snapshot2, !1, !0);
    } catch {
      return !1;
    }
  }
  function canonicalString(value) {
    if (value === void 0) return "";
    if (value === null || typeof value != "object") return JSON.stringify(value);
    if (Array.isArray(value)) {
      let out2 = "[";
      for (let i = 0; i < value.length; i++) {
        i > 0 && (out2 += ",");
        let v = value[i];
        out2 += v === void 0 ? "null" : canonicalString(v);
      }
      return out2 + "]";
    }
    let keys = Object.keys(value);
    keys.length > 1 && keys.sort();
    let out = "{", first = !0;
    for (let i = 0; i < keys.length; i++) {
      let k = keys[i], v = value[k];
      v !== void 0 && (first || (out += ","), first = !1, out += JSON.stringify(k) + ":" + canonicalString(v));
    }
    return out + "}";
  }
  function identity(row) {
    let base = `${row.level}${row.scope}${row.event}${row.message}${row.kind ?? ""}${row.phase ?? ""}${row.correlationId ?? ""}`;
    return row.data === void 0 ? base : `${base}${canonicalString(row.data)}`;
  }
  function cloneRecord(row) {
    if (!row || typeof row != "object") return row;
    let out = {
      id: row.id,
      ts: row.ts,
      firstTs: row.firstTs,
      level: row.level,
      scope: row.scope,
      event: row.event,
      message: row.message,
      page: row.page,
      sessionId: row.sessionId,
      count: row.count
    };
    return row.data !== void 0 && (out.data = row.data !== null && typeof row.data == "object" ? clone(row.data) : row.data), row.stack !== void 0 && (out.stack = row.stack), row.where !== void 0 && (out.where = row.where), row.correlationId !== void 0 && (out.correlationId = row.correlationId), row.kind !== void 0 && (out.kind = row.kind), row.phase !== void 0 && (out.phase = row.phase), out;
  }
  function boundRecord(row) {
    if ((row.id.length + row.scope.length + row.event.length + row.message.length + row.page.length + row.sessionId.length + (row.stack?.length || 0) + (row.where?.length || 0) + (row.correlationId?.length || 0) + (row.kind?.length || 0) + (row.phase?.length || 0)) * 6 + 300 + (row.data === void 0 ? 0 : VALUE_LIMITS.bytes + 16) <= LIMITS.recordBytes) return row;
    let size = serializedBytes(row);
    for (let key of ["stack", "where", "message", "kind", "phase", "correlationId", "event", "page", "scope"]) {
      if (size <= LIMITS.recordBytes) return row;
      for (; size > LIMITS.recordBytes && row[key]; )
        row[key] = row[key].slice(0, Math.floor(row[key].length / 2)), size = serializedBytes(row);
    }
    return size > LIMITS.recordBytes && row.data !== void 0 && (row.data = "[truncated]"), row;
  }
  function normalizeRecord(raw, session, now) {
    try {
      let id2 = ownValue(raw, "id"), ts = ownValue(raw, "ts"), firstTs = ownValue(raw, "firstTs"), level = ownValue(raw, "level"), count2 = ownValue(raw, "count");
      if (typeof id2 != "string" || !id2 || id2.length > 240 || !timestamp(ts) || !timestamp(firstTs) || firstTs > ts || ts < now - LIMITS.ttlMs || !LEVELS.includes(level) || level === "debug" || !Number.isSafeInteger(count2) || count2 < 1 || ownValue(raw, "sessionId") !== session) return null;
      for (let key of ["scope", "event", "message", "page"]) if (typeof ownValue(raw, key) != "string") return null;
      let row = {
        id: sanitizeLogText(id2, 240),
        ts,
        firstTs,
        level,
        scope: sanitizeLogText(ownValue(raw, "scope"), 120),
        event: sanitizeLogText(ownValue(raw, "event"), 120),
        message: sanitizeLogText(ownValue(raw, "message"), 1600),
        page: sanitizeLogText(ownValue(raw, "page"), 120),
        sessionId: session,
        count: count2
      }, data = ownValue(raw, "data");
      data !== void 0 && (row.data = sanitizeLogValue(data));
      for (let key of ["stack", "where", "correlationId", "kind", "phase"]) {
        let value = ownValue(raw, key);
        if (value !== void 0 && typeof value != "string") return null;
        value !== void 0 && (row[key] = sanitizeLogText(value, key === "stack" ? 2400 : key === "where" ? 1600 : 120));
      }
      return boundRecord(row);
    } catch {
      return null;
    }
  }
  function hash(text2) {
    let value = 2166136261;
    for (let i = 0; i < text2.length; i++) value = Math.imul(value ^ text2.charCodeAt(i), 16777619);
    return (value >>> 0).toString(36);
  }
  var Logger = class {
    constructor(options = {}) {
      for (let k of ["store", "clock", "context", "onChange", "shouldNotify", "consoleSink", "debug"]) this[`_${k}`] = ownValue(options, k);
      let supplied = ownValue(options, "sessionId");
      Object.defineProperty(this, "sessionId", { value: sanitizeLogText(typeof supplied == "string" && supplied ? supplied : identifier(), 120), enumerable: !0 }), this._rows = /* @__PURE__ */ new Map(), this._recentBySig = /* @__PURE__ */ new Map(), this._identities = /* @__PURE__ */ new WeakMap(), this._shardCache = /* @__PURE__ */ new Map(), this._storm = /* @__PURE__ */ new Map(), this._oldestTs = 1 / 0, this._sequence = 0, this._instanceId = identifier(), this._dropped = 0, this._persistence = "ok", this._clear = this._errorsClear = "", this._pendingClear = this._pendingErrorsClear = this._timer = null, this._dirty = this._legacyPending = this._disposed = this._disposing = this._notifying = this._sinking = this._flushing = !1, this._readGenerations(), this._migrate();
      for (let row of this._loadShards().flatMap((s) => s.records)) {
        if (row.sessionId !== this.sessionId) continue;
        this._rows.set(row.id, row), row.ts < this._oldestTs && (this._oldestTs = row.ts);
        let sig = identity(row);
        this._identities.set(row, sig);
        let prev = this._recentBySig.get(sig);
        (!prev || row.ts >= prev.ts) && this._recentBySig.set(sig, row);
      }
      this._pruneMemory(), this._listen();
    }
    _now() {
      try {
        let v = typeof this._clock == "function" ? this._clock() : Date.now();
        if (timestamp(v)) return v;
      } catch {
      }
      try {
        let v = Date.now();
        if (timestamp(v)) return v;
      } catch {
      }
      return 0;
    }
    _readStore(key, fallback) {
      return typeof this._store.getPersisted == "function" ? this._store.getPersisted(key, fallback) : this._store.get(key, fallback);
    }
    _get(key, fallback = null) {
      try {
        return this._readStore(key, fallback);
      } catch {
        return this._persistence = "unavailable", fallback;
      }
    }
    _set(key, value) {
      try {
        if (this._store.set(key, clone(value)), safeJsonStringify(this._readStore(key)) !== JSON.stringify(value)) throw new Error("Unconfirmed logging write");
        return !0;
      } catch {
        return this._persistence = "unavailable", !1;
      }
    }
    _delete(key) {
      try {
        if (this._store.del(key), this._readStore(key, MISSING) !== MISSING) throw new Error("Unconfirmed logging deletion");
        return !0;
      } catch {
        return this._persistence = "unavailable", !1;
      }
    }
    _pruneShard(key, snapshot2) {
      if (this._pendingClear !== null || this._pendingErrorsClear !== null) return !1;
      let expected = safeJsonStringify(snapshot2);
      if (expected === null) return !1;
      let current = this._get(key, READ_FAILED);
      return current !== READ_FAILED && safeJsonStringify(current) === expected && this._delete(key);
    }
    _keys() {
      try {
        let raw = this._store.keys(), keys = [];
        if (!isArray(raw)) return keys;
        let length = safeArrayLength(raw);
        if (length === null)
          return this._persistence = "unavailable", keys;
        for (let i = 0; i < length; i++) {
          let k = ownValue(raw, String(i));
          typeof k == "string" && k.startsWith(PREFIX2) && keys.push(k);
        }
        return keys;
      } catch {
        return this._persistence = "unavailable", [];
      }
    }
    _readGenerations() {
      let all = this._pendingClear ?? generation(this._get(CLEAR, this._clear)), errors = this._pendingErrorsClear ?? generation(this._get(ERRORS_CLEAR, this._errorsClear));
      if (all !== this._clear && (this._rows.clear(), this._recentBySig.clear(), this._oldestTs = 1 / 0, this._storm.clear(), this._dirty = this._legacyPending = !1, this._clear = all), errors !== this._errorsClear) {
        for (let [id2, row] of this._rows) row.level === "error" && this._rows.delete(id2);
        for (let [sig, row] of this._recentBySig) row.level === "error" && this._recentBySig.delete(sig);
        this._errorsClear = errors;
      }
    }
    _pruneMemory(now = this._now(), scopeOnly = null) {
      let minTs = now - LIMITS.ttlMs;
      if (this._rows.size > LIMITS.memory || this._rows.size > 0 && this._oldestTs < minTs) {
        let rows = [...this._rows.values()].filter((r) => r.ts >= minTs).sort(order).slice(0, LIMITS.memory);
        this._rows = /* @__PURE__ */ new Map();
        let oldest = 1 / 0;
        for (let r of rows)
          this._rows.set(r.id, r), r.ts < oldest && (oldest = r.ts);
        this._oldestTs = oldest;
        for (let [sig, row] of this._recentBySig) this._rows.get(row.id) !== row && this._recentBySig.delete(sig);
      }
      let cutoff = now - LIMITS.stormMs, trimRing = (scope, ring) => {
        for (; ring.len > 0 && ring.buf[ring.head] <= cutoff; )
          ring.head = (ring.head + 1) % LIMITS.stormRecords, ring.len--;
        ring.len === 0 && this._storm.delete(scope);
      };
      if (scopeOnly !== null) {
        let ring = this._storm.get(scopeOnly);
        ring !== void 0 && ring.len > 0 && (ring.buf[ring.head] <= cutoff || ring.len >= LIMITS.stormRecords) && trimRing(scopeOnly, ring);
        return;
      }
      for (let [scope, ring] of this._storm) ring.len > 0 && ring.buf[ring.head] <= cutoff && trimRing(scope, ring);
    }
    _envelope(sessionId, records) {
      let envelope = {
        schemaVersion: 1,
        sessionId,
        clearGeneration: this._clear,
        errorsClearGeneration: this._errorsClear,
        updatedAt: records.length ? Math.max(...records.map((r) => r.ts)) : this._now(),
        records: records.filter((r) => r.level !== "debug").sort((a, b) => -order(a, b)).slice(-LIMITS.sessionRecords)
      }, sizes = envelope.records.map(serializedBytes), size = serializedBytes({ ...envelope, records: [] }) + sizes.reduce((sum, b) => sum + b, 0) + Math.max(0, sizes.length - 1), drop = 0;
      for (; drop < sizes.length && size > LIMITS.sessionBytes; )
        size -= sizes[drop] + (drop < sizes.length - 1 ? 1 : 0), drop++;
      return drop && (envelope.records = envelope.records.slice(drop)), envelope;
    }
    _loadShards({ cloneRecords = !0 } = {}) {
      let now = this._now(), shards = [], snapshots = /* @__PURE__ */ new Map(), cache = /* @__PURE__ */ new Map(), keys = this._keys();
      for (let kIdx = 0; kIdx < keys.length; kIdx++) {
        let key = keys[kIdx], cached = this._shardCache.get(key), rawJson = typeof this._store.getPersistedRaw == "function" ? this._store.getPersistedRaw(key) : void 0;
        if (rawJson !== void 0) {
          if (rawJson === null) continue;
          if (cached && cached.rawJson === rawJson && cached.envelope.clearGeneration === this._clear && cached.envelope.errorsClearGeneration === this._errorsClear && now >= cached.validatedAt && now <= cached.expiresAt) {
            shards.push({ key, ...cloneRecords ? clone(cached.envelope) : cached.envelope }), snapshots.set(key, { ...cached.envelope, updatedAt: cached.sourceUpdatedAt }), cache.set(key, cached);
            continue;
          }
        }
        let raw = rawJson !== void 0 ? (() => {
          try {
            return JSON.parse(rawJson);
          } catch {
            return READ_FAILED;
          }
        })() : this._get(key, READ_FAILED);
        if (raw === READ_FAILED) continue;
        if (cached && cached.envelope.clearGeneration === this._clear && cached.envelope.errorsClearGeneration === this._errorsClear && now >= cached.validatedAt && now <= cached.expiresAt && matchesSnapshot(raw, cached.envelope, cached.sourceUpdatedAt)) {
          shards.push({ key, ...cloneRecords ? clone(cached.envelope) : cached.envelope }), snapshots.set(key, raw), cache.set(key, cached);
          continue;
        }
        let session = ownValue(raw, "sessionId"), all = ownValue(raw, "clearGeneration"), errors = ownValue(raw, "errorsClearGeneration"), rawRows = ownValue(raw, "records"), length = isArray(rawRows) ? safeArrayLength(rawRows) : null;
        if (ownValue(raw, "schemaVersion") !== 1 || typeof session != "string" || !session || session.length > 120 || sanitizeLogText(session, 120) !== session || key !== PREFIX2 + session || typeof all != "string" || typeof errors != "string" || all !== this._clear || !timestamp(ownValue(raw, "updatedAt")) || length === null) {
          this._pruneShard(key, raw);
          continue;
        }
        let records = [];
        for (let i = 0; i < Math.min(length, LIMITS.memory); i++) {
          let row = normalizeRecord(ownValue(rawRows, String(i)), session, now);
          row && (row.level !== "error" || errors === this._errorsClear) && records.push(row);
        }
        if (records = [...new Map(records.sort((a, b) => -order(a, b)).map((r) => [r.id, r])).values()], !records.length) {
          this._pruneShard(key, raw);
          continue;
        }
        let envelope = this._envelope(session, records);
        shards.push({ key, ...envelope }), snapshots.set(key, raw);
        let sourceUpdatedAt = ownValue(raw, "updatedAt");
        matchesSnapshot(raw, envelope, sourceUpdatedAt) && cache.set(key, {
          sourceUpdatedAt,
          rawJson: typeof rawJson == "string" ? rawJson : null,
          envelope: clone(envelope),
          validatedAt: now,
          expiresAt: Math.min(...records.map((r) => r.ts)) + LIMITS.ttlMs
        });
      }
      shards.sort((a, b) => b.updatedAt - a.updatedAt || b.key.localeCompare(a.key));
      for (let shard of shards.slice(LIMITS.shards)) this._pruneShard(shard.key, snapshots.get(shard.key));
      return this._shardCache = new Map(shards.slice(0, LIMITS.shards).filter((s) => cache.has(s.key)).map((s) => [s.key, cache.get(s.key)])), shards.slice(0, LIMITS.shards);
    }
    _notify(row) {
      if (!(this._notifying || this._disposed || this._disposing || typeof this._onChange != "function") && !(typeof this._shouldNotify == "function" && !this._shouldNotify(row))) {
        this._notifying = !0;
        try {
          this._onChange(row ? cloneRecord(row) : null);
        } catch {
        } finally {
          this._notifying = !1;
        }
      }
    }
    _sink(row) {
      if (!this._sinking) {
        this._sinking = !0;
        try {
          if (!(typeof this._debug == "function" ? this._debug() : this._debug)) return;
          let entry = cloneRecord(row);
          typeof this._consoleSink == "function" ? this._consoleSink(entry) : typeof globalThis.console?.log == "function" && globalThis.console.log("[LSB log]", entry);
        } catch {
        } finally {
          this._sinking = !1;
        }
      }
    }
    _schedule() {
      if (!(this._timer !== null || this._disposed))
        try {
          this._timer = setTimeout(() => {
            this._timer = null, this.flush();
          }, LIMITS.batchMs), this._timer?.unref?.();
        } catch {
        }
    }
    write(level, scope, message, data = void 0, meta = {}) {
      if (this._disposed) return null;
      try {
        this._readGenerations();
        let now = this._now(), page = "";
        try {
          page = sanitizeLogText(ownValue(typeof this._context == "function" ? this._context() : {}, "page"), 120);
        } catch {
        }
        let row = {
          id: `${this.sessionId}:${this._instanceId}:${++this._sequence}`,
          ts: now,
          firstTs: now,
          level: LEVELS.includes(level) ? level : "info",
          scope: sanitizeLogText(scope, 120),
          event: sanitizeLogText(ownValue(meta, "event"), 120),
          message: sanitizeLogText(message, 1600),
          page,
          sessionId: this.sessionId,
          count: 1
        };
        if (data !== void 0 && (row.data = sanitizeLogValue(data)), meta && typeof meta == "object") {
          let st = ownValue(meta, "stack");
          st !== void 0 && (row.stack = sanitizeLogText(st, 2400));
          let wh = ownValue(meta, "where");
          wh !== void 0 && (row.where = sanitizeLogText(wh, 1600));
          let ci = ownValue(meta, "correlationId");
          ci !== void 0 && (row.correlationId = sanitizeLogText(ci, 120));
          let kd = ownValue(meta, "kind");
          kd !== void 0 && (row.kind = sanitizeLogText(kd, 120));
          let ph = ownValue(meta, "phase");
          ph !== void 0 && (row.phase = sanitizeLogText(ph, 120));
        }
        let signature = identity(row);
        boundRecord(row), this._identities.set(row, signature), this._pruneMemory(now, row.scope);
        let cached = this._recentBySig.get(signature), dup = cached && this._rows.get(cached.id) === cached && cached.sessionId === this.sessionId && now >= cached.ts && now - cached.ts <= LIMITS.dedupMs ? cached : null, accepted = row;
        if (dup)
          dup.ts = now, dup.count = Math.min(Number.MAX_SAFE_INTEGER, dup.count + 1), boundRecord(dup), accepted = dup;
        else {
          let ring = this._storm.get(row.scope);
          if (ring === void 0 && (ring = { buf: new Float64Array(LIMITS.stormRecords), head: 0, len: 0 }, this._storm.set(row.scope, ring)), ring.len >= LIMITS.stormRecords)
            return this._dropped++, this._notify(null), null;
          if (ring.buf[(ring.head + ring.len) % LIMITS.stormRecords] = now, ring.len++, this._rows.set(row.id, row), now < this._oldestTs && (this._oldestTs = now), this._recentBySig.set(signature, row), this._recentBySig.size > 256)
            for (let [sig, prev] of this._recentBySig) (now - prev.ts > LIMITS.dedupMs || this._rows.get(prev.id) !== prev) && this._recentBySig.delete(sig);
          this._rows.size > LIMITS.memory && this._pruneMemory(now, row.scope);
        }
        row.level !== "debug" && (this._dirty = !0, row.level === "error" && !this._flushing ? this.flush() : this._schedule());
        let snapshot2 = cloneRecord(accepted);
        return this._notify(snapshot2), this._sink(snapshot2), snapshot2;
      } catch {
        return this._dropped++, null;
      }
    }
    forScope(scope, defaults = {}) {
      let fixed = sanitizeLogText(scope, 120), correlationId = ownValue(defaults, "correlationId"), meta = correlationId === void 0 ? {} : { correlationId: sanitizeLogText(correlationId, 120) }, facade = {};
      for (let level of LEVELS) facade[level] = (message, data) => this.write(level, fixed, message, data, meta);
      return facade.child = (options = {}) => this.forScope(fixed, { correlationId: ownValue(options, "correlationId") ?? meta.correlationId }), Object.freeze(facade);
    }
    query(filters = {}) {
      try {
        this._readGenerations(), this._pruneMemory();
        let merged = /* @__PURE__ */ new Map();
        for (let shard of this._loadShards({ cloneRecords: !1 })) {
          let recs = shard.records;
          for (let i = 0; i < recs.length; i++) merged.set(recs[i].id, recs[i]);
        }
        for (let row of this._rows.values()) {
          let prev = merged.get(row.id);
          (!prev || row.ts >= prev.ts) && merged.set(row.id, row);
        }
        let rawLevels = ownValue(filters, "levels"), levels = isArray(rawLevels) ? [] : null, levelLength = levels ? safeArrayLength(rawLevels) : 0;
        if (levels && levelLength !== null) for (let i = 0; i < Math.min(levelLength, 10); i++) {
          let l = ownValue(rawLevels, String(i));
          typeof l == "string" && levels.push(l);
        }
        let scope = ownValue(filters, "scope"), session = ownValue(filters, "sessionId"), since = ownValue(filters, "since"), hasSince = finite3(since), q = sanitizeLogText(ownValue(filters, "q"), 1600).toLowerCase(), qNeedsJson = q ? q.indexOf('"') !== -1 || q.indexOf(",") !== -1 || q.indexOf("[") !== -1 || q.indexOf("]") !== -1 || q.indexOf("\\") !== -1 : !1, requested = ownValue(filters, "limit"), limit = finite3(requested) ? Math.min(Math.floor(requested), LIMITS.query) : LIMITS.query, matched = [];
        for (let row of merged.values())
          if (!(levels && !levels.includes(row.level) || scope !== void 0 && row.scope !== scope || session !== void 0 && row.sessionId !== session || hasSince && row.ts < since)) {
            if (q) {
              if (qNeedsJson) {
                if (!JSON.stringify([row.message, row.scope, row.event, row.data, row.stack]).toLowerCase().includes(q)) continue;
              } else if (!(row.message.toLowerCase().includes(q) || row.scope.toLowerCase().includes(q) || row.event.toLowerCase().includes(q) || (row.stack ? row.stack.toLowerCase().includes(q) : !1) || row.data !== void 0 && JSON.stringify(row.data).toLowerCase().includes(q))) continue;
            }
            matched.push(row);
          }
        matched.sort(order);
        let n = Math.min(matched.length, limit), out = new Array(n);
        for (let i = 0; i < n; i++) out[i] = cloneRecord(matched[i]);
        return out;
      } catch {
        return [];
      }
    }
    clear(options = {}) {
      try {
        this._readGenerations();
        let errorsOnly = ownValue(options, "errorsOnly") === !0, token = identifier();
        if (this._set(errorsOnly ? ERRORS_CLEAR : CLEAR, token) || (this[errorsOnly ? "_pendingErrorsClear" : "_pendingClear"] = token), errorsOnly) {
          for (let [id2, row] of this._rows) row.level === "error" && this._rows.delete(id2);
          for (let [sig, row] of this._recentBySig) row.level === "error" && this._recentBySig.delete(sig);
          this._errorsClear = token;
        } else
          this._rows.clear(), this._recentBySig.clear(), this._oldestTs = 1 / 0, this._storm.clear(), this._clear = token, this._legacyPending = !1;
        this._dirty = !0, this._loadShards(), this.flush(), this._notify(null);
      } catch {
        this._persistence = "unavailable";
      }
    }
    flush() {
      if (this._flushing || this._disposed) return;
      let persistence = this._persistence;
      this._flushing = !0;
      try {
        this._timer !== null && (clearTimeout(this._timer), this._timer = null), this._persistence = "ok";
        for (let [field, key] of [["_pendingClear", CLEAR], ["_pendingErrorsClear", ERRORS_CLEAR]])
          this[field] !== null && this._set(key, this[field]) && (this[field] = null);
        this._readGenerations(), this._pruneMemory();
        let shards = this._loadShards();
        if (this._clear && this._pendingClear === null && this._get("errorlog") !== null && this._delete("errorlog"), this._legacyPending) {
          let imported = [...this._rows.values()].filter((r) => r.sessionId === LEGACY);
          this._set(PREFIX2 + LEGACY, this._envelope(LEGACY, imported)) && this._delete("errorlog") && (this._legacyPending = !1);
        }
        if (this._dirty) {
          let records = new Map((shards.find((s) => s.sessionId === this.sessionId)?.records || []).map((r) => [r.id, r]));
          for (let row of this._rows.values()) row.sessionId === this.sessionId && row.level !== "debug" && records.set(row.id, row);
          let envelope = this._envelope(this.sessionId, [...records.values()]);
          (envelope.records.length ? this._set(PREFIX2 + this.sessionId, envelope) : this._delete(PREFIX2 + this.sessionId)) && (this._dirty = !1);
        }
        this._loadShards();
      } catch {
        this._persistence = "unavailable";
      } finally {
        persistence !== this._persistence && this._notify(null), this._flushing = !1;
      }
    }
    _migrate() {
      try {
        let raw = this._get("errorlog"), length = isArray(raw) ? safeArrayLength(raw) : null;
        if (length === null) return;
        if (this._clear) {
          this._delete("errorlog");
          return;
        }
        let now = this._now(), rows = [];
        for (let i = 0; i < Math.min(length, LIMITS.memory); i++) {
          let old = ownValue(raw, String(i)), ts = ownValue(old, "t"), message = ownValue(old, "msg"), count2 = ownValue(old, "n");
          if (!timestamp(ts) || ts < now - LIMITS.ttlMs || typeof message != "string" || count2 !== void 0 && (!Number.isSafeInteger(count2) || count2 < 1)) continue;
          let kind = sanitizeLogText(ownValue(old, "kind"), 120), row = {
            id: "",
            ts,
            firstTs: ts,
            level: kind === "track" ? "info" : "error",
            scope: sanitizeLogText(ownValue(old, "id") ?? ownValue(old, "source"), 120) || "core",
            event: kind,
            message: sanitizeLogText(message, 1600),
            page: sanitizeLogText(ownValue(old, "page"), 120),
            sessionId: LEGACY,
            kind,
            count: count2 || 1
          };
          for (let key of ["phase", "where", "stack"]) ownValue(old, key) !== void 0 && (row[key] = sanitizeLogText(ownValue(old, key), key === "stack" ? 2400 : key === "where" ? 1600 : 120));
          row.id = `legacy:${i}:${hash(JSON.stringify(row))}`, (row.level !== "error" || !this._errorsClear) && rows.push(boundRecord(row));
        }
        for (let row of rows)
          this._rows.set(row.id, row), row.ts < this._oldestTs && (this._oldestTs = row.ts);
        this._legacyPending = !0, this.flush();
      } catch {
        this._persistence = "unavailable";
      }
    }
    status() {
      return { sessionId: this.sessionId, persistence: this._persistence, dropped: this._dropped, limits: clone(LIMITS) };
    }
    export(options = {}) {
      let result = { schemaVersion: 1, exportedAt: this._now(), sessionId: this.sessionId, status: this.status(), records: this.query(ownValue(options, "filters")) };
      if (result.status = this.status(), ownValue(options, "diagnostic") === !0) {
        let raw = ownValue(options, "environment"), environment = {};
        for (let key of ["baseVersion", "product"]) ownValue(raw, key) !== void 0 && (environment[key] = sanitizeLogText(ownValue(raw, key), 120));
        let plugins = ownValue(raw, "plugins");
        if (isArray(plugins)) {
          environment.plugins = [];
          let length = safeArrayLength(plugins);
          for (let i = 0; length !== null && i < Math.min(length, 200); i++) {
            let plugin = ownValue(plugins, String(i)), safe = {};
            for (let key of ["id", "version", "state"]) ownValue(plugin, key) !== void 0 && (safe[key] = sanitizeLogText(ownValue(plugin, key), 120));
            Object.keys(safe).length && environment.plugins.push(safe);
          }
        }
        result.environment = environment;
      }
      return result;
    }
    _listen() {
      this._pageTarget = globalThis, this._documentTarget = globalThis.document, this._hide = () => this.flush(), this._visibility = () => {
        try {
          this._documentTarget?.visibilityState === "hidden" && this.flush();
        } catch {
        }
      };
      try {
        this._pageTarget.addEventListener?.("pagehide", this._hide);
      } catch {
      }
      try {
        this._documentTarget?.addEventListener?.("visibilitychange", this._visibility);
      } catch {
      }
    }
    dispose() {
      if (!(this._disposed || this._disposing)) {
        if (this._disposing = !0, this.flush(), this._disposed = !0, this._timer !== null) {
          try {
            clearTimeout(this._timer);
          } catch {
          }
          this._timer = null;
        }
        try {
          this._pageTarget.removeEventListener?.("pagehide", this._hide);
        } catch {
        }
        try {
          this._documentTarget?.removeEventListener?.("visibilitychange", this._visibility);
        } catch {
        }
      }
    }
  };

  // src/core.js
  var LOG_EVENTS = /* @__PURE__ */ new Set(["core:log-changed", "core:error-logged", "plugin:error", "core:errors-cleared"]), DOM_EXCEPTION_NAME = Object.getOwnPropertyDescriptor(ownValue(ownValue(globalThis, "DOMException"), "prototype") || {}, "name")?.get, PluginRecord = class {
    constructor(manifest, setup) {
      Object.assign(this, {
        id: manifest.id,
        name: manifest.name || manifest.id,
        version: manifest.version || "0.0.0",
        author: manifest.author || null,
        description: manifest.description || "",
        requires: manifest.requires || {},
        permissions: manifest.permissions || DEFAULT_PERMISSIONS,
        pages: manifest.pages || null,
        provides: manifest.provides || [],
        configSchema: manifest.config || null,
        configTabRenderer: null,
        setup,
        state: "registered",
        error: null,
        disposers: [],
        exports: null,
        abortController: null,
        context: null
      });
    }
  }, Core = class {
    constructor() {
      this.version = VERSION, this.ready = !1, this.debug = !!coreStore.get("debug", !1), this.plugins = /* @__PURE__ */ new Map(), this._pending = /* @__PURE__ */ new Set(), this.snapshot = null, this._createLogger(), Object.defineProperty(this, "_logs", { get: () => this.logs() }), this.bus = new Bus({ onError: (e, info) => {
        LOG_EVENTS.has(info.event) || this._onPluginError(info.owner, e, `event ${info.event}`);
      } }), this.net = new Net({
        rate: coreStore.get("rate", 900),
        log: (m) => this.log("net", m),
        gmRequest: typeof GM_xmlhttpRequest == "function" ? GM_xmlhttpRequest : null
      }), this.actions = new Actions(this.net), this.requestBroker = new RequestBroker({
        transport: (url, opts) => this.net.transport(url, opts),
        snapshot: () => this.snapshot || {},
        origin: this.net.origin,
        trace: (ev) => this._runtimeTrace(ev, "request")
      }), this.actionBroker = new ActionBroker({
        snapshot: () => this.snapshot || {},
        request: (intent) => this.requestBroker.request(intent),
        trace: (ev) => this._runtimeTrace(ev, "action")
      }), this.ui = new UI({
        title: isLtsChannel() ? "LINUX.SB · LTS" : "LINUX.SB · 氢",
        version: isLtsChannel() ? ltsDisplayVersion() || VERSION : VERSION,
        onError: (err, { owner, phase }) => this._onPluginError(owner, err, phase)
      }), this.dom = new DomWatcher(this.bus), this.site = site_exports, this.channel = null, this._bootOff = [];
    }
    log(scope, ...args) {
      let safeArgs = args.map((v) => sanitizeLogText(v));
      return this._writeLog("info", scope, safeArgs.join(" "), { args: safeArgs });
    }
    logs() {
      return this.logger.query({ sessionId: this.logger.sessionId, limit: 500 }).sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id, void 0, { numeric: !0 })).map((row) => ({ ts: row.ts, scope: row.scope, args: Array.isArray(row.data?.args) ? row.data.args : [row.message] }));
    }
    errors() {
      return this.logger.query({ levels: ["error"], limit: 200 }).map((row) => this._legacyError(row));
    }
    clearErrors() {
      this.logger.clear({ errorsOnly: !0 }), this.bus.emit("core:errors-cleared", null, { source: "core" });
    }
    _createLogger() {
      this.logger = new Logger({
        store: coreStore,
        sessionId: this.logger?.sessionId,
        debug: () => this.debug,
        context: () => ({ page: this.snapshot?.page?.type || "?" }),
        shouldNotify: (row) => !this._inLogEmit && !!this.bus && (this.bus.hasListeners("core:log-changed") || row?.level === "error" && (this.bus.hasListeners("core:error-logged") || this.bus.hasListeners("plugin:error"))),
        onChange: (row) => this._onLogChanged(row)
      }), this._loggerDisposed = !1;
    }
    _writeLog(level, scope, message, data, meta) {
      return this._inLogEmit ? null : this.logger.write(level, scope, message, data, meta);
    }
    _legacyError(row) {
      let kind = row.kind || (this.plugins.has(row.scope) ? "module-error" : "uncaught");
      return { t: row.ts, id: row.scope, kind, phase: row.phase || "", msg: row.message, stack: row.stack || "", where: row.where || "", page: row.page, n: row.count };
    }
    _onLogChanged(row) {
      if (this._inLogEmit || !this.bus) return;
      let hasLog = this.bus.hasListeners("core:log-changed"), hasErr = row?.level === "error" && (this.bus.hasListeners("core:error-logged") || this.bus.hasListeners("plugin:error"));
      if (!(!hasLog && !hasErr)) {
        this._inLogEmit = !0;
        try {
          let error = hasErr ? this._legacyError(row) : null;
          hasLog && this.bus.emit("core:log-changed", row, { source: "core" }), error && (this.bus.emit("core:error-logged", error, { source: "core" }), this.bus.emit("plugin:error", { id: error.id, phase: error.phase || error.kind, message: error.msg, n: error.n }, { source: "core" }));
        } finally {
          this._inLogEmit = !1;
        }
      }
    }
    _pluginLogger(rec, context, defaults = {}) {
      let scope = sanitizeLogText(rec.id, 120), correlationId = ownValue(defaults, "correlationId"), meta = correlationId === void 0 ? {} : { correlationId: sanitizeLogText(correlationId, 120) }, facade = {};
      for (let level of ["debug", "info", "warn", "error"]) facade[level] = (message, data) => !context || context.disposed || context.signal.aborted ? null : this._writeLog(level, scope, message, data, level === "error" ? { ...meta, kind: "module-error" } : meta);
      return facade.child = (options = {}) => this._pluginLogger(rec, context, { correlationId: ownValue(options, "correlationId") ?? meta.correlationId }), Object.freeze(facade);
    }
    _runtimeTrace(event, origin) {
      if (!event || typeof event != "object") return;
      let kind = ownValue(event, "kind") || origin, level = "info";
      if (origin === "request")
        kind === "request.start" ? level = "debug" : kind === "request.finish" && ownValue(event, "ok") === !1 ? level = "warn" : kind === "request.error" && ownValue(event, "code") !== "request.aborted" && (level = "error");
      else if (kind === "legacy-error") level = "error";
      else {
        let outcome = ownValue(event, "outcome");
        (outcome === "unknown" || outcome === "failure" || outcome === "not-confirmed") && (level = "warn");
      }
      let correlationId = ownValue(event, "correlationId") ?? ownValue(event, "idempotencyKey"), eventName = origin === "action" ? `action.${kind}` : kind;
      this._writeLog(level, ownValue(event, "owner") || "core", eventName, event, {
        event: eventName,
        ...correlationId === void 0 ? {} : { correlationId },
        ...level === "error" ? { kind: "plugin-error", phase: kind } : {}
      });
    }
    _pushErr(entry) {
      return this._writeLog(entry.kind === "track" ? "info" : "error", entry.id || "core", entry.msg, void 0, {
        event: entry.event || entry.kind,
        kind: entry.kind,
        phase: entry.phase,
        stack: entry.stack,
        where: entry.where
      });
    }
    boot() {
      if (this.ready) return this;
      this._loggerDisposed && this._createLogger(), this.snapshot = snapshot(document, location), this._sealSnapshot(), this.net.setCsrf(this.snapshot.csrf), this.channel = new Channel(this.bus, { store: coreStore }), this.dom.start(document.body), this.ui.ensureBase(), coreStore.get("launcher", !0) && this.ui.mountLauncher(), this._registerCoreTabs(), this._bootOff = [];
      let onErr = (ev) => {
        let msg0 = sanitizeLogText(ownValue(ev, "message") || ev.message);
        /^ResizeObserver loop/i.test(msg0) || this._pushErr({
          kind: "uncaught",
          msg: msg0 || ownValue(ev.error, "message") || "unknown error",
          stack: ownValue(ev.error, "stack"),
          where: sanitizeLogText(ev.filename) + ":" + sanitizeLogText(ev.lineno || 0)
        });
      }, onRej = (ev) => {
        let r = ev.reason;
        isCancellation(r) || this._pushErr({ kind: "rejection", msg: ownValue(r, "message") || r || "unknown rejection", stack: ownValue(r, "stack") });
      };
      return window.addEventListener("error", onErr), window.addEventListener("unhandledrejection", onRej), this._bootOff.push(() => window.removeEventListener("error", onErr), () => window.removeEventListener("unhandledrejection", onRej)), this.ready = !0, this._writeLog("info", "core", `启动 v${VERSION}`, { page: this.snapshot.page.type }, { event: "core.boot" }), this.bus.emit("site:ready", this.snapshot, { sticky: !0, source: "core", raw: !0 }), this._activateAll(), this._watchNavigation(), this;
    }
    _watchNavigation() {
      this.bus.on("dom:posts-added", (posts) => {
        if (!this.bus.hasListeners("topic:posts-added")) return;
        let parsed = new Array(posts.length);
        for (let i = 0; i < posts.length; i++) parsed[i] = parsePost(posts[i]);
        this.bus.emit("topic:posts-added", parsed, { source: "core", raw: !0 });
      }, { owner: "__core" }), this._watchUrl();
    }
    _refreshSnapshot() {
      try {
        this.snapshot = snapshot(document, location, this.snapshot), this._sealSnapshot(), this.net.setCsrf(this.snapshot.csrf);
      } catch {
        try {
          this.snapshot && (this.snapshot.page = detectPage(window.location));
        } catch {
        }
      }
    }
    _sealSnapshot() {
      this.snapshot?.me && deepFreeze(this.snapshot.me), this.snapshot?.forums && deepFreeze(this.snapshot.forums);
    }
    _syncPagePlugins() {
      let type = this.snapshot?.page?.type;
      if (type) {
        for (let rec of this.plugins.values()) {
          if (!rec.pages) continue;
          let inScope = rec.pages.includes(type);
          rec.state === "active" && !inScope ? (this._dispose(rec), rec.state = "skipped", rec.error = `不适用于 ${type} 页`, this._writeLog("info", rec.id, `停用 ${rec.id}`, { page: type, state: "skipped" }, { event: "plugin.skipped" })) : rec.state === "skipped" && inScope && !coreStore.get(`disabled:${rec.id}`, !1) && (rec.state = "registered", rec.error = null, this._pending.add(rec));
        }
        this._activateAll();
      }
    }
    _watchUrl() {
      let lastHref = window.location.href, check = () => {
        window.location.href !== lastHref && (lastHref = window.location.href, this._refreshSnapshot(), this._writeLog("info", "core", `路由 → ${this.snapshot.page.type}`, { page: this.snapshot.page.type }, { event: "route.changed" }), this.bus.emit("route:changed", { href: lastHref, page: clone(this.snapshot.page) }, { source: "core", raw: !0 }), this._syncPagePlugins());
      }, wins = typeof unsafeWindow < "u" && unsafeWindow !== window ? [window, unsafeWindow] : [window];
      for (let w of wins)
        w.addEventListener("popstate", check), w.addEventListener("hashchange", check), this._bootOff.push(() => {
          w.removeEventListener("popstate", check), w.removeEventListener("hashchange", check);
        });
      let iv = Number(coreStore.get("urlPoll", 700));
      iv > 0 && (this._urlTimer = setInterval(check, iv), this._urlTimer?.unref?.());
    }
    shutdown() {
      this.ui.closePanel(), this._urlTimer && clearInterval(this._urlTimer), this._urlTimer = null;
      for (let off of this._bootOff || [])
        try {
          off();
        } catch (e) {
          this._reportError("core", e, "core-error", "shutdown");
        }
      this._bootOff = [], this.bus.offOwner("__core"), this.dom.stop(), this.channel?.close();
      for (let rec of this.plugins.values())
        rec.state === "active" && (this._dispose(rec), rec.state = "registered", this._pending.add(rec));
      this._loggerDisposed || (this._writeLog("info", "core", "shutdown", void 0, { event: "core.shutdown" }), this.logger.dispose(), this._loggerDisposed = !0), this.ready = !1;
    }
    register(manifest, setup) {
      if (!manifest || !manifest.id) throw new Error("register: manifest.id 必填");
      if (typeof setup != "function") throw new Error(`register(${manifest.id}): setup 必须是函数`);
      if (!/^[a-z0-9-]+$/.test(manifest.id)) throw new Error(`register: 非法 id "${manifest.id}"（仅小写字母/数字/连字符）`);
      if (manifest.version && !/^\d+\.\d+\.\d+/.test(manifest.version) && this._writeLog("warn", manifest.id, "插件版本号不符合 semver", { version: manifest.version }, { event: "plugin.version-invalid" }), manifest.config && typeof manifest.config != "object") throw new Error(`register(${manifest.id}): config 必须是对象`);
      if (this.plugins.has(manifest.id))
        return this._writeLog("info", manifest.id, `插件 ${manifest.id} 重复注册，已忽略`, void 0, { event: "plugin.register-duplicate" }), this.plugins.get(manifest.id);
      let rec = new PluginRecord(manifest, setup);
      this.plugins.set(rec.id, rec), this._pending.add(rec);
      let ver = sanitizeLogText(rec.version, 120);
      return this._writeLog("info", rec.id, `注册插件 ${rec.id}@${ver}`, void 0, { event: "plugin.registered" }), this.bus.emit("plugin:registered", { id: rec.id, version: ver }, { source: "core" }), this._ensureConfigTab(rec), this.ready && this._activateAll(), rec;
    }
    _renderConfigForm(rec, host) {
      if (!rec.configSchema) {
        host.innerHTML = '<div class="lsb-empty">该插件未声明配置项。</div>';
        return;
      }
      let store = makeStore(rec.id);
      this.ui.buildForm(host, rec.configSchema, store.config(rec.configSchema), (v) => {
        store.saveConfig(v), this.bus.emit(`config:changed:${rec.id}`, v, { source: "core" });
      });
    }
    _ensureConfigTab(rec) {
      !rec.configSchema || rec._configTabReady || (rec._configTabReady = !0, this.ui.registerTab({ id: rec.id, name: rec.name, order: 50, owner: rec.id, render: (host) => this._renderConfigForm(rec, host) }));
    }
    _activateAll() {
      if (this._pending.size) {
        for (let progressed = !0; progressed && this._pending.size; ) {
          progressed = !1;
          for (let rec of [...this._pending]) {
            if (rec.state !== "registered") {
              this._pending.delete(rec);
              continue;
            }
            let verdict = this._canActivate(rec);
            verdict.ok ? (this._pending.delete(rec), this._activate(rec), progressed = !0) : verdict.fatal && (this._pending.delete(rec), rec.state = verdict.state, rec.error = sanitizeLogText(verdict.reason), this._writeLog("info", rec.id, `跳过 ${rec.id}：${rec.error}`, { state: rec.state }, { event: rec.state === "disabled" ? "plugin.disabled" : "plugin.skipped" }), progressed = !0);
          }
        }
        if (this._pending.size) {
          let waitingIds = new Set([...this._pending].filter((r) => r.state === "registered").map((r) => r.id));
          for (let rec of [...this._pending]) {
            if (rec.state !== "registered") {
              this._pending.delete(rec);
              continue;
            }
            let deps = Object.keys(rec.requires.plugins || {});
            deps.some((d) => waitingIds.has(d)) && (this._pending.delete(rec), rec.state = "error", rec.error = sanitizeLogText(`循环依赖（${deps.join(", ")}）`), this._writeLog("info", rec.id, `跳过 ${rec.id}：${rec.error}`, { state: rec.state }, { event: "plugin.skipped" }));
          }
        }
      }
    }
    _canActivate(rec) {
      if (coreStore.get(`disabled:${rec.id}`, !1)) return { ok: !1, fatal: !0, state: "disabled", reason: "用户已停用" };
      let baseRange = rec.requires.base, legacyBaseBridge = /^\^0\.(?:1|2)\./.test(String(baseRange || "")) && /^2\./.test(VERSION);
      if (baseRange && !satisfies(VERSION, baseRange) && !legacyBaseBridge) return { ok: !1, fatal: !0, state: "error", reason: `需要基座 ${baseRange}，当前 ${VERSION}` };
      if (rec.pages && !rec.pages.includes(this.snapshot.page.type)) return { ok: !1, fatal: !0, state: "skipped", reason: `不适用于 ${this.snapshot.page.type} 页` };
      for (let [dep, range2] of Object.entries(rec.requires.plugins || {})) {
        let d = this.plugins.get(dep);
        if (!d) return { ok: !1, fatal: !1, reason: `等待依赖 ${dep}` };
        if (["error", "disabled", "skipped"].includes(d.state)) return { ok: !1, fatal: !0, state: "error", reason: `依赖 ${dep} 不可用（${d.state}）` };
        if (d.state !== "active") return { ok: !1, fatal: !1, reason: `等待依赖 ${dep} 激活` };
        if (range2 && !satisfies(d.version, range2)) return { ok: !1, fatal: !0, state: "error", reason: `依赖 ${dep} 需要 ${range2}，实际 ${d.version}` };
      }
      return { ok: !0 };
    }
    _activate(rec) {
      rec.abortController = new AbortController(), rec.context = createCapabilityContext({ id: rec.id, permissions: rec.permissions }, { signal: rec.abortController.signal });
      try {
        rec.exports = rec.setup(this._makeApi(rec)) || null, rec.state = "active", this._writeLog("info", rec.id, `激活 ${rec.id}`, void 0, { event: "plugin.activated" }), this.bus.emit("plugin:activated", { id: rec.id, version: sanitizeLogText(rec.version, 120) }, { source: "core" });
      } catch (e) {
        rec.state = "error", rec.error = sanitizeLogText(ownValue(e, "message") || e), this._onPluginError(rec.id, e, "setup"), this._dispose(rec);
      }
    }
    _dispose(rec) {
      try {
        rec.abortController?.abort();
      } catch (e) {
        this._onPluginError(rec.id, e, "abort");
      }
      try {
        rec.context?.dispose();
      } catch (e) {
        this._onPluginError(rec.id, e, "dispose");
      }
      rec.context = null;
      for (let fn of rec.disposers.splice(0))
        try {
          fn();
        } catch (e) {
          this._onPluginError(rec.id, e, "dispose");
        }
      this.bus.offOwner(rec.id), this.dom.offOwner(rec.id);
    }
    disable(id2) {
      let rec = this.plugins.get(id2);
      return rec ? (coreStore.set(`disabled:${id2}`, !0), this._pending.delete(rec), this._dispose(rec), rec.state = "disabled", this._writeLog("info", rec.id, `停用 ${rec.id}`, void 0, { event: "plugin.disabled" }), this.bus.emit("plugin:disabled", { id: id2 }, { source: "core" }), !0) : !1;
    }
    enable(id2) {
      coreStore.del(`disabled:${id2}`);
      let rec = this.plugins.get(id2);
      return rec ? (rec.state === "disabled" && (rec.state = "registered", rec.error = null, this._pending.add(rec), this._activateAll()), !0) : !1;
    }
    _onPluginError(owner, err, phase) {
      return this._reportError(owner, err, "plugin-error", phase);
    }
    _reportError(owner, err, kind = "module-error", phase) {
      return isCancellation(err) ? null : this._pushErr({ kind, id: owner, phase, msg: ownValue(err, "message") || err, stack: ownValue(err, "stack") });
    }
    _makeApi(rec) {
      return createPluginApi(rec, this);
    }
    _registerCoreTabs() {
      for (let [id2, name, order2, fn] of [
        ["__core_logs", "运行日志", 2, renderLogTab],
        ["__core_plugins", "插件", 0, renderPluginList],
        ["__core_settings", "基座设置", 1, renderBaseSettings],
        ["__core_updates", "检查更新", 3, renderUpdateTab]
      ]) this.ui.registerTab({ id: id2, name, order: order2, render: (host) => fn(host, this) });
    }
    _renderLogTab(host) {
      return renderLogTab(host, this);
    }
    _renderUpdateTab(host) {
      return renderUpdateTab(host, this);
    }
    _renderPluginList(host) {
      return renderPluginList(host, this);
    }
    info() {
      return deepFreeze({
        version: VERSION,
        page: this.snapshot?.page,
        plugins: [...this.plugins.values()].map((p) => ({
          id: p.id,
          name: p.name,
          version: p.version,
          state: p.state,
          error: p.error === null ? null : sanitizeLogText(p.error),
          permissions: p.permissions
        })),
        events: this.bus.listEvents(),
        handlers: this.bus.listHandlers()
      });
    }
  };
  function isCancellation(error) {
    if (ownValue(error, "code") === "request.aborted" || ownValue(error, "name") === "AbortError") return !0;
    try {
      return DOM_EXCEPTION_NAME?.call(error) === "AbortError";
    } catch {
      return !1;
    }
  }

  // src/shell/boot.js
  var SHELL_BOOT_STYLE_ID = "lsb-shell-boot-style", SHELL_BOOT_CLASS = "lsb-canvas-boot", SHELL_BOOT_FRAME_ID = "lsb-shell-boot-frame", SHELL_NAVIGATING_CLASS = "lsb-canvas-navigating", CF_ATTR = "data-lsb-cloudflare-challenge", CF_OBS_KEY = "__lsbCloudflareChallengeObserver", CF_DATA_KEY = "__lsbCloudflareDataCfIndex", CF_TITLE = /(?:just a moment|attention required|checking your browser|checking if (?:the )?site connection is secure)/i, CF_BODY = /(?:checking your browser|verify (?:that )?you are human|enable javascript and cookies to continue|performing (?:a )?security (?:check|verification)|complete (?:the )?security check|请完成.{0,12}验证|请进行.{0,12}验证|正在验证|人机验证)/i, NAV_ATTR = "data-lsb-navigation", NAV_GUARD_KEY = "__lsbShellNavigationGuard", BOOT_CSS = `
html.lsb-canvas-boot{background:var(--bg,#f4f5f7)}
#lsb-shell-boot-frame{pointer-events:none}
#lsb-shell-boot-frame > [data-boot="canvas"]{position:fixed;inset:0;z-index:7990;background:var(--bg,#f4f5f7)}
html.lsb-canvas-boot .forum-enhancements-left-fixed,html.lsb-canvas-boot > body > .top,html.lsb-canvas-boot .forum-more-region,html.lsb-canvas-boot aside.sidebar:not(#mobile-menu-drawer):not(.mobile-menu-drawer),html.lsb-canvas-boot .lsb-launcher{display:none!important}
html.lsb-canvas-boot .forum-layout.forum-layout-has-sidebar{display:block!important;grid-template-columns:1fr!important}
html.lsb-canvas-boot main.wrap{max-width:none!important;margin-left:0!important;margin-right:0!important;width:auto!important}
html.lsb-canvas-navigating .forum-enhancements-left-fixed,html.lsb-canvas-navigating > body > .top,html.lsb-canvas-navigating .forum-more-region,html.lsb-canvas-navigating aside.sidebar:not(#mobile-menu-drawer):not(.mobile-menu-drawer),html.lsb-canvas-navigating .lsb-launcher{display:none!important}
`;
  function bootVideoCss(cfg) {
    let conf = cfg || rawGet("lsb_base:skin:__config") || {}, url = String(conf.backgroundVideoUrl || "").trim();
    if (conf.backgroundVideoEnabled !== !0 || !/^https:\/\//i.test(url)) return "";
    try {
      if (new URL(url).protocol !== "https:") return "";
    } catch {
      return "";
    }
    return `
html.lsb-canvas-boot{background-image:url(${JSON.stringify(url)});background-size:cover;background-position:center;background-attachment:fixed}`;
  }
  function isVisibleChallengeCopy(node, doc) {
    let view = doc.defaultView;
    for (let cur = node; cur?.nodeType === 1; cur = cur.parentElement) {
      if (cur.hidden || cur.getAttribute?.("aria-hidden") === "true") return !1;
      let st = view?.getComputedStyle?.(cur);
      if (st && (st.display === "none" || st.visibility === "hidden" || st.visibility === "collapse" || st.opacity === "0")) return !1;
      if (cur === doc.body || !cur.parentElement) break;
    }
    return !0;
  }
  function scanCfSubtree(root, set, verSet) {
    let stack = [root];
    for (; stack.length; ) {
      let cur = stack.pop();
      cur.hasAttributes?.() && (cur.hasAttribute("data-cf-challenge") && set.add(cur), cur.classList?.contains("cf-browser-verification") && verSet.add(cur));
      for (let c = cur.firstElementChild; c; c = c.nextElementSibling) stack.push(c);
    }
  }
  function applyDataCfRecords(state, records) {
    let { set, verSet } = state;
    for (let i = 0; i < records.length; i++) {
      let rec = records[i];
      if (rec.type === "attributes") {
        rec.attributeName === "data-cf-challenge" ? rec.target.hasAttribute("data-cf-challenge") ? set.add(rec.target) : set.delete(rec.target) : rec.attributeName === "class" && (rec.target.classList?.contains("cf-browser-verification") ? verSet.add(rec.target) : verSet.delete(rec.target));
        continue;
      }
      if (rec.type === "childList") {
        let next = records[i + 1];
        if (rec.removedNodes.length === 1 && rec.addedNodes.length === 0 && next?.type === "childList" && next.addedNodes.length === 1 && next.removedNodes.length === 0 && rec.removedNodes[0] === next.addedNodes[0]) {
          i++;
          continue;
        }
        if (rec.removedNodes.length > 0) {
          for (let el of set) el.isConnected || set.delete(el);
          for (let el of verSet) el.isConnected || verSet.delete(el);
        }
        for (let node of rec.addedNodes)
          node.nodeType === 1 && node.id !== "lsb-shell" && node.id !== SHELL_BOOT_FRAME_ID && scanCfSubtree(node, set, verSet);
      }
    }
  }
  function hasDynamicChallengeMarker(doc) {
    let state = doc[CF_DATA_KEY];
    if (!state) {
      let Observer = doc.defaultView?.MutationObserver;
      if (!doc.documentElement || typeof Observer != "function")
        return doc.getElementsByClassName?.("cf-browser-verification")?.length > 0 || !!doc.querySelector?.("[data-cf-challenge]");
      let set = /* @__PURE__ */ new Set(), verSet = /* @__PURE__ */ new Set();
      return scanCfSubtree(doc.documentElement, set, verSet), state = { set, verSet, observer: null }, state.observer = new Observer((records) => applyDataCfRecords(state, records)), state.observer.observe(doc.documentElement, { childList: !0, subtree: !0, attributes: !0, attributeFilter: ["data-cf-challenge", "class"] }), doc[CF_DATA_KEY] = state, set.size > 0 || verSet.size > 0;
    }
    let pending = state.observer.takeRecords();
    return pending.length && applyDataCfRecords(state, pending), state.set.size > 0 || state.verSet.size > 0;
  }
  function hasChallengeMarker(doc) {
    return doc ? doc.getElementById?.("challenge-stage") || doc.getElementById?.("challenge-form") || doc.getElementById?.("challenge-running") || doc.getElementById?.("cf-challenge-running") ? !0 : hasDynamicChallengeMarker(doc) : !1;
  }
  function isCloudflareChallengePage(doc) {
    if (!hasChallengeMarker(doc)) return !1;
    if (CF_TITLE.test(String(doc.title || ""))) return !0;
    for (let node of doc.querySelectorAll('h1, h2, h3, p, [role="heading"], #challenge-error-text, #challenge-body-text, [data-cf-challenge-message]'))
      if (isVisibleChallengeCopy(node, doc) && CF_BODY.test(node.textContent || "")) return !0;
    return !1;
  }
  function readBootConfig() {
    if (rawGet("lsb_base:__core:disabled:skin") === !0) return null;
    let cfg = rawGet("lsb_base:skin:__config");
    return cfg && cfg.shell !== !1 && cfg.uiMode === "ios27" ? cfg : null;
  }
  function ensureBootStyle(doc, cfg = null) {
    let root = doc.documentElement;
    if (!root) return null;
    let style = doc.getElementById(SHELL_BOOT_STYLE_ID);
    if (!style) {
      style = doc.createElement("style"), style.id = SHELL_BOOT_STYLE_ID;
      let parent = doc.head || root;
      parent.insertBefore(style, parent.firstChild);
    }
    let content = BOOT_CSS + bootVideoCss(cfg);
    return style.textContent !== content && (style.textContent = content), style;
  }
  function releaseBootVisualsForChallenge(doc) {
    ensureBootStyle(doc), doc.documentElement?.classList.remove(SHELL_BOOT_CLASS), doc.getElementById(SHELL_BOOT_FRAME_ID)?.remove();
  }
  function bindCloudflareChallengeObserver(doc) {
    if (!doc?.documentElement || doc[CF_OBS_KEY]) return;
    let Observer = doc.defaultView?.MutationObserver;
    if (typeof Observer != "function") return;
    let observer = new Observer((records) => {
      let root = doc.documentElement, was = root.getAttribute(CF_ATTR) === "true";
      if (!(!was && (!records.some((r) => r.type === "childList" && r.addedNodes.length > 0 || r.type === "attributes" && ["id", "class", "data-cf-challenge"].includes(r.attributeName)) || !hasChallengeMarker(doc))) && readBootConfig()) {
        if (isCloudflareChallengePage(doc)) {
          was || root.setAttribute(CF_ATTR, "true"), releaseBootVisualsForChallenge(doc);
          return;
        }
        was && (root.removeAttribute(CF_ATTR), applyShellBoot(doc));
      }
    });
    observer.observe(doc.documentElement, { childList: !0, subtree: !0, characterData: !0, attributes: !0, attributeFilter: ["id", "class", "hidden", "style", "aria-hidden", "data-cf-challenge"] }), doc[CF_OBS_KEY] = observer;
  }
  function unbindCloudflareChallengeObserver(doc) {
    if (doc?.[CF_OBS_KEY]) {
      doc[CF_OBS_KEY].disconnect();
      try {
        delete doc[CF_OBS_KEY];
      } catch {
      }
    }
    let dataCf = doc?.[CF_DATA_KEY];
    if (dataCf) {
      dataCf.observer?.disconnect(), dataCf.set?.clear(), dataCf.verSet?.clear();
      try {
        delete doc[CF_DATA_KEY];
      } catch {
      }
    }
  }
  function isTopicNavigation(anchor, doc) {
    let ElementCtor = doc.defaultView?.Element;
    if (!ElementCtor || !(anchor instanceof ElementCtor) || anchor.hasAttribute("download") || anchor.target && anchor.target !== "_self" || /\bexternal\b/i.test(anchor.rel || "") || anchor.matches("[data-method], [data-confirm]")) return !1;
    let view = doc.defaultView, target;
    try {
      target = new URL(anchor.getAttribute("href") || anchor.href, view?.location?.href || "https://linux.sb/");
    } catch {
      return !1;
    }
    return !!view?.location && target.origin === view.location.origin && /^\/topic\/\d+(?:\/|$)/.test(target.pathname) && target.href !== view.location.href;
  }
  function bindNavigationGuard(doc) {
    if (!doc || doc[NAV_GUARD_KEY]) return;
    let onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      let anchor = event.target?.closest?.("a[href]");
      if (!anchor || !isTopicNavigation(anchor, doc)) return;
      doc.documentElement?.classList.add(SHELL_NAVIGATING_CLASS), doc.documentElement?.setAttribute(NAV_ATTR, "leaving");
      let clear = () => {
        event.defaultPrevented && (doc.documentElement?.classList.remove(SHELL_NAVIGATING_CLASS), doc.documentElement?.removeAttribute(NAV_ATTR));
      };
      typeof queueMicrotask == "function" ? queueMicrotask(clear) : Promise.resolve().then(clear);
    };
    doc.addEventListener("click", onClick, !0), doc[NAV_GUARD_KEY] = onClick;
  }
  function clearShellBoot(doc = document) {
    if (doc?.[NAV_GUARD_KEY]) {
      doc.removeEventListener("click", doc[NAV_GUARD_KEY], !0);
      try {
        delete doc[NAV_GUARD_KEY];
      } catch {
      }
    }
    unbindCloudflareChallengeObserver(doc), doc.getElementById(SHELL_BOOT_STYLE_ID)?.remove(), doc.getElementById(SHELL_BOOT_FRAME_ID)?.remove(), doc.documentElement?.classList.remove(SHELL_BOOT_CLASS, SHELL_NAVIGATING_CLASS), doc.documentElement?.removeAttribute(CF_ATTR), doc.documentElement?.removeAttribute(NAV_ATTR);
  }
  function applyShellBoot(doc = document) {
    let root = doc.documentElement;
    if (!root) return;
    let cfg = readBootConfig();
    if (!cfg) {
      clearShellBoot(doc);
      return;
    }
    if (bindNavigationGuard(doc), bindCloudflareChallengeObserver(doc), isCloudflareChallengePage(doc)) {
      root.setAttribute(CF_ATTR, "true"), releaseBootVisualsForChallenge(doc);
      return;
    }
    if (root.removeAttribute(CF_ATTR), doc.getElementById("lsb-shell")?.getAttribute("data-lsb-canvas-shell") === "true") {
      root.classList.remove(SHELL_BOOT_CLASS), doc.getElementById(SHELL_BOOT_FRAME_ID)?.remove(), ensureBootStyle(doc, cfg);
      return;
    }
    if (root.classList.add(SHELL_BOOT_CLASS), ensureBootStyle(doc, cfg), !doc.getElementById(SHELL_BOOT_FRAME_ID)) {
      let frame = doc.createElement("div");
      frame.id = SHELL_BOOT_FRAME_ID, frame.setAttribute("aria-hidden", "true"), frame.innerHTML = '<div data-boot="canvas"></div>', root.appendChild(frame);
    }
  }
  function watchShellBoot(bus) {
    if (!bus?.on) return;
    let sync = () => applyShellBoot(), syncSkin = (p) => {
      (!p || !p.id || p.id === "skin") && applyShellBoot();
    };
    bus.on("config:changed:skin", sync, { owner: "__shell-boot" }), bus.on("plugin:disabled", syncSkin, { owner: "__shell-boot" }), bus.on("plugin:activated", syncSkin, { owner: "__shell-boot" });
  }

  // src/entry.js
  var inIframe = () => {
    try {
      return window.self !== window.top;
    } catch {
      return !0;
    }
  };
  inIframe() || applyShellBoot();
  var W = typeof unsafeWindow < "u" ? unsafeWindow : window, releaseNativeListCompatibility = inIframe() ? null : installNativeListCompatibility(W);
  function applyQueued(LSB, item) {
    try {
      typeof item == "function" ? item(LSB) : item?.manifest && item.setup && LSB.register(item.manifest, item.setup);
    } catch (e) {
      LSB.__core._reportError(ownValue(ownValue(item, "manifest"), "id") || "core", e, "plugin-error", "queue-registration");
    }
  }
  function install() {
    if (W.LSB && W.LSB.__core) return W.LSB;
    let core = new Core();
    watchShellBoot(core.bus);
    let LSB = {
      __core: core,
      version: VERSION,
      PERMISSIONS,
      register: (manifest, setup) => core.register(manifest, setup),
      get ready() {
        return core.ready;
      },
      info: () => core.info(),
      logs: () => core.logs(),
      errors: () => core.errors(),
      clearErrors: () => core.clearErrors(),
      logging: Object.freeze({
        query: (filters) => core.logger.query(filters),
        status: () => core.logger.status(),
        export: (options = {}) => core.logger.export({
          filters: ownValue(options, "filters"),
          diagnostic: ownValue(options, "diagnostic") === !0,
          environment: {
            baseVersion: core.version,
            product: "release",
            plugins: [...core.plugins.values()].map(({ id: id2, version, state }) => ({ id: id2, version, state }))
          }
        }),
        clear: (options) => ownValue(options, "errorsOnly") === !0 ? core.clearErrors() : core.logger.clear(options)
      }),
      open: (tab) => core.ui.openPanel(tab),
      enable: (id2) => core.enable(id2),
      disable: (id2) => core.disable(id2),
      bus: core.bus
    }, queue = Array.isArray(W.LSB_PLUGINS) ? W.LSB_PLUGINS.slice() : [];
    W.LSB = LSB, W.LSB_PLUGINS = { push(...items) {
      for (let it of items) applyQueued(LSB, it);
      return 0;
    }, length: 0 };
    let deferred = [];
    for (let it of queue)
      it?.manifest && it.setup ? applyQueued(LSB, it) : deferred.push(it);
    let start = () => {
      core.boot(), releaseNativeListCompatibility && core._bootOff.push(releaseNativeListCompatibility);
      for (let it of deferred) applyQueued(LSB, it);
      W.dispatchEvent(new W.CustomEvent("lsb:ready", { detail: { version: VERSION } }));
    };
    return document.body ? start() : document.addEventListener("DOMContentLoaded", start, { once: !0 }), LSB;
  }
  var entry_default = inIframe() ? null : install();
})();

;
(function () {
  'use strict'

  const manifest = {
    id: 'floor-stats', name: '楼层统计', version: '1.0.1',
    description: '统计当前帖各作者楼层数，提供 RPC 与「只看TA」按钮',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'], pages: ['topic'],
    config: {
      topN: { type: 'number', label: '面板显示前 N 名', default: 10 },
      showButton: { type: 'switch', label: '楼层显示「只看TA」按钮', default: true },
    },
  }

  function setup(api) {
    let cfg = api.config(), focusUid = null
    const counts = new Map(), postMeta = new WeakMap()
    api.on('config:changed:floor-stats', () => { cfg = api.config() })

    function absorb(posts) {
      for (const p of posts || []) {
        if (!p.authorId) continue
        if (p.el) postMeta.set(p.el, { uid: p.authorId, name: p.authorName || '' })
        const cur = counts.get(p.authorId) || { uid: p.authorId, name: p.authorName, n: 0 }
        cur.name = p.authorName || cur.name; cur.n++; counts.set(p.authorId, cur)
      }
    }
    absorb(api.snapshot?.topic?.posts)
    api.on('topic:posts-added', absorb)

    api.handle('floorstats:summary', () => ({
      topicId: api.page.id,
      total: [...counts.values()].reduce((s, x) => s + x.n, 0),
      authors: [...counts.values()].sort((a, b) => b.n - a.n),
      generatedAt: Date.now(),
    }))

    api.ui.style('li.post-entry.lsb-dim{display:none}.lsb-only-btn.is-on{color:var(--brand,#5eaaa0);font-weight:600}')
    const authorOf = (li) => {
      const hit = postMeta.get(li) || api.snapshot?._postByEl?.get(li)
      if (hit) {
        const uid = hit.uid ?? hit.authorId
        const name = hit.name ?? hit.authorName ?? ''
        if (uid) return { uid, name }
      }
      let a = null
      const links = li.getElementsByTagName('a')
      for (let i = 0; i < links.length; i++) {
        const href = links[i].getAttribute('href')
        if (href && href.startsWith('/user/')) { a = links[i]; break }
      }
      if (!a) return null
      const uid = Number((a.getAttribute('href').match(/\/user\/(\d+)/) || [])[1])
      const info = { uid: uid || null, name: api.util.text(a) }
      if (info.uid) postMeta.set(li, info)
      return info
    }
    const uidOf = (li) => authorOf(li)?.uid ?? null
    function applyFocus() {
      for (const li of document.querySelectorAll(api.sel.topicPosts)) {
        li.classList.toggle('lsb-dim', focusUid != null && uidOf(li) !== focusUid)
      }
    }

    api.dom.each('li.post-entry', (li) => {
      if (!cfg.showButton) return
      const info = authorOf(li)
      if (!info) return
      const uid = info.uid
      const btn = api.ui.postAction(li, {
        label: '只看TA', title: `${info.name} 的其余楼层将被隐藏`,
        onClick: () => {
          focusUid = focusUid === uid ? null : uid
          btn.textContent = focusUid === uid ? '显示全部' : '只看TA'
          btn.classList.toggle('is-on', focusUid === uid)
          document.querySelectorAll('.lsb-only-btn').forEach((b) => { if (b !== btn) { b.textContent = '只看TA'; b.classList.remove('is-on') } })
          applyFocus()
        },
      })
      btn?.classList.add('lsb-only-btn')
    })

    api.ui.tab({
      name: '楼层统计', order: 50,
      render(host) {
        const sorted = [...counts.values()].sort((a, b) => b.n - a.n), rows = sorted.slice(0, cfg.topN || 10)
        if (!rows.length) { host.innerHTML = '<div class="lsb-empty">本帖还没有可统计的楼层。</div>'; return }
        const total = sorted.reduce((s, x) => s + x.n, 0), max = rows[0].n
        host.innerHTML = `<div class="lsb-row-desc" style="margin-bottom:8px">${api.util.esc(api.snapshot?.topic?.title || '')} · 共 ${total} 楼 / ${counts.size} 人</div>` +
          rows.map((r) => `<div class="lsb-row"><div class="lsb-row-main"><div class="lsb-row-name">${api.util.esc(r.name || 'uid ' + r.uid)} <span class="lsb-badge">${r.n} 楼</span></div><div style="height:4px;background:var(--line-soft,#eee);border-radius:2px;margin-top:5px"><div style="width:${Math.round((r.n / max) * 100)}%;height:100%;background:var(--brand,#5eaaa0);border-radius:2px"></div></div></div><a class="lsb-btn" href="${api.routes.user(r.uid)}" target="_blank">主页</a></div>`).join('')
      },
    })

    return { countOf: (uid) => counts.get(uid)?.n ?? 0 }
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'resume-reading', name: '断点续读', version: '1.0.9',
    description: '记住每帖读到哪层，回来一键续读，未读楼层标 NEW',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      minAsk: { type: 'number', label: '至少读到第几楼才提示续读', default: 3 },
      autoJump: { type: 'switch', label: '同一页时自动跳转（不再弹条）', default: false },
      keepDays: { type: 'number', label: '记录保留天数', default: 120 },
      cap: { type: 'number', label: '最多保存帖子数', default: 500 },
    },
  }

  function setup(api) {
    let cfg = api.config()
    api.on('config:changed:resume-reading', () => { cfg = api.config() })
    const tidOf = () => api.page.id
    const clearMarker = () => api.store.get('positions-cleared', '')
    const validPoint = (f, p) => Number.isSafeInteger(f) && f >= 0 && Number.isSafeInteger(p) && p >= 1
    const floorOf = (li) => {
      const raw = li.getAttribute('data-floor')
      if (raw && /^\d+$/.test(raw)) return Number(raw)
      const m = (li.querySelector('.post-floor')?.textContent || '').match(/#?\s*(\d+)\s*$/)
      return m ? Number(m[1]) : 0
    }

    function loadAll() {
      const all = api.store.get('positions', {})
      return all && typeof all === 'object' && !Array.isArray(all) ? all : {}
    }
    function prune(all) {
      const deadline = Date.now() - cfg.keepDays * 864e5
      const list = Object.entries(all).filter(([, r]) => r?.ts > deadline).sort((a, b) => b[1].ts - a[1].ts).slice(0, Math.max(50, cfg.cap))
      return Object.fromEntries(list)
    }
    function saveRec(rec, tidArg) {
      const t = tidArg || tidOf()
      if (!Number.isSafeInteger(Number(t)) || Number(t) <= 0) return null
      const all = loadAll()
      const old = all[t]
      const oldFloor = Number(old?.f), oldPage = Number(old?.p || 1), floor = Number(rec.f), page = Number(rec.p || 1)
      const keep = validPoint(oldFloor, oldPage) && (!validPoint(floor, page) || oldFloor >= floor)
      if (!keep && !validPoint(floor, page)) return null
      const next = { ...old, ...rec, f: keep ? oldFloor : floor, p: keep ? oldPage : page, ts: Math.max(Number(old?.ts) || 0, rec.ts || Date.now()) }
      if (!next.title && old?.title) next.title = old.title
      if ((old?.observedAt || 0) > (rec.observedAt || 0)) {
        next.observedAt = old.observedAt; next.observedReplies = old.observedReplies
      }
      api.store.set('positions', prune({ ...all, [t]: next }))
      api.emit('changed', { topicId: Number(t) })
      return next
    }
    const load = () => loadAll()[tidOf()] || null

    function records() {
      return Object.entries(prune(loadAll())).flatMap(([id, r]) => {
        const topicId = Number(id), floor = Number(r.f), page = Number(r.p || 1)
        if (!Number.isSafeInteger(topicId) || topicId <= 0 || !Number.isSafeInteger(floor) || floor < 0
          || !Number.isSafeInteger(page) || page < 1 || !Number.isFinite(Number(r.ts))) return []
        const href = api.routes.topic(topicId, page) + (floor > 0 ? `${page > 1 ? '&' : '?'}floor=${floor}` : '')
        return [{ topicId, title: typeof r.title === 'string' ? r.title : '', floor, page, updatedAt: Number(r.ts), source: 'resume-reading', href, ...(Number.isSafeInteger(r.observedReplies)&&r.observedReplies>=0&&Number.isFinite(r.observedAt)?{observedReplies:r.observedReplies,observedAt:r.observedAt}:{}) }]
      }).sort((a, b) => b.updatedAt - a.updatedAt || b.topicId - a.topicId)
    }
    api.handle('resume-reading:list', records)
    api.handle('resume-reading:get', ({ topicId } = {}) => records().find((r) => r.topicId === Number(topicId)) || null)

    function startTopic() {
      const topicId = api.page.id, page = api.page.page || 1, title = api.snapshot?.topic?.title || ''
      const marker = clearMarker(), disposers = [], own = (fn) => disposers.push(fn), hideTimers = new Set(), hiding = new WeakSet()
      let alive = true, curFloor = 0, dirty = false
      const saveHere = rec => marker === clearMarker() ? saveRec({ title, ...rec }, topicId) : null

      function throttle(fn, wait) {
        let t = null, last = 0
        own(() => clearTimeout(t))
        return () => {
          if (!alive) return
          const rem = wait - (Date.now() - last)
          if (rem <= 0) { clearTimeout(t); t = null; last = Date.now(); fn() }
          else if (!t) t = setTimeout(() => { t = null; last = Date.now(); if (alive) fn() }, rem)
        }
      }
      const flush = () => { if (!dirty) return; dirty = false; saveHere({ f: curFloor, p: page }) }
      const flushLater = throttle(flush, 1200)

      function lastVisibleFloor() {
        let max = 0
        for (const li of document.querySelectorAll('li.post-entry')) {
          const r = li.getBoundingClientRect?.() || { top: 0, height: 0, width: 0 }
          if (!r.height && !r.width) continue
          if (r.top <= window.innerHeight * 0.72) { const f = floorOf(li); if (f > max) max = f }
          else break
        }
        return max
      }
      const onScroll = throttle(() => {
        const f = lastVisibleFloor()
        if (f > curFloor) { curFloor = f; dirty = true; flushLater() }
        if (valid && f > 0) scheduleHideUpTo(f)
      }, 600)
      const onVisibility = () => { if (document.hidden) flush() }

      const saved = loadAll()[topicId] || null
      const valid = saved && saved.f >= (cfg.minAsk || 3)
      curFloor = Number(saved?.f) || 0
      const observedTopic=api.snapshot?.topic
      const observed=Number(observedTopic?.id)===Number(topicId)?observedTopic.replies:null
      const observation=Number.isSafeInteger(observed)&&observed>=0?{observedReplies:observed,observedAt:Date.now()}:{}
      saveHere({ f: saved?.f || 0, p: saved?.p || page, ...observation })

      api.ui.style(
        '.lsb-new{display:inline-block;margin-left:6px;font-size:10px;font-weight:700;color:#fff;background:var(--brand,#5eaaa0);border-radius:4px;padding:1px 5px;vertical-align:middle;line-height:1.3}' +
        'li.post-entry.lsb-flash{background:var(--warning-soft,#fff3d6)!important;transition:background 1.4s ease}' +
        '.lsb-resume-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:64px;z-index:99997;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:var(--panel,#fff);border:1px solid var(--line,#ddd);color:var(--text,#222);font-size:13px;box-shadow:0 6px 20px var(--shadow-medium,rgba(0,0,0,.2))}' +
        '.lsb-resume-bar .lsb-btn{white-space:nowrap}',
      )

      const newAnchor = (li) => [...li.querySelectorAll('.post-user-group')].find((g) => g.classList.contains('user-uid-badge') || /^UID\b/i.test((g.textContent || '').trim())) || li.querySelector('a.post-title.post-author')
      function setUnread(li, unread) {
        li.classList.toggle('lsb-unread', unread)
        let badge = li.querySelector('.lsb-new')
        if (!unread) { badge?.remove(); return }
        if (!badge) { badge = document.createElement('span'); badge.className = 'lsb-new'; badge.textContent = 'NEW' }
        const anchor = newAnchor(li)
        if (anchor) { if (badge.previousElementSibling !== anchor) anchor.after(badge) }
        else if (!li.contains(badge)) li.appendChild(badge)
      }
      function scheduleHideUpTo(readFloor) {
        for (const li of document.querySelectorAll('li.post-entry.lsb-unread')) {
          const f = floorOf(li)
          if (!(f > 0) || f > readFloor || hiding.has(li)) continue
          hiding.add(li)
          const t = setTimeout(() => { hideTimers.delete(t); setUnread(li, false) }, 5000)
          hideTimers.add(t)
        }
      }
      function markUnread(fromFloor) {
        let n = 0
        for (const li of document.querySelectorAll(api.sel.topicPosts)) {
          const unread = floorOf(li) > fromFloor
          setUnread(li, unread)
          if (unread) n++
        }
        return n
      }
      const markNode = (li) => { if (valid) setUnread(li, floorOf(li) > saved.f) }
      const unreadCount = valid ? markUnread(saved.f) : 0
      window.addEventListener('scroll', onScroll, { passive: true })
      window.addEventListener('pagehide', flush)
      document.addEventListener('visibilitychange', onVisibility)
      own(() => {
        window.removeEventListener('scroll', onScroll)
        window.removeEventListener('pagehide', flush)
        document.removeEventListener('visibilitychange', onVisibility)
        for (const t of hideTimers) clearTimeout(t)
        hideTimers.clear(); flush()
        for (const li of document.querySelectorAll('li.post-entry.lsb-unread, li.post-entry.lsb-flash')) { setUnread(li, false); li.classList.remove('lsb-flash') }
      })
      onScroll()

      function floorEl(floor) {
        const n = Number(floor)
        if (!Number.isFinite(n) || n <= 0) return document.querySelector('li.post-entry:not([data-floor])') || document.querySelector(`${api.sel.postEntry}:first-child`) || document.querySelector(api.sel.postEntry)
        return document.querySelector(`${api.sel.postEntry}[data-floor="${n}"]`) || [...document.querySelectorAll(api.sel.postEntry)].find((li) => floorOf(li) === n) || null
      }
      function jump(floor) {
        const el = floorEl(floor)
        if (!el) { api.ui.toast(`#${floor} 楼不在当前页`, { type: 'error' }); return false }
        try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }) } catch { /* jsdom */ }
        el.classList.add('lsb-flash')
        const t = setTimeout(() => { hideTimers.delete(t); el.classList.remove('lsb-flash') }, 1800)
        hideTimers.add(t)
        return true
      }

      if (valid) {
        const samePage = saved.p === page
        if (samePage && cfg.autoJump) jump(saved.f)
        else {
          const bar = document.createElement('div'), info = document.createElement('span'), go = document.createElement('button'), no = document.createElement('button')
          bar.className = 'lsb-resume-bar'
          info.textContent = `上次读到 #${saved.f}${unreadCount ? ` · 还有 ${unreadCount} 层没看` : ''}${samePage ? '' : ` · 在第 ${saved.p} 页`}`
          go.className = 'lsb-btn is-primary'; go.textContent = samePage ? '接着看' : `去第 ${saved.p} 页`
          go.onclick = () => { if (marker === clearMarker()) { if (samePage) jump(saved.f); else window.location.assign(api.routes.topic(topicId, saved.p)) } bar.remove() }
          no.className = 'lsb-btn'; no.textContent = '忽略'; no.onclick = () => bar.remove()
          bar.append(info, go, no); document.body.appendChild(bar)
          const autoHide = setTimeout(() => bar.remove(), 15000)
          own(() => { clearTimeout(autoHide); bar.remove() })
        }
      }

      return {
        marker, jump, markNode, unreadCount,
        saveFloor: (f) => { if (!alive) return null; curFloor = Math.max(curFloor, f); return saveHere({ f, p: page }) },
        markCount: () => markUnread(curFloor || (saved ? saved.f : 0)),
        dispose() { alive = false; for (const fn of disposers.splice(0)) fn() },
      }
    }

    let session = null, sessionKey = ''
    function syncTopic() {
      const key = api.page.type === 'topic' ? `${api.page.id}:${api.page.page || 1}` : ''
      if (key === sessionKey) return
      session?.dispose(); session = null; sessionKey = key
      if (key) session = startTopic()
    }
    syncTopic()
    api.on('route:changed', syncTopic)
    api.dom.each('li.post-entry', (li) => session?.markNode(li))
    api.onDispose(() => { session?.dispose(); session = null })
    let seenClear
    function observeClear({ marker } = {}) {
      if (!marker || marker === seenClear || marker !== clearMarker()) return
      seenClear = marker
      if (session && session.marker !== marker) { session.dispose(); session = null }
      api.emit('changed', {})
    }
    api.tabs?.on?.('cleared', observeClear)

    const timeAgo = (ts) => {
      const s = Math.max(1, (Date.now() - ts) / 1000)
      return s < 3600 ? `${Math.floor(s / 60)} 分钟前` : s < 86400 ? `${Math.floor(s / 3600)} 小时前` : `${Math.floor(s / 86400)} 天前`
    }

    api.ui.tab({
      name: '阅读历史', order: 60,
      render(host) {
        const all = loadAll(), rows = Object.entries(all).sort((a, b) => b[1].ts - a[1].ts).slice(0, 30)
        if (!rows.length) { host.innerHTML = '<div class="lsb-empty">还没有阅读记录。</div>'; return }
        host.innerHTML = `<div class="lsb-row-desc" style="margin-bottom:8px">共 ${Object.keys(all).length} 帖有记录（上限 ${cfg.cap}）</div>` +
          rows.map(([id, r]) => `<div class="lsb-row"><div class="lsb-row-main"><a class="lsb-row-name" href="${api.routes.topic(Number(id), r.p || 1)}">${api.util.esc(r.title || '帖子 #' + id)}</a><div class="lsb-row-desc">读到 #${r.f} · ${r.p > 1 ? `第 ${r.p} 页 · ` : ''}${timeAgo(r.ts)}</div></div></div>`).join('')
        const clear = document.createElement('button')
        clear.className = 'lsb-btn'; clear.textContent = '清空全部记录'; clear.style.marginTop = '10px'
        clear.onclick = async () => {
          if (!await api.ui.confirm('确定清空所有阅读记录？不可恢复。重新打开帖子后才会记录新位置。')) return
          if (api.signal?.aborted) return
          const marker = Date.now().toString(36) + ':' + Math.random().toString(36).slice(2)
          try {
            api.store.set('positions-cleared', marker)
            if (clearMarker() !== marker) throw new Error('clear marker not saved')
            api.store.set('positions', {})
            if (Object.keys(loadAll()).length) throw new Error('positions not cleared')
          } catch {
            api.ui.toast('无法清空阅读记录，请检查本地存储后重试。', { type: 'error' })
            return
          }
          observeClear({ marker }); api.tabs?.post?.('cleared', { marker })
          api.ui.toast('已清空', { type: 'success' })
          if (host.isConnected) api.ui.showTab('resume-reading')
        }
        host.appendChild(clear)
      },
    })

    api.handle('resume-reading:debug', () => ({
      load, saveRec, all: loadAll, saveFloor: (f) => session?.saveFloor(f),
      barVisible: () => !!document.querySelector('.lsb-resume-bar'),
      markCount: () => session?.markCount() || 0, unreadCount: session?.unreadCount || 0,
      jump: (floor) => session?.jump(floor) || false,
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'read-mark', name: '已读置灰', version: '1.0.7',
    description: '看过的帖子在列表中变灰；读到当前评论数后清理站点未读提示',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      dim: { type: 'select', label: '置灰强度', default: '中', options: ['轻', '中', '重'] },
      keepDays: { type: 'number', label: '记录保留天数', default: 180 },
      cap: { type: 'number', label: '最多保存帖子数', default: 3000 },
    },
  }

  function setup(api) {
    let cfg = api.config(), topicSeenPosts = new Set(), repaintTimer = null
    api.on('config:changed:read-mark', () => { cfg = api.config(); restyle() })

    const loadAll = () => api.store.get('marks', {}) || {}
    function prune(all) {
      const deadline = Date.now() - cfg.keepDays * 864e5
      return Object.fromEntries(Object.entries(all).filter(([, r]) => r.ts > deadline).sort((a, b) => b[1].ts - a[1].ts).slice(0, Math.max(100, cfg.cap)))
    }
    const save = (all) => api.store.set('marks', prune(all))
    function markSeen(tid, w, r) {
      if (tid == null) return null
      const all = loadAll(), prev = all[tid] || {}
      const rec = { ts: Date.now(), w: Math.max(prev.w || 0, w || 0), r: r != null ? r : prev.r }
      all[tid] = rec; save(all)
      return rec
    }

    function markOpenTopic(useSnapshot = false) {
      if (api.page.type !== 'topic') { topicSeenPosts = new Set(); return }
      const tid = api.page.id
      const posts = api.dom.posts()
      topicSeenPosts = new Set()
      for (let i = 0; i < posts.length; i++) {
        const pid = Number((posts[i].id || '').match(/^post-(\d+)$/)?.[1] || 0)
        if (pid) topicSeenPosts.add(pid)
      }
      let topic = useSnapshot && api.snapshot?.topic && api.snapshot.page?.type === 'topic' && api.snapshot.page?.id === tid ? api.snapshot.topic : null
      if (!topic) {
        try { topic = api.parse.topic(document) } catch { /* fallback */ }
        if (!topic) topic = api.snapshot?.topic || null
      }
      markSeen(tid, Math.max(0, ...(topic?.posts || []).map((p) => p.ts || 0)), topic?.replies != null ? topic.replies : null)
    }
    markOpenTopic(true)
    api.on('topic:posts-added', (posts) => {
      if (api.page.type !== 'topic' || !posts.length) return
      const tid = api.page.id, fresh = posts.filter((p) => p.postId && !topicSeenPosts.has(p.postId))
      for (const p of posts) if (p.postId) topicSeenPosts.add(p.postId)
      if (!fresh.length) return
      const prev = loadAll()[tid]
      markSeen(tid, Math.max(0, ...fresh.map((p) => p.ts || 0)), prev?.r != null ? prev.r + fresh.length : null)
    })

    const DIM = { 轻: 0.7, 中: 0.55, 重: 0.35 }
    const LIST_ITEMS = api.sel?.listItems || 'ul.post-list > li.post-item:not(.post-entry):not(.topic-collections-collection-row)'
    const isReadAt = (rec, it) => (it.replies != null && rec.r != null ? it.replies <= rec.r : it.lastActiveTs != null && rec.w != null ? it.lastActiveTs <= rec.w : true)

    function restyle() {
      let el = document.getElementById('lsb-read-mark-style')
      if (!el) { el = document.createElement('style'); el.id = 'lsb-read-mark-style'; document.head.appendChild(el) }
      el.textContent = `li.post-item.lsb-seen{opacity:${DIM[cfg.dim] ?? 0.55}}li.post-item.lsb-seen .post-title{color:var(--text-soft,#6b7280)}li.post-item.lsb-seen img{filter:grayscale(.8)}`
    }
    restyle()

    function paint(li, all) {
      let href = ''
      const titles = li.getElementsByClassName('post-title')
      for (let i = 0; i < titles.length; i++) {
        const a = titles[i]
        if (a.tagName === 'A' && !a.classList.contains('post-author')) { href = a.getAttribute('href') || ''; break }
      }
      const id = /\/topic_collection\//.test(href) ? null : Number(href.match(/\/topic\/(\d+)/)?.[1])
      const rec = id && all[id], it = rec && api.parse.listItem(li), seen = !!it && it.id === id
      li.classList.toggle('lsb-seen', seen)
      if (seen && isReadAt(rec, it)) {
        const notices = li.getElementsByClassName('unread-topic-notice')
        for (let i = notices.length - 1; i >= 0; i--) if (notices[i].tagName === 'A') notices[i].remove()
        li.classList.remove('lsb-live-bumped')
      }
    }

    function paintTopic(id) {
      const tid = Number(id)
      if (!Number.isSafeInteger(tid) || tid <= 0) return
      let all
      for (const title of document.querySelectorAll(`a.post-title:not(.post-author)[href*="/topic/${tid}"]`)) {
        const li = title.closest('li.post-item')
        if (!li?.matches(LIST_ITEMS) || li.querySelector('a.post-title:not(.post-author)') !== title) continue
        if (Number(title.getAttribute('href').match(/\/topic\/(\d+)/)?.[1]) === tid) paint(li, all ||= loadAll())
      }
    }

    function hasAnyMark(all) {
      for (const k in all) if (Object.prototype.hasOwnProperty.call(all, k)) return true
      return false
    }

    function paintRows(items, preFiltered = false) {
      const all = loadAll()
      if (!hasAnyMark(all) && document.getElementsByClassName('lsb-seen').length === 0) return
      for (let i = 0; i < items.length; i++) {
        const li = items[i]
        if (li.isConnected && (preFiltered || li.matches(LIST_ITEMS))) paint(li, all)
      }
    }
    const paintAll = () => paintRows(api.dom.items(), true)

    api.on('dom:list-added', paintRows)
    paintAll()
    api.on('route:changed', () => {
      markOpenTopic()
      if (repaintTimer !== null) clearTimeout(repaintTimer)
      repaintTimer = setTimeout(() => { repaintTimer = null; paintAll() }, 50)
    })
    api.onDispose(() => { if (repaintTimer !== null) clearTimeout(repaintTimer); repaintTimer = null })
    api.on('live-feed:list-row-updated', ({ id } = {}) => paintTopic(id))

    api.ui.configTab({
      name: '已读置灰', order: 40,
      render(host) {
        const total = Object.keys(loadAll()).length
        host.insertAdjacentHTML('beforeend', '<div style="height:10px"></div>')
        const info = document.createElement('div')
        info.className = 'lsb-row-desc'; info.style.marginBottom = '10px'
        info.textContent = `本地已记录 ${total} 帖。已读到当前评论数时清理站点未读提示；置灰只改外观。`
        const clear = document.createElement('button')
        clear.className = 'lsb-btn'; clear.textContent = '清空全部已读记录（全部恢复原色）'
        clear.onclick = async () => {
          if (await api.ui.confirm('清空全部已读记录？列表将恢复未读外观。')) { api.store.set('marks', {}); paintAll(); api.ui.showTab('read-mark') }
        }
        host.append(info, clear)
      },
    })

    api.handle('read-mark:debug', () => ({
      all: loadAll, seen: (id) => !!loadAll()[Number(id)], rec: (id) => loadAll()[Number(id)] || null,
      mark: (id, w, r) => markSeen(Number(id), w, r),
      forget: (id) => { const a = loadAll(); delete a[Number(id)]; save(a) },
      clear: () => api.store.set('marks', {}),
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const KEY = 'lsb_base:home-return:target', MAX_PAGES = 20
  const manifest = {
    id: 'home-return', name: '首页回位', version: '1.0.2',
    description: '回首页时滚到上次点进的那条帖；回成功一次后刷新不再跳',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: { enabled: { type: 'switch', label: '回首页时回到上次点进的帖', default: true } },
  }

  function setup(api) {
    let cfg = api.config(), scheduled = 0, inflight = null, restoreGen = 0, activeAbort = null, disposed = false
    const watches = new Set()
    api.on('config:changed:home-return', () => { cfg = api.config(); if (!cfg.enabled) cancelRestore() })

    const topicIdFrom = (href) => Number(String(href || '').match(/\/topic\/(\d+)/)?.[1] || 0)
    const onHome = () => { try { return api.parse.detectPage(location).type === 'home' } catch { return api.page.type === 'home' } }
    const read = () => {
      try { const r = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return r && Number.isFinite(r.tid) && r.tid > 0 ? r : null }
      catch { return null }
    }
    const write = (tid, offset) => { try { sessionStorage.setItem(KEY, JSON.stringify({ tid, offset, ts: Date.now() })) } catch { /* ignore */ } }
    const clear = () => { try { sessionStorage.removeItem(KEY) } catch { /* ignore */ } }
    function findHomeListUl() {
      for (const ul of document.querySelectorAll(api.sel.listUl)) {
        if (ul.classList.contains('topic-post-list') || ul.classList.contains('node-node-list')) continue
        if (ul.querySelector('li.post-entry')) continue
        return ul
      }
      return null
    }
    const findItem = (tid, scope = findHomeListUl()) =>
      scope ? [...scope.querySelectorAll(':scope > li.post-item')].find((li) => !li.classList.contains('post-entry') && topicIdFrom(li.querySelector('a.post-title')?.getAttribute('href')) === tid) || null : null

    function cancelRestore() {
      restoreGen += 1
      if (scheduled) { window.clearTimeout(scheduled); scheduled = 0 }
      if (activeAbort) { try { activeAbort.abort() } catch { /* ignore */ } activeAbort = null }
    }

    function isHomeContext(gen, startHref, targetUl) {
      return !disposed && cfg.enabled && gen === restoreGen && onHome() && location.href === startHref
        && !!targetUl?.isConnected && !targetUl.classList.contains('topic-post-list')
        && !targetUl.querySelector('li.post-entry') && findHomeListUl() === targetUl
    }

    function applyScroll(li, offset) {
      const y = Math.max(0, li.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0) - (Number.isFinite(offset) ? offset : 0))
      try { window.scrollTo(0, y) } catch { /* jsdom */ }
    }

    async function loadNext(page, ctx) {
      if (!isHomeContext(ctx.gen, ctx.startHref, ctx.ul)) return 0
      const url = new URL(ctx.startHref)
      url.searchParams.set('p', String(page))
      const opts = ctx.signal ? { signal: ctx.signal } : undefined
      const doc = await api.net.doc(`${url.pathname}${url.search}`, opts)
      if (!isHomeContext(ctx.gen, ctx.startHref, ctx.ul)) return 0
      const ul = ctx.ul
      const seen = new Set([...ul.querySelectorAll(':scope > li.post-item')].map((li) => topicIdFrom(li.querySelector('a.post-title')?.getAttribute('href'))))
      let added = 0
      for (const li of doc.querySelectorAll(api.sel.listItems)) {
        const id = topicIdFrom(li.querySelector('a.post-title')?.getAttribute('href'))
        if (!id || seen.has(id)) continue
        seen.add(id); ul.appendChild(document.importNode(li, true)); added += 1
      }
      return added
    }

    async function restore() {
      if (disposed || !cfg.enabled || !onHome()) return false
      const rec = read()
      if (!rec) return false
      const ul = findHomeListUl()
      if (!ul) return false
      const gen = ++restoreGen
      if (activeAbort) { try { activeAbort.abort() } catch { /* ignore */ } activeAbort = null }
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      activeAbort = controller
      const startHref = location.href
      const ctx = { gen, startHref, ul, signal: controller?.signal }
      try {
        let el = findItem(rec.tid, ul)
        if (!el) {
          let page = Number(api.page.page) || 1
          for (let i = 0; i < MAX_PAGES; i++) {
            if (!isHomeContext(gen, startHref, ul)) return false
            let added = 0
            try { added = await loadNext(++page, ctx) } catch { break }
            if (!isHomeContext(gen, startHref, ul)) return false
            el = findItem(rec.tid, ul)
            if (el || !added) break
          }
        }
        if (!el || !isHomeContext(gen, startHref, ul)) return false
        applyScroll(el, rec.offset); clear()
        return true
      } finally {
        if (activeAbort === controller) activeAbort = null
      }
    }

    function scheduleRestore() {
      if (disposed || !cfg.enabled || !onHome()) { cancelRestore(); return }
      window.clearTimeout(scheduled)
      scheduled = window.setTimeout(() => {
        scheduled = 0
        if (!onHome() || !cfg.enabled || disposed) return
        if (!inflight) inflight = restore().finally(() => { inflight = null })
      }, 50)
    }

    function watchHomeArrival() {
      const from = location.href
      let n = 0
      const iv = window.setInterval(() => {
        n += 1
        if (onHome() && location.href !== from) { window.clearInterval(iv); watches.delete(iv); scheduleRestore() }
        else if (n >= 40) { window.clearInterval(iv); watches.delete(iv) }
      }, 20)
      watches.add(iv)
    }

    function onClick(e) {
      if (e.button !== 0) return
      const a = e.target?.closest?.('a[href]')
      if (!a || (a.target && a.target !== '_self')) return
      try { if (cfg.enabled && api.parse.detectPage(new URL(a.href, location.href)).type === 'home' && !onHome()) watchHomeArrival() } catch { /* ignore */ }
      if (!cfg.enabled || !onHome()) return
      const title = a.closest('a.post-title'), li = title?.closest('li.post-item')
      if (!li?.parentElement?.matches?.('ul.post-list') || li.parentElement.classList.contains('topic-post-list')) return
      const tid = topicIdFrom(title.getAttribute('href'))
      if (tid) { cancelRestore(); write(tid, li.getBoundingClientRect().top) }
    }

    document.addEventListener('click', onClick, true)
    window.addEventListener('pageshow', scheduleRestore)
    window.addEventListener('popstate', scheduleRestore)
    api.on('route:changed', scheduleRestore)
    api.onDispose(() => {
      disposed = true
      cancelRestore()
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('pageshow', scheduleRestore)
      window.removeEventListener('popstate', scheduleRestore)
      for (const iv of watches) window.clearInterval(iv); watches.clear()
    })

    api.handle('home-return:debug', () => ({ peek: read, find: (tid) => !!findItem(Number(tid)), restore }))
    scheduleRestore()
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'topic-preview', name: '主楼预览', version: '1.1.3',
    description: '列表点预览，浮窗嵌原帖（裁外壳）',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'ui', 'events'],
  }

  const CROP_CSS =
    '.top,nav.forum-nav,aside.sidebar,aside.mobile-menu-drawer,footer.footer,.mobile-menu-backdrop,.mobile-menu-trigger,.forum-more-region{display:none!important}' +
    '.forum-layout.forum-layout-has-sidebar{display:block!important;grid-template-columns:1fr!important}' +
    'main.wrap{max-width:none!important;margin-left:0!important;margin-right:0!important;width:auto!important}body{overflow-y:auto!important}'

  function setup(api) {
    let activeId = null, mask = null, panel = null, onKey = null, frameWin = null, frameEsc = null

    const style = document.createElement('style')
    style.id = 'lsb-topic-preview-style'
    style.textContent =
      '.lsb-topic-preview-btn{margin-left:8px;padding:0 6px;height:20px;border:1px solid var(--line,#ddd);border-radius:4px;background:transparent;color:var(--text-muted,#888);font-size:12px;cursor:pointer;flex-shrink:0;vertical-align:middle}' +
      '.lsb-topic-preview-btn:hover{color:var(--brand,#5eaaa0);border-color:var(--brand,#5eaaa0)}.lsb-topic-preview-btn:active{transform:scale(.97)}' +
      '#lsb-topic-preview{width:min(800px,94vw)}#lsb-topic-preview .lsb-view{position:relative;flex:0 0 auto;height:min(70vh,640px);padding:0;overflow:hidden}' +
      '#lsb-topic-preview iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:var(--bg,#fff)}' +
      '#lsb-topic-preview [data-lsb-tp-loading]{position:absolute;inset:0;z-index:1;display:flex;align-items:center;justify-content:center;background:var(--panel,#fff);color:var(--text-muted,#888);font-size:13px}' +
      '#lsb-topic-preview [data-lsb-tp-loading][hidden]{display:none!important}'
    document.head.appendChild(style)

    const topicIdFrom = (href) => { const m = String(href || '').match(/\/topic\/(\d+)/); return m ? Number(m[1]) : null }
    const isTopicFrame = (iframe) => !!topicIdFrom(iframe?.getAttribute('src') || iframe?.src || '')

    function unbindFrameEsc() {
      if (frameWin && frameEsc) try { frameWin.removeEventListener('keydown', frameEsc) } catch { /* ignore */ }
      frameWin = null; frameEsc = null
    }
    function bindFrameEsc(iframe) {
      unbindFrameEsc()
      const win = iframe.contentWindow
      if (!win) return
      frameEsc = (e) => { if (e.key === 'Escape') close() }
      frameWin = win
      win.addEventListener('keydown', frameEsc)
    }
    function cropFrame(iframe) {
      const doc = iframe.contentDocument
      if (!doc) return
      let st = doc.getElementById('lsb-topic-preview-crop')
      if (!st) {
        const host = doc.head || doc.documentElement
        if (!host) return
        st = doc.createElement('style'); st.id = 'lsb-topic-preview-crop'; host.appendChild(st)
      }
      st.textContent = CROP_CSS
    }

    function dropUi() {
      unbindFrameEsc(); mask?.remove(); panel?.remove(); mask = null; panel = null
      if (onKey) { document.removeEventListener('keydown', onKey); onKey = null }
    }
    function close() { activeId = null; dropUi() }

    function onFrameLoad() {
      const iframe = panel?.querySelector('iframe')
      if (!iframe || !isTopicFrame(iframe)) return
      try { cropFrame(iframe); bindFrameEsc(iframe) } catch { /* ignore */ }
      const loading = panel.querySelector('[data-lsb-tp-loading]')
      if (loading) loading.hidden = true
    }

    function ensureUi() {
      if (panel && mask) return panel
      dropUi()
      mask = document.createElement('div'); mask.className = 'lsb-mask lsb-topic-preview-mask'
      panel = document.createElement('div'); panel.className = 'lsb-panel'; panel.id = 'lsb-topic-preview'
      panel.innerHTML =
        '<div class="lsb-panel-head"><strong data-lsb-tp-title>预览</strong><button type="button" class="lsb-panel-close" aria-label="关闭">×</button></div>' +
        '<div class="lsb-view"><div data-lsb-tp-loading>加载中</div><iframe class="lsb-topic-preview-frame" title="帖子预览"></iframe></div>' +
        '<div class="lsb-actions"><a class="lsb-btn is-primary" data-lsb-tp-open>打开帖子</a></div>'
      panel.querySelector('.lsb-panel-close').onclick = close
      mask.onclick = close
      panel.querySelector('iframe').addEventListener('load', onFrameLoad)
      document.body.append(mask, panel)
      onKey = (e) => { if (e.key === 'Escape') close() }
      document.addEventListener('keydown', onKey)
      return panel
    }

    function openPreview(id, listTitle) {
      const el = ensureUi()
      el.querySelector('[data-lsb-tp-title]').textContent = listTitle || '预览'
      el.querySelector('[data-lsb-tp-open]').setAttribute('href', api.routes.topic(id))
      const iframe = el.querySelector('iframe')
      const already = activeId === id && isTopicFrame(iframe) && topicIdFrom(iframe.getAttribute('src')) === id
      activeId = id
      if (already) return
      const loading = el.querySelector('[data-lsb-tp-loading]')
      if (loading) loading.hidden = false
      iframe.setAttribute('src', api.routes.topic(id))
    }

    function paint(li) {
      if (api.page.type === 'topic' || api.page.type === 'user' || !(li instanceof Element) || li.classList.contains('post-entry')) return
      if (li.getElementsByClassName('lsb-topic-preview-btn').length) return
      const titles = li.getElementsByClassName('post-title')
      let titleA = null, id = null
      for (let i = 0; i < titles.length; i++) {
        const a = titles[i]
        if (a.tagName !== 'A') continue
        const tid = topicIdFrom(a.getAttribute('href'))
        if (tid) { titleA = a; id = tid; break }
      }
      if (!titleA || !id) return
      const btn = document.createElement('button')
      btn.type = 'button'; btn.className = 'lsb-topic-preview-btn'; btn.textContent = '预览'
      btn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation()
        openPreview(id, (api.snapshot?._listByEl?.get(li) || api.parse.listItem(li))?.title || titleA.textContent.trim())
      })
      const parent = titleA.parentElement
      const row = parent?.classList?.contains('post-title-row') ? parent : li.getElementsByClassName('post-title-row')[0]
      if (row && parent === row) titleA.after(btn)
      else (row || li.getElementsByClassName('post-body')[0] || li).append(btn)
    }

    api.dom.each(api.sel.listItems, paint)
    api.on('route:changed', close)
    api.onDispose(() => { close(); document.querySelectorAll('.lsb-topic-preview-btn').forEach((b) => b.remove()); style.remove() })

    api.handle('topic-preview:debug', () => ({
      buttons: () => document.querySelectorAll('.lsb-topic-preview-btn').length,
      open: () => !!document.getElementById('lsb-topic-preview'),
      activeId: () => activeId,
      frameSrc: () => panel?.querySelector('iframe')?.getAttribute('src') || null,
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'unread-sentinel', name: '未读哨兵', version: '1.0.17',
    description: '低频巡检首页新动态；跨标签选主去重；标题角标 + 通知 + 消息箱；左栏通知红点跟个人卡走',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      intervalMin: { type: 'number', label: '巡检间隔 (分钟)', default: 3 },
      jitterMs: { type: 'number', label: '选主随机延迟 (ms)', default: 1200 },
      badgeInTitle: { type: 'switch', label: '标题栏未读角标', default: true },
      notifyDesktop: { type: 'switch', label: '桌面通知', default: false },
    },
  }

  function setup(api) {
    let cfg = api.config()
    api.on('config:changed:unread-sentinel', () => { cfg = api.config(); if (election.isLeader) scheduleNext() })
    const origTitle = document.title, probe = {}
    let timer = null, inflight = null, notifyFresh = false, nextAt = null, lastErr = null
    const JITTER = Number.isFinite(Number(cfg.jitterMs)) ? Math.max(0, Number(cfg.jitterMs)) : 1200

    const seenGet = () => api.store.get('seen', {}) || {}
    const seenSet = (m) => api.store.set('seen', m)
    const inboxGet = () => api.store.get('inbox', []) || []
    const inboxSet = (arr) => api.store.set('inbox', arr.slice(0, 100))
    const lastOpenTs = () => api.store.get('lastOpenTs', 0)
    const storedCount = () => Math.max(0, Number(api.store.get('notifyCount', 0)) || 0)

    api.ui.style('.lsb-notify-badge{display:none!important}')

    const isUserCardNotify = (a) => !a.classList.contains('nav-mine') && !a.classList.contains('tab') && !!a.closest('.user-card, .user-links, [data-lsb-shell-me]')
    const isKeywordFilterBadge = (el) => !!(el.classList.contains('home-keyword-filter-count') || el.closest('.home-keyword-filter-button'))
    function badgeEls(a) {
      if (!a.firstElementChild) return []
      const out = []
      const walk = (node) => {
        for (let c = node.firstElementChild; c; c = c.nextElementSibling) {
          const cl = c.classList
          if ((cl.contains('notify-badge') || cl.contains('notification-unread') || cl.contains('mobile-nav-unread')) && !isKeywordFilterBadge(c)) out.push(c)
          if (c.firstElementChild) walk(c)
        }
      }
      walk(a)
      return out
    }

    function notifyHosts() {
      const hosts = [...document.querySelectorAll('a[href*="tab=notifications"]')].filter((a) => !/[?&]p=/.test(a.getAttribute('href') || ''))
      const mine = document.getElementsByClassName('nav-mine')[0]
      if (mine && mine.tagName === 'A' && !hosts.includes(mine)) hosts.push(mine)
      return hosts
    }

    const rememberOrig = (el) => { if (!el.hasAttribute('data-lsb-notify-orig')) el.setAttribute('data-lsb-notify-orig', el.textContent || '') }
    function showNative(el, label) {
      rememberOrig(el); el.textContent = label; el.hidden = false
      el.removeAttribute('data-lsb-notify-hid'); el.style.removeProperty('display')
    }
    function hideNative(el) {
      rememberOrig(el); el.textContent = ''; el.setAttribute('data-lsb-notify-hid', '')
      el.style.setProperty('display', 'none', 'important')
    }

    function stripNotificationUnread(a) {
      if (!a.firstElementChild) return
      const els = a.getElementsByClassName('notification-unread')
      while (els.length) els[0].remove()
    }

    function paintNotify(n, preHosts = null) {
      const count = Math.max(0, Number(n) || 0), label = count > 9 ? '9+' : String(count)
      const oldBadges = document.getElementsByClassName('lsb-notify-badge')
      while (oldBadges.length) oldBadges[0].remove()
      const hosts = preHosts || notifyHosts()
      for (let i = 0; i < hosts.length; i++) {
        const a = hosts[i]
        if (isUserCardNotify(a)) stripNotificationUnread(a)
        const natives = badgeEls(a)
        if (count <= 0) {
          for (const el of natives) { if (el.hasAttribute('data-lsb-notify')) el.remove(); else hideNative(el) }
          continue
        }
        if (natives.length) { for (const el of natives) showNative(el, label); continue }
        if (a.classList.contains('nav-mine') || a.classList.contains('tab')) continue
        const el = document.createElement('span')
        el.className = 'notify-badge'; el.setAttribute('data-lsb-notify', ''); el.textContent = label
        a.append(el)
      }
    }

    function paintStored(preHosts = null) {
      const hosts = preHosts || notifyHosts()
      for (let i = 0; i < hosts.length; i++) if (isUserCardNotify(hosts[i])) stripNotificationUnread(hosts[i])
      const n = storedCount()
      if (n > 0 || notifyFresh) paintNotify(n, hosts)
    }

    function applyNotify(n, preHosts = null) {
      const count = Math.max(0, Number(n) || 0)
      notifyFresh = true; api.store.set('notifyCount', count); paintNotify(count, preHosts); api.tabs.post('notify', { count })
    }

    function countNativeNotify(root, preHosts = null) {
      const raw = preHosts || [...root.querySelectorAll('a[href*="tab=notifications"]')]
      const as = []
      for (let i = 0; i < raw.length; i++) {
        const a = raw[i]
        const href = a.getAttribute('href') || ''
        if (href.includes('tab=notifications') && !/[?&]p=/.test(href) && isUserCardNotify(a)) as.push(a)
      }
      if (!as.length) return null
      let max = 0, sawNative = false, sawOurs = false
      for (const a of as) {
        for (const el of badgeEls(a)) {
          if (el.hasAttribute('data-lsb-notify') || el.hasAttribute('data-lsb-notify-hid')) { sawOurs = true; continue }
          sawNative = true
          const rawTxt = (el.textContent || '').trim(), n = rawTxt === '9+' ? 10 : parseInt(rawTxt, 10)
          if (Number.isFinite(n) && n > max) max = n
        }
      }
      return sawNative ? max : sawOurs ? null : 0
    }

    const isOwnNotifyPage = (p = api.page) => p?.type === 'user' && p.tab === 'notifications' && !api.me.guest && api.me.uid != null && Number(p.id) === Number(api.me.uid)
    function applyNotifyFrom(root, preHosts = null) {
      if (isOwnNotifyPage() || api.me.guest || api.me.uid == null) { applyNotify(0, preHosts); return true }
      const n = countNativeNotify(root, preHosts)
      if (n != null) { applyNotify(n, preHosts); return true }
      return false
    }
    function refreshNotifyFromHere(preHosts = null) {
      const hosts = preHosts || notifyHosts()
      if (isOwnNotifyPage()) { applyNotify(0, hosts); return }
      if (!applyNotifyFrom(document, hosts)) paintStored(hosts)
    }

    const unreadCount = () => inboxGet().filter((x) => x.lastTs > lastOpenTs()).length
    function applyTitle() {
      if (!cfg.badgeInTitle) return
      const n = unreadCount()
      document.title = n > 0 ? `(${n}) ${origTitle}` : origTitle
    }

    api.tabs.on('events', ({ items, drop }) => {
      if (Array.isArray(drop) && drop.length) {
        const dropSet = new Set(drop.map(Number))
        inboxSet(inboxGet().filter((x) => !dropSet.has(Number(x.id))))
      }
      if (items?.length) mergeInbox(items)
      applyTitle()
    })
    api.tabs.on('notify', ({ count }) => {
      const next = isOwnNotifyPage() ? 0 : count
      notifyFresh = true; api.store.set('notifyCount', next); paintNotify(next)
    })
    api.on('route:changed', () => refreshNotifyFromHere())
    const initialHosts = []
    let initialScan = true
    api.dom.each('a[href*="tab=notifications"], a.nav-mine', (a) => {
      if (initialScan) {
        const href = a.getAttribute('href') || ''
        if (a.classList.contains('nav-mine') || !/[?&]p=/.test(href)) initialHosts.push(a)
        return
      }
      if (isOwnNotifyPage()) applyNotify(0); else paintStored()
    })
    initialScan = false

    applyTitle()
    refreshNotifyFromHere(initialHosts)

    const election = api.election({
      onPromote: () => cycle(),
      onDemote: () => { if (timer) clearTimeout(timer); timer = null; nextAt = null },
      jitter: JITTER,
    })

    async function cycle(force = false) {
      if (inflight || (election.role === 'follower' && !force)) return inflight
      inflight = (async () => {
        try {
          probe.at = Date.now()
          const doc = await api.net.doc('/')
          applyNotifyFrom(doc)
          const parsed = api.parse.list(doc)
          probe.parsed = parsed.length
          const items = parsed.filter((x) => x.id && x.lastActiveTs)
          probe.items = items.length
          const seen = seenGet()
          probe.seenBefore = Object.keys(seen).length
          const fresh = [], pinnedIds = new Set()
          for (const it of items) {
            const prev = seen[it.id]
            seen[it.id] = Math.max(prev || 0, it.lastActiveTs)
            if (it.pinned) { pinnedIds.add(it.id); continue }
            if (prev == null || it.lastActiveTs > prev) fresh.push({ id: it.id, title: it.title, lastTs: it.lastActiveTs, replies: it.replies })
          }
          seenSet(Object.fromEntries(Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 400)))
          if (pinnedIds.size) {
            const kept = inboxGet().filter((x) => !pinnedIds.has(Number(x.id)))
            if (kept.length !== inboxGet().length) { inboxSet(kept); applyTitle() }
          }
          probe.fresh = fresh.length
          if (fresh.length) {
            fresh.sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0))
            mergeInbox(fresh); applyTitle()
            if (!force) announce(fresh)
          }
          if (fresh.length || pinnedIds.size) api.tabs.post('events', { items: fresh, drop: [...pinnedIds] })
        } catch (e) {
          lastErr = String(e?.message || e); api.log('sentinel 巡检失败', lastErr)
        } finally {
          inflight = null
          if (election.isLeader) scheduleNext()
        }
      })()
      return inflight
    }

    function mergeInbox(items) {
      const inbox = inboxGet()
      for (const it of items) {
        const ts = it.lastTs ?? it.ts ?? 0, exist = inbox.find((x) => x.id === it.id)
        if (exist) { exist.lastTs = Math.max(exist.lastTs || 0, ts); exist.count = (exist.count || 1) + 1; exist.title = it.title || exist.title }
        else inbox.unshift({ ...it, lastTs: ts, count: 1, firstTs: Date.now() })
      }
      inbox.sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0))
      inboxSet(inbox)
    }

    function announce(items) {
      const names = items.slice(0, 3).map((x) => x.title).join('、')
      api.ui.toast(`${items.length} 个帖子有新动态：${names}${items.length > 3 ? ' 等' : ''}`, { title: '未读哨兵', timeout: 5000 })
      if (cfg.notifyDesktop && typeof Notification !== 'undefined') {
        try {
          if (Notification.permission === 'granted') new Notification(`linux.sb · ${items.length} 条新动态`, { body: names })
          else if (Notification.permission === 'default') Notification.requestPermission()
        } catch { /* ignore */ }
      }
    }

    function scheduleNext() {
      if (timer) clearTimeout(timer)
      nextAt = Date.now() + cfg.intervalMin * 60000
      timer = setTimeout(() => cycle(), cfg.intervalMin * 60000)
      timer.unref?.()
    }

    api.onDispose(() => {
      if (timer) clearTimeout(timer)
      timer = null; document.title = origTitle
      document.querySelectorAll('.lsb-notify-badge, [data-lsb-notify]').forEach((el) => el.remove())
      document.querySelectorAll('[data-lsb-notify-orig]').forEach((el) => {
        el.style.removeProperty('display'); el.hidden = false; el.removeAttribute('data-lsb-notify-hid')
        el.textContent = el.getAttribute('data-lsb-notify-orig') || ''; el.removeAttribute('data-lsb-notify-orig')
      })
    })

    api.ui.tab({
      id: 'unread-sentinel-inbox', name: '消息箱', order: 63,
      render(host) {
        api.store.set('lastOpenTs', Date.now()); applyTitle()
        const inbox = inboxGet(), head = document.createElement('div')
        head.className = 'lsb-row-desc'; head.style.marginBottom = '8px'
        head.textContent = `角色：${election.role === 'leader' ? '本标签负责巡检' : election.role === 'follower' ? '由其它标签巡检' : '待定'}${nextAt ? ` · 下次检查 ${Math.max(0, Math.round((nextAt - Date.now()) / 1000))}s 后` : ''}`
        host.appendChild(head)
        host.insertAdjacentHTML('beforeend', inbox.length
          ? inbox.slice(0, 30).map((x) => `<div class="lsb-row"><div class="lsb-row-main"><a class="lsb-row-name" href="${api.routes.topic(x.id)}">${api.util.esc(x.title)}</a><div class="lsb-row-desc">${new Date(x.lastTs * 1000).toLocaleString('zh-CN')} · ${x.count > 1 ? `更新 ${x.count} 次` : '新动态'}</div></div><a class="lsb-btn" href="${api.routes.topic(x.id)}">查看</a></div>`).join('')
          : '<div class="lsb-empty">还没有捕获到新动态。</div>')
        const clear = document.createElement('button')
        clear.className = 'lsb-btn'; clear.textContent = '清空消息箱'; clear.style.marginTop = '10px'
        clear.onclick = async () => { if (await api.ui.confirm('清空全部消息？')) { inboxSet([]); applyTitle(); api.ui.showTab('unread-sentinel-inbox') } }
        host.appendChild(clear)
      },
    })

    api.ui.configTab({ name: '哨兵设置', order: 55 })
    api.handle('unread-sentinel:debug', () => ({
      role: () => election.role, election: () => election.state(), lastError: () => lastErr, probe: () => probe,
      diag: () => ({ origTitle, badge: !!cfg.badgeInTitle, unread: unreadCount(), inboxLen: inboxGet().length, lastOpen: lastOpenTs(), firstTs: inboxGet()[0]?.lastTs, notifyCount: api.store.get('notifyCount', 0) }),
      tick: () => cycle(true), inbox: inboxGet, seen: seenGet,
      setSeenEntry: (id, ts) => { const s = seenGet(); s[id] = ts; seenSet(s) },
      title: () => document.title,
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'checkin-calendar', name: '签到日历', version: '1.0.4',
    description: '签到状态日历 + 连击统计 + 一键签今天',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events', 'write'],
    config: {
      remind: { type: 'switch', label: '未签到时提醒', default: true },
      harvest: { type: 'switch', label: '从签到页收割历史日期', default: true },
      autoProbe: { type: 'switch', label: '每天首次浏览自动探测', default: true },
    },
  }

  function setup(api) {
    let cfg = api.config()
    api.on('config:changed:checkin-calendar', () => { cfg = api.config() })

    const p2 = (n) => String(n).padStart(2, '0')
    const dkey = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
    const today = () => dkey()
    const recsGet = () => api.store.get('recs', {}) || {}
    function setDay(key, s) { const r = recsGet(); r[key] = { s, t: Date.now() }; api.store.set('recs', r) }

    let status = null, formInfo = null, viewOffset = 0

    function detect(doc) {
      if (/已签到|今日已签|明日再来/.test(doc.body?.textContent || '')) return 'ok'
      const f = [...doc.querySelectorAll('form')].find((el) => /checkin/i.test(el.getAttribute('action') || ''))
      if (!f) return 'unknown'
      formInfo = {
        action: f.getAttribute('action') || '/daily_checkin',
        fields: [...f.querySelectorAll('input[name]')].map((i) => ({ name: i.getAttribute('name'), value: i.value })),
      }
      return 'open'
    }

    function harvestHistory(doc) {
      const found = [], seen = new Set(), now = Date.now(), td = today()
      for (const m of (doc.body?.textContent || '').matchAll(/(20\d{2})-(\d{2})-(\d{2})/g)) {
        const key = `${m[1]}-${m[2]}-${m[3]}`, t = new Date(key + 'T12:00:00').getTime()
        if (Number.isNaN(t) || t > now || now - t > 366 * 864e5 || key === td || seen.has(key)) continue
        seen.add(key); found.push(key)
      }
      return found
    }

    async function probe(force = false) {
      if (!force && status) return status
      const doc = await api.net.doc('/daily_checkin')
      status = detect(doc)
      setDay(today(), status)
      if (cfg.harvest) for (const k of harvestHistory(doc)) setDay(k, 'ok')
      if (status === 'open' && cfg.remind) api.ui.toast('今天还没签到', { title: '签到日历' })
      return status
    }

    if (cfg.autoProbe && api.store.get('probedDay', '') !== today()) {
      probe().then(() => api.store.set('probedDay', today())).catch(() => {})
    }

    async function doCheckin(skipConfirm = false, { detailed = false } = {}) {
      if (!skipConfirm && !(await api.ui.confirm('提交今天的签到？'))) return false
      if (!formInfo) await probe(true)
      if (status === 'ok' || /已签到|今日已签/.test(document.body?.textContent || '')) {
        setDay(today(), 'ok'); api.ui.toast('今天已经签过啦', { title: '签到日历' })
        return { done: false, reason: 'already-signed' }
      }
      if (!formInfo) throw new Error('未找到签到表单（页面结构可能变化）')
      const fd = new FormData()
      for (const f of formInfo.fields) fd.append(f.name, f.value)
      let res
      try { res = await api.net.raw(formInfo.action, { method: 'POST', body: fd, headers: { 'x-requested-with': 'XMLHttpRequest' } }) }
      catch {
        api.ui.toast('签到结果未知，请检查站点状态', { type: 'error' })
        return { done: false, reason: 'unknown', outcome: 'unknown', status: 0, message: '签到请求未收到可判定结果' }
      }
      const outcome = api.net.classifyWrite(res, { actionPath: formInfo.action })
      if (outcome.outcome !== 'success') {
        api.ui.toast('签到失败 HTTP ' + res.status, { type: 'error' })
        return { done: false, reason: outcome.outcome === 'failure' ? `http-${outcome.status || 'error'}` : 'unknown', outcome: outcome.outcome, status: outcome.status, ...(outcome.message ? { message: outcome.message } : {}) }
      }
      status = 'ok'; setDay(today(), 'ok'); api.ui.toast('签到完成', { type: 'success' })
      return detailed ? { done: true, outcome: 'success', status: outcome.status, ...(outcome.message ? { message: outcome.message } : {}) } : true
    }

    function streak() {
      const r = recsGet(), d = new Date()
      let n = 0
      if (r[dkey(d)]?.s !== 'ok') d.setDate(d.getDate() - 1)
      while (r[dkey(d)]?.s === 'ok') { n++; d.setDate(d.getDate() - 1) }
      return n
    }
    function monthCount(offset = 0) {
      const now = new Date(), pre = dkey(new Date(now.getFullYear(), now.getMonth() + offset, 1)).slice(0, 7), r = recsGet()
      return Object.keys(r).filter((k) => k.startsWith(pre) && r[k].s === 'ok').length
    }

    const rerender = (host) => { host.innerHTML = ''; api.ui.showTab('checkin-calendar') }
    api.ui.tab({
      name: '签到日历', order: 64,
      render(host) {
        const base = new Date(), view = new Date(base.getFullYear(), base.getMonth() + viewOffset, 1)
        const ym = dkey(view).slice(0, 7), firstDow = view.getDay()
        const daysIn = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate(), r = recsGet(), tdSt = r[today()]?.s
        let cells = '<span class="lsb-cal-cell is-empty"></span>'.repeat(firstDow)
        for (let d = 1; d <= daysIn; d++) {
          const key = `${ym}-${p2(d)}`, st = r[key]?.s
          cells += `<span class="lsb-cal-cell${st === 'ok' ? ' is-ok' : st === 'open' ? ' is-miss' : ' is-none'}" title="${key}">${d}</span>`
        }
        host.innerHTML =
          `<div class="lsb-cal-head"><button class="lsb-btn" data-prev>‹</button><strong>${ym}</strong><button class="lsb-btn" data-next>›</button>` +
          `<span class="lsb-row-desc" style="margin-left:auto">本月 ${monthCount(viewOffset)} 天 · 连击 ${streak()} 天 · 今日：${tdSt === 'ok' ? '已签' : tdSt === 'open' ? '未签' : '未知'}</span></div>` +
          `<div class="lsb-cal-grid">${'日一二三四五六'.split('').map((x) => `<span class="lsb-cal-dow">${x}</span>`).join('')}${cells}</div>` +
          `<div class="lsb-actions" style="border:0;padding:10px 0 0"><button class="lsb-btn" data-probe>重新探测</button><button class="lsb-btn is-primary" data-go>${tdSt === 'ok' ? '今日已签' : '立即签到'}</button></div>`
        host.querySelector('[data-prev]').onclick = () => { viewOffset--; rerender(host) }
        host.querySelector('[data-next]').onclick = () => { viewOffset++; rerender(host) }
        host.querySelector('[data-probe]').onclick = () => probe(true).then(() => rerender(host))
        const go = host.querySelector('[data-go]')
        go.disabled = tdSt === 'ok'
        go.onclick = () => doCheckin().then(() => rerender(host)).catch((e) => api.ui.toast(e.message, { type: 'error' }))
      },
    })

    api.ui.style(
      '.lsb-cal-head{display:flex;align-items:center;gap:8px;margin-bottom:8px}.lsb-cal-grid{display:grid;grid-template-columns:repeat(7,34px);gap:4px}' +
      '.lsb-cal-dow{font-size:11px;color:var(--text-muted,#888);text-align:center}' +
      '.lsb-cal-cell{height:30px;display:flex;align-items:center;justify-content:center;border-radius:6px;font-size:12px;background:var(--bg,#f5f5f5);color:var(--text,#222)}' +
      '.lsb-cal-cell.is-empty{background:transparent}.lsb-cal-cell.is-ok{background:var(--brand,#5eaaa0);color:#fff;font-weight:600}' +
      '.lsb-cal-cell.is-miss{background:var(--warning-soft,#fff3d6);color:var(--warning,#b8860b)}.lsb-cal-cell.is-none{opacity:.45}',
    )

    api.handle('checkin-calendar:debug', () => ({ probe, doCheckin: () => doCheckin(true), status: () => status, setDay, recs: recsGet, streak, form: () => formInfo }))
    api.handle('checkin-calendar:ai-checkin', async () => {
      if (!formInfo) await probe(true)
      const csrf = formInfo?.fields?.filter((f) => f.name === '_csrf') || []
      let action
      try { action = new URL(formInfo?.action || '', location.href) } catch { throw new Error('签到表单地址无效，已停止提交') }
      if (action.origin !== location.origin || !/checkin/i.test(action.pathname) || csrf.length !== 1 || !String(csrf[0].value || '').trim()) {
        throw new Error('签到表单或 CSRF 校验失败，已停止提交')
      }
      return doCheckin(false, { detailed: true })
    })
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'points-ledger', name: '积分趋势', version: '1.0.3',
    description: '积分余额快照时间序列 → 趋势折线 + 每日增减',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      intervalHours: { type: 'number', label: '自动快照间隔 (小时)', default: 6 },
      keepDays: { type: 'number', label: '保留天数', default: 365 },
    },
  }

  function setup(api) {
    let cfg = api.config(), timer = null, rangeDays = 90
    api.on('config:changed:points-ledger', () => { cfg = api.config(); arm() })

    function arm() {
      if (timer) { clearInterval(timer); timer = null }
      const hours = Number(cfg.intervalHours)
      if (!(hours > 0)) return
      timer = setInterval(() => autoSnap().catch(() => {}), Math.max(250, hours * 3600e3))
      timer.unref?.()
    }

    const get = () => api.store.get('series', []) || []
    const set = (a) => api.store.set('series', a)

    function pushSnap(ts, points) {
      if (points == null) return false
      const arr = get(), last = arr[arr.length - 1]
      if (last && last.p === points && ts - last.t < 3600e3 * 12) {
        last.t = Math.max(last.t, ts); set(arr); return false
      }
      arr.push({ t: ts, p: points })
      const deadline = Date.now() - cfg.keepDays * 864e5
      set(arr.filter((x) => x.t >= deadline))
      return true
    }

    async function autoSnap(force = false) {
      if (api.me.uid == null) return false
      const arr = get(), last = arr[arr.length - 1]
      if (!force && last && Date.now() - last.t < cfg.intervalHours * 3600e3) return false
      return pushSnap(Date.now(), api.me.points)
    }
    autoSnap().catch(() => {})
    arm()
    api.onDispose(() => { if (timer) clearInterval(timer); timer = null })

    const p2 = (n) => (n < 10 ? '0' + n : '' + n)
    const fmtDate = (ts) => { const d = new Date(ts); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` }
    const fmtDateTime = (ts) => { const d = new Date(ts); return `${fmtDate(ts)} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}` }

    function chart(series) {
      if (series.length < 2) return `<div class="lsb-empty">至少两次快照后开始绘制（当前 ${series.length} 次）。</div>`
      const W = 620, H = 170, P = { l: 46, r: 12, t: 12, b: 22 }
      const ps = series.map((x) => x.p), min = Math.min(...ps), max = Math.max(...ps), span = max - min || 1
      const X = (i) => P.l + (i / (series.length - 1)) * (W - P.l - P.r)
      const Y = (v) => P.t + (1 - (v - min) / span) * (H - P.t - P.b)
      const pts = series.map((s, i) => `${X(i).toFixed(1)},${Y(s.p).toFixed(1)}`).join(' ')
      const area = `${P.l},${H - P.b} ${pts} ${X(series.length - 1).toFixed(1)},${H - P.b}`
      const deltas = []
      for (let i = 1; i < series.length; i++) { const d = series[i].p - series[i - 1].p; if (d !== 0) deltas.push({ t: series[i].t, d }) }
      const recent = deltas.slice(-5).reverse()
      return `<svg class="lsb-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" style="aspect-ratio:${W}/${H}">` +
        `<rect x="${P.l}" y="${P.t}" width="${W - P.l - P.r}" height="${H - P.t - P.b}" fill="none" stroke="var(--line-soft,#eee)"></rect>` +
        `<polygon points="${area}" fill="var(--brand-soft,#e8f4f2)"></polygon>` +
        `<polyline points="${pts}" fill="none" stroke="var(--brand,#5eaaa0)" stroke-width="2"></polyline>` +
        series.map((s, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(s.p).toFixed(1)}" r="2.5" fill="var(--brand,#5eaaa0)"></circle>`).join('') +
        `<text x="${P.l - 6}" y="${Y(max) + 4}" text-anchor="end" font-size="11" fill="var(--text-muted,#888)">${max}</text>` +
        `<text x="${P.l - 6}" y="${Y(min) + 4}" text-anchor="end" font-size="11" fill="var(--text-muted,#888)">${min}</text>` +
        `<text x="${W - P.r}" y="${H - 6}" text-anchor="end" font-size="11" fill="var(--text-muted,#888)">${fmtDate(series[series.length - 1].t)} · ${series[series.length - 1].p}</text>` +
        `<text x="${P.l}" y="${H - 6}" font-size="11" fill="var(--text-muted,#888)">${fmtDate(series[0].t)}</text></svg>` +
        '<div class="lsb-row-desc" style="margin-top:6px">最近变化：</div>' +
        (recent.length
          ? recent.map((d) => `<div class="lsb-row"><span>${fmtDateTime(d.t)}</span><strong style="margin-left:auto;color:${d.d > 0 ? 'var(--success,#3aa08f)' : 'var(--danger,#d55)'}">${d.d > 0 ? '+' : ''}${d.d}</strong></div>`).join('')
          : '<div class="lsb-empty">暂无变化记录。</div>')
    }

    api.ui.tab({
      name: '积分趋势', order: 65,
      render(host) {
        const all = get(), view = all.filter((x) => x.t >= Date.now() - rangeDays * 864e5)
        host.innerHTML =
          `<div class="lsb-cal-head lsb-points-head"><strong>积分趋势</strong><span class="lsb-row-desc">当前 ${api.me.points ?? '?'} · 快照 ${all.length} 次</span>` +
          `<span style="margin-left:auto;display:flex;gap:6px">${[30, 90, 365].map((d) => `<button class="lsb-btn${rangeDays === d ? ' is-primary' : ''}" data-range="${d}">${d}天</button>`).join('')}<button class="lsb-btn" data-refresh>立即快照</button></span></div>` +
          `<div class="lsb-chart-host">${chart(view.length >= 2 ? view : all)}</div>`
        host.querySelectorAll('[data-range]').forEach((b) => { b.onclick = () => { rangeDays = Number(b.dataset.range); api.ui.showTab('points-ledger') } })
        host.querySelector('[data-refresh]').onclick = () =>
          autoSnap(true).then((added) => { api.ui.toast(added ? '已记录当前积分' : '数值未变化', { type: 'success' }); api.ui.showTab('points-ledger') }).catch((e) => api.ui.toast(e.message, { type: 'error' }))
      },
    })

    api.ui.style('.lsb-points-head{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}.lsb-chart-host{min-width:0;width:100%;overflow:hidden}.lsb-svg{display:block;width:100%;height:auto;max-width:100%}')
    api.handle('points-ledger:series', ({ days = 90 } = {}) => get().filter((x) => x.t >= Date.now() - days * 864e5))
    api.handle('points-ledger:debug', () => ({ series: get, reset: () => set([]), snap: () => autoSnap(true), add: (t, p) => pushSnap(t, p), armed: () => !!timer }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'data-migration', name: '配置迁移', version: '1.1.0',
    description: '本地分类备份、导入预览与验证恢复', author: 'you',
    requires: { base: '^0.1.1' }, permissions: ['read', 'storage', 'ui', 'events', 'admin'],
  }

  function setup(api) {
    const limit = 8 * 1024 * 1024
    const chosen = { preferences:'基础外观与阅读偏好', reading:'阅读记录、队列与分组（旧数据不区分账号）',
      notes:'当前 UID 的私有备注与标签', watches:'行情关注与阈值规则（不含缓存与提醒状态）' }
    const labels = {inserted:'新增',replaced:'覆盖',conflicts:'保留本地冲突',unchanged:'相同',skipped:'跳过'}
    const notice = (msg, type = 'info') => api.ui.toast(msg,{type})
    const today = () => { const x = new Date(), p = n => String(n).padStart(2,'0'); return x.getFullYear()+p(x.getMonth()+1)+p(x.getDate()) }
    function download(name, text) {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([text],{type:'application/json'}))
      a.download = name
      setTimeout(() => URL.revokeObjectURL(a.href),4000)
      a.click()
    }

    api.ui.tab({
      name: '配置迁移', order: 68,
      render(host) {
        if (!api.admin.previewMigration) { host.textContent = '新版迁移需要同时更新基座。'; return }
        host.innerHTML = '<p>勾选类别后备份或导入。默认仅含安全偏好，不迁移密钥、自动操作、媒体文件或缓存。备份留在本机，请勿分享。</p>'+
          '<fieldset><legend>迁移类别</legend>'+Object.entries(chosen).map(([key,label]) =>
            '<label class="lsb-field"><span><input type="checkbox" data-category="'+key+'" '+(key==='preferences'?'checked':'')+'> '+label+'</span></label>').join('')+
          '</fieldset><div class="lsb-actions" style="border:0;padding:8px 0"><button type="button" class="lsb-btn is-primary" data-export>导出备份文件</button><button type="button" class="lsb-btn" data-copy>复制备份</button></div>'+
          '<label class="lsb-field"><span>选择备份文件或粘贴 JSON（最多 8 MiB）</span><input type="file" accept=".json,application/json" data-file><textarea data-json rows="6" spellcheck="false" autocomplete="off"></textarea></label>'+
          '<details><summary>兼容旧版备份</summary><p>仅导入可信旧文件。旧备份只恢复支持的记录，密钥、缓存和未知模块跳过。旧文件本身仍可能含敏感数据。</p>'+
          '<label><input type="checkbox" data-legacy> 启用旧版兼容导入</label><br><label><input type="checkbox" data-overwrite disabled> 允许旧版备份替换冲突记录（仍保留本地备注）</label></details>'+
          '<div class="lsb-actions"><button type="button" class="lsb-btn" data-preview>预览导入</button><button type="button" class="lsb-btn is-primary" data-apply disabled>确认导入</button></div>'+
          '<p data-result role="status"></p><details data-breakdown hidden><summary>变更明细（最多显示 60 项）</summary><pre data-entries style="white-space:pre-wrap"></pre></details>'

        const el = sel => host.querySelector(sel)
        const categories = () => [...host.querySelectorAll('[data-category]:checked')].map(x=>x.dataset.category)
        const ta=el('[data-json]'), legacy=el('[data-legacy]'), overwrite=el('[data-overwrite]')
        const result=el('[data-result]'), breakdown=el('[data-breakdown]'), apply=el('[data-apply]')
        let preview = null, generation = 0
        const reset = () => {
          ++generation; preview=null; apply.disabled=true; result.textContent=''
          breakdown.hidden=true; el('[data-entries]').textContent=''; api.admin.cancelMigration()
        }
        const onInput=e=>{
          if (e.target.matches('[data-json],[data-category],[data-legacy],[data-overwrite]')) reset()
        }
        host.addEventListener('input',onInput)
        legacy.onchange = () => { overwrite.disabled=!legacy.checked; if (!legacy.checked) overwrite.checked=false }
        const fail = e => { result.textContent=e.message || '本地迁移失败'; notice(result.textContent,'error') }
        async function exportSelected(copy) {
          try {
            const opts=categories()
            if (!opts.length) throw new Error('先选择一个备份类别')
            if (opts.includes('notes')) {
              const at=generation, uid=api.me?.uid
              if (!await api.ui.confirm('将当前账号的私有备注写入本地备份？请勿分享文件或内容。',{title:'包含私有备注'})) return
              if (at!==generation || !host.isConnected || uid!==api.me?.uid) return
            }
            const { payload, omitted }=api.admin.exportMigration(opts), text=JSON.stringify(payload)
            if (new Blob([text]).size > limit) throw new Error('备份超过 8 MiB，请分组导出')
            if (copy) await navigator.clipboard.writeText(text)
            else download('lsb-backup-'+today()+'.json',text)
            notice((copy?'已复制备份':'已生成备份')+(omitted?'；'+omitted+' 个异常键未导出':''),omitted?'info':'success')
          } catch (e) { fail(e) }
        }
        el('[data-export]').onclick=()=>exportSelected(false)
        el('[data-copy]').onclick=()=>exportSelected(true)
        el('[data-file]').onchange=async e=>{
          reset()
          const file=e.target.files?.[0], at=generation
          if (!file) return
          ta.value=''
          if(file.size>limit) { fail(new Error('文件超过 8 MiB')); return }
          try {
            const text=await file.text()
            if (generation===at && host.isConnected) { ta.value=text; result.textContent='文件已读取，请先预览。' }
          } catch { if (generation===at) fail(new Error('读取备份文件失败')) }
        }
        el('[data-preview]').onclick=()=>{
          reset()
          if (new Blob([ta.value]).size > limit) { fail(new Error('备份超过 8 MiB')); return }
          let payload
          try { payload=JSON.parse(ta.value) } catch { fail(new Error('JSON 解析失败')); return }
          const opts=categories()
          if (!opts.length && payload?.schemaVersion===2) { fail(new Error('先选择一个导入类别')); return }
          try {
            preview=api.admin.previewMigration(payload,{categories:opts,legacy:legacy.checked,merge:!overwrite.checked})
            const s=preview
            result.textContent='预览：'+s.writes+' 个存储键待写入；'+(s.inserted+s.replaced)+' 项可导入（'+s.replaced+' 项覆盖）、'+s.conflicts+' 项冲突保留、'+s.unchanged+' 项已相同、'+s.skipped+' 项跳过。'+
              (s.legacy&&overwrite.checked?' 旧版覆盖仅替换有冲突的受支持记录，其他记录保留。':'')+
              (!s.legacy&&opts.includes('watches')?' 已启用的规则可在下一次有效巡检时提醒。':'')
            el('[data-entries]').textContent=s.entries.map(row=>labels[row.type]+'：'+row.label).join('\n')
            breakdown.hidden=!s.entries.length
            apply.disabled=!s.writes
          } catch(e) { fail(e) }
        }
        apply.onclick=async()=>{
          if (!preview) return
          const current=preview, at=generation, original=ta.value
          apply.disabled=true
          if (!await api.ui.confirm('执行预览的 '+current.writes+' 个本地存储写入？建议保留原备份。',{title:'确认迁移'})) {
            if (preview===current) apply.disabled=false
            return
          }
          if (generation!==at || preview!==current || !host.isConnected) return
          if (ta.value!==original) { reset(); return }
          preview=null
          try {
            const r=api.admin.applyMigration(current)
            if (r.failed) {
              result.textContent=r.unrestored
                ? '导入失败：'+r.rolledBack+' 键已回退；'+r.unrestored+' 键无法确认回退，请保留原备份并检查本地数据。'
                : '导入失败，未保留本次写入；'+r.rolledBack+' 键已核对回退。'
              notice(result.textContent,'error')
            } else {
              result.textContent='已核对 '+r.imported+' 个写入键；请刷新页面后检查。'
              ta.value=''
              el('[data-file]').value=''
              notice(result.textContent,'success')
            }
          } catch(e) { fail(e) }
        }
        return ()=>{
          ++generation; preview=null
          host.removeEventListener('input',onInput)
          api.admin.cancelMigration()
        }
      },
    })

    if (api.base.debug) api.handle('data-migration:debug', () => ({ export: () => api.admin.exportAll(), import: (p, opts) => api.admin.importAll(p, opts) }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'annual-report', name: '年度报告', version: '1.0.1',
    description: '聚合全部本地数据出一份「我的 linux.sb 这一年」',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
  }
  const DAYS = 365

  function setup(api) {
    let lastMd = null
    const today = () => { const x = new Date(), p = (n) => String(n).padStart(2, '0'); return x.getFullYear() + p(x.getMonth() + 1) + p(x.getDate()) }

    async function collect() {
      const since = Date.now() - DAYS * 864e5
      const safe = async (label, fn) => { try { return { label, value: await fn() } } catch { return { label, value: null } } }
      const [points, checkin, reading, inbox, hits, archive] = await Promise.all([
        safe('积分趋势', () => api.request('points-ledger:series', { days: DAYS })),
        safe('签到日历', () => api.request('checkin-calendar:debug')),
        safe('断点续读', () => api.request('resume-reading:debug')),
        safe('未读哨兵', () => api.request('unread-sentinel:debug')),
        safe('机会监控', () => api.request('forum-watch:debug')),
        safe('个人存档', () => api.request('my-archive:summary')),
      ])

      let pointsStats = null
      if (points.value?.length >= 2) {
        const s = points.value, first = s[0], lastP = s[s.length - 1], peak = s.reduce((m, x) => (x.p > m.p ? x : m), first)
        pointsStats = { start: first.p, end: lastP.p, delta: lastP.p - first.p, peak: peak.p, snapshots: s.length, spark: s.map((x) => x.p) }
      }
      let checkinStats = null
      if (checkin.value) {
        const recs = checkin.value.recs(), okDays = Object.keys(recs).filter((k) => recs[k].s === 'ok')
        checkinStats = { totalOk: okDays.length, windowOk: okDays.filter((k) => new Date(k + 'T12:00:00').getTime() >= since).length, streak: checkin.value.streak() }
      }
      let readingStats = null
      if (reading.value) {
        const list = Object.entries(reading.value.all()).map(([id, r]) => ({ id: Number(id), title: r.title, f: r.f, ts: r.ts })).sort((a, b) => b.ts - a.ts)
        readingStats = { count: list.length, recent: list.slice(0, 3) }
      }

      return {
        since,
        sections: [
          { key: 'points', label: '📈 积分轨迹', ok: !!pointsStats, stats: pointsStats, raw: null },
          { key: 'checkin', label: '✅ 签到', ok: !!checkinStats, stats: checkinStats, raw: null },
          { key: 'reading', label: '📖 阅读足迹', ok: !!readingStats, stats: readingStats, raw: null },
          { key: 'inbox', label: '🔔 消息箱动态', ok: !!inbox.value, stats: inbox.value ? { count: inbox.value.inbox().length } : null, raw: null },
          { key: 'hits', label: '🎯 机会命中', ok: !!hits.value, stats: hits.value ? { count: hits.value.hits().length } : null, raw: null },
          { key: 'archive', label: '🗄 个人存档', ok: !!archive.value, stats: archive.value, raw: null },
        ],
      }
    }

    function verdict(points, checkin) {
      const out = []
      if (points?.delta) out.push(points.delta > 0 ? `这一年净赚 ${points.delta} 分，攒饼能力在线。` : `这一年净亏 ${Math.abs(points.delta)} 分，消费需节制。`)
      if (checkin?.streak >= 7) out.push(`连续签到 ${checkin.streak} 天，毅力可嘉。`)
      return out
    }

    function renderHtml(data) {
      const s = Object.fromEntries(data.sections.map((x) => [x.key, x]))
      const row = (l, v, m) => `<div class="lsb-row"><span>${l}</span><strong style="margin-left:auto;${m ? 'color:var(--text-muted,#888);font-weight:400' : ''}">${v}</strong></div>`
      let html = '<h3 style="margin:10px 0 4px">📈 积分轨迹</h3>'
      if (s.points.ok) {
        const st = s.points.stats
        html += row('区间变化', `${st.start} → ${st.end}`) + row('净增减', `${st.delta > 0 ? '+' : ''}${st.delta}`) + row('期间峰值', String(st.peak)) + row('快照次数', String(st.snapshots))
        if (st.spark.length > 1) {
          const min = Math.min(...st.spark), span = Math.max(...st.spark) - min || 1
          const pts = st.spark.map((v, i) => `${(i / (st.spark.length - 1)) * 300},${30 - ((v - min) / span) * 26}`).join(' ')
          html += `<svg width="300" height="34" style="margin-top:4px"><polyline points="${pts}" fill="none" stroke="var(--brand,#5eaaa0)" stroke-width="2"/></svg>`
        }
      } else html += '<div class="lsb-empty">安装「积分趋势」并产生快照后解锁。</div>'

      html += '<h3 style="margin:14px 0 4px">✅ 签到</h3>' + (s.checkin.ok
        ? row('累计签到', `${s.checkin.stats.totalOk} 天`) + row('近一年', `${s.checkin.stats.windowOk} 天`) + row('当前连击', `${s.checkin.stats.streak} 天`)
        : '<div class="lsb-empty">安装「签到日历」后解锁。</div>')

      html += '<h3 style="margin:14px 0 4px">📖 阅读足迹</h3>' + (s.reading.ok
        ? row('追踪帖子', `${s.reading.stats.count} 帖`) + (s.reading.stats.recent.length ? `<div class="lsb-row-desc" style="margin-top:4px">最近在读：${s.reading.stats.recent.map((x) => api.util.esc(x.title || '#' + x.id)).join('、')}</div>` : '')
        : '<div class="lsb-empty">安装「断点续读」后解锁。</div>')

      for (const k of ['inbox', 'hits']) {
        html += `<h3 style="margin:14px 0 4px">${s[k].label}</h3>` + (s[k].ok ? row('数值', String(s[k].stats.count ?? (s[k].stats.online ? '在线' : '离线'))) : '<div class="lsb-empty">对应模块未安装或无数据。</div>')
      }
      html += '<h3 style="margin:14px 0 4px">🗄 个人存档</h3>' + (s.archive.ok ? row('主题 / 回帖', `${s.archive.stats.topicCount} / ${s.archive.stats.replyCount}`) : '<div class="lsb-empty">安装「个人存档」后解锁。</div>')
      const v = verdict(s.points.ok ? s.points.stats : null, s.checkin.ok ? s.checkin.stats : null)
      if (v.length) html += `<div class="lsb-row" style="border:0;margin-top:10px"><em>${v.map(api.util.esc).join(' ')}</em></div>`
      return html
    }

    function buildMd(data) {
      const s = Object.fromEntries(data.sections.map((x) => [x.key, x]))
      const L = ['# 我的 linux.sb 这一年', '', `- 统计窗口：近 ${DAYS} 天`, `- 生成时间：${new Date().toLocaleString('zh-CN')}`, '', '## 📈 积分轨迹']
      if (s.points.ok) {
        L.push(`- ${s.points.stats.start} → ${s.points.stats.end}（净增减 **${s.points.stats.delta > 0 ? '+' : ''}${s.points.stats.delta}**）`, `- 期间峰值 ${s.points.stats.peak} · 快照 ${s.points.stats.snapshots} 次`)
      } else L.push('- （无数据）')
      L.push('', '## ✅ 签到', s.checkin.ok ? `- 累计 ${s.checkin.stats.totalOk} 天 · 近一年 ${s.checkin.stats.windowOk} 天 · 连击 ${s.checkin.stats.streak} 天` : '- （无数据）', '', '## 📖 阅读足迹')
      if (s.reading.ok) {
        L.push(`- 追踪 ${s.reading.stats.count} 帖`)
        for (const x of s.reading.stats.recent) L.push(`  - [${x.title || '#' + x.id}](${api.routes.topic(x.id)})`)
      } else L.push('- （无数据）')
      for (const [k, label] of [['inbox', '消息箱'], ['hits', '机会命中']]) L.push('', `## ${label}`, s[k].ok ? '- 有记录' : '- （无数据）')
      L.push('', '## 🗄 个人存档', s.archive.ok ? `- 主题 ${s.archive.stats.topicCount} · 回帖 ${s.archive.stats.replyCount}` : '- （无数据）')
      return L.join('\n')
    }

    api.ui.tab({
      name: '年度报告', order: 70,
      render(host) {
        host.innerHTML = '<div class="lsb-empty">汇总中…</div>'
        collect().then((data) => {
          host.innerHTML = `<div class="lsb-cal-head"><strong>我的 linux.sb 这一年</strong><span class="lsb-row-desc">窗口：近 ${DAYS} 天</span></div>${renderHtml(data)}`
          const bar = document.createElement('div'), md = document.createElement('button')
          bar.className = 'lsb-actions'; bar.style.border = '0'
          md.className = 'lsb-btn is-primary'; md.textContent = '⬇ 导出 Markdown'
          md.onclick = () => {
            lastMd = buildMd(data)
            try {
              const a = document.createElement('a')
              a.href = URL.createObjectURL(new Blob([lastMd], { type: 'text/markdown' }))
              a.download = `linuxsb-year-report-${today()}.md`; a.click()
              setTimeout(() => URL.revokeObjectURL(a.href), 4000)
            } catch { api.ui.toast('下载失败，可用调试接口取文本', { type: 'error' }) }
          }
          bar.appendChild(md); host.appendChild(bar)
        })
      },
    })

    api.handle('annual-report:debug', () => ({ collect, buildMd: async () => (lastMd = buildMd(await collect())), lastMd: () => lastMd }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
// Generated by scripts/build-skin.mjs. Edit plugins/skin/ sources; run npm run build:skin.
(function () {
  'use strict'
  const manifest = {
    id: 'skin',
    name: '界面精修',
    version: '2.0.86',
    description: '旧三段式与 iOS 27 单画布双模式，保留正文排版与站内安全链',
    author: 'you',
    requires: { base: '^0.2.3' },
    permissions: ['ui', 'storage', 'events', 'read'],
    config: {
      shell: { type: 'switch', label: '氢壳', desc: '同时控制旧三段式和 iOS 27 单画布；关闭后恢复站点原生页面。', default: true },
      uiMode: { type: 'select', label: '界面模式', default: 'legacy', options: [{ value: 'legacy', label: '旧三段式' }, { value: 'ios27', label: 'iOS 27 单画布' }] },
      topicSpa: { type: 'switch', label: '帖子页同文档软跳', desc: '默认开启；可关闭以恢复站点原生帖子生命周期与交互。', default: true },
      glass: { type: 'switch', label: '玻璃材料', default: false },
      glassOpacity: { type: 'number', label: '玻璃透明度（0.35–1）', default: 0.72 },
      glassBlur: { type: 'number', label: '玻璃模糊（0–32px）', default: 18 },
      baseFontSize: { type: 'number', label: '基础字号（12–32px）', default: 14 },
      fontFamily: { type: 'text', label: '界面字体', default: '' },
      fontUrl: { type: 'text', label: '字体 URL（HTTPS）', default: '' },
      backgroundVideoEnabled: { type: 'switch', label: '启用视频背景', default: false },
      backgroundVideoUrl: { type: 'text', label: '视频 URL（HTTPS）', default: '' },
      backgroundVideoLocalKey: { type: 'text', label: '本地视频资源键', default: '' },
      backgroundImageUrl: { type: 'text', label: '静态图片 URL（HTTPS）', default: '' },
      backgroundImageLocalKey: { type: 'text', label: '本地图片资源键', default: '' },
      fontLocalKey: { type: 'text', label: '本地字体资源键', default: '' },
      typography: { type: 'switch', label: '正文排版（行高 1.75 · 中文字体栈）', default: true },
      compactPostImages: { type: 'switch', label: '小图预览（正文与回复）', desc: '未点击的普通内容图片限制至最大 540×340px，点击仍用站点原生灯箱；关闭恢复原大小。', default: true },
      density: { type: 'select', label: '列表密度', default: '舒适', options: ['紧凑', '舒适'] },
      codeblock: { type: 'switch', label: '代码块样式强化', default: true },
      floors: { type: 'switch', label: '楼层优化（分隔线）', default: true },
      measure: { type: 'switch', label: '宽屏限宽阅读（≥1280px 生效）', default: false },
    },
  }
  const CANVAS_STATE_VERSION = 2
  const CANVAS_STATE_KEY = 'canvas-state:v2'
  const CANVAS_WIDTH_CLASSES = ['wide', 'mid', 'narrow']

  const CANVAS_DEFAULT_APPEARANCE = Object.freeze({
    background: 'static', backgroundVideoUrl: '', backgroundVideoLocalKey: '', backgroundImageUrl: '', backgroundImageLocalKey: '',
    opacity: 0.72, blur: 18, fontFamily: '', fontUrl: '', fontLocalKey: '',
    fontSize: 14, textColor: '', panelColor: '', accentColor: '', radius: 16, motion: 'auto', transparency: 'auto',
  })
  const CANVAS_DEFAULT_SURFACES = Object.freeze({ siteCard: { width: 360, height: 560 }, evidenceCard: { width: 420, height: 320 }, })

  const canvasFinite = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)

  function canvasCopy(value) {
    if (value === null || typeof value !== 'object') return value
    if (Array.isArray(value)) return value.map(canvasCopy)
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = canvasCopy(v)
    return out
  }

  function canvasMerge(left, right) {
    const a = left && typeof left === 'object' ? left : {}
    const b = right && typeof right === 'object' ? right : {}
    const out = canvasCopy(a)
    for (const [k, v] of Object.entries(b)) {
      out[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])
        ? canvasMerge(a[k], v) : canvasCopy(v)
    }
    return out
  }

  const widthClass = (width) => { const n = canvasFinite(width, 0); return n >= 1100 ? 'wide' : n >= 700 ? 'mid' : 'narrow' }

  function siteKeyFromLocation(locationLike) {
    try {
      return (locationLike instanceof URL ? locationLike : new URL(String(locationLike?.href || locationLike || ''), 'https://linux.sb/')).origin
    } catch { return '' }
  }

  function defaultCanvasState() {
    return {
      version: CANVAS_STATE_VERSION, enabled: true,
      global: {
        preset: 'balanced-glass', appearance: canvasCopy(CANVAS_DEFAULT_APPEARANCE),
        surfaceDefaults: canvasCopy(CANVAS_DEFAULT_SURFACES), layout: { wide: {}, mid: {}, narrow: {} },
      },
      sites: {}, legacyLayoutSnapshot: null,
    }
  }

  function mergeCanvasState(globalState, siteOverride = {}) {
    const pick = (src) => { const s = src && typeof src === 'object' ? src : {}; return s.global && typeof s.global === 'object' ? s.global : s }
    const merged = canvasMerge(pick(globalState), pick(siteOverride))
    if (!merged.preset) merged.preset = 'balanced-glass'
    merged.appearance = canvasMerge(CANVAS_DEFAULT_APPEARANCE, merged.appearance)
    merged.surfaceDefaults = canvasMerge(CANVAS_DEFAULT_SURFACES, merged.surfaceDefaults)
    merged.layout = canvasMerge({ wide: {}, mid: {}, narrow: {} }, merged.layout)
    return merged
  }

  function clampSurfaceRect(rect = {}, viewport = {}, minimum = {}) {
    const vw = Math.max(1, Math.round(canvasFinite(viewport.width, 1)))
    const vh = Math.max(1, Math.round(canvasFinite(viewport.height, 1)))
    const minW = Math.max(1, Math.round(canvasFinite(minimum.width, 240)))
    const minH = Math.max(1, Math.round(canvasFinite(minimum.height, 160)))
    const width = Math.min(vw, Math.max(minW, Math.round(canvasFinite(rect.width, minW))))
    const height = Math.min(vh, Math.max(minH, Math.round(canvasFinite(rect.height, minH))))
    return {
      x: Math.min(Math.max(0, Math.round(canvasFinite(rect.x, 0))), Math.max(0, vw - width)),
      y: Math.min(Math.max(0, Math.round(canvasFinite(rect.y, 0))), Math.max(0, vh - height)),
      width, height,
    }
  }

  function migrateLegacySkinState(rawConfig = {}, mediaMeta = {}) {
    const raw = rawConfig && typeof rawConfig === 'object' ? rawConfig : {}
    const next = defaultCanvasState()
    next.enabled = raw.shell !== false
    const appearance = {}
    for (const key of ['backgroundVideoUrl', 'backgroundVideoLocalKey', 'backgroundImageUrl', 'backgroundImageLocalKey', 'fontUrl', 'fontLocalKey', 'fontFamily', 'textColor', 'panelColor', 'accentColor']) {
      if (raw[key]) appearance[key] = String(raw[key])
    }
    if (raw.baseFontSize != null) appearance.fontSize = canvasFinite(raw.baseFontSize, 14)
    if (raw.glassOpacity != null) appearance.opacity = canvasFinite(raw.glassOpacity, 0.72)
    if (raw.glassBlur != null) appearance.blur = canvasFinite(raw.glassBlur, 18)
    if (raw.backgroundVideoEnabled === true) appearance.background = 'video'
    else if (raw.backgroundImageUrl || raw.backgroundImageLocalKey) appearance.background = 'image'
    if (Object.keys(appearance).length) next.global.appearance = canvasMerge(next.global.appearance, appearance)
    if (mediaMeta && typeof mediaMeta === 'object') {
      next.global.appearance = canvasMerge(next.global.appearance, {
        ...(mediaMeta.videoId || mediaMeta.videoKey ? { backgroundVideoLocalKey: mediaMeta.videoId || mediaMeta.videoKey } : {}),
        ...(mediaMeta.fontId || mediaMeta.fontKey ? { fontLocalKey: mediaMeta.fontId || mediaMeta.fontKey } : {}),
      })
    }
    next.legacyLayoutSnapshot = {
      version: 1, shell: raw.shell, layoutMode: raw.layoutMode, header: raw.header, rail: raw.rail, aside: raw.aside,
      wallpaperUrl: raw.wallpaperUrl, backgroundVideoUrl: raw.backgroundVideoUrl, backgroundVideoLocalKey: raw.backgroundVideoLocalKey,
      backgroundImageUrl: raw.backgroundImageUrl, backgroundImageLocalKey: raw.backgroundImageLocalKey,
      fontFamily: raw.fontFamily, fontUrl: raw.fontUrl, fontLocalKey: raw.fontLocalKey, glassOpacity: raw.glassOpacity, glassBlur: raw.glassBlur,
    }
    return next
  }

  function resolveSurfaceMode(widthValue, surfaceKind = '') {
    const bucket = CANVAS_WIDTH_CLASSES.includes(widthValue) ? widthValue : 'wide'
    const kind = String(surfaceKind || '')
    if (kind === 'top-status' || kind === 'tool-capsule') return 'fixed'
    if (bucket === 'wide') return kind === 'site-card' ? 'rail' : kind.endsWith('sheet') ? 'sheet' : 'floating'
    return bucket === 'mid' ? 'sheet' : 'fullscreen'
  }
  const FONT_SANS =
    "system-ui,-apple-system,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei','Noto Sans SC',sans-serif"
  const FONT_MONO =
    "ui-monospace,SFMono-Regular,'Cascadia Code',Consolas,'JetBrains Mono','Noto Sans Mono CJK SC',monospace"

  const SHARED_ROUTE_CSS = `
      #lsb-shell-progress{--lsb-shell-progress:0;position:fixed;top:0;left:0;right:0;z-index:8002;height:3px;pointer-events:none;opacity:0;background:transparent;transition:opacity 240ms cubic-bezier(.16,1,.3,1)}
      #lsb-shell-progress[data-phase="loading"],#lsb-shell-progress[data-phase="done"]{opacity:1}
      #lsb-shell-progress [data-lsb-shell-progress-bar]{display:block;width:100%;height:100%;transform:scaleX(var(--lsb-shell-progress));transform-origin:left center;background:var(--brand,#5eaaa0);box-shadow:0 0 8px color-mix(in srgb,var(--brand,#5eaaa0) 55%,transparent);transition:transform 280ms cubic-bezier(.16,1,.3,1)}
      [data-lsb-route-content-enter]{animation:lsb-route-content-in 180ms cubic-bezier(.16,1,.3,1) both}
      [data-lsb-route-content-enter="b"]{animation-name:lsb-route-content-in-alt}
      @keyframes lsb-route-content-in{from{opacity:.88}to{opacity:1}}
      @keyframes lsb-route-content-in-alt{from{opacity:.88}to{opacity:1}}
      @keyframes lsb-fade-in{from{opacity:0}to{opacity:1}}
      #lsb-route-announcer{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
      @media(prefers-reduced-motion:reduce){[data-lsb-route-content-enter]{animation:none!important;transform:none!important}}
      html.lsb-canvas-reduced-motion [data-lsb-route-content-enter]{animation:none!important;transform:none!important}`

  // · B1 shellCss: 旧三段式壳（固定顶栏/左轨/右栏变量与栅格） ──
  function shellCss() {
    return `
      html.lsb-skin-shell-on{--lsb-shell-header:48px;--lsb-shell-rail:240px;--lsb-shell-gutter:12px;--lsb-shell-panel-pad:24px;--lsb-shell-main-inset:calc(var(--lsb-shell-gutter) + var(--lsb-shell-panel-pad));--lsb-shell-aside:280px;--lsb-shell-timeline:72px;--lsb-radius:12px;--lsb-radius-sm:8px;--lsb-radius-lg:16px;--lsb-ease-out:cubic-bezier(.22,1,.36,1);--lsb-ease-spring:cubic-bezier(.16,1,.3,1);background:var(--bg,#f4f5f7);color:var(--text,#222);font-size:var(--lsb-shell-font-size,14px)}
      html.lsb-skin-shell-topic{--lsb-shell-main-inset:var(--lsb-shell-gutter)}
      html.lsb-skin-shell-user{--lsb-shell-main-inset:calc(var(--lsb-shell-gutter) + 12px)}
      html[data-themes-color-mode="dark"],html[data-dark-mode-theme="dark"]{color-scheme:dark}
      html[data-themes-color-mode="light"],html[data-dark-mode-theme="light"]{color-scheme:light}
      #lsb-shell{display:none;position:fixed;inset:0;z-index:7999;pointer-events:none}
      #lsb-shell > *{pointer-events:auto}
      html.lsb-skin-shell-on #lsb-shell{font-family:var(--lsb-shell-font-family,${FONT_SANS})}
      #lsb-shell-header{position:fixed;top:0;left:0;right:0;height:var(--lsb-shell-header);z-index:8002;display:grid;align-items:center;grid-template-columns:var(--lsb-shell-rail) minmax(160px,360px) minmax(0,1fr) auto auto;column-gap:0;padding:0 16px 0 0;background:color-mix(in srgb,var(--panel,#fff) 78%,transparent);backdrop-filter:blur(16px) saturate(140%);-webkit-backdrop-filter:blur(16px) saturate(140%);box-shadow:0 1px 0 color-mix(in srgb,var(--line,#ddd) 55%,transparent);font-family:${FONT_SANS}}
      #lsb-shell-rail{position:fixed;top:0;left:0;bottom:0;width:var(--lsb-shell-rail);z-index:8001;display:flex;flex-direction:column;background:var(--bg,#f4f5f7);color:var(--lsb-shell-text,var(--text,#222));border-right:1px solid var(--line-soft,#e8e8e8);font-family:${FONT_SANS}}
      .lsb-shell-rail-scroll{flex:1;min-height:0;margin-top:var(--lsb-shell-header);overflow:auto;padding:8px 12px 12px;display:flex;flex-direction:column;scroll-padding-block:8px}
      .lsb-shell-rail-scroll [data-lsb-shell-section="home"]{flex:0 0 auto}
      .lsb-shell-rail-scroll [data-lsb-shell-section="boards"]{flex:1 1 auto;min-height:64px;max-height:200px;overflow:auto}
      .lsb-shell-rail-scroll [data-lsb-shell-section="tools"]{flex:0 0 auto}
      .lsb-shell-rail-scroll [data-lsb-shell-section="home"] .lsb-shell-nav-section{margin-bottom:8px}
      .lsb-shell-rail-scroll [data-lsb-shell-section="boards"] .lsb-shell-nav-section,.lsb-shell-rail-scroll [data-lsb-shell-section="tools"] .lsb-shell-nav-section{margin-bottom:0}
      .lsb-shell-me{flex:0 0 auto;min-height:0;max-height:none;overflow:visible;margin:0 0 10px}
      .lsb-shell-me .sidebar-card.user-card{margin:0;padding:10px 10px;border:0;box-shadow:none;border-radius:var(--lsb-radius);background:color-mix(in srgb,var(--panel,#fff) 72%,transparent)}
      .lsb-shell-me .user-header-info{gap:8px}
      .lsb-shell-me .user-avatar-big img,.lsb-shell-me .avatar-img{width:40px!important;height:40px!important}
      .lsb-shell-me .user-name{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .lsb-shell-me .user-rank{font-size:11px;color:var(--text-muted,#888)}
      .lsb-shell-rail-foot{flex:0 0 auto;padding:10px 12px 14px;border-top:1px solid var(--line-soft,#e8e8e8)}
      .lsb-shell-brand{display:flex;align-items:center;gap:8px;margin:0;width:100%;height:100%;padding:0 14px;font-weight:700;font-size:14px;letter-spacing:-.02em;color:var(--lsb-shell-accent,var(--brand,#5eaaa0));text-decoration:none;min-width:0;white-space:nowrap;overflow:hidden}
      .lsb-shell-logo{flex:0 0 22px;width:22px;height:22px;border-radius:6px;display:block}
      .lsb-shell-search-host{min-width:0;max-width:360px;width:100%;box-sizing:border-box;padding-left:var(--lsb-shell-main-inset)}
      .lsb-shell-search-host .search-form,.lsb-shell-search-host .lsb-shell-search{display:flex;align-items:center;gap:8px;margin:0;padding:3px 6px 3px 10px;width:100%;max-width:none;justify-self:stretch;grid-column:auto;grid-row:auto;border-radius:var(--lsb-radius);overflow:hidden;background:color-mix(in srgb,var(--bg,#f4f5f7) 88%,transparent)}
      .lsb-shell-search-host .search-page-link{display:flex;align-items:center;margin:0;padding:0;width:100%;max-width:none;height:30px;grid-area:auto;grid-column:auto;grid-row:auto;justify-self:stretch;border:1px solid var(--line,#ddd);border-radius:var(--lsb-radius);background:color-mix(in srgb,var(--bg,#f4f5f7) 88%,transparent);color:var(--text-subtle,#888);text-decoration:none;overflow:hidden}
      .lsb-shell-search-host .search-page-fake-input{flex:1;min-width:0;padding:0 10px;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .lsb-shell-search-host .search-page-fake-icon{display:inline-flex;align-items:center;justify-content:center;flex:0 0 30px;width:30px;height:100%}
      .lsb-shell-search-host select{border:0;border-radius:var(--lsb-radius-sm);background:transparent;color:var(--text,#222);font-size:12px;height:26px}
      .lsb-shell-search-host input[type=search],.lsb-shell-search-host input[name=q]{flex:1;min-width:0;height:26px;border:0;border-radius:var(--lsb-radius-sm);background:transparent;color:var(--text,#222);padding:0 8px;font-size:13px}
      .lsb-shell-search-host button{border:0;border-radius:var(--lsb-radius-sm);height:26px;padding:0 10px;background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0);font-size:12px;cursor:pointer;transition:background-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      .lsb-shell-extras{display:flex;align-items:center;gap:14px;min-width:0;overflow:hidden;margin-left:16px}
      .lsb-shell-extras a{flex:0 0 auto;color:var(--text,#222);text-decoration:none;font-size:13px;font-weight:500;white-space:nowrap;transition:color 160ms var(--lsb-ease-out)}
      .lsb-shell-where{margin-left:16px;font-size:13px;font-weight:600;letter-spacing:-.01em;color:var(--text,#222);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:22vw}
      .lsb-shell-theme{margin-left:8px;display:flex;align-items:center;gap:8px;overflow:visible;position:relative}
      .lsb-shell-theme [data-themes-mode-toggle]{border:0;background:transparent;color:var(--text,#222);cursor:pointer;width:32px;height:32px;padding:4px;border-radius:var(--lsb-radius-sm);transition:background-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      .lsb-shell-theme [data-themes-mode-toggle] svg{display:block;width:18px;height:18px}
      .lsb-shell-theme .dark-mode-control{position:relative;flex:0 0 auto;grid-area:auto;justify-self:auto}
      .lsb-shell-theme .dark-mode-menu{z-index:8003}
      html.lsb-skin-shell-on #color-scheme-modal{z-index:8020!important}
      html.lsb-skin-shell-on #notify-modal{z-index:8020!important}
      html.lsb-skin-shell-on .lsb-shell-theme-modal{z-index:8020!important}
      .lsb-shell-theme .color-scheme-top-link{display:inline-flex;width:30px;height:30px;align-items:center;justify-content:center;grid-area:auto;justify-self:auto;flex:0 0 30px;color:var(--text-muted,#888);text-decoration:none}
      .lsb-shell-theme .color-scheme-top-link svg{width:17px;height:17px;display:block}
      #lsb-shell-aside{display:none;flex-direction:column;position:fixed;top:var(--lsb-shell-header);right:0;bottom:0;width:var(--lsb-shell-aside);z-index:7999;overflow:hidden;padding:0;background:var(--bg,#f4f5f7);color:var(--lsb-shell-text,var(--text,#222));border-left:1px solid var(--line-soft,#e8e8e8);font-family:${FONT_SANS}}
      #lsb-shell-aside-tabs{display:flex;align-items:center;gap:4px;min-height:40px;padding:6px 10px;border-bottom:1px solid var(--line-soft,#e8e8e8);background:color-mix(in srgb,var(--panel,#fff) 72%,transparent)}
      #lsb-shell-aside-tabs[hidden]{display:none!important}
      #lsb-shell-aside-tabs [data-lsb-shell-aside-tab]{flex:1 1 0;min-width:0;height:28px;padding:0 8px;border:0;border-radius:var(--lsb-radius-sm);background:transparent;color:var(--text-muted,#888);font:inherit;font-size:12px;cursor:pointer;transition:background-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      #lsb-shell-aside-tabs [data-lsb-shell-aside-tab][aria-selected="true"]{background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0);font-weight:600}
      .lsb-shell-aside-panes{flex:1 1 auto;height:auto;min-height:0}
      [data-lsb-shell-aside-pane]{height:100%;min-height:0;box-sizing:border-box;overflow:auto;padding:12px 10px 16px}
      [data-lsb-shell-aside-pane]:not([hidden]){animation:lsb-fade-in 180ms var(--lsb-ease-spring) both}
      [data-lsb-shell-aside-pane][hidden]{display:none!important}
      #lsb-shell-aside .sidebar-card{margin:0 0 10px;padding:10px 10px 8px;border-radius:var(--lsb-radius);background:color-mix(in srgb,var(--panel,#fff) 78%,transparent)}
      .lsb-shell-nav-section{margin:0 0 16px}
      .lsb-shell-nav-section h2{margin:0 8px 6px;font-size:11px;font-weight:600;color:var(--text-muted,#888);letter-spacing:.04em}
      .lsb-shell-nav .lsb-shell-link{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:var(--lsb-radius-sm);color:var(--text,#222);text-decoration:none;font-size:13px;font-weight:500;width:100%;border:0;background:transparent;cursor:pointer;text-align:left;font-family:inherit;box-sizing:border-box;transition:background-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      .lsb-shell-nav .lsb-shell-link-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .lsb-shell-nav .lsb-shell-count{flex:0 0 auto;font-size:11px;font-weight:500;color:var(--text-muted,#888);font-variant-numeric:tabular-nums}
      [data-lsb-shell-section="boards"] .lsb-shell-link{min-height:26px;padding:3px 10px;font-size:12px;line-height:20px;letter-spacing:0}
      .lsb-shell-tools-toggle{min-height:30px;padding:5px 10px;color:var(--text-muted,#888);font-size:12px;font-weight:600;line-height:20px;letter-spacing:0;cursor:pointer;list-style-position:inside;transition:color 160ms var(--lsb-ease-out)}
      .lsb-shell-tools-toggle:hover{color:var(--text,#222)}
      .lsb-shell-tools-toggle:focus-visible{outline:2px solid var(--brand,#5eaaa0);outline-offset:-2px;border-radius:var(--lsb-radius-sm)}
      [data-lsb-shell-section="tools"] details[open] .lsb-shell-nav{margin-top:4px;animation:lsb-fade-in 180ms var(--lsb-ease-spring) both}
      @media(max-height:600px){.lsb-shell-rail-scroll{padding-bottom:8px}.lsb-shell-me,.lsb-shell-nav-section{margin-bottom:8px}.lsb-shell-nav .lsb-shell-link{padding-block:4px}}
      .lsb-shell-nav a.is-active{background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0);font-weight:600}
      .lsb-shell-settings{width:100%;height:32px;border:0;border-radius:var(--lsb-radius-sm);cursor:pointer;background:transparent;color:var(--text,#222);font-size:13px;font-weight:600;transition:background-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      .lsb-shell-settings:active,.lsb-shell-nav .lsb-shell-link:active{transform:scale(.98)}
      #lsb-shell-timeline{position:fixed;top:calc(var(--lsb-shell-header) + 20px);right:14px;bottom:28px;width:var(--lsb-shell-timeline);z-index:7998;display:flex;flex-direction:column;align-items:center;gap:8px;font-family:${FONT_SANS};font-size:11px;font-weight:600;color:var(--text-muted,#888)}
      #lsb-shell-timeline[hidden]{display:none!important}
      html.lsb-skin-shell-on .image-lightbox-image:not(.image-lightbox-zoomed){max-width:100%;max-height:100%}
      /* Native zoom sets pixel dimensions and removes its own limits. Keep the actual stage within the shell's available viewport, not the full vw. */
      html.lsb-skin-shell-on .image-lightbox-overlay{box-sizing:border-box;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
      html.lsb-skin-shell-on .image-lightbox-dialog{max-width:100%;max-height:100%;min-width:0;min-height:0}
      .lsb-shell-edge{border:0;background:transparent;color:var(--text,#222);cursor:pointer;font:inherit;font-weight:600;padding:4px;transition:color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      .lsb-shell-edge:active{transform:scale(.97)}
      .lsb-shell-now{text-align:center;line-height:1.25}
      .lsb-shell-now strong{display:block;color:var(--text,#222);font-size:12px}
      .lsb-shell-track{flex:1;width:3px;padding:0;border:0;border-radius:99px;cursor:pointer;background:var(--line-soft,#e6e6e6);position:relative;min-height:64px}
      .lsb-shell-thumb{position:absolute;left:50%;top:var(--lsb-timeline-progress,0%);width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:var(--brand,#5eaaa0);transition:top 180ms var(--lsb-ease-spring),transform 160ms var(--lsb-ease-out),box-shadow 160ms var(--lsb-ease-out)}
      .lsb-shell-track:hover .lsb-shell-thumb{transform:scale(1.25);box-shadow:0 0 0 4px color-mix(in srgb,var(--brand,#5eaaa0) 22%,transparent)}
      html.lsb-skin-shell-on li.post-item{padding-block:8px!important;border-radius:var(--lsb-radius)}
      html.lsb-skin-shell-on li.post-item .post-title{font-weight:600;font-size:14px;letter-spacing:-.01em;line-height:1.3}
      html.lsb-skin-shell-on li.post-item .post-meta{font-size:12px;font-weight:400;color:var(--text-muted,#888)}
      html.lsb-skin-shell-on li.post-item .post-avatar img{width:32px!important;height:32px!important;border-radius:50%}
      html.lsb-skin-shell-on li.post-item:not(.post-entry) .meta-icon{display:none}
      html.lsb-skin-shell-on main.wrap{max-width:none!important;margin-left:0!important;margin-right:0!important;width:auto!important;padding-left:var(--lsb-shell-gutter)!important}
      html.lsb-skin-shell-on .forum-layout.forum-layout-has-sidebar{gap:12px!important}
      html.lsb-skin-shell-on main.wrap,html.lsb-skin-shell-on .forum-main,html.lsb-skin-shell-on .home-shell,html.lsb-skin-shell-on ul.post-list{border-radius:var(--lsb-radius-lg)}
      @media(min-width:900px){
        html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) .main-panel{position:relative}
        html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) .main-panel > .post-topic-title{flex-shrink:0}
        html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode),html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode){box-sizing:border-box!important;height:100vh!important;max-height:100vh!important;overflow:hidden!important}
        html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) body,html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode) body{box-sizing:border-box!important;display:flex!important;flex-direction:column!important;height:calc(100vh - var(--lsb-shell-header))!important;max-height:calc(100vh - var(--lsb-shell-header))!important;min-height:0!important;margin:0!important;overflow:hidden!important}
        html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) body > main.wrap,html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode) body > main.wrap{box-sizing:border-box!important;display:flex!important;flex:1 1 auto!important;flex-direction:column!important;width:auto!important;max-width:none!important;margin-left:0!important;margin-right:0!important;padding-right:0!important;height:100%!important;max-height:100%!important;min-width:0!important;min-height:0!important;overflow:hidden!important}
        html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) body > main.wrap .home-shell,html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) body > main.wrap > .forum-enhancements-page-content,html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) body > main.wrap .home-shell > .forum-layout.forum-layout-has-sidebar,html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) body > main.wrap .home-shell > .forum-layout.forum-layout-has-sidebar > .forum-main,html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode) body > main.wrap .home-shell,html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode) body > main.wrap > .forum-enhancements-page-content,html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode) body > main.wrap .home-shell > .forum-layout.forum-layout-has-sidebar,html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode) body > main.wrap .home-shell > .forum-layout.forum-layout-has-sidebar > .forum-main{box-sizing:border-box!important;display:flex!important;flex:1 1 auto!important;flex-direction:column!important;width:100%!important;max-width:none!important;min-width:0!important;min-height:0!important}
        html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) body > main.wrap .home-shell,html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode) body > main.wrap .home-shell{padding-right:0!important}
        html.lsb-skin-shell-on.lsb-skin-shell-topic:not(.lsb-canvas-mode) body > main.wrap .home-shell > .forum-layout.forum-layout-has-sidebar > .forum-main > .main-panel,html.lsb-skin-shell-on.lsb-skin-shell-home:not(.lsb-canvas-mode) body > main.wrap .home-shell > .forum-layout.forum-layout-has-sidebar > .forum-main > .main-panel{box-sizing:border-box!important;display:flex!important;flex:1 1 auto!important;flex-direction:column!important;width:100%!important;max-width:none!important;min-width:0!important;min-height:0!important;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain;scrollbar-gutter:stable}
      }
      html.lsb-skin-shell-on .post-content img,html.lsb-skin-shell-on .post-content video{border-radius:var(--lsb-radius-sm)}
      html.lsb-skin-shell-on .pagination a,html.lsb-skin-shell-on .pagination span,html.lsb-skin-shell-on .tab-link,html.lsb-skin-shell-on .sort-tabs a{border-radius:var(--lsb-radius-sm)!important}
      html.lsb-skin-shell-on .pagination-bar.sb-infinite-scroll-pagination-hidden{display:none!important}
      html.lsb-skin-shell-on form.ajax-reply-form,html.lsb-skin-shell-on .reply-box,html.lsb-skin-shell-on textarea{border-radius:var(--lsb-radius)!important}
      @media(min-width:900px){
        html.lsb-skin-shell-on #lsb-shell{display:block}
        html.lsb-skin-shell-on main.wrap > .forum-enhancements-page-content{margin-left:0!important;min-width:0}
        html.lsb-skin-shell-on{padding-top:var(--lsb-shell-header);padding-left:var(--lsb-shell-rail)}
        html.lsb-skin-shell-topic{padding-right:var(--lsb-shell-timeline)}
        html.lsb-skin-shell-on .lsb-native-header-hidden,html.lsb-skin-shell-on .forum-more-region,html.lsb-skin-shell-on .lsb-native-sidebar-hidden,html.lsb-skin-shell-on .lsb-native-left-hidden,html.lsb-skin-shell-on aside.sidebar:not(#mobile-menu-drawer):not(.mobile-menu-drawer),html.lsb-skin-shell-on .forum-enhancements-left-fixed,html.lsb-skin-shell-on .lsb-launcher{display:none!important}
        html.lsb-skin-shell-on .forum-layout.forum-layout-has-sidebar{display:block!important;grid-template-columns:1fr!important}
        html.lsb-skin-shell-user{padding-right:var(--lsb-shell-aside)}
        html.lsb-skin-shell-user #lsb-shell-aside{display:block}
        html.lsb-skin-shell-on .image-lightbox-overlay{top:var(--lsb-shell-header);left:var(--lsb-shell-rail);right:0;bottom:0}
        html.lsb-skin-shell-topic .image-lightbox-overlay{right:var(--lsb-shell-timeline)}
        html.lsb-skin-shell-user .image-lightbox-overlay{right:var(--lsb-shell-aside)}
      }
      @media(min-width:1100px){
        html.lsb-skin-shell-on,html.lsb-skin-shell-topic{padding-right:var(--lsb-shell-aside)}
        html.lsb-skin-shell-on #lsb-shell-aside{display:flex}
        html.lsb-skin-shell-on #lsb-shell-timeline{display:none!important}
        html.lsb-skin-shell-on .image-lightbox-overlay{right:var(--lsb-shell-aside)}
      }
      @media(hover:hover) and (pointer:fine){.lsb-shell-nav .lsb-shell-link:hover{background:color-mix(in srgb,var(--bg,#fff) 40%,transparent)}.lsb-shell-extras a:hover{color:var(--brand,#5eaaa0)}.lsb-shell-settings:hover{background:var(--brand-soft,#e8f4f2)}}
      @media(prefers-reduced-transparency:reduce){#lsb-shell-header,html.lsb-skin-glass-on #lsb-shell-header{background:var(--lsb-shell-panel,var(--panel,#fff));backdrop-filter:none;-webkit-backdrop-filter:none}}
      @media(prefers-reduced-motion:reduce){html.lsb-skin-shell-on #lsb-shell *{scroll-behavior:auto!important;transform:none!important;transition:none!important;animation:none!important}#lsb-shell-progress,#lsb-shell-progress [data-lsb-shell-progress-bar]{transition:none!important}}
      ${SHARED_ROUTE_CSS}
      #lsb-shell-workspace > [data-lsb-shell-video],#lsb-shell-workspace > [data-lsb-shell-image]{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;pointer-events:none;opacity:0;transition:opacity 280ms var(--lsb-ease-out)}
      html.lsb-skin-video-on #lsb-shell-workspace > [data-lsb-shell-video],html.lsb-skin-image-on #lsb-shell-workspace > [data-lsb-shell-image]{opacity:1}
      @media(max-width:699px){
        html.lsb-skin-shell-on{padding:0!important;overflow:hidden}
        html.lsb-skin-shell-on body{overflow:hidden}
        html.lsb-skin-shell-on #lsb-shell{display:block}
        html.lsb-skin-shell-on .lsb-native-header-hidden,html.lsb-skin-shell-on .forum-more-region,html.lsb-skin-shell-on .lsb-native-sidebar-hidden,html.lsb-skin-shell-on .lsb-native-left-hidden,html.lsb-skin-shell-on aside.sidebar:not(#mobile-menu-drawer):not(.mobile-menu-drawer),html.lsb-skin-shell-on .forum-enhancements-left-fixed{display:none!important}
      }
      html.lsb-skin-glass-on #lsb-shell-header{background:color-mix(in srgb,var(--lsb-shell-panel,var(--panel,#fff)) var(--lsb-shell-glass-opacity,.72),transparent);backdrop-filter:blur(var(--lsb-shell-glass-blur,18px));-webkit-backdrop-filter:blur(var(--lsb-shell-glass-blur,18px))}
    `
  }

  // · B2 canvasCss: iOS27 单画布（状态/浮层/响应式） ──
  function canvasCss() {
    return `
      html.lsb-skin-shell-on.lsb-canvas-mode{--lsb-canvas-safe-top:env(safe-area-inset-top,0px);--lsb-canvas-chrome-height:56px;--lsb-canvas-site-status-width:340px;--lsb-canvas-safe-bottom:env(safe-area-inset-bottom,0px);--lsb-canvas-surface-bg:color-mix(in srgb,var(--lsb-shell-panel,var(--panel,#fff)) calc(var(--lsb-shell-glass-opacity,.72) * 100%),transparent);--lsb-glass-fill:var(--lsb-canvas-surface-bg);--lsb-glass-border:color-mix(in srgb,var(--lsb-shell-text,var(--text,#222)) 18%,transparent);--lsb-glass-highlight:inset 0 1px 0 rgb(255 255 255 / 42%);--lsb-glass-shadow:0 14px 38px color-mix(in srgb,var(--lsb-shell-text,var(--text,#222)) 18%,transparent);--lsb-glass-blur:var(--lsb-shell-glass-blur,18px);--lsb-glass-saturation:140%;--lsb-canvas-content-bg:color-mix(in srgb,var(--lsb-shell-panel,var(--panel,#fff)) 94%,var(--bg,#f4f5f7));--lsb-canvas-media-scrim:rgb(8 12 22 / 18%);--lsb-canvas-radius:var(--lsb-shell-radius,16px);--lsb-ease-out:cubic-bezier(.22,1,.36,1);--lsb-ease-spring:cubic-bezier(.16,1,.3,1);min-height:100%;padding:0!important;background:var(--bg,#f4f5f7);color:var(--lsb-shell-text,var(--text,#222));font-size:var(--lsb-shell-font-size,14px)}
      html.lsb-skin-shell-on.lsb-canvas-mode body{min-height:100%;overflow-x:clip!important;overflow-y:visible!important;padding:0!important;isolation:isolate}
      html.lsb-skin-shell-on.lsb-canvas-mode #color-scheme-modal{z-index:8020!important}
      html.lsb-skin-shell-on.lsb-canvas-mode #notify-modal{z-index:8020!important}
      html.lsb-skin-shell-on.lsb-canvas-mode .lsb-shell-theme-modal{z-index:8020!important}
      html.lsb-skin-shell-on.lsb-canvas-mode body::before{content:'';position:fixed;inset:0;z-index:0;pointer-events:none;background:var(--lsb-canvas-media-scrim);opacity:0;transition:opacity 280ms var(--lsb-ease-out)}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-skin-video-on body::before,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-skin-image-on body::before{opacity:1}
      ${SHARED_ROUTE_CSS}
      html.lsb-skin-shell-on.lsb-canvas-mode .lsb-canvas-content-root{position:relative;z-index:1;background:var(--lsb-canvas-content-bg);color:var(--lsb-shell-text,var(--text,#222));padding-top:0!important}
      html.lsb-skin-shell-on.lsb-canvas-mode .lsb-canvas-content-root > .forum-enhancements-page-content{margin-left:0!important;min-width:0}
      html.lsb-skin-shell-on.lsb-canvas-mode main.wrap,html.lsb-skin-shell-on.lsb-canvas-mode .forum-main,html.lsb-skin-shell-on.lsb-canvas-mode .home-shell{box-sizing:border-box;display:block!important;width:auto!important;max-width:1120px!important;margin:0 auto!important;padding:calc(64px + var(--lsb-canvas-safe-top)) 24px calc(116px + var(--lsb-canvas-safe-bottom))!important}
      html.lsb-skin-shell-on.lsb-canvas-mode .lsb-canvas-content-root .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode .lsb-canvas-content-root .forum-main{padding-top:0!important}
      html.lsb-skin-shell-on.lsb-canvas-mode .lsb-canvas-content-root .main-panel{padding-top:0!important}
      html.lsb-skin-shell-on.lsb-canvas-mode:not(.lsb-canvas-page-home) .lsb-canvas-content-root{margin-top:calc(64px + var(--lsb-canvas-safe-top))!important}
      html.lsb-skin-shell-on.lsb-canvas-mode main.wrap,html.lsb-skin-shell-on.lsb-canvas-mode .forum-main,html.lsb-skin-shell-on.lsb-canvas-mode .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode .main-panel{font-family:var(--lsb-shell-font-family,${FONT_SANS})!important;font-size:var(--lsb-shell-font-size,14px)}
      html.lsb-skin-shell-on.lsb-canvas-mode [data-canvas-profile-slot]{display:block;position:relative;margin:0 0 16px;padding:0;max-width:100%}
      html.lsb-skin-shell-on.lsb-canvas-mode [data-canvas-profile-slot] > .sidebar-card.user-card{display:block!important;width:100%;margin:0;padding:12px 14px;border:1px solid color-mix(in srgb,var(--line,#ddd) 72%,transparent);border-radius:var(--lsb-canvas-radius);background:var(--lsb-canvas-surface-bg);backdrop-filter:blur(var(--lsb-shell-glass-blur,18px)) saturate(140%);box-shadow:0 8px 24px color-mix(in srgb,var(--text,#222) 10%,transparent)}
      [data-canvas-profile-slot] .user-header-info{gap:10px}
      [data-canvas-profile-slot] .user-avatar-big img,[data-canvas-profile-slot] .avatar-img{width:42px!important;height:42px!important}
      [data-canvas-profile-slot] .user-links{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
      [data-canvas-profile-slot] .user-links a{display:inline-flex;align-items:center;gap:4px;padding:5px 8px;border-radius:999px;background:color-mix(in srgb,var(--panel,#fff) 42%,transparent);color:inherit;text-decoration:none;font-size:12px}
      [data-canvas-profile-slot] .btn-post{display:inline-flex;margin-top:10px}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user main.wrap{max-width:1120px!important;display:flex!important;flex-direction:column!important;gap:0!important}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-profile],html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list]{box-sizing:border-box;width:min(980px,100%)!important;max-width:980px!important;margin-left:auto!important;margin-right:auto!important;min-width:0}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-profile]{position:sticky;top:calc(10px + var(--lsb-canvas-safe-top) + var(--lsb-canvas-chrome-height) + 6px);z-index:25;margin:0 auto!important;overflow:visible;width:fit-content!important;max-width:min(100%,760px)!important}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-profile] > .sidebar-card.user-card{display:block!important;width:fit-content!important;max-width:100%;margin:0;padding:12px 14px;border:1px solid color-mix(in srgb,var(--line,#ddd) 72%,transparent);border-radius:var(--lsb-canvas-radius);background:var(--lsb-canvas-surface-bg);backdrop-filter:blur(var(--lsb-shell-glass-blur,18px)) saturate(140%);box-shadow:0 8px 24px color-mix(in srgb,var(--text,#222) 10%,transparent);transition:none}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list]{margin:12px auto 0!important;padding:12px!important;border:1px solid color-mix(in srgb,var(--line,#ddd) 72%,transparent);border-radius:var(--lsb-canvas-radius);background:var(--lsb-canvas-surface-bg);backdrop-filter:blur(var(--lsb-shell-glass-blur,18px)) saturate(140%);box-shadow:0 8px 24px color-mix(in srgb,var(--text,#222) 8%,transparent)}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list] > .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list] > .forum-layout,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list] > .forum-main,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list] .forum-layout.forum-layout-has-sidebar,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list] .forum-main,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list] .main-panel{display:block!important;width:100%!important;max-width:none!important;margin:0!important;padding:0!important;background:transparent!important}
      html.lsb-skin-shell-on.lsb-canvas-mode .forum-layout.forum-layout-has-sidebar{display:block!important;grid-template-columns:1fr!important}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .forum-main{padding:0!important}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home [data-canvas-profile-slot]{width:fit-content!important;max-width:min(100%,760px)!important;margin:0 auto 12px!important}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home [data-canvas-profile-slot] > .sidebar-card.user-card{width:fit-content!important;max-width:100%;max-height:none!important;overflow:visible!important;padding:12px 14px;border-radius:var(--lsb-canvas-radius)}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home [data-canvas-profile-slot] .user-links{display:flex!important}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home [data-canvas-profile-slot] .btn-post{display:inline-flex!important}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home [data-canvas-profile-slot] .user-avatar-big img,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home [data-canvas-profile-slot] .avatar-img{width:36px!important;height:36px!important}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .home-shell{background:transparent!important;border:0!important;box-shadow:none!important;border-radius:0!important;overflow:visible}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .main-panel{background:var(--lsb-canvas-surface-bg)!important;border:1px solid color-mix(in srgb,var(--line,#ddd) 72%,transparent);border-radius:var(--lsb-canvas-radius)!important;box-shadow:0 8px 24px color-mix(in srgb,var(--text,#222) 8%,transparent);overflow:hidden}
      @media(min-width:700px){
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home body,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic body{height:100vh!important;max-height:100vh!important;overflow:clip!important}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .main-panel{position:relative}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .main-panel > .post-topic-title{flex-shrink:0}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .lsb-canvas-content-root,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .lsb-canvas-content-root{display:flex!important;flex-direction:column!important;min-height:0!important;height:100vh!important;max-height:100vh!important;overflow:hidden!important;overscroll-behavior:none}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .lsb-canvas-content-root{margin-top:0!important;padding-top:calc(64px + var(--lsb-canvas-safe-top))!important}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .forum-main,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .forum-main{width:100%!important;padding:0!important}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .home-shell{border:0!important}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .lsb-canvas-content-root > .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .lsb-canvas-content-root > .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .lsb-canvas-content-root > .forum-enhancements-page-content,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .lsb-canvas-content-root > .forum-enhancements-page-content,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .lsb-canvas-content-root > .forum-enhancements-page-content > .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .lsb-canvas-content-root > .forum-enhancements-page-content > .home-shell,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .home-shell > .forum-layout.forum-layout-has-sidebar,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .home-shell > .forum-layout.forum-layout-has-sidebar,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .forum-layout.forum-layout-has-sidebar > .forum-main,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .forum-layout.forum-layout-has-sidebar > .forum-main{display:flex!important;flex:1 1 auto;flex-direction:column;min-width:0;min-height:0}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-topic .forum-main > .main-panel,html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .forum-main > .main-panel{display:flex!important;flex:1 1 auto;flex-direction:column;min-width:0;min-height:0;overflow-y:auto!important;overflow-x:hidden!important;overscroll-behavior:contain;scrollbar-gutter:stable}
      }
      @media(max-width:699px){
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .lsb-canvas-content-root{height:auto!important;max-height:none!important;overflow:visible!important}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .main-panel{height:auto!important;max-height:none!important;overflow:visible!important}
      }
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home .topic-toolbar{min-height:44px;margin:0!important;padding:8px 12px!important;align-items:center}
      html.lsb-skin-shell-on.lsb-canvas-mode .lsb-native-header-hidden,html.lsb-skin-shell-on.lsb-canvas-mode .lsb-native-sidebar-hidden,html.lsb-skin-shell-on.lsb-canvas-mode .lsb-native-left-hidden,html.lsb-skin-shell-on.lsb-canvas-mode .forum-more-region,html.lsb-skin-shell-on.lsb-canvas-mode aside.sidebar:not(#mobile-menu-drawer):not(.mobile-menu-drawer),html.lsb-skin-shell-on.lsb-canvas-mode .forum-enhancements-left-fixed,html.lsb-skin-shell-on .lsb-launcher{display:none!important}
      html.lsb-canvas-route-pending body > .top,html.lsb-canvas-route-pending body > header,html.lsb-canvas-route-pending body > .site-header,html.lsb-canvas-route-pending body > [data-site-header],html.lsb-canvas-route-pending .forum-more-region,html.lsb-canvas-route-pending aside.sidebar:not(#mobile-menu-drawer):not(.mobile-menu-drawer),html.lsb-canvas-route-pending .forum-enhancements-left-fixed,html.lsb-canvas-route-pending #mobile-menu,html.lsb-canvas-route-pending .mobile-menu-backdrop,html.lsb-canvas-route-pending .lsb-launcher{display:none!important}
      html.lsb-skin-shell-on.lsb-canvas-mode li.post-item:not(.post-entry) .meta-icon{display:none}
      html.lsb-skin-shell-on.lsb-canvas-mode li.post-item{padding-block:8px!important;border-radius:var(--lsb-canvas-radius)}
      html.lsb-skin-shell-on.lsb-canvas-mode li.post-entry{border-radius:var(--lsb-canvas-radius)}
      #lsb-shell[data-lsb-canvas-shell]{display:block;position:fixed;inset:0;z-index:7999;pointer-events:none;font-family:var(--lsb-shell-font-family,${FONT_SANS});color:var(--lsb-shell-text,var(--text,#222))}
      #lsb-shell[data-lsb-canvas-shell] *{box-sizing:border-box}
      #lsb-shell[data-lsb-canvas-shell] > [data-lsb-shell-video],#lsb-shell[data-lsb-canvas-shell] > [data-lsb-shell-image]{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;pointer-events:none;opacity:0;transition:opacity 280ms var(--lsb-ease-out)}
      html.lsb-skin-video-on #lsb-shell[data-lsb-canvas-shell] > [data-lsb-shell-video],html.lsb-skin-image-on #lsb-shell[data-lsb-canvas-shell] > [data-lsb-shell-image]{opacity:1}
      html.lsb-skin-shell-on.lsb-canvas-mode body > [data-lsb-shell-video][data-lsb-shell-video-layer="canvas"],html.lsb-skin-shell-on.lsb-canvas-mode body > [data-lsb-shell-image][data-lsb-shell-image-layer="canvas"]{position:fixed;inset:0;width:100%;height:100%;box-sizing:border-box;object-fit:cover;z-index:0;pointer-events:none;opacity:0;transition:opacity 280ms var(--lsb-ease-out)}
      html.lsb-skin-video-on.lsb-canvas-mode body > [data-lsb-shell-video][data-lsb-shell-video-layer="canvas"],html.lsb-skin-image-on.lsb-canvas-mode body > [data-lsb-shell-image][data-lsb-shell-image-layer="canvas"]{opacity:1}
      #lsb-shell-surfaces{position:absolute;inset:0;pointer-events:none;--lsb-canvas-chrome-height:56px}
      #lsb-shell-surfaces > [data-surface]{pointer-events:auto}
      #lsb-shell-surfaces [data-surface]{font:inherit;color:inherit}
      [data-canvas-profile-host]{position:fixed;top:calc(10px + var(--lsb-canvas-safe-top));left:max(12px,calc((100% - 1120px) / 2 + 24px));z-index:8004;display:flex;align-items:center;min-width:0;pointer-events:auto;color:inherit}
      [data-canvas-profile-host][hidden]{display:none!important}
      [data-canvas-profile-host] > .sidebar-card.user-card{position:relative;display:block!important;box-sizing:border-box;width:190px;min-width:0;height:var(--lsb-canvas-chrome-height);max-height:var(--lsb-canvas-chrome-height);margin:0;padding:0 72px 0 10px;overflow:visible!important;border:1px solid var(--lsb-glass-border);border-radius:999px;background:var(--lsb-glass-fill);backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));-webkit-backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));box-shadow:var(--lsb-glass-highlight),var(--lsb-glass-shadow);transition:box-shadow 220ms var(--lsb-ease-out)}
      [data-canvas-profile-host]:not([data-expanded="true"]) > .sidebar-card.user-card{overflow:hidden!important}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-wrap{width:100%;height:100%;padding:0!important;margin:0!important;box-sizing:border-box}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-header{display:flex!important;align-items:center;min-height:100%;height:100%;margin:0!important;padding:0!important}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-header-info{display:flex!important;align-items:center;gap:6px;min-width:0;width:100%;height:100%;padding:0!important}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-avatar-big{display:flex!important;align-items:center;justify-content:center;flex:0 0 36px;width:36px!important;height:36px!important;min-width:36px}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-avatar-big img,[data-canvas-profile-host]:not([data-expanded="true"]) .avatar-img{display:block;width:36px!important;height:36px!important;min-width:36px;object-fit:cover}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-header-info > div{min-width:0;flex:0 1 auto;width:60px}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-name{display:block;max-width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:650;line-height:16px}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-rank,[data-canvas-profile-host]:not([data-expanded="true"]) .user-group,[data-canvas-profile-host]:not([data-expanded="true"]) .user-title,[data-canvas-profile-host]:not([data-expanded="true"]) .user-links a:not([data-canvas-profile-bell]),[data-canvas-profile-host]:not([data-expanded="true"]) .btn-post{display:none!important}
      [data-canvas-profile-host]:not([data-expanded="true"]) .user-links{position:absolute;top:50%;right:42px;display:flex!important;align-items:center;gap:4px;margin:0!important;transform:translateY(-50%)}
      [data-canvas-profile-host] .user-links a[data-canvas-profile-bell]{position:relative;display:inline-flex!important;align-items:center;justify-content:center;width:27px;height:27px;padding:0;border-radius:999px;background:color-mix(in srgb,var(--panel,#fff) 42%,transparent);font-size:0;line-height:1;color:inherit;transition:background-color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-canvas-profile-host] .user-links a[data-canvas-profile-bell]:active{transform:scale(.94)}
      [data-canvas-profile-host] .user-links a[data-canvas-profile-bell] .meta-icon{width:16px;height:16px;margin:0}
      [data-canvas-profile-host] .user-links a[data-canvas-profile-bell]:hover,[data-canvas-profile-host] .user-links a[data-canvas-profile-bell]:focus-visible{background:var(--brand-soft,#e8f4f2);outline:none}
      [data-canvas-profile-host] .user-links a[data-canvas-profile-bell] .notify-badge{position:absolute;top:-2px;right:-2px;min-width:9px;height:9px;padding:0;border:2px solid var(--lsb-shell-panel,var(--panel,#fff));border-radius:50%;font-size:0;line-height:0;background:var(--danger,#e07a7a)}
      [data-canvas-profile-host][data-expanded="true"]{align-items:flex-start}
      [data-canvas-profile-host][data-expanded="true"] > .sidebar-card.user-card{position:absolute;top:calc(100% + 8px);left:0;width:min(340px,calc(100vw - 24px));height:auto;max-height:none;padding:12px 14px;border-radius:var(--lsb-canvas-radius);box-shadow:var(--lsb-glass-highlight),0 18px 44px color-mix(in srgb,var(--lsb-shell-text,var(--text,#222)) 22%,transparent);transform-origin:top left;animation:lsb-popover-in 240ms var(--lsb-ease-spring) both}
      [data-canvas-profile-host][data-expanded="true"] .user-links{position:static;display:flex!important;gap:6px;flex-wrap:wrap;margin-top:10px!important}
      [data-canvas-profile-host][data-expanded="true"] .user-links a:not([data-canvas-profile-bell]){display:inline-flex!important}
      [data-canvas-profile-host][data-expanded="true"] .user-links a[data-canvas-profile-bell]{display:inline-flex!important;align-items:center;justify-content:center;width:auto!important;min-width:0;height:auto!important;min-height:27px;padding:5px 8px!important;gap:4px;font-size:12px!important;line-height:1.2;white-space:nowrap}
      [data-canvas-profile-host][data-expanded="true"] .user-links a[data-canvas-profile-bell] .meta-icon{flex:0 0 auto;width:14px;height:14px;margin:0}
      [data-canvas-profile-expand]{position:absolute;top:50%;right:4px;z-index:2;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:16px;line-height:1;transform:translateY(-50%);transition:background-color 160ms var(--lsb-ease-out),transform 240ms var(--lsb-ease-spring)}
      [data-canvas-profile-host][data-expanded="true"] [data-canvas-profile-expand]{transform:translateY(-50%) rotate(180deg)}
      [data-canvas-profile-expand]:active{transform:translateY(-50%) scale(.92)}
      [data-canvas-profile-host][data-expanded="true"] [data-canvas-profile-expand]:active{transform:translateY(-50%) rotate(180deg) scale(.92)}
      [data-canvas-profile-expand]:hover,[data-canvas-profile-expand]:focus-visible,[data-canvas-profile-host][data-expanded="true"] [data-canvas-profile-expand]{background:var(--brand-soft,#e8f4f2);outline:none}
      @media(max-width:1099px){
        [data-canvas-profile-host]{top:calc(6px + var(--lsb-canvas-safe-top));left:8px;max-width:190px}
        [data-canvas-profile-host] > .sidebar-card.user-card{width:190px}
        #lsb-shell-surfaces [data-surface="top-status"]{left:210px;right:8px;transform:none;max-width:none}
        #lsb-shell-surfaces [data-surface="top-status"][data-compact="true"]{transform:translateY(-34px)}
        #lsb-shell-surfaces [data-surface="site-status"]{display:none!important}
      }
      @media(max-width:699px){
        [data-canvas-profile-host]{max-width:184px}
        [data-canvas-profile-host] > .sidebar-card.user-card{width:184px}
        [data-canvas-profile-host]:not([data-expanded="true"]) .user-header-info > div,[data-canvas-profile-host]:not([data-expanded="true"]) .user-name,[data-canvas-profile-host]:not([data-expanded="true"]) .user-rank{width:54px;max-width:54px}
        #lsb-shell-surfaces [data-surface="top-status"]{left:204px;max-width:calc(100vw - 16px);height:var(--lsb-canvas-chrome-height);min-height:var(--lsb-canvas-chrome-height)}
      }
      @media(min-width:1100px){
        #lsb-shell-surfaces [data-surface="top-status"]{width:min(620px,calc(100vw - 24px));max-width:min(620px,calc(100vw - 24px))}
        #lsb-shell-surfaces [data-surface="site-status"]{position:fixed;top:calc(10px + var(--lsb-canvas-safe-top));right:max(12px,calc((100vw - 1120px) / 2 + 12px));z-index:8000;display:flex;align-items:center;justify-content:flex-end;width:auto;height:var(--lsb-canvas-chrome-height);min-height:var(--lsb-canvas-chrome-height);padding:0;border:0;border-radius:0;background:transparent;backdrop-filter:none;-webkit-backdrop-filter:none;box-shadow:none;overflow:visible}
        #lsb-shell-surfaces [data-surface="site-status"][hidden]{display:none!important}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-home:has([data-surface="site-status"]:not([hidden]) > [data-canvas-site-status-host][data-expanded="true"]) .lsb-canvas-content-root{padding-right:calc(var(--lsb-canvas-site-status-width) + 32px)!important}
      }
      [data-canvas-backdrop]{position:fixed;inset:0;z-index:8009;background:rgb(5 8 18 / 52%);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);pointer-events:auto}
      [data-canvas-backdrop]:not([hidden]){animation:lsb-fade-in 220ms var(--lsb-ease-spring) both}
      [data-canvas-backdrop][hidden]{display:none!important}
      [data-surface="top-status"]{position:fixed;top:calc(10px + var(--lsb-canvas-safe-top));left:50%;transform:translateX(-50%);z-index:8000;display:flex;align-items:center;gap:8px;height:var(--lsb-canvas-chrome-height);min-height:var(--lsb-canvas-chrome-height);max-width:min(840px,calc(100vw - 24px));padding:7px 10px;border:1px solid var(--lsb-glass-border);border-radius:999px;background:var(--lsb-glass-fill);backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));-webkit-backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));box-shadow:var(--lsb-glass-highlight),var(--lsb-glass-shadow);transition:opacity 240ms var(--lsb-ease-spring),transform 300ms var(--lsb-ease-spring),box-shadow 220ms var(--lsb-ease-out)}
      [data-surface="top-status"][data-compact="true"]{opacity:.78;transform:translate(-50%,-34px)}
      [data-surface="top-status"] button,[data-surface="tool-capsule"] button,[data-surface="tool-sheet"] button{font:inherit}
      [data-surface="top-status"] [data-canvas-status-title]{flex:0 0 auto;min-width:0;max-width:46vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:650}
      [data-route-transition="in"]{animation:lsb-route-title-in 240ms var(--lsb-ease-spring) both}
      @keyframes lsb-route-title-in{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
      @keyframes lsb-popover-in{from{opacity:0;transform:translateY(-6px) scale(.965)}to{opacity:1;transform:none}}
      @keyframes lsb-pop-in{from{opacity:0;transform:translateY(5px) scale(.95)}to{opacity:1;transform:none}}
      [data-canvas-status-links]{display:flex;align-items:center;gap:5px;flex:1 1 auto;min-width:0;overflow-x:auto;overscroll-behavior-inline:contain;scrollbar-width:none}
      [data-canvas-status-links]::-webkit-scrollbar{display:none}
      [data-canvas-pinned-links]{display:flex;align-items:center;gap:5px;flex:0 0 auto;min-width:0}
      [data-canvas-status-links] a,[data-canvas-pinned-links] a,[data-canvas-pinned-links] [data-canvas-navigation-trigger]{display:inline-flex;align-items:center;flex:0 0 auto;min-height:30px;padding:0 8px;border:0;border-radius:999px;color:inherit;text-decoration:none;font:inherit;font-size:12px;font-weight:550;white-space:nowrap;background:color-mix(in srgb,var(--panel,#fff) 48%,transparent);cursor:pointer;transition:background-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-canvas-status-links] a:active,[data-canvas-pinned-links] a:active,[data-canvas-pinned-links] [data-canvas-navigation-trigger]:active{transform:scale(.96)}
      [data-canvas-status-links] a:hover,[data-canvas-status-links] a:focus-visible,[data-canvas-pinned-links] a:hover,[data-canvas-pinned-links] a:focus-visible,[data-canvas-pinned-links] [data-canvas-navigation-trigger]:hover,[data-canvas-pinned-links] [data-canvas-navigation-trigger]:focus-visible{background:var(--brand-soft,#e8f4f2);outline:none}
      [data-canvas-search-host]{position:relative;display:flex;align-items:center;justify-content:center;flex:0 0 34px;width:34px;min-width:34px;max-width:34px;height:34px;margin-left:2px;overflow:visible}
      [data-canvas-search-host][hidden]{display:none!important}
      [data-canvas-search-trigger]{display:inline-flex;align-items:center;justify-content:center;flex:0 0 34px;width:34px;height:34px;padding:0;border:1px solid var(--lsb-glass-border);border-radius:50%;background:color-mix(in srgb,var(--panel,#fff) 42%,transparent);box-shadow:var(--lsb-glass-highlight);color:inherit;cursor:pointer;transition:background-color 160ms var(--lsb-ease-out),border-color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-canvas-search-trigger]:active{transform:scale(.93)}
      [data-canvas-search-trigger]:hover,[data-canvas-search-trigger]:focus-visible{background:var(--brand-soft,#e8f4f2);outline:none}
      [data-canvas-search-trigger] svg{display:block;width:17px;height:17px;stroke:currentColor;stroke-width:1.8;fill:none;stroke-linecap:round;stroke-linejoin:round}
      [data-canvas-search-panel]{position:absolute;top:calc(100% + 8px);right:0;z-index:8020;box-sizing:border-box;width:min(320px,calc(100vw - 24px));max-width:calc(100vw - 24px);padding:8px;border:1px solid var(--lsb-glass-border);border-radius:20px;background:var(--lsb-glass-fill);backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));-webkit-backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));box-shadow:var(--lsb-glass-highlight),var(--lsb-glass-shadow);transform-origin:top right}
      [data-canvas-search-panel]:not([hidden]){animation:lsb-popover-in 220ms var(--lsb-ease-spring) both}
      [data-canvas-search-panel][hidden]{display:none!important}
      [data-canvas-search-panel] .lsb-shell-search{display:flex!important;align-items:center;gap:4px;box-sizing:border-box;width:100%;min-width:0;max-width:none;height:34px;margin:0;padding:3px 5px 3px 9px;border:1px solid var(--lsb-glass-border);border-radius:999px;background:color-mix(in srgb,var(--panel,#fff) 42%,transparent);box-shadow:var(--lsb-glass-highlight);overflow:hidden}
      [data-canvas-search-panel] .lsb-shell-search input[type="search"],[data-canvas-search-panel] .lsb-shell-search input[name="q"]{box-sizing:border-box;flex:1 1 auto;width:100%;min-width:0;height:26px;margin:0;padding:0 5px;border:0;border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:12px}
      [data-canvas-search-panel] .lsb-shell-search select{flex:0 1 auto;max-width:68px;min-width:0;height:26px;border:0;border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:11px}
      [data-canvas-search-panel] .lsb-shell-search button{flex:0 0 auto;min-width:28px;height:26px;padding:0 7px;border:0;border-radius:999px;background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0);font:inherit;font-size:11px;cursor:pointer}
      [data-canvas-search-panel] .lsb-shell-search.search-page-link{display:flex!important;align-items:center;justify-content:space-between;min-width:40px;padding:0 9px;color:inherit;text-decoration:none;font-size:12px}
      [data-canvas-site-status-host]{position:relative;isolation:isolate;display:flex;align-items:center;gap:2px;width:auto;height:100%;min-height:var(--lsb-canvas-chrome-height);padding:0 8px 0 14px;border:0;border-radius:999px;background:transparent;box-shadow:none;overflow:visible;z-index:1;cursor:pointer;color:inherit}
      [data-canvas-site-status-host]::before{content:'';position:absolute;inset:0;z-index:0;border:1px solid var(--lsb-glass-border);border-radius:inherit;background:var(--lsb-glass-fill);backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));-webkit-backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));box-shadow:var(--lsb-glass-highlight),var(--lsb-glass-shadow);pointer-events:none}
      [data-canvas-site-status-host][hidden]{display:none!important}
      [data-canvas-site-status-body]{display:flex;align-items:center;gap:6px;width:100%;height:100%;min-width:0;overflow:hidden;border:0;border-radius:999px;background:transparent;backdrop-filter:none;-webkit-backdrop-filter:none;box-shadow:none}
      [data-canvas-site-status-body] > .sidebar-card{display:block!important;flex:0 0 auto!important;width:100%;height:var(--lsb-canvas-chrome-height)!important;max-height:var(--lsb-canvas-chrome-height)!important;overflow:hidden!important;margin:0;padding:0 34px 0 10px;border:0;border-radius:999px;background:transparent;box-shadow:none}
      [data-canvas-site-status-body] > .sidebar-card .quick-wrap{height:100%;padding:0!important;margin:0!important;display:flex;align-items:center;min-width:0}
      [data-canvas-site-status-body] > .sidebar-card .quick-title,[data-canvas-site-status-body] > .sidebar-card .daily-hot-topics-head{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:650}
      [data-canvas-site-status-body] > .sidebar-card .quick-links,[data-canvas-site-status-body] > .sidebar-card .daily-hot-topics-list{display:none!important}
      [data-canvas-site-status-body] [data-canvas-site-empty-state]{display:block!important;margin:0;padding:0 10px;color:var(--text-muted,#888);font-size:11px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      [data-canvas-site-status-body] [data-canvas-site-empty-state][hidden]{display:none!important}
      [data-canvas-site-status-host]:not([data-expanded="true"]) [data-canvas-site-status-body]{display:none!important}
      [data-canvas-site-status-label]{position:relative;z-index:1;display:inline-flex;align-items:center;border:0;padding:0;background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:550;line-height:1;white-space:nowrap;cursor:pointer}
      [data-canvas-site-status-expand]{position:relative;z-index:1;top:auto;right:auto;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:14px;line-height:1;transform:none;transition:background-color 160ms var(--lsb-ease-out),transform 240ms var(--lsb-ease-spring)}
      [data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-expand]{transform:rotate(180deg)}
      [data-canvas-site-status-expand]:active{transform:scale(.9)}
      [data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-expand]:active{transform:rotate(180deg) scale(.9)}
      [data-canvas-site-status-expand]:hover,[data-canvas-site-status-expand]:focus-visible,[data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-expand]{background:var(--brand-soft,#e8f4f2);outline:none}
      [data-canvas-site-status-host][data-expanded="true"]{align-items:center}
      [data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-body]{position:absolute;top:calc(100% + 8px);right:0;z-index:2;display:flex;flex-direction:column;align-items:stretch;gap:0;box-sizing:border-box;width:min(var(--lsb-canvas-site-status-width),calc(100vw - 24px));height:auto;max-height:calc(100vh - 90px);overflow:auto;padding:8px 14px;border:1px solid var(--lsb-glass-border);border-radius:34px;background:var(--lsb-glass-fill);backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));-webkit-backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));box-shadow:var(--lsb-glass-highlight),var(--lsb-glass-shadow);transform-origin:top right;animation:lsb-popover-in 240ms var(--lsb-ease-spring) both}
      [data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-body] > .sidebar-card{height:auto!important;max-height:none!important;overflow:visible!important;margin:0!important;padding:10px 2px!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important}
      [data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-body] > .sidebar-card + .sidebar-card{margin-top:0!important;border-top:1px solid color-mix(in srgb,var(--lsb-shell-text,var(--text,#222)) 12%,transparent)!important}
      [data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-body] .quick-links,[data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-body] .daily-hot-topics-list{display:block!important}
      html.lsb-canvas-page-user #lsb-shell-surfaces [data-surface="top-status"] [data-canvas-status-title]{max-width:24vw}
      [data-canvas-action]{border:0;background:transparent;color:inherit;cursor:pointer;border-radius:999px;min-width:30px;min-height:30px;padding:0 8px;transition:background-color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-canvas-action]:active{transform:scale(.94)}
      [data-canvas-action]:hover,[data-canvas-action]:focus-visible{background:color-mix(in srgb,var(--brand-soft,#e8f4f2) 80%,transparent);outline:none}
      [data-surface="tool-capsule"]{position:fixed;left:50%;bottom:calc(14px + var(--lsb-canvas-safe-bottom));transform:translateX(-50%);z-index:8001;display:flex;align-items:center;gap:4px;padding:6px;border:1px solid var(--lsb-glass-border);border-radius:999px;background:var(--lsb-glass-fill);backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));-webkit-backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));box-shadow:var(--lsb-glass-highlight),var(--lsb-glass-shadow)}
      [data-surface="tool-capsule"] button{min-width:38px;height:34px;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;transition:background-color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-surface="tool-capsule"] button:active{transform:scale(.94)}
      [data-surface="tool-capsule"] button:hover,[data-surface="tool-capsule"] button:focus-visible{background:var(--brand-soft,#e8f4f2);outline:none}
      [data-surface="tool-sheet"],[data-surface="navigation-sheet"],[data-surface="site-card"],[data-surface="appearance-sheet"],[data-surface="plugin-features-sheet"],[data-surface="plugin-settings-sheet"]{position:fixed;left:50%;bottom:calc(70px + var(--lsb-canvas-safe-bottom));transform:translateX(-50%);transform-origin:bottom center;z-index:8010;width:min(520px,calc(100vw - 24px));max-height:min(70vh,640px);overflow:auto;padding:18px;border:1px solid var(--lsb-glass-border);border-radius:var(--lsb-canvas-radius);background:var(--lsb-glass-fill);backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));-webkit-backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));box-shadow:var(--lsb-glass-highlight),var(--lsb-glass-shadow);opacity:1;transition:opacity 240ms var(--lsb-ease-spring),transform 320ms var(--lsb-ease-spring),box-shadow 240ms var(--lsb-ease-out)}
      [data-surface="tool-sheet"][hidden],[data-surface="navigation-sheet"][hidden],[data-surface="site-card"][hidden],[data-surface="appearance-sheet"][hidden],[data-surface="plugin-features-sheet"][hidden],[data-surface="plugin-settings-sheet"][hidden],[data-surface="context-pill"][hidden]{display:none!important}
      [data-surface="context-pill"]{position:fixed;display:flex;align-items:center;gap:3px;padding:4px;border:1px solid var(--lsb-glass-border);border-radius:999px;background:var(--lsb-glass-fill);backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));-webkit-backdrop-filter:blur(var(--lsb-glass-blur)) saturate(var(--lsb-glass-saturation));box-shadow:var(--lsb-glass-highlight),var(--lsb-glass-shadow);white-space:nowrap;transform-origin:top center}
      [data-surface="context-pill"]:not([hidden]){animation:lsb-pop-in 200ms var(--lsb-ease-spring) both}
      [data-surface="context-pill"] button{min-height:30px;padding:0 10px;border:0;border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;transition:background-color 150ms var(--lsb-ease-out),transform 130ms var(--lsb-ease-out)}
      [data-surface="context-pill"] button:active{transform:scale(.95)}
      [data-surface="context-pill"] button:hover,[data-surface="context-pill"] button:focus-visible{background:var(--brand-soft,#e8f4f2);outline:none}
      [data-surface="site-card"][data-surface-mode="floating"]{transform:none;transform-origin:top right;right:auto;bottom:auto;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);height:auto}
      [data-surface="site-card"][data-surface-mode="rail"]{position:fixed;top:calc(72px + var(--lsb-canvas-safe-top));right:max(12px,calc((100vw - 1120px) / 2));bottom:calc(70px + var(--lsb-canvas-safe-bottom));left:auto;transform:none;width:min(320px,calc(30vw - 24px));max-width:calc(100vw - 32px);max-height:none;height:auto;overflow:auto;padding:16px;border-radius:20px;z-index:8005}
      [data-surface="site-card"][data-surface-mode="rail"] [data-canvas-sheet-head]{cursor:default}
      [data-surface="site-card"][data-surface-mode="rail"] [data-canvas-resize-handle]{display:none!important}
      [data-surface][data-surface-mode="floating"] [data-canvas-sheet-head]{cursor:grab;user-select:none}
      [data-surface][data-surface-mode="floating"][data-canvas-dragging="true"]{will-change:transform;cursor:grabbing;transition:none!important}
      [data-surface][data-surface-mode="floating"] [data-canvas-resize-handle]{position:absolute;right:3px;bottom:3px;width:16px;height:16px;cursor:nwse-resize;touch-action:none}
      [data-surface] [data-canvas-sheet-head]{position:relative;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:-2px 0 12px;padding-top:8px}
      [data-canvas-sheet-grabber]{position:absolute;top:0;left:50%;width:34px;height:4px;transform:translateX(-50%);border-radius:999px;background:color-mix(in srgb,var(--lsb-shell-text,var(--text,#222)) 26%,transparent)}
      [data-surface][data-canvas-surface-state="opening"]{opacity:0;transform:translateX(-50%) translateY(14px) scale(.975)}
      [data-surface][data-canvas-surface-state="closing"]{opacity:0;pointer-events:none}
      [data-surface][data-surface-mode="floating"][data-canvas-surface-state="opening"]{transform:translateY(10px) scale(.975)}
      [data-surface="site-card"][data-surface-mode="rail"][data-canvas-surface-state="opening"]{transform:translateY(0) scale(1)}
      [data-surface][data-surface-mode="fullscreen"][data-canvas-surface-state="opening"]{transform:translateY(14px) scale(.985)}
      [data-surface] [data-canvas-sheet-head] h2{margin:0;font-size:16px;line-height:1.3}
      [data-surface] [data-canvas-close]{border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;width:32px;height:32px;font-size:18px;transition:background-color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-surface] [data-canvas-close]:active{transform:scale(.92)}
      [data-surface] [data-canvas-close]:hover,[data-surface] [data-canvas-close]:focus-visible{background:var(--brand-soft,#e8f4f2);outline:none}
      [data-surface="tool-sheet"] [data-tool-grid]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:14px}
      [data-surface="tool-sheet"] [data-tool-action]{min-height:46px;padding:10px;border:1px solid var(--line-soft,#e8e8e8);border-radius:12px;background:color-mix(in srgb,var(--panel,#fff) 48%,transparent);color:inherit;text-align:left;cursor:pointer;transition:border-color 160ms var(--lsb-ease-out),background-color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-surface="tool-sheet"] [data-tool-action]:active{transform:scale(.97)}
      [data-surface="tool-sheet"] [data-tool-action]:hover,[data-surface="tool-sheet"] [data-tool-action]:focus-visible{border-color:var(--brand,#5eaaa0);outline:none}
      [data-surface="plugin-features-sheet"] [data-plugin-feature-list],[data-surface="plugin-settings-sheet"] [data-plugin-settings-list]{display:grid;gap:7px;margin:8px 0 14px}
      [data-surface="navigation-sheet"] [data-canvas-navigation-link]{display:block;padding:10px 12px;border-radius:8px;color:inherit;text-decoration:none;transition:background-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-surface="navigation-sheet"] [data-canvas-navigation-link]:active{transform:scale(.98)}
      [data-surface="navigation-sheet"] [data-canvas-navigation-link].is-active{background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0);font-weight:600}
      [data-surface="plugin-features-sheet"] [data-plugin-feature-list] .lsb-empty,[data-surface="plugin-settings-sheet"] [data-plugin-settings-list] .lsb-empty{margin:0;padding:10px;border-radius:10px;background:color-mix(in srgb,var(--panel,#fff) 42%,transparent)}
      .lsb-plugin-entry{display:flex;align-items:center;gap:6px;min-width:0;padding:4px;border:1px solid var(--line-soft,#e8e8e8);border-radius:12px;background:color-mix(in srgb,var(--panel,#fff) 42%,transparent)}
      .lsb-plugin-entry-main,.lsb-plugin-entry-settings,.lsb-plugin-settings-entry,[data-plugin-settings-directory],[data-plugin-settings-back]{min-height:38px;border:0;border-radius:9px;background:transparent;color:inherit;font:inherit;cursor:pointer;transition:background-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),border-color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      .lsb-plugin-entry-main:active,.lsb-plugin-entry-settings:active,.lsb-plugin-settings-entry:active,[data-plugin-settings-directory]:active,[data-plugin-settings-back]:active{transform:scale(.97)}
      .lsb-plugin-entry-main{flex:1;min-width:0;padding:7px 10px;text-align:left}
      .lsb-plugin-entry-settings{flex:0 0 38px;padding:0;font-size:17px}
      .lsb-plugin-settings-entry{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:8px 10px;border:1px solid var(--line-soft,#e8e8e8);text-align:left}
      .lsb-plugin-settings-entry small{color:var(--text-muted,#888);font-size:11px}
      [data-plugin-settings-directory]{padding:7px 12px;border:1px solid var(--line,#ddd);background:color-mix(in srgb,var(--panel,#fff) 48%,transparent)}
      [data-plugin-settings-back]{margin:-4px 0 8px;padding:4px 9px;color:var(--text-muted,#888)}
      .lsb-plugin-entry button:hover,.lsb-plugin-settings-entry:hover,[data-plugin-settings-directory]:hover,[data-plugin-settings-back]:hover{background:var(--brand-soft,#e8f4f2);color:var(--brand,#5eaaa0)}
      [data-surface="plugin-features-sheet"] h3,[data-surface="plugin-settings-sheet"] h3{margin:10px 0 6px;font-size:13px}
      [data-surface="site-card"] [data-canvas-site-sidebar]{display:flex;flex-direction:column;gap:10px;margin-top:14px;max-height:none!important;overflow:visible!important;padding-right:2px}
      [data-surface="site-card"] [data-canvas-site-sidebar]:empty::before{content:'当前页面没有可用的站点侧栏信息';display:block;padding:12px;border-radius:12px;color:var(--text-muted,#888);background:color-mix(in srgb,var(--panel,#fff) 38%,transparent);font-size:12px}
      [data-surface="site-card"] [data-canvas-site-empty-state]{display:block;margin:14px 0 0;padding:12px;border-radius:12px;color:var(--text-muted,#888);background:color-mix(in srgb,var(--panel,#fff) 38%,transparent);font-size:12px}
      [data-surface="site-card"] [data-canvas-site-empty-state][hidden]{display:none!important}
      [data-surface="site-card"] [data-canvas-site-sidebar] > .sidebar-card{display:block!important;flex:0 0 auto!important;width:100%;height:auto!important;max-height:none!important;overflow:visible!important;margin:0;padding:12px;border:1px solid color-mix(in srgb,var(--line,#ddd) 62%,transparent);border-radius:14px;background:color-mix(in srgb,var(--panel,#fff) 42%,transparent);box-shadow:none}
      [data-surface="site-card"] [data-canvas-site-sidebar] .quick-links{max-height:none!important;overflow:visible!important}
      [data-surface="site-card"]{height:auto;max-height:calc(100vh - 32px)}
      [data-surface="site-card"][data-surface-mode="sheet"],[data-surface="site-card"][data-surface-mode="fullscreen"]{height:auto;max-height:calc(100vh - 82px)}
      [data-surface="appearance-sheet"] [data-canvas-appearance-controls]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px}
      [data-surface="appearance-sheet"] [data-canvas-background-modes]{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:14px}
      [data-surface="appearance-sheet"] [data-canvas-background-modes] strong{font-size:12px;color:var(--text-muted,#888);font-weight:600;margin-right:2px}
      [data-surface="appearance-sheet"] [data-canvas-background-modes] button{min-height:32px;padding:5px 10px;border:1px solid var(--line,#ddd);border-radius:999px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:12px;transition:background-color 160ms var(--lsb-ease-out),border-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-surface="appearance-sheet"] [data-canvas-background-modes] button:active{transform:scale(.96)}
      [data-surface="appearance-sheet"] [data-canvas-background-modes] button[aria-pressed="true"]{border-color:var(--lsb-shell-accent,var(--brand,#5eaaa0));background:var(--brand-soft,#e8f4f2);color:var(--lsb-shell-accent,var(--brand,#5eaaa0));font-weight:600}
      [data-surface="appearance-sheet"] [data-canvas-appearance-controls] label{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text-muted,#888)}
      [data-surface="appearance-sheet"] [data-canvas-appearance-controls] input{width:100%;min-width:0;border:1px solid var(--line,#ddd);border-radius:9px;padding:6px;background:color-mix(in srgb,var(--panel,#fff) 70%,transparent);color:inherit;font:inherit}
      [data-surface="appearance-sheet"] [data-canvas-appearance-controls] input[type="range"]{padding:0}
      [data-surface="appearance-sheet"] [data-canvas-appearance-actions]{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
      [data-surface="appearance-sheet"] [data-canvas-appearance-actions] button{border:1px solid var(--line,#ddd);border-radius:999px;padding:7px 11px;background:transparent;color:inherit;cursor:pointer;transition:background-color 160ms var(--lsb-ease-out),border-color 160ms var(--lsb-ease-out),color 160ms var(--lsb-ease-out),transform 140ms var(--lsb-ease-out)}
      [data-surface="appearance-sheet"] [data-canvas-appearance-actions] button:active{transform:scale(.96)}
      [data-surface="top-status"] button:focus-visible,[data-surface="tool-capsule"] button:focus-visible,[data-surface="tool-sheet"] button:focus-visible,[data-surface="navigation-sheet"] a:focus-visible{outline:2px solid var(--brand,#5eaaa0);outline-offset:2px}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-skin-glass-on #lsb-shell-surfaces [data-surface]{background:var(--lsb-canvas-surface-bg)}
      html.lsb-skin-shell-on.lsb-canvas-mode.lsb-skin-glass-on #lsb-shell-surfaces [data-surface="site-status"]{background:transparent;border:0;border-radius:0;box-shadow:none;overflow:visible}
      @media(max-width:699px){
        html.lsb-skin-shell-on.lsb-canvas-mode main.wrap,html.lsb-skin-shell-on.lsb-canvas-mode .forum-main,html.lsb-skin-shell-on.lsb-canvas-mode .home-shell{padding-inline:14px!important}
        [data-surface="top-status"]{max-width:calc(100vw - 16px);top:calc(6px + var(--lsb-canvas-safe-top));height:var(--lsb-canvas-chrome-height);min-height:var(--lsb-canvas-chrome-height)}
        [data-surface="top-status"] [data-canvas-status-title]{max-width:42vw}
        html.lsb-canvas-page-user #lsb-shell-surfaces [data-surface="top-status"]{width:calc(100vw - 16px);gap:4px;padding:5px 6px}
        html.lsb-canvas-page-user #lsb-shell-surfaces [data-surface="top-status"] [data-canvas-status-title]{max-width:20vw}
        #lsb-shell-surfaces [data-surface="site-status"]{display:none!important}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-profile]{position:sticky!important;top:calc(6px + var(--lsb-canvas-safe-top) + var(--lsb-canvas-chrome-height))!important;z-index:25!important}
        html.lsb-skin-shell-on.lsb-canvas-mode.lsb-canvas-page-user [data-lsb-canvas-list]{padding:8px!important}
        [data-surface="tool-sheet"],[data-surface="navigation-sheet"],[data-surface="site-card"],[data-surface="appearance-sheet"],[data-surface="plugin-features-sheet"],[data-surface="plugin-settings-sheet"]{left:8px;right:8px;bottom:calc(58px + var(--lsb-canvas-safe-bottom));transform:none;width:auto;max-height:calc(100vh - 82px);border-radius:22px}
        [data-surface][data-canvas-surface-state="opening"]{transform:translateY(14px) scale(.98)}
        [data-surface="tool-capsule"]{bottom:calc(8px + var(--lsb-canvas-safe-bottom));max-width:calc(100vw - 16px)}
        [data-surface="site-card"][data-surface-mode="rail"]{top:calc(6px + var(--lsb-canvas-safe-top) + var(--lsb-canvas-chrome-height));right:8px;bottom:calc(58px + var(--lsb-canvas-safe-bottom));left:8px;width:auto;max-width:none;max-height:calc(100vh - 82px);border-radius:22px}
        [data-surface="appearance-sheet"] [data-canvas-appearance-controls]{grid-template-columns:1fr!important}
        [data-surface="appearance-sheet"] [data-canvas-appearance-actions]{flex-direction:column!important;align-items:stretch!important}
        [data-surface="appearance-sheet"] [data-canvas-appearance-actions] button{min-height:40px}
      }
      @media(prefers-reduced-transparency:reduce){
        #lsb-shell-surfaces [data-surface]{background:var(--lsb-shell-panel,var(--panel,#fff));backdrop-filter:none;-webkit-backdrop-filter:none;box-shadow:0 8px 24px rgb(0 0 0 / 12%)}
        [data-canvas-site-status-host]::before,[data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-body]{background:var(--lsb-shell-panel,var(--panel,#fff));backdrop-filter:none;-webkit-backdrop-filter:none}
        html.lsb-skin-shell-on.lsb-canvas-mode{--lsb-glass-fill:var(--lsb-shell-panel,var(--panel,#fff));--lsb-canvas-media-scrim:rgb(8 12 22 / 26%)}
      }
      @media(prefers-reduced-motion:reduce){
        #lsb-shell-surfaces [data-surface],#lsb-shell-surfaces *,html.lsb-skin-shell-on.lsb-canvas-mode body::before,#lsb-shell-progress,#lsb-shell-progress [data-lsb-shell-progress-bar],html.lsb-canvas-page-user [data-lsb-canvas-profile] > .sidebar-card.user-card{transition:none!important;animation:none!important;scroll-behavior:auto!important}
        [data-route-transition="in"]{animation:none!important}
        [data-surface][data-canvas-surface-state="opening"],[data-surface][data-canvas-surface-state="closing"]{transform:none!important}
      }
      html.lsb-canvas-reduced-transparency #lsb-shell-surfaces [data-surface]{background:var(--lsb-shell-panel,var(--panel,#fff));backdrop-filter:none;-webkit-backdrop-filter:none;box-shadow:0 8px 24px rgb(0 0 0 / 12%)}
      html.lsb-canvas-reduced-transparency [data-canvas-site-status-host]::before,html.lsb-canvas-reduced-transparency [data-canvas-site-status-host][data-expanded="true"] [data-canvas-site-status-body]{background:var(--lsb-shell-panel,var(--panel,#fff));backdrop-filter:none;-webkit-backdrop-filter:none}
      html.lsb-canvas-reduced-motion #lsb-shell-surfaces [data-surface],html.lsb-canvas-reduced-motion #lsb-shell-surfaces *,html.lsb-canvas-reduced-motion #lsb-shell-progress{transition:none!important;animation:none!important;scroll-behavior:auto!important}
      html.lsb-canvas-reduced-motion #lsb-shell-progress [data-lsb-shell-progress-bar]{transition:none!important}
      html.lsb-canvas-reduced-motion [data-route-transition="in"]{animation:none!important}
      html.lsb-canvas-reduced-motion [data-surface][data-canvas-surface-state="opening"],html.lsb-canvas-reduced-motion [data-surface][data-canvas-surface-state="closing"]{transform:none!important}
    `
  }

  const SKIN_CSS_CACHE = new Map()

  // · B3 css: 全局正文排版/列表密度/代码块/楼层 ──
  function skinCss(cfg = {}, { shellActive = false, uiMode = 'legacy' } = {}) {
    const isIos27 = uiMode === 'ios27'
    const compact = cfg.density === '紧凑'
    const previewImages = cfg.compactPostImages === true
    const key = (shellActive ? 1 : 0) | (isIos27 ? 2 : 0) | (cfg.typography ? 4 : 0) | (compact ? 8 : 0) | (cfg.codeblock ? 16 : 0) | (cfg.floors ? 32 : 0) | (cfg.measure ? 64 : 0) | (previewImages ? 128 : 0)
    const cached = SKIN_CSS_CACHE.get(key)
    if (cached !== undefined) return cached
    const parts = []
    if (shellActive) parts.push(isIos27 ? canvasCss() : shellCss())
    if (cfg.typography) parts.push(`html.lsb-skin-type-on .post-content{font-family:${FONT_SANS};line-height:1.75;word-break:break-word}\nhtml.lsb-skin-type-on .post-content p{margin-block:.85em}\nhtml.lsb-skin-type-on .post-title{line-height:1.45}`)
    if (compact) parts.push(`html.lsb-skin-density-compact ul.post-list li.post-item{padding-block:3px!important}\nhtml.lsb-skin-density-compact li.post-item .post-avatar img{width:32px!important;height:32px!important}`)
    if (cfg.codeblock) parts.push(`html.lsb-skin-code-on .post-content pre{background:var(--bg,#f6f8fa)!important;border:1px solid var(--line,#ddd)!important;border-radius:8px!important;padding:12px 14px!important;overflow-x:auto!important;font-family:${FONT_MONO}!important;font-size:13px!important;line-height:1.55!important}\nhtml.lsb-skin-code-on .post-content code{font-family:${FONT_MONO}}\nhtml.lsb-skin-code-on .post-content :not(pre)>code{background:var(--line-soft,#eceff2);border-radius:4px;padding:1px 5px;font-size:.92em}`)
    if (cfg.floors) parts.push(`html.lsb-skin-floors-on li.post-entry{border-bottom:1px solid var(--line-soft,#eee)}`)
    if (cfg.measure) parts.push(`@media(min-width:1280px){html.lsb-skin-measure-on main.wrap{max-width:1120px!important;margin-inline:auto!important}html.lsb-skin-measure-on .post-content>p{max-width:74ch}}`)
    // Only site-marked published raster previews. Keep authored dimensions, natural proportions,
    // the site's own blur/sticker behavior and its separate full-resolution lightbox intact.
    if (previewImages) parts.push(`html.lsb-skin-preview-images li.post-entry .post-content img.image-lightbox-clickable:not(.avatar-img,.emoji,.emoticon,.badge,.badge-icon,.user-badge,.rank-badge,.icon,.sticker,.sticker-image,[data-nb-editor-image-blur],[src*="/app/upload/sticker_pack/"],[data-cdn-rewrite-origin-src*="/app/upload/sticker_pack/"]):not(pre img,code img,form img,[contenteditable="true"] img,.post-avatar img,.avatar-profile-link img,.post-meta img,.post-user-group img,.attachment-editor img,.nb-editor-attachments img){max-width:min(100%,540px);max-height:min(340px,55vh);object-fit:contain}`)
    const out = parts.join('\n')
    SKIN_CSS_CACHE.set(key, out)
    return out
  }
  /** Owns one skin instance's media resources; reset is reusable, dispose is final. */
  function createSkinMediaController({ window, document, media, style, getContext, toast }) {
    const root = document.documentElement
    const fontProperty = '--lsb-shell-font-family'
    const revisions = new Map()
    let disposed = false
    let epoch = 0
    let database = null
    let background = null
    let font = null
    const abortError = () => Object.assign(new Error('media-operation-cancelled'), { name: 'AbortError' })
    const assertCurrent = (start) => { if (disposed || start !== epoch) throw abortError() }
    const closeDatabase = (record) => {
      if (!record?.db) return
      try { record.db.close?.() } catch { /* already closed */ }
      record.db = null
    }
    function ensureDatabase() {
      if (!media?.openMediaDb) return Promise.resolve(null)
      if (!database) {
        const record = { db: null, promise: null }
        database = record
        record.promise = Promise.resolve().then(() => media.openMediaDb(window.indexedDB, 'lsb_skin_media')).then((db) => {
          record.db = db
          if (disposed || database !== record) { closeDatabase(record); throw abortError() }
          return db
        }).catch((error) => {
          if (error?.name === 'AbortError') throw error
          if (database === record) database = null
          return null
        })
      }
      return database.promise
    }
    async function loadLocal(kind, key) {
      if (!key || !media?.readMedia) return null
      const start = epoch
      try {
        const db = await ensureDatabase()
        assertCurrent(start)
        if (!db) return null
        const file = await media.readMedia({ db, kind, key })
        assertCurrent(start)
        return file && (!media.validateMediaFile || media.validateMediaFile(file, { kind }).ok) ? file : null
      } catch { return null }
    }
    async function saveFile(kind, file) {
      const start = epoch
      assertCurrent(start)
      const check = media?.validateMediaFile?.(file, { kind })
      if (!check?.ok) throw new Error(check?.reason || 'media-validation-unavailable')
      try {
        const db = await ensureDatabase()
        assertCurrent(start)
        if (!db || !media?.writeMedia) throw new Error('media-store-unavailable')
        const key = `${window.location.origin}:${kind}`
        await media.writeMedia({ db, kind, key, value: file })
        assertCurrent(start)
        const revKey = `${kind}:${key}`
        revisions.set(revKey, (revisions.get(revKey) || 0) + 1)
        return key
      } catch (error) { assertCurrent(start); throw error }
    }
    function releaseBackground(record) {
      if (!record) return
      const node = record.node
      if (node) {
        node.removeEventListener('error', record.onError)
        if (record.mode === 'video') try { node.pause?.() } catch { /* unavailable */ }
        node.removeAttribute('src')
        if (record.mode === 'video') try { node.load?.() } catch { /* release decoder */ }
        node.remove()
        record.node = null
      }
      if (record.url) {
        try { window.URL.revokeObjectURL(record.url) } catch { /* ignore */ }
        record.url = ''
      }
    }
    function applyFont(record) {
      const family = record?.face ? 'LSBShellUserFont' : record?.fallback
      if (family) root.style.setProperty(fontProperty, family)
      else root.style.removeProperty(fontProperty)
    }
    function syncBackground({ config, appearance, workspace, canvasMode }) {
      const requested = String(appearance.background || '').toLowerCase()
      const mode = requested === 'video' || (requested !== 'image' && config.backgroundVideoEnabled === true)
        ? 'video' : requested === 'image' ? 'image' : 'static'
      const enabled = !!config.shell && workspace instanceof window.Element
      const field = mode === 'image' ? 'backgroundImage' : 'backgroundVideo'
      const remote = String(appearance[`${field}Url`] || config[`${field}Url`] || '').trim()
      const localKey = String(appearance[`${field}LocalKey`] || config[`${field}LocalKey`] || '').trim()
      const validRemote = !!media?.isHttpsUrl?.(remote)
      const reduced = appearance.motion === 'reduced' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      const key = JSON.stringify([enabled, mode, canvasMode, reduced, validRemote ? remote : '', localKey, revisions.get(`${mode}:${localKey}`) || 0])
      if (background?.key === key && background.workspace === workspace && (background.pending || background.node || !enabled || mode === 'static')) {
        return background.promise
      }
      const previous = background
      const record = { key, workspace, mode, node: null, url: '', onError: null, promise: null, pending: true }
      background = record
      releaseBackground(previous)
      root.classList.remove('lsb-skin-video-on', 'lsb-skin-image-on')
      record.promise = (async () => {
        if (!enabled || mode === 'static') return
        let source = ''
        if (localKey) {
          const file = await loadLocal(mode, localKey)
          if (background !== record) return
          if (file) try { source = record.url = window.URL.createObjectURL(file) } catch { /* HTTPS fallback */ }
        }
        if (!source && validRemote) source = remote
        if (background !== record || !source) return
        const node = document.createElement(mode === 'image' ? 'img' : 'video')
        record.node = node
        node.setAttribute(`data-lsb-shell-${mode}`, '')
        node.setAttribute(`data-lsb-shell-${mode}-layer`, canvasMode ? 'canvas' : 'windowed')
        node.setAttribute('aria-hidden', 'true')
        const current = () => background === record && record.node === node
        if (mode === 'image') {
          Object.assign(node, { alt: '', decoding: 'async', loading: 'eager' })
          record.onError = () => {
            if (!current() || node.dataset.lsbShellImageState === 'error') return
            root.classList.remove('lsb-skin-image-on')
            node.dataset.lsbShellImageState = 'error'
            toast?.('静态背景加载失败，已使用原始背景', { type: 'error' })
          }
          node.addEventListener('error', record.onError)
          workspace.prepend(node)
          node.src = source
          if (current() && node.dataset.lsbShellImageState !== 'error') {
            root.classList.add('lsb-skin-image-on')
            node.dataset.lsbShellImageState = 'loaded'
          }
          return
        }
        for (const attr of ['muted', 'autoplay', 'loop', 'playsinline']) node.setAttribute(attr, '')
        Object.assign(node, { defaultMuted: true, muted: true, loop: true, autoplay: true, playsInline: true, preload: 'auto' })
        record.onError = () => {
          if (!current() || node.dataset.lsbShellVideoState === 'error') return
          root.classList.remove('lsb-skin-video-on')
          node.controls = false
          node.style.pointerEvents = 'none'
          node.dataset.lsbShellVideoState = 'error'
          toast?.('视频背景加载失败，已使用静态背景', { type: 'error' })
        }
        node.addEventListener('error', record.onError)
        workspace.prepend(node)
        node.src = source
        try { node.load?.() } catch { /* optional */ }
        const markPlayback = (state, message) => {
          if (!current() || node.dataset.lsbShellVideoState === 'error' || node.error) return
          root.classList.add('lsb-skin-video-on')
          node.controls = false
          node.style.pointerEvents = 'none'
          node.dataset.lsbShellVideoState = state
          if (message) toast?.(message, { type: 'info' })
        }
        if (reduced) { markPlayback('manual', '视频已暂停以减少动态'); return }
        try { await node.play(); markPlayback('playing') }
        catch { markPlayback('manual', '浏览器阻止自动播放，视频背景保持静止') }
      })().finally(() => { record.pending = false })
      return record.promise
    }
    function syncFont({ config, appearance, workspace }) {
      const enabled = !!config.shell && workspace instanceof window.Element
      const remote = String(appearance.fontUrl || config.fontUrl || '').trim()
      const localKey = String(appearance.fontLocalKey || config.fontLocalKey || '').trim()
      const validRemote = !!media?.isHttpsUrl?.(remote)
      const key = JSON.stringify([enabled, validRemote ? remote : '', localKey, revisions.get(`font:${localKey}`) || 0])
      const fallback = enabled ? style?.sanitizeTokenValue?.('fontFamily', appearance.fontFamily || config.fontFamily) : ''
      if (font?.key === key && (font.pending || font.face || !enabled || !validRemote && !localKey)) {
        font.fallback = fallback; applyFont(font); return font.promise
      }
      const previous = font
      const record = { key, fallback, face: null, promise: null, pending: true }
      font = record
      previous?.face?.dispose?.()
      if (previous) previous.face = null
      applyFont(record)
      record.promise = (async () => {
        if (!enabled || !media?.loadFontFace || !validRemote && !localKey) return
        const source = validRemote ? `url(${remote})` : await loadLocal('font', localKey)
        if (font !== record || !source) return
        try {
          const face = await media.loadFontFace({ family: 'LSBShellUserFont', source, document, URLCtor: window.URL })
          if (font !== record) { face?.dispose?.(); return }
          record.face = face; applyFont(record)
        } catch {
          if (font !== record) return
          applyFont(record); toast?.('字体加载失败，已回退站点字体', { type: 'error' })
        }
      })().finally(() => { record.pending = false })
      return record.promise
    }
    function sync() {
      if (disposed) return Promise.resolve()
      const { config = {}, appearance = {}, workspace, canvasMode = false } = getContext()
      const context = { config, appearance, workspace, canvasMode }
      return Promise.all([syncBackground(context), syncFont(context)])
    }
    function reset() {
      epoch++
      const oldBg = background, oldFont = font, oldDb = database
      background = font = database = null
      releaseBackground(oldBg)
      oldFont?.face?.dispose?.()
      if (oldFont) oldFont.face = null
      closeDatabase(oldDb)
      root.classList.remove('lsb-skin-video-on', 'lsb-skin-image-on')
      root.style.removeProperty(fontProperty)
    }
    function dispose() {
      if (disposed) return
      disposed = true; reset(); revisions.clear()
    }
    return { sync, saveFile, reset, dispose }
  }
  const SKIN_PLUGIN_FEATURES = [
    { plugin: 'social-tools', panel: 'social-notes', label: '私有备注' },
    { plugin: 'reading-center', rpc: 'reading-center:open', label: '阅读中心' },
    { plugin: 'checkin-calendar', panel: 'checkin-calendar', label: '签到日历' },
    { plugin: 'points-ledger', panel: 'points-ledger', label: '积分趋势' },
    { plugin: 'annual-report', panel: 'annual-report', label: '年度报告' },
  ]
  /** Both skins resolve live capabilities, including again at activation time. */
  function createSkinPluginCatalog({ getInfo, ui, request }) {
    const settings = () => ui.settingsPlugins()
    function features() {
      const info = getInfo() || {}
      const states = new Map((info.plugins || []).map((p) => [p.id, p.state]))
      const panels = new Set(ui.panels().map((p) => p.id))
      const handlers = new Set((info.handlers || []).map((h) => h.name))
      const configured = new Set(settings().map((p) => p.id))
      return SKIN_PLUGIN_FEATURES
        .filter((item) => states.get(item.plugin) === 'active' && (item.panel ? panels.has(item.panel) : handlers.has(item.rpc)))
        .map((item) => ({ ...item, hasSettings: configured.has(item.plugin) }))
    }
    const tools = () => features().map(({ plugin, panel, rpc, label }) => rpc ? { plugin, rpc, label } : { plugin, panel, label })
    async function openFeature(pluginId) {
      const entry = features().find((item) => item.plugin === pluginId)
      if (!entry) { ui.toast('这个插件功能当前不可用', { type: 'info' }); return false }
      try {
        if (entry.panel) ui.openPanel(entry.panel)
        else await request(entry.rpc)
        return true
      } catch { ui.toast('插件功能打开失败', { type: 'error' }); return false }
    }
    function openSettings(pluginId) {
      if (!settings().some((item) => item.id === pluginId)) { ui.toast('这个插件没有可用的设置表单', { type: 'info' }); return false }
      try { ui.openPluginSettings(pluginId); return true }
      catch { ui.toast('插件设置当前不可用', { type: 'error' }); return false }
    }
    return { features, settings, tools, openFeature, openSettings }
  }
  const SKIN_SEARCH_FORMS = 'form.search-form, form.meilisearch-search-top-form, form[role="search"][aria-label="站内搜索"]'
  /** Moves native nodes without cloning their fields or taking over submission. */
  function createSkinSearchController({ document }) {
    const { Element, HTMLElement } = document.defaultView
    let node = null, home = null, panel = null
    function findBodyTop() {
      for (let el = document.body?.firstElementChild; el; el = el.nextElementSibling) { if (el.classList.contains('top')) return el }
      return null
    }
    function findSearchFormIn(root) {
      if (!root) return null
      if (root === document) {
        if (!document.body) return null
        let found = null
        const walk = (el) => {
          if (found) return
          const tag = el.tagName
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
          if (tag === 'UL' && el.classList.contains('post-list')) return
          if (tag === 'LI' && el.classList.contains('post-item')) return
          if (tag === 'FORM') {
            const cl = el.classList
            if (cl.contains('search-form') || cl.contains('meilisearch-search-top-form')
              || (el.getAttribute('role') === 'search' && el.getAttribute('aria-label') === '站内搜索')) { found = el; return }
          }
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
        }
        walk(document.body)
        return found
      }
      for (const f of root.getElementsByTagName('form')) {
        const cl = f.classList
        if (cl.contains('search-form') || cl.contains('meilisearch-search-top-form')
          || (f.getAttribute('role') === 'search' && f.getAttribute('aria-label') === '站内搜索')) return f
      }
      return null
    }
    function findSearchLinkInDoc() {
      if (!document.body) return null
      let found = null
      const walk = (el) => {
        if (found) return
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
        if (tag === 'UL' && el.classList.contains('post-list')) return
        if (tag === 'LI' && el.classList.contains('post-item')) return
        if (tag === 'A' && el.classList.contains('search-page-link')) { found = el; return }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(document.body)
      return found
    }
    function host() {
      return document.getElementById('lsb-shell')?.querySelector('[data-canvas-search-host]')
        || document.getElementsByClassName('lsb-shell-search-host')[0] || null
    }
    function ownHosted(element, target) {
      if (node !== element) node?.classList.remove('lsb-shell-search')
      node = element; panel = target
      node.classList.add('lsb-shell-search')
    }
    function reconcileReplacement() {
      const replacement = node && !node.isConnected ? panel?.querySelector(SKIN_SEARCH_FORMS) || panel?.querySelector('a.search-page-link') : null
      if (replacement) ownHosted(replacement, panel)
    }
    function adopt(targetHost) {
      if (!(targetHost instanceof Element)) return
      const canvas = targetHost.matches('[data-canvas-search-host]')
      const target = canvas ? targetHost.querySelector('[data-canvas-search-panel]') : targetHost
      if (!(target instanceof Element)) return
      reconcileReplacement()
      const mount = (el, move = false) => { ownHosted(el, target); if (move) target.append(el); if (canvas) targetHost.hidden = false }
      if (node?.matches(SKIN_SEARCH_FORMS) && panel?.contains(node)) return mount(node, panel !== target)
      const hostedForm = target.firstElementChild ? target.querySelector(SKIN_SEARCH_FORMS) : null
      if (hostedForm) return mount(hostedForm)
      const top = findBodyTop()
      const nativeForm = findSearchFormIn(top) || findSearchFormIn(document)
      if (nativeForm && !target.contains(nativeForm)) {
        const fallback = target.firstElementChild ? target.querySelector('a.search-page-link') : null
        if (fallback) { fallback.classList.remove('lsb-shell-search'); fallback.remove() }
        if (nativeForm !== node) home = { parent: nativeForm.parentNode, next: nativeForm.nextSibling }
        return mount(nativeForm, true)
      }
      const hostedLink = target.firstElementChild ? target.querySelector('a.search-page-link') : null
      if (hostedLink) return mount(hostedLink)
      const link = node?.matches('a.search-page-link') && panel?.contains(node) ? node
        : top?.getElementsByClassName('search-page-link')[0] || findSearchLinkInDoc()
      if (!(link instanceof Element) || targetHost.contains(link)) { if (canvas) targetHost.hidden = true; return }
      if (link !== node) home = { parent: link.parentNode, next: link.nextSibling }
      mount(link, true)
    }
    function restore() {
      reconcileReplacement()
      if (node) {
        node.classList.remove('lsb-shell-search')
        if (!home?.parent?.isConnected) node.remove()
        else if (home.next?.parentNode === home.parent) home.parent.insertBefore(node, home.next)
        else home.parent.append(node)
      }
      node = home = panel = null
    }
    function setOpen(targetHost, open, restoreFocus = false) {
      if (!(targetHost instanceof Element)) return false
      const trigger = targetHost.querySelector('[data-canvas-search-trigger]')
      const target = targetHost.querySelector('[data-canvas-search-panel]')
      if (!(trigger instanceof HTMLElement) || !(target instanceof HTMLElement)) return false
      const next = !!open && !!target.querySelector('form, .search-page-link')
      targetHost.dataset.searchOpen = String(next)
      target.hidden = !next
      trigger.setAttribute('aria-expanded', String(next))
      trigger.setAttribute('aria-label', next ? '关闭站点搜索' : '打开站点搜索')
      if (next) target.querySelector('input[type="search"], input[name="q"]')?.focus?.()
      else if (restoreFocus) trigger.focus?.()
      return next
    }
    return { host, adopt, restore, setOpen }
  }
  /** 双界面的导航数据；每次读取当前路由、站点目录与 DOM，渲染和生命周期由调用方管理。 */
  function createSkinNavigation({ document, getPage, getForums, readForums, getLocation, store, homeSorted }) {
    const appDirectory = '/forum_oauth_apps?view=directory'
    const TYPE_LABELS = {
      identity: '认证中心', promotions: '我的广告', app_directory: '应用广场', messages: '我的私信',
      user_block: '屏蔽名单', login: '登录', register: '注册', site_plugins: '站点插件',
      hot_topics_rss: '每日热帖', user_moderation: '用户审核', donate_feed: '打赏动态', essence_review: '申精',
      topic: 'LINUX SB', user: '用户', featured: '精华', hot_discussions: '热议', resource_vote_ranking: '优选', footprint: '足迹',
      gacha: '称号抽取', gacha_market: '称号交易', gacha_profile: '我的称号', wallet: '我的烧饼', invite: '邀请中心', search: '站内搜索',
    }
    const PATH_LABELS = {
      '/identity_center': '认证中心', '/promotions': '我的广告', '/direct_messages': '我的私信',
      '/user_block': '屏蔽名单', '/login': '登录', '/register': '注册', '/runtime_info_plugins': '站点插件',
      '/daily_hot_topics_rss': '每日热帖', '/user_moderation': '用户审核', '/donate_feed': '打赏动态',
      '/topic_essence_review_list': '申精', '/hot_discussions': '热议', '/resource_vote_ranking': '优选', '/search': '站内搜索',
    }
    const NODE_TABS = { topics: '节点主题', mine: '我的节点', followed: '管理的节点', popular: '热门节点', everyone: '热门节点', recommended: '推荐节点', latest: '最新节点' }
    const HOME_SORTS = { lucky: '抽奖', card: '发卡', red_packet: '红包', comment: '新评论' }
    function collectBoards() {
      const snapshotForums = getForums() || []
      const forums = snapshotForums.length ? snapshotForums : readForums?.(document) || []
      const cached = store.get('boardCounts') || {}
      const live = {}
      for (const f of forums) if (Number.isFinite(f.topics)) live[f.id] = f.topics
      const counts = { ...cached, ...live }
      if (Object.keys(live).some((id) => cached[id] !== live[id])) store.set('boardCounts', counts)
      if (forums.length) return forums.map((f) => ({ href: `/forum/${f.id}`, label: f.name, count: counts[f.id] }))
      const seen = new Set(), out = []
      for (const a of document.querySelectorAll('.forum-nav a[href^="/forum/"]')) {
        const href = a.getAttribute('href')
        if (!href || seen.has(href)) continue
        seen.add(href)
        out.push({ href, label: (a.textContent || '').trim(), count: counts[Number((href.match(/\/forum\/(\d+)/) || [])[1])] })
      }
      return out
    }
    const pagePath = () => { try { return getLocation().pathname.replace(/\/+$/, '') || '/' } catch { return '' } }
    const queryParam = (key) => { try { return new URL(getLocation().href).searchParams.get(key) } catch { return null } }
    const homeSort = () => queryParam('sort') ?? getPage()?.sort ?? 'comment'
    function locationText() {
      const p = getPage() || {}, path = pagePath(), type = p.type
      if (type === 'nodes' || path === '/nodes') return NODE_TABS[queryParam('tab') || p.tab || 'mine'] || '节点'
      if (type === 'node' || /^\/node\/\d+$/.test(path)) return (document.querySelector('h1.post-content-title, h1')?.textContent || '').trim() || '节点'
      if (type === 'collections' || path === '/topic_collections') {
        const tab = (type === 'collections' ? p.tab : null) ?? queryParam('tab')
        return !tab || tab === 'mine' ? '我的淘帖' : '淘帖中心'
      }
      if (type === 'collection' || /^\/topic_collection\/\d+$/.test(path)) return (document.querySelector('h1.post-content-title, h1')?.textContent || '').trim() || '淘帖'
      if (type === 'search' || ((path === '/' || path === '/index.php') && (queryParam('q') || '').trim())) return '站内搜索'
      if ((type === 'home' || path === '/' || path === '/index.php') && (path === '/' || path === '/index.php')) {
        const sort = homeSort()
        if (sort === 'following') return { topics: '关注帖子', following: '关注用户', followers: '粉丝' }[queryParam('follow_view')] || '我的关注'
        return HOME_SORTS[sort] || '新帖子'
      }
      if (type === 'forum') return (getForums() || []).find((x) => x.id === p.id)?.name || '版块'
      return TYPE_LABELS[type] || PATH_LABELS[path] || 'LINUX SB'
    }
    function isActiveHref(href) {
      const p = getPage() || {}
      if (pagePath() === '/' || pagePath() === '/index.php') {
        if (href === '/' || href === '') return homeSort() === 'comment'
        try {
          const url = new URL(href, getLocation().href)
          if (url.origin !== getLocation().origin || !['/', '/index.php'].includes(url.pathname)) return false
          const sort = url.searchParams.get('sort')
          return (sort === 'post' || sort === 'following') && sort === homeSort()
        } catch { return false }
      }
      if (p.type === 'forum') return href === `/forum/${p.id}`
      return p.type === 'app_directory' && href === appDirectory
    }
    function canvasPageType() {
      const type = String(getPage()?.type || '')
      if (['home', 'forum', 'topic', 'user', 'settings'].includes(type)) return type
      const path = pagePath()
      if (path === '/' || path === '/index.php') return 'home'
      if (/^\/(?:forum|category)\/\d+/.test(path)) return 'forum'
      if (/^\/topic\/\d+/.test(path)) return 'topic'
      if (/^\/user(?:\/|$)/.test(path)) return 'user'
      return /settings|preferences|config/i.test(path) ? 'settings' : 'page'
    }
    const siteEntries = () => [
      { href: '/', label: '全部主题', group: '站点' },
      { href: homeSorted('post'), label: '新帖子', group: '站点' },
      { href: homeSorted('following'), label: '我的关注', group: '站点' },
      { href: appDirectory, label: '应用广场', group: '站点' },
    ]
    function findFavoriteHref() {
      const check = (root) => {
        for (const a of root.getElementsByTagName('a')) {
          const href = a.getAttribute('href')
          if (href && href.includes('favorites')) return href
        }
        return ''
      }
      for (const card of document.getElementsByClassName('user-card')) {
        const hit = check(card)
        if (hit) return hit
      }
      return check(document)
    }
    function navigationEntries() {
      const loc = getLocation()
      const currentHref = `${loc.pathname}${loc.search}${loc.hash}`
      const favoriteHref = findFavoriteHref()
      const search = document.getElementsByClassName('search-form')[0]
      const searchAction = search?.tagName === 'FORM' ? search.getAttribute('action') : ''
      const entries = [
        ...siteEntries(),
        ...(currentHref !== '/' ? [{ href: currentHref, label: '当前页面', group: '最近访问' }] : []),
        ...(favoriteHref ? [{ href: favoriteHref, label: '我的收藏', group: '收藏' }] : []),
        { href: searchAction || '/search', label: '站内搜索', group: '搜索' },
        ...collectBoards().slice(0, 80).map((item) => ({ href: item.href, label: item.label, group: '版块' })),
      ]
      const out = [], seen = new Set()
      for (const item of entries) { if (item?.href && item.label && !seen.has(item.href)) { seen.add(item.href); out.push(item) } }
      return out
    }
    return { collectBoards, pagePath, locationText, isActiveHref, canvasPageType, siteEntries, navigationEntries }
  }
  // Owns the live outlet, temporarily detached sidebars, and the window scroll bridge.
  function createSkinContentController({ window, document, isChallengeDocument, findLeftRails, createScrollBridge, findSlots }) {
    let outlet = null, home = null, scroller = null, bridge = null
    const sidebarHomes = new Map()
    function isValidOutlet(node, shell, hasGetById) {
      if (!node || node.id === 'lsb-shell') return false
      if (shell) return !node.contains(shell)
      return hasGetById || !node.querySelector?.('#lsb-shell')
    }
    function findOutlet(scope = document) {
      if (isChallengeDocument(scope)) return null
      const hasGetById = typeof scope?.getElementById === 'function'
      const shell = hasGetById ? scope.getElementById('lsb-shell') : null
      const slotNode = scope === document && typeof findSlots === 'function' ? findSlots('page.before_render')[0] || null
        : scope.querySelector?.('[data-slot~="page.before_render"]') || null
      if (isValidOutlet(slotNode, shell, hasGetById)) return slotNode
      const body = scope?.nodeType === 9 ? scope.body : null
      if (body) {
        let fallback = null
        for (let c = body.firstElementChild; c; c = c.nextElementSibling) {
          if (c.tagName !== 'MAIN' || !isValidOutlet(c, shell, hasGetById)) continue
          if (c.classList.contains('wrap')) return c
          if (!fallback) fallback = c
        }
        if (fallback) return fallback
      }
      if (typeof scope.getElementsByTagName === 'function') {
        let fallback = null
        for (const m of scope.getElementsByTagName('main')) {
          if (!isValidOutlet(m, shell, hasGetById)) continue
          if (m.classList.contains('wrap')) return m
          if (!fallback) fallback = m
        }
        return fallback
      }
      const wrap = scope.querySelector?.('main.wrap')
      if (isValidOutlet(wrap, shell, hasGetById)) return wrap
      const main = scope.querySelector?.('main')
      return isValidOutlet(main, shell, hasGetById) ? main : null
    }
    function detachSidebars(root) {
      const sidebars = [...root.querySelectorAll('aside.sidebar')].filter((n) => n.id !== 'mobile-menu-drawer' && !n.classList.contains('mobile-menu-drawer'))
      const rails = findLeftRails(root)
      for (const node of [...sidebars, ...rails]) {
        const isRail = rails.includes(node)
        if (!sidebarHomes.has(node)) sidebarHomes.set(node, { parent: node.parentNode, next: node.nextSibling, addedHidden: isRail && !node.classList.contains('lsb-native-left-hidden') })
        if (isRail) node.classList.add('lsb-native-left-hidden')
        if (node.parentNode !== document.body) document.body.append(node)
      }
    }
    function restoreSidebars() {
      for (const [node, origin] of [...sidebarHomes].reverse()) {
        const parent = origin.parent
        if (parent && node.parentNode !== parent) {
          try { parent.insertBefore(node, origin.next?.parentNode === parent ? origin.next : null) }
          catch { try { parent.append(node) } catch { /* stale route node */ } }
        }
        if (origin.addedHidden) node.classList.remove('lsb-native-left-hidden')
      }
      sidebarHomes.clear()
    }
    function syncScrollBridge(root = null) {
      const next = root instanceof window.Element ? root : null
      if (bridge?.root === next) return
      bridge?.dispose?.()
      bridge = null
      if (!next || typeof createScrollBridge !== 'function') return
      try { bridge = createScrollBridge({ windowRef: window, root: next }) } catch { /* leave native scroll */ }
    }
    function release() {
      restoreSidebars()
      if (outlet?.isConnected && home) {
        const parent = home.parent?.isConnected ? home.parent : document.body
        try { parent.insertBefore(outlet, home.next?.parentNode === parent ? home.next : null) }
        catch { document.body.append(outlet) }
      }
      outlet = home = scroller = null
      syncScrollBridge()
    }
    function mount(next, host) {
      if (!(next instanceof window.Element) || !(host instanceof window.Element)) return
      if (outlet && outlet !== next) release()
      if (!home) home = { parent: next.parentNode, next: next.nextSibling }
      outlet = next
      detachSidebars(next)
      if (next.parentNode !== host) host.append(next)
      scroller = host
      syncScrollBridge(host)
    }
    return { findOutlet, mount, restoreSidebars, syncScrollBridge, release, get scroller() { return scroller }, get bridge() { return bridge } }
  }
  // History state and temporary scroll-anchoring ownership for shell navigation.
  function createSkinHistoryController({ window, document, getScrollRoot, readScroll, scrollTo }) {
    const history = window.history
    const positions = new Map()
    const ANCHOR_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'pagehide']
    const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar'])
    let index = 0, rollbackIndex = null, bound = false, previousRestoration, ownsRestoration = false, restoreCleanup = null
    let activeHref = window.location.href, renderedIndex = 0
    const readIndex = () => {
      const v = Number(history.state?.lsbShellSpaIndex)
      return Number.isSafeInteger(v) && v >= 0 ? v : null
    }
    const entryState = (url, nextIndex, x, y) => ({
      ...(history.state && typeof history.state === 'object' ? history.state : {}),
      lsbShellSpa: true, lsbShellSpaIndex: nextIndex, lsbShellSpaUrl: url,
      lsbScrollX: Number(x) || 0, lsbScrollY: Number(y) || 0,
    })
    function rememberScroll() {
      const nextIndex = readIndex() ?? index
      const { x, y } = readScroll()
      try {
        history.replaceState(entryState(window.location.href, nextIndex, x, y), '', window.location.href)
        index = renderedIndex = nextIndex
        activeHref = window.location.href
        positions.delete(index)
      } catch { /* history unavailable */ }
    }
    function bind() {
      if (bound) return
      bound = true
      try { previousRestoration = history.scrollRestoration; history.scrollRestoration = 'manual'; ownsRestoration = true } catch { /* unsupported */ }
      index = readIndex() ?? 0
      rememberScroll()
    }
    function apply(target, mode) {
      if (mode === 'none') return
      const currentIndex = readIndex() ?? index
      const nextIndex = mode === 'replace' ? currentIndex : currentIndex + 1
      try {
        const state = entryState(target.href, nextIndex, 0, 0)
        if (mode === 'replace') history.replaceState(state, '', target.href)
        else history.pushState(state, '', target.href)
        for (const key of positions.keys()) if (key === nextIndex || (mode !== 'replace' && key > nextIndex)) positions.delete(key)
        index = renderedIndex = nextIndex
        activeHref = target.href
      } catch { /* address bar update optional */ }
    }
    function acceptPop(canLeave) {
      const targetIndex = readIndex()
      if (rollbackIndex !== null) {
        const expected = rollbackIndex
        rollbackIndex = null
        if (targetIndex === expected) { index = expected; return false }
      }
      if (!canLeave()) {
        rollbackIndex = index
        try { history.go(targetIndex === null ? 1 : index - targetIndex) } catch { rollbackIndex = null }
        return false
      }
      if (targetIndex !== null && targetIndex !== renderedIndex) {
        positions.delete(renderedIndex)
        positions.set(renderedIndex, { ...readScroll(), href: activeHref })
        if (positions.size > 64) positions.delete(positions.keys().next().value)
      }
      if (targetIndex !== null) index = targetIndex
      return true
    }
    const cancelRestore = () => restoreCleanup?.()
    function protectScrollAnchor() {
      const style = (getScrollRoot() || document.scrollingElement || document.documentElement)?.style
      if (!style) return
      const prior = style.getPropertyValue('overflow-anchor'), priority = style.getPropertyPriority('overflow-anchor')
      style.setProperty('overflow-anchor', 'none', 'important')
      let active = true, timer = 0
      const onInput = (event) => { if (event.type !== 'keydown' || SCROLL_KEYS.has(event.key)) cleanup() }
      const cleanup = () => {
        if (!active) return
        active = false
        window.clearTimeout(timer)
        for (const ev of ANCHOR_EVENTS) window.removeEventListener(ev, onInput, true)
        if (style.getPropertyValue('overflow-anchor') === 'none' && style.getPropertyPriority('overflow-anchor') === 'important') {
          if (prior) style.setProperty('overflow-anchor', prior, priority)
          else style.removeProperty('overflow-anchor')
        }
        if (restoreCleanup === cleanup) restoreCleanup = null
      }
      restoreCleanup = cleanup
      for (const ev of ANCHOR_EVENTS) window.addEventListener(ev, onInput, { capture: true, passive: true })
      timer = window.setTimeout(cleanup, 250)
    }
    function restoreScroll(mode) {
      cancelRestore()
      const pos = positions.get(readIndex())
      const retained = pos?.href === window.location.href ? pos : null
      const axis = (key) => {
        const v = Number(retained ? retained[key === 'lsbScrollX' ? 'x' : 'y'] : history.state?.[key])
        return Number.isFinite(v) && v >= 0 ? v : 0
      }
      if (mode === 'none') protectScrollAnchor()
      try {
        scrollTo(mode === 'none' ? axis('lsbScrollX') : 0, mode === 'none' ? axis('lsbScrollY') : 0)
        renderedIndex = readIndex() ?? index
        activeHref = window.location.href
      } catch { cancelRestore() }
    }
    const cancel = () => { rollbackIndex = null; cancelRestore() }
    function dispose() {
      cancel()
      if (ownsRestoration) {
        try {
          if (history.scrollRestoration === 'manual') {
            if (previousRestoration === undefined) delete history.scrollRestoration
            else history.scrollRestoration = previousRestoration
          }
        } catch { /* read-only */ }
      }
      ownsRestoration = bound = false
      positions.clear()
    }
    return { bind, rememberScroll, apply, acceptPop, restoreScroll, cancelRestore, cancel, dispose }
  }
  /** Owns native user cards and reversible canvas profile decoration. */
  function createSkinProfileController({ window, document, getPage, getMe, getSidebars, getSelfHost, getViewport }) {
    const { Element, HTMLElement, URL } = window
    let canvasSelfProfileHome = null
    let canvasSelfProfileHost = null
    let canvasSelfProfileLocked = false
    let canvasListSurface = null
    let canvasListHome = null
    let userCardHome = null
    let canvasProfileSlot = null
    let canvasProfileOutlet = null
    const decorations = new Map()
    const bindings = new Map()
    const rememberHome = (node, cls) => ({ node, parent: node.parentNode, next: node.nextSibling, hadClass: node.classList.contains(cls) })
    function decorate(node, name, value) {
      if (!node) return
      let attrs = decorations.get(node)
      if (!attrs) decorations.set(node, attrs = new Map())
      if (!attrs.has(name)) attrs.set(name, { before: node.getAttribute(name), applied: value })
      const owned = attrs.get(name)
      if (node.getAttribute(name) !== owned.applied) owned.before = node.getAttribute(name)
      owned.applied = value
      node.setAttribute(name, value)
    }
    function restoreDecorations() {
      for (const [node, attrs] of decorations) {
        for (const [name, { before, applied }] of attrs) {
          if (node.getAttribute(name) !== applied) continue
          if (before === null) node.removeAttribute(name)
          else node.setAttribute(name, before)
        }
      }
      decorations.clear()
    }
    function restoreNode(el, home, cls) {
      if (!el) return
      if (!home?.hadClass) el.classList.remove(cls)
      if (!el.parentNode) return
      if (!home?.parent?.isConnected) { el.remove(); return }
      if (home.next?.parentNode === home.parent) home.parent.insertBefore(el, home.next)
      else home.parent.append(el)
    }
    function findChromeCards(host = null, requireSelf = false) {
      if (!document.body) return null
      let found = null
      const walk = (el) => {
        if (found) return
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
        if (tag === 'UL' && el.classList.contains('post-list')) return
        if (tag === 'LI' && el.classList.contains('post-item')) return
        const cl = el.classList
        if (cl.contains('user-card') && cl.contains('sidebar-card')) {
          if ((!host || !host.contains(el)) && (!requireSelf || isSelfUserCard(el))) { found = el; return }
        }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(document.body)
      return found
    }
    function findUserCardIn(root) {
      if (!root?.getElementsByClassName) return null
      const cards = root.getElementsByClassName('user-card')
      for (let i = 0; i < cards.length; i++) if (cards[i].classList.contains('sidebar-card')) return cards[i]
      return null
    }
    function findNativeUserCard() {
      const shell = document.getElementById('lsb-shell')
      if (shell) {
        const meHost = shell.getElementsByClassName('lsb-shell-me')[0]
        const hosted = findUserCardIn(meHost)
        if (hosted) return hosted
      }
      for (const side of getSidebars()) { const c = findUserCardIn(side); if (c) return c }
      return null
    }
    function isSelfUserCard(card) {
      if (!(card instanceof Element)) return false
      const uid = getMe()?.uid
      if (uid == null) return true
      try {
        const url = new URL(card.querySelector('a.user-name')?.getAttribute('href') || '', document.location.href)
        return url.origin === document.location.origin && url.pathname.replace(/\/+$/, '') === `/user/${uid}`
      } catch { return false }
    }
    function findIncomingSelfCard(host) {
      return findChromeCards(host, true)
    }
    const userCardKey = (card) => (card instanceof Element ? [...card.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') || '').join('\n') : '')
    function adoptUserCard(host) {
      if (!(host instanceof Element)) return
      const userPageProfile = getPage()?.type === 'user' && host.hasAttribute('data-lsb-canvas-profile')
      const incoming = userPageProfile ? null : findIncomingSelfCard(host)
      const hosted = host.querySelector('.sidebar-card.user-card')
      if (incoming && incoming !== hosted) {
        if (hosted && userCardKey(hosted) === userCardKey(incoming)) return
        if (hosted) restoreUserCard()
        if (userCardHome?.node !== incoming) userCardHome = rememberHome(incoming, 'lsb-shell-user-card')
        incoming.classList.add('lsb-shell-user-card')
        host.append(incoming)
        return
      }
      if (hosted) return
      let card = findNativeUserCard()
      if (userPageProfile) {
        card = getSidebars().flatMap((s) => [...s.querySelectorAll('.sidebar-card.user-card')])
          .find((c) => !host.contains(c) && !isSelfUserCard(c)) || card
      }
      if (!(card instanceof Element) || host.contains(card) || (!userPageProfile && !isSelfUserCard(card))) return
      if (userCardHome?.node !== card) userCardHome = rememberHome(card, 'lsb-shell-user-card')
      card.classList.add('lsb-shell-user-card')
      host.append(card)
    }
    function restoreUserCard() { restoreNode(userCardHome?.node, userCardHome, 'lsb-shell-user-card'); userCardHome = null }
    function canvasProfileSetExpanded(host, expanded, locked = canvasSelfProfileLocked) {
      if (!(host instanceof Element)) return
      const next = !!expanded
      host.dataset.expanded = String(next)
      host.dataset.locked = String(!!locked)
      const btn = host.querySelector('[data-canvas-profile-expand]')
      if (btn instanceof HTMLElement) {
        btn.setAttribute('aria-expanded', String(next))
        btn.setAttribute('title', next ? (locked ? '收起个人资料卡' : '个人资料卡已展开') : '展开个人资料卡')
      }
    }
    function canvasBindSelfProfile(host) {
      if (!(host instanceof Element) || bindings.has(host)) return
      host.dataset.canvasProfileBound = '1'
      const listeners = []
      const on = (node, ev, fn) => { if (node) { node.addEventListener(ev, fn); listeners.push(() => node.removeEventListener(ev, fn)) } }
      bindings.set(host, () => { listeners.forEach((off) => off()); host.removeAttribute('data-canvas-profile-bound') })
      on(host, 'mouseenter', () => { if (getViewport().width >= 1100 && !canvasSelfProfileLocked) canvasProfileSetExpanded(host, true, false) })
      on(host, 'mouseleave', () => { if (!canvasSelfProfileLocked) canvasProfileSetExpanded(host, false, false) })
      on(host, 'focusout', (e) => { if (!canvasSelfProfileLocked && !host.contains(e.relatedTarget)) canvasProfileSetExpanded(host, false, false) })
      on(host.querySelector('[data-canvas-profile-expand]'), 'click', (e) => {
        e.preventDefault(); e.stopPropagation()
        canvasSelfProfileLocked = !canvasSelfProfileLocked
        canvasProfileSetExpanded(host, canvasSelfProfileLocked, canvasSelfProfileLocked)
      })
    }
    function canvasPrepareSelfProfileCard(card) {
      if (!(card instanceof Element)) return
      card.classList.add('lsb-canvas-self-user-card')
      decorate(card, 'id', 'lsb-canvas-self-profile-card')
      decorate(card.closest('[data-canvas-profile-host]')?.querySelector('[data-canvas-profile-expand]'), 'aria-controls', card.id)
      const bell = [...card.querySelectorAll('a[href]')].find((a) => /[?&]tab=notifications(?:&|$)/.test(a.getAttribute('href') || ''))
      if (bell) { decorate(bell, 'data-canvas-profile-bell', ''); decorate(bell, 'aria-label', '我的通知'); decorate(bell, 'title', '我的通知') }
    }
    function adoptSelfCard(host, card, append) {
      if (canvasSelfProfileHome?.node !== card) {
        restoreNode(canvasSelfProfileHome?.node, canvasSelfProfileHome, 'lsb-canvas-self-user-card')
        restoreDecorations()
        canvasSelfProfileHome = rememberHome(card, 'lsb-canvas-self-user-card')
      }
      if (append) host.append(card)
      canvasPrepareSelfProfileCard(card)
      host.hidden = false
      canvasSelfProfileLocked = false
      canvasProfileSetExpanded(host, false, false)
      return host
    }
    function canvasMountSelfProfile() {
      const host = getSelfHost()
      if (!(host instanceof Element)) return null
      if (canvasSelfProfileHost && canvasSelfProfileHost !== host) {
        bindings.get(canvasSelfProfileHost)?.(); bindings.delete(canvasSelfProfileHost)
        canvasSelfProfileHost.hidden = true
      }
      canvasSelfProfileHost = host
      canvasBindSelfProfile(host)
      let card = host.querySelector('.sidebar-card.user-card')
      if (card instanceof Element) return adoptSelfCard(host, card, false)
      card = (canvasSelfProfileHome?.node?.parentNode ? canvasSelfProfileHome.node : null) || findIncomingSelfCard(host) || findNativeUserCard()
      if (!(card instanceof Element) || host.contains(card) || !isSelfUserCard(card)) {
        host.hidden = true; canvasSelfProfileLocked = false; canvasProfileSetExpanded(host, false, false)
        return host
      }
      return adoptSelfCard(host, card, true)
    }
    function canvasRestoreSelfProfile() {
      restoreNode(canvasSelfProfileHome?.node, canvasSelfProfileHome, 'lsb-canvas-self-user-card')
      restoreDecorations()
      for (const off of bindings.values()) off()
      bindings.clear()
      canvasSelfProfileHome = null
      canvasSelfProfileLocked = false
      if (canvasSelfProfileHost) {
        canvasSelfProfileHost.hidden = true
        canvasSelfProfileHost.removeAttribute('data-expanded')
        canvasSelfProfileHost.removeAttribute('data-locked')
      }
      canvasSelfProfileHost = null
    }
    function restoreListSurfaceMark() {
      if (!canvasListSurface || !canvasListHome) return
      if (canvasListHome.mark === null) canvasListSurface.removeAttribute('data-lsb-canvas-list')
      else canvasListSurface.setAttribute('data-lsb-canvas-list', canvasListHome.mark)
    }
    function canvasRestoreProfile() {
      canvasRestoreSelfProfile()
      restoreUserCard()
      restoreListSurfaceMark()
      canvasListSurface = canvasListHome = null
      canvasProfileSlot?.remove()
      canvasProfileSlot = canvasProfileOutlet = null
    }
    function canvasMountProfile(outlet) {
      if (!(outlet instanceof Element)) return null
      if (canvasProfileOutlet && canvasProfileOutlet !== outlet) canvasRestoreProfile()
      canvasMountSelfProfile()
      canvasProfileOutlet = outlet
      if (getPage()?.type !== 'user') return canvasSelfProfileHost
      let slot = [...outlet.children].find((n) => n.getAttribute?.('data-canvas-profile-slot') === 'true')
      if (!(slot instanceof Element)) {
        slot = document.createElement('div')
        slot.setAttribute('data-canvas-profile-slot', 'true')
        slot.setAttribute('aria-label', '个人信息')
        outlet.insertBefore(slot, outlet.firstChild)
      } else if (slot !== outlet.firstElementChild) outlet.insertBefore(slot, outlet.firstChild)
      canvasProfileSlot = slot
      slot.setAttribute('data-lsb-canvas-profile', '')
      adoptUserCard(slot)
      if (!slot.querySelector('.sidebar-card.user-card')) { slot.hidden = true; return slot }
      slot.hidden = false
      slot.dataset.scrollMode = 'full'
      slot.dataset.expanded = 'false'
      const list = [...outlet.children].find((n) => n.matches?.('.home-shell, .forum-layout, .forum-main, .main-panel'))
        || outlet.querySelector('.home-shell, .forum-layout, .forum-main, .main-panel')
      if (list instanceof Element) {
        if (canvasListSurface && canvasListSurface !== list) { restoreListSurfaceMark(); canvasListHome = null }
        if (!canvasListHome) canvasListHome = { mark: list.getAttribute('data-lsb-canvas-list') }
        list.setAttribute('data-lsb-canvas-list', '')
        canvasListSurface = list
      }
      return slot
    }
    function canvasUpdateProfileScroll() {
      if (getPage()?.type !== 'user') return
      const host = canvasProfileSlot?.isConnected ? canvasProfileSlot : document.querySelector('[data-lsb-canvas-profile]')
      if (!(host instanceof Element)) return
      if (host.dataset.scrollMode !== 'full') host.dataset.scrollMode = 'full'
      if (host.dataset.expanded !== 'false') host.dataset.expanded = 'false'
    }
    return { adoptUserCard, restoreUserCard, isSelfUserCard, mount: canvasMountProfile, restore: canvasRestoreProfile, updateScroll: canvasUpdateProfileScroll }
  }
  /** Owns canvas site cards, their native origins and persistent route placeholders. */
  function createSkinSiteCardsController({ document, getSidebars, getLeftRails = () => [] }) {
    const { Element, HTMLElement } = document.defaultView
    const canvasSiteSidebarHomes = new Map()
    const canvasPersistentSiteCards = new Map()
    function restoreNode(el, home, cls) {
      if (!el) return
      if (!home?.hadClass) el.classList.remove(cls)
      if (!el.parentNode) { home?.placeholder?.remove(); return }
      if (!home?.parent?.isConnected) { home?.placeholder?.remove(); el.remove(); return }
      if (home.placeholder?.parentNode === home.parent) home.parent.replaceChild(el, home.placeholder)
      else if (home.next?.parentNode === home.parent) home.parent.insertBefore(el, home.next)
      else home.parent.append(el)
    }
    function canvasPersistentSiteCardKind(card) {
      if (!(card instanceof Element)) return ''
      if (card.matches('.sidebar-promotions-card')) return 'promotions'
      return card.matches('.daily-hot-topics-card') ? 'daily-hot-topics' : ''
    }
    function canvasEnsurePersistentSiteCard(card) {
      const kind = canvasPersistentSiteCardKind(card)
      if (!kind) return null
      let record = canvasPersistentSiteCards.get(kind)
      if (!record) {
        const parent = card.parentNode
        const placeholder = document.createComment(`lsb-canvas-${kind}-origin`)
        parent?.insertBefore(placeholder, card)
        record = { node: card, placeholder, originalParent: parent, originalNext: card.nextSibling }
        canvasPersistentSiteCards.set(kind, record)
      }
      return record
    }
    function canvasAdoptRebuiltPersistentSiteCard(kind, card) {
      const record = canvasPersistentSiteCards.get(kind)
      const parent = card?.parentNode
      if (!record || record.node?.isConnected || !parent) return false
      const placeholder = document.createComment(`lsb-canvas-${kind}-origin`)
      const originalNext = card.nextSibling
      parent.insertBefore(placeholder, card)
      canvasSiteSidebarHomes.delete(record.node)
      Object.assign(record, { node: card, placeholder, originalParent: parent, originalNext })
      return true
    }
    function canvasRestorePersistentSiteCard(kind, record, { release = true } = {}) {
      if (!record?.node) return
      const { node, placeholder, originalParent, originalNext } = record
      const placeholderParent = placeholder?.parentNode
      const connectedParent = placeholderParent?.isConnected ? placeholderParent
        : (originalParent?.isConnected ? originalParent : getSidebars().find((side) => side.isConnected))
      if (connectedParent && placeholderParent === connectedParent) connectedParent.replaceChild(node, placeholder)
      else if (connectedParent) connectedParent.insertBefore(node, originalNext?.parentNode === connectedParent ? originalNext : null)
      else if (originalParent?.isConnected) originalParent.insertBefore(node, originalNext?.parentNode === originalParent ? originalNext : null)
      else if (!node.parentNode?.isConnected) node.remove()
      node.classList.remove('lsb-canvas-site-card')
      if (release) canvasPersistentSiteCards.delete(kind)
      canvasSiteSidebarHomes.delete(node)
    }
    function canvasStagePersistentSiteCardOrigins(remoteOutlet) {
      if (!(remoteOutlet instanceof Element)) return
      for (const [kind] of canvasPersistentSiteCards) {
        for (const remote of [...remoteOutlet.querySelectorAll('.sidebar-promotions-card, .daily-hot-topics-card')]
          .filter((card) => canvasPersistentSiteCardKind(card) === kind)) {
          const marker = remote.ownerDocument.createElement('span')
          marker.hidden = true
          marker.dataset.lsbCanvasSiteOrigin = kind
          marker.setAttribute('aria-hidden', 'true')
          remote.replaceWith(marker)
        }
      }
    }
    function canvasRebindPersistentSiteCardOrigins(routeOutlet) {
      if (!routeOutlet?.querySelector) return
      for (const [kind, record] of canvasPersistentSiteCards) {
        const marker = routeOutlet.querySelector(`[data-lsb-canvas-site-origin="${kind}"]`)
        if (!marker) continue
        record.placeholder = marker
        record.originalParent = marker.parentNode
        record.originalNext = marker.nextSibling
      }
    }
    function canvasRestoreSiteSidebar({ releasePersistent = false, restorePersistent = false } = {}) {
      const persistentByNode = new Map([...canvasPersistentSiteCards].map(([kind, record]) => [record.node, { kind, record }]))
      for (const [card, home] of [...canvasSiteSidebarHomes]) {
        const persistent = persistentByNode.get(card)
        if (persistent && !releasePersistent) continue
        if (persistent) canvasRestorePersistentSiteCard(persistent.kind, persistent.record, { release: releasePersistent })
        else restoreNode(card, home, 'lsb-canvas-site-card')
        canvasSiteSidebarHomes.delete(card)
      }
      if (restorePersistent && !releasePersistent) {
        for (const [kind, record] of canvasPersistentSiteCards) canvasRestorePersistentSiteCard(kind, record, { release: false })
      }
      if (releasePersistent) {
        for (const [kind, record] of [...canvasPersistentSiteCards]) canvasRestorePersistentSiteCard(kind, record, { release: true })
        canvasPersistentSiteCards.clear()
      }
    }
    function canvasPromotionNeedsNativeInitialization(card) {
      if (!(card instanceof Element) || !card.matches('.sidebar-promotions-card')) return false
      const textLinks = [...card.querySelectorAll('[data-sidebar-promotions-ad-link="1"]')].filter((link) =>
        link.matches('.sidebar-promotions-slot-text, [data-sidebar-promotions-lottery-slot="1"]')
        || (!link.matches('.sidebar-promotions-slot-image') && !link.querySelector('img')),
      )
      return textLinks.length > 0 && textLinks.some((link) => {
        const style = link.getAttribute('style') || ''
        return !/--sidebar-promotion-text\s*:/.test(style) || !/--sidebar-promotion-background\s*:/.test(style)
      })
    }
    function collectCards(persistentOnly) {
      const cards = persistentOnly ? [] : [...canvasSiteSidebarHomes].filter(([card, home]) => card.parentNode && home.parent?.isConnected).map(([card]) => card)
      const emitted = new Set()
      for (const side of getSidebars()) {
        for (const card of [...side.children].filter((node) => node.matches?.('.sidebar-card'))) {
          if (!persistentOnly && (card.classList.contains('user-card') || card.classList.contains('mobile-menu-drawer'))) continue
          const kind = canvasPersistentSiteCardKind(card)
          if (!kind) { if (!persistentOnly) cards.push(card); continue }
          const existing = canvasPersistentSiteCards.get(kind)
          if (existing && existing.node !== card) {
            if (existing.node?.isConnected) {
              if (canvasPromotionNeedsNativeInitialization(card)) card.remove()
              else if (!persistentOnly) cards.push(card)
              continue
            }
            if (canvasPromotionNeedsNativeInitialization(card)) { card.remove(); continue }
            canvasAdoptRebuiltPersistentSiteCard(kind, card)
          }
          const record = canvasEnsurePersistentSiteCard(card)
          if (record && !emitted.has(kind)) { cards.push(record.node); emitted.add(kind) }
        }
      }
      if (!persistentOnly) {
        for (const rail of getLeftRails()) {
          for (const card of [...rail.children].filter((node) => node.matches?.('.sidebar-card'))) {
            if (card.classList.contains('user-card') || card.classList.contains('mobile-menu-drawer')) continue
            cards.push(card)
          }
        }
      }
      for (const [kind, record] of canvasPersistentSiteCards) { if (record.node.isConnected && !emitted.has(kind)) cards.push(record.node) }
      return persistentOnly ? cards : [...new Set(cards)]
    }
    function sync(host, { persistentOnly = false } = {}) {
      if (!(host instanceof Element)) return
      const cards = collectCards(persistentOnly)
      if (persistentOnly) {
        for (const card of cards) {
          if (host.contains(card)) continue
          card.classList.add('lsb-canvas-site-card')
          host.append(card)
        }
        const empty = host.querySelector('[data-canvas-site-empty-state]')
        if (empty instanceof HTMLElement) empty.hidden = cards.length > 0
        return
      }
      const current = new Set(cards)
      const persistentNodes = new Set([...canvasPersistentSiteCards.values()].map((record) => record.node))
      for (const [card, home] of [...canvasSiteSidebarHomes]) {
        if (!card.parentNode || !home.parent?.isConnected) { restoreNode(card, home, 'lsb-canvas-site-card'); canvasSiteSidebarHomes.delete(card) }
      }
      for (const card of [...host.children].filter((node) => node.matches?.('.sidebar-card'))) {
        if (persistentNodes.has(card) || current.has(card) || canvasSiteSidebarHomes.has(card)) continue
        card.remove()
      }
      for (const card of cards) {
        if (host.contains(card)) continue
        if (!persistentNodes.has(card) && !canvasSiteSidebarHomes.has(card)) {
          const parent = card.parentNode
          const placeholder = document.createComment('lsb-canvas-site-card-origin')
          parent?.insertBefore(placeholder, card)
          canvasSiteSidebarHomes.set(card, { parent, next: card.nextSibling, placeholder, hadClass: card.classList.contains('lsb-canvas-site-card') })
        }
        card.classList.add('lsb-canvas-site-card')
        host.append(card)
      }
      const empty = host.querySelector('[data-canvas-site-empty-state]')
      if (empty instanceof HTMLElement) empty.hidden = cards.length > 0 || host.querySelectorAll(':scope > .sidebar-card').length > 0
    }
    return {
      sync, restore: canvasRestoreSiteSidebar, stageOrigins: canvasStagePersistentSiteCardOrigins, rebindOrigins: canvasRebindPersistentSiteCardOrigins,
      hasReadyPromotion: () => {
        const node = canvasPersistentSiteCards.get('promotions')?.node
        return node?.isConnected === true && node.dataset.sidebarPromotionsReady === '1'
      },
    }
  }
  // Shared online roster and avatar lifecycle for both shell modes.
  function createSkinOnlineController({ window, document, request, isEnabled, isChallengeDocument, findMarkerNodes }) {
    const { Element, MutationObserver, DOMParser } = window
    const REFRESH_MS = 30000
    let running = false
    let avatarObserver = null
    let avatarTimer = 0
    let refreshTimer = 0
    let inflight = null
    let visibilityPending = null
    let refreshAfterInflight = false
    let generation = 0
    let revision = 0
    let lastSyncAt = null
    let homeRequest = null
    let homeResponse = null
    const enabled = () => !!isEnabled() && !isChallengeDocument(document)
    function onlineUserIdFromHref(href) {
      const value = String(href || '')
      const pretty = value.match(/\/user\/(\d+)(?:[/?#]|$)/)
      if (pretty) return pretty[1]
      return /[?&]a=user(?:&|$)/.test(value) ? (value.match(/[?&]id=(\d+)(?:&|$)/)?.[1] || '') : ''
    }
    function onlineUsersBoot(root = document) {
      if (root === document && typeof findMarkerNodes === 'function') {
        for (const el of findMarkerNodes('data-online-users-ids')) return el
        return null
      }
      return root?.querySelector?.('[data-online-users-ids]') || null
    }
    function syncDots() {
      if (!enabled()) return false
      const boot = onlineUsersBoot()
      if (!(boot instanceof Element)) return false
      const ids = new Set(String(boot.dataset.onlineUsersIds || '').split(',').map((id) => id.trim()).filter(Boolean))
      const label = boot.dataset.onlineUsersLabel || '在线'
      for (const img of document.getElementsByClassName('avatar-img')) {
        if (img.tagName !== 'IMG') continue
        const host = img.parentElement
        if (!(host instanceof Element)) continue
        let dot = null
        for (let c = host.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains('online-users-dot')) { dot = c; break }
        let markedUid = ''
        let linkHref = ''
        for (let cur = host; cur && cur.nodeType === 1; cur = cur.parentElement) {
          if (!markedUid && cur.hasAttribute('data-online-user-id')) { markedUid = cur.getAttribute('data-online-user-id') || ''; break }
          if (!linkHref && cur.tagName === 'A' && cur.hasAttribute('href')) linkHref = cur.getAttribute('href') || ''
          if (cur === document.body) break
        }
        const uid = String(markedUid || (linkHref ? onlineUserIdFromHref(linkHref) : '')).trim()
        if (uid && ids.has(uid)) {
          host.classList.add('online-users-host')
          if (dot) { if (dot.title !== label) dot.title = label }
          else { const next = document.createElement('span'); next.className = 'online-users-dot'; next.title = label; host.append(next) }
        } else {
          dot?.remove()
          host.classList.remove('online-users-host')
        }
      }
      return true
    }
    function syncBoot(sourceDoc) {
      if (!enabled() || isChallengeDocument(sourceDoc)) return false
      const source = onlineUsersBoot(sourceDoc)
      if (!(source instanceof Element)) return false
      let target = onlineUsersBoot()
      if (!(target instanceof Element)) {
        if (!document.body) return false
        target = document.createElement('span')
        target.className = 'online-users-boot'
        target.hidden = true
        document.body.append(target)
      }
      target.dataset.onlineUsersIds = source.dataset.onlineUsersIds || ''
      target.dataset.onlineUsersLabel = source.dataset.onlineUsersLabel || '在线'
      revision += 1
      lastSyncAt = window.Date.now()
      homeResponse = null
      return syncDots()
    }
    function subscribeHome(operation, signal) {
      return new Promise((resolve, reject) => {
        const consumer = {}
        const release = () => {
          signal?.removeEventListener('abort', abort)
          operation.consumers.delete(consumer)
          if (!operation.settled && !operation.consumers.size && operation.controller) {
            operation.controller.abort()
            if (homeRequest === operation) homeRequest = null
          }
        }
        const abort = () => { release(); reject(signal.reason || new Error('homepage request cancelled')) }
        operation.consumers.add(consumer)
        if (signal?.aborted) { abort(); return }
        signal?.addEventListener('abort', abort, { once: true })
        operation.promise.then((res) => { release(); resolve(res) }, (err) => { release(); reject(err) })
      })
    }
    function requestHome(options = {}, fresh = false) {
      if (options.signal?.aborted) return Promise.reject(options.signal.reason || new Error('homepage request cancelled'))
      if (!fresh && homeResponse?.generation === generation && homeResponse.revision === revision
        && Math.max(0, window.Date.now() - homeResponse.at) < REFRESH_MS) return Promise.resolve(homeResponse.res)
      if (homeRequest?.generation === generation && homeRequest.revision === revision) return subscribeHome(homeRequest, options.signal)
      const op = { generation, revision, consumers: new Set(), settled: false, controller: options.signal ? new window.AbortController() : null, promise: null }
      homeRequest = op
      op.promise = Promise.resolve().then(async () => {
        if (op.controller?.signal.aborted) return { ok: false }
        const reqOpts = { ...options, headers: { 'cache-control': 'no-cache' } }
        if (op.controller) reqOpts.signal = op.controller.signal
        const res = await request('/', reqOpts)
        if (op.controller?.signal.aborted || !res.ok) return { ...res, ok: false }
        const pageDoc = new DOMParser().parseFromString(res.text || '', 'text/html')
        if (isChallengeDocument(pageDoc)) return { ...res, ok: false }
        if (op.generation === generation && op.revision === revision && enabled() && syncBoot(pageDoc)) {
          homeResponse = { res, at: window.Date.now(), generation, revision }
        }
        return { ...res, pageDoc }
      }).finally(() => { op.settled = true; if (homeRequest === op) homeRequest = null })
      return subscribeHome(op, options.signal)
    }
    function stop() {
      running = false; generation += 1; homeResponse = null
      if (refreshTimer) window.clearTimeout(refreshTimer)
      if (avatarTimer) window.clearTimeout(avatarTimer)
      refreshTimer = avatarTimer = 0
      visibilityPending = null; refreshAfterInflight = false
      avatarObserver?.disconnect(); avatarObserver = null
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    const cooldownRemaining = () => (lastSyncAt === null ? 0 : Math.max(0, REFRESH_MS - Math.max(0, window.Date.now() - lastSyncAt)))
    function scheduleRefresh(delay = REFRESH_MS, force = false, bypassCooldown = false) {
      if (!running) return
      if (!enabled()) { stop(); return }
      if (refreshTimer) { if (!force) return; window.clearTimeout(refreshTimer); refreshTimer = 0 }
      if (inflight) { if (bypassCooldown) refreshAfterInflight = true; return }
      const wait = Math.max(0, Number(delay) || 0, bypassCooldown ? 0 : cooldownRemaining())
      refreshTimer = window.setTimeout(() => { refreshTimer = 0; void refresh(bypassCooldown) }, wait)
    }
    function refresh(bypassCooldown = false) {
      if (!running) return
      if (!enabled()) { stop(); return }
      if (document.visibilityState === 'hidden') {
        visibilityPending = { bypassCooldown: bypassCooldown || !!visibilityPending?.bypassCooldown }
        return
      }
      visibilityPending = null
      if (inflight) return inflight
      if (!bypassCooldown && cooldownRemaining() > 0) { scheduleRefresh(0, true); return }
      const reqGen = generation
      const task = Promise.resolve().then(async () => {
        if (reqGen !== generation || !running || !enabled()) return
        await requestHome({ queue: false, timeout: 15000, retry: 0, headers: { 'cache-control': 'no-cache' } }, bypassCooldown)
      }).catch(() => {}).finally(() => {
        if (inflight === task) inflight = null
        const rerun = refreshAfterInflight
        refreshAfterInflight = false
        if (running) scheduleRefresh(rerun ? 0 : REFRESH_MS, rerun, rerun)
      })
      inflight = task
      return task
    }
    function onVisibilityChange() {
      if (!running || document.visibilityState !== 'visible' || !visibilityPending) return
      const { bypassCooldown } = visibilityPending
      visibilityPending = null
      void refresh(bypassCooldown)
    }
    function scheduleDots() {
      if (!running) return
      if (!enabled()) { stop(); return }
      if (avatarTimer) return
      avatarTimer = window.setTimeout(() => { avatarTimer = 0; if (running) syncDots() }, 50)
    }
    function start() {
      if (!enabled()) { stop(); return }
      running = true
      syncDots()
      document.addEventListener('visibilitychange', onVisibilityChange)
      if (!avatarObserver && document.body instanceof Element) {
        avatarObserver = new MutationObserver((records) => {
          if (records.some((r) => [...r.addedNodes].some((n) => n instanceof Element && (n.matches('img.avatar-img') || !!n.querySelector('img.avatar-img'))))) scheduleDots()
        })
        avatarObserver.observe(document.body, { childList: true, subtree: true })
      }
      scheduleRefresh()
    }
    return { syncDots, syncBoot, requestHome, start, scheduleRefresh, stop }
  }
  /** Owns legacy sidebar cards, cached fallbacks and late-card observation. */
  function createSkinAsideCardsController({ window, document, store, getSidebars, getLeftRails = () => [], getPage, isSelfUserCard, isEnabled, syncOnlineDots }) {
    const { Element, Node } = document.defaultView
    const asideHomes = new Map()
    const asidePersistentCards = new Map()
    let onlineObs = null
    let observedSidebars = []
    const cardLabel = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const nativeCards = () => {
      const out = []
      for (const side of [...getSidebars(), ...getLeftRails()]) {
        const cards = side.getElementsByClassName('sidebar-card')
        for (let i = 0; i < cards.length; i++) out.push(cards[i])
      }
      return out
    }
    function restoreNode(el, home, cls) {
      if (!el) return
      el.classList.remove(cls)
      if (!home?.parent?.isConnected) { el.remove(); return }
      if (home.next?.parentNode === home.parent) home.parent.insertBefore(el, home.next)
      else home.parent.append(el)
    }
    function asidePersistentCardKind(card) {
      if (!(card instanceof Element)) return ''
      if (card.classList.contains('sidebar-promotions-card')) return 'promotions'
      return card.classList.contains('daily-hot-topics-card') ? 'daily-hot-topics' : ''
    }
    function ensureAsidePersistentCard(card) {
      const kind = asidePersistentCardKind(card)
      if (!kind) return null
      const existing = asidePersistentCards.get(kind)
      if (existing?.node?.isConnected) {
        if (kind !== 'promotions' || existing.node.dataset.sidebarPromotionsReady === '1' || card.dataset.sidebarPromotionsReady !== '1') return existing
        existing.node.remove()
      }
      const record = { node: card, originalParent: card.parentNode, originalNext: card.nextSibling }
      asidePersistentCards.set(kind, record)
      return record
    }
    function restoreAsidePersistentCards() {
      for (const [kind, record] of [...asidePersistentCards]) {
        const node = record?.node
        if (!(node instanceof Element)) { asidePersistentCards.delete(kind); continue }
        const parent = record.originalParent?.isConnected ? record.originalParent : getSidebars().find((side) => side.isConnected)
        if (!(parent instanceof Element)) continue
        parent.insertBefore(node, record.originalNext?.parentNode === parent ? record.originalNext : null)
        node.classList.remove('lsb-shell-aside-card')
        asidePersistentCards.delete(kind)
      }
    }
    function pickAsideCards() {
      const seen = new Set()
      const asideEl = document.getElementById('lsb-shell-aside')
      const all = [
        ...[...asidePersistentCards.values()].map((r) => r.node).filter((n) => n?.isConnected),
        ...(asideEl ? [...asideEl.getElementsByClassName('sidebar-card')] : []),
        ...nativeCards(),
      ]
      const uniq = all.filter((el) => !el.hasAttribute('data-lsb-aside-keep') && !seen.has(el) && (seen.add(el), true))
      const onUser = getPage()?.type === 'user'
      const promotions = uniq.filter((c) => c.classList.contains('sidebar-promotions-card'))
      const labelCache = new Map()
      const labelOf = (c) => {
        let v = labelCache.get(c)
        if (v === undefined) { v = cardLabel(c); labelCache.set(c, v) }
        return v
      }
      return [
        onUser ? uniq.find((c) => c.classList.contains('user-card') && !c.classList.contains('lsb-shell-user-card') && !isSelfUserCard(c)) : null,
        onUser ? uniq.find((c) => c.classList.contains('bio-card')) : null,
        promotions.find((c) => c.dataset.sidebarPromotionsReady === '1') || promotions[0],
        uniq.find((c) => c.classList.contains('forum-enhancements-left-announcements') || labelOf(c).startsWith('站务公告')),
        uniq.find((c) => c.classList.contains('daily_star_card')),
        uniq.find((c) => labelOf(c).startsWith('快捷功能')),
        uniq.find((c) => c.classList.contains('daily-hot-topics-card')),
        uniq.find((c) => c.classList.contains('stats-card')),
        uniq.find((c) => c.classList.contains('node-updates-card')),
        uniq.find((c) => c.classList.contains('online-users-card')),
      ].filter(Boolean)
    }
    function injectKeptCard(host, html, slot, before) {
      if (!html || host.querySelector(`[data-lsb-aside-keep="${slot}"]`)) return
      const box = document.createElement('div')
      box.innerHTML = html
      const el = box.firstElementChild
      if (!(el instanceof Element)) return
      el.setAttribute('data-lsb-aside-keep', slot)
      el.classList.add('lsb-shell-aside-card')
      if (before instanceof Node && before.parentNode === host) host.insertBefore(el, before)
      else host.append(el)
    }
    function syncAsideKeep(host) {
      const keep = { ...(store.get('asideKeep') || {}) }
      const cards = host.getElementsByClassName('sidebar-card')
      let quick = null, stats = null, online = null, hot = null
      const keepEls = { quick: null, stats: null, online: null }
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i]
        const slot = c.getAttribute('data-lsb-aside-keep')
        if (slot) { if (slot in keepEls && !keepEls[slot]) keepEls[slot] = c; continue }
        const cl = c.classList
        if (!hot && cl.contains('daily-hot-topics-card')) hot = c
        if (!stats && cl.contains('stats-card')) stats = c
        if (!online && cl.contains('online-users-card')) online = c
        if (!quick && cardLabel(c).startsWith('快捷功能')) quick = c
      }
      if (quick) keepEls.quick?.remove()
      else if (!keepEls.quick) injectKeptCard(host, keep.quick, 'quick', hot)
      if (stats) keepEls.stats?.remove()
      else if (!keepEls.stats) injectKeptCard(host, keep.stats, 'stats', hot?.nextSibling)
      if (online) keepEls.online?.remove()
      else if (!keepEls.online) injectKeptCard(host, keep.online, 'online', null)
      let changed = false
      const update = (key, html) => { if (keep[key] !== html) { keep[key] = html; changed = true } }
      if (quick) {
        if (quick.getElementsByClassName('dark-mode-control').length || quick.querySelector('[data-themes-mode-toggle]')) {
          const node = quick.cloneNode(true)
          node.querySelectorAll('[data-themes-mode-toggle], .dark-mode-control').forEach((n) => n.remove())
          update('quick', node.outerHTML)
        } else {
          update('quick', quick.outerHTML)
        }
      }
      if (stats) update('stats', stats.outerHTML)
      if (online) update('online', online.outerHTML)
      if (changed) store.set('asideKeep', keep)
    }
    function adoptAsideCards(host, { skipOnlineDots = false } = {}) {
      if (!(host instanceof Element)) return
      for (const card of pickAsideCards()) {
        const kind = asidePersistentCardKind(card)
        if (kind) {
          const record = ensureAsidePersistentCard(card)
          if (record?.node !== card) { card.remove(); continue }
          if (host.contains(card)) continue
        } else if (host.contains(card) || card.classList.contains('lsb-shell-user-card')) continue
        else asideHomes.set(card, { parent: card.parentNode, next: card.nextSibling })
        card.classList.add('lsb-shell-aside-card')
        host.append(card)
      }
      for (const [kind, record] of asidePersistentCards) {
        for (const card of nativeCards()) if (card !== record.node && asidePersistentCardKind(card) === kind) card.remove()
      }
      syncAsideKeep(host)
      if (!skipOnlineDots) syncOnlineDots()
    }
    function stopOnlineWatch() {
      onlineObs?.disconnect()
      onlineObs = null
      observedSidebars = []
    }
    function watchOnlineCard() {
      if (!isEnabled()) { stopOnlineWatch(); return }
      const sides = getSidebars().filter((side) => side.isConnected)
      if (onlineObs && sides.length === observedSidebars.length && sides.every((side, i) => side === observedSidebars[i])) return
      stopOnlineWatch()
      if (!sides.length) return
      onlineObs = new window.MutationObserver((records) => {
        if (!records.some((r) => [...r.addedNodes].some((n) => n instanceof Element && (n.matches('.sidebar-card') || n.querySelector('.sidebar-card'))))) return
        const host = document.querySelector('#lsb-shell-aside [data-lsb-shell-site]')
        if (host && isEnabled()) adoptAsideCards(host)
      })
      observedSidebars = sides
      for (const side of sides) onlineObs.observe(side, { childList: true, subtree: true })
    }
    return {
      adopt: adoptAsideCards,
      restore: () => { stopOnlineWatch(); for (const [card, home] of asideHomes) restoreNode(card, home, 'lsb-shell-aside-card'); asideHomes.clear() },
      restorePersistent: restoreAsidePersistentCards,
      hasReadyPromotion: () => {
        const node = asidePersistentCards.get('promotions')?.node
        return node?.isConnected === true && node.dataset.sidebarPromotionsReady === '1'
      },
      pruneDetached: () => {
        for (const [card, home] of [...asideHomes]) {
          if (home?.parent?.isConnected) continue
          restoreNode(card, home, 'lsb-shell-aside-card')
          asideHomes.delete(card)
        }
      },
      watch: watchOnlineCard,
      stop: stopOnlineWatch,
    }
  }
  /** Owns legacy sidebar tabs, selection preference and view lifecycles. */
  function createSkinAsideViewsController({ window, document, store, getContext, getViews, isEnabled, onSelect }) {
    const { Element } = document.defaultView
    const asideViews = new Map()
    const ASIDE_ACTIVE_KEY = 'aside-active'
    const storedAsideId = store.get(ASIDE_ACTIVE_KEY, 'site')
    let asidePreferredId = storedAsideId === 'site' || /^[a-z][a-z0-9-]{0,63}$/.test(String(storedAsideId || '')) ? String(storedAsideId || 'site') : 'site'
    let asideActiveId = 'site'
    let asideResizeBound = false
    function asideSetActive(id, aside = document.getElementById('lsb-shell-aside'), persist = false) {
      if (!(aside instanceof Element)) return 'site'
      const registered = getViews(getContext()).find((view) => view.id === id)
      const exists = id === 'site' || asideViews.has(id) || !!registered
      asideActiveId = exists ? id : 'site'
      if (persist && exists) {
        asidePreferredId = asideActiveId
        try { store.set(ASIDE_ACTIVE_KEY, asidePreferredId) } catch { /* ignore */ }
      }
      const tabsHost = aside.firstElementChild?.id === 'lsb-shell-aside-tabs' ? aside.firstElementChild : aside.querySelector('#lsb-shell-aside-tabs')
      const panesHost = tabsHost?.nextElementSibling?.classList?.contains('lsb-shell-aside-panes') ? tabsHost.nextElementSibling : aside.querySelector('.lsb-shell-aside-panes')
      if (tabsHost) {
        for (let tab = tabsHost.firstElementChild; tab; tab = tab.nextElementSibling) {
          const tabId = tab.getAttribute('data-lsb-shell-aside-tab')
          if (tabId === null) continue
          const active = tabId === asideActiveId
          const selected = active ? 'true' : 'false'
          if (tab.getAttribute('aria-selected') !== selected) tab.setAttribute('aria-selected', selected)
          if (tab.tabIndex !== (active ? 0 : -1)) tab.tabIndex = active ? 0 : -1
        }
      }
      if (panesHost) {
        for (let pane = panesHost.firstElementChild; pane; pane = pane.nextElementSibling) {
          const paneId = pane.getAttribute('data-lsb-shell-aside-pane')
          if (paneId === null) continue
          const hidden = paneId !== asideActiveId
          if (pane.hidden !== hidden) pane.hidden = hidden
        }
      }
      onSelect(asideActiveId, asideViews.get(asideActiveId)?.view || (registered?.id === asideActiveId ? registered : undefined))
      return asideActiveId
    }
    function removeAsideView(id) {
      const rec = asideViews.get(id)
      if (!rec) return
      try { rec.dispose?.() } catch (e) { console.error('[LSB skin] 右栏视图清理失败', id, e) }
      rec.tab?.remove(); rec.pane?.remove()
      asideViews.delete(id)
      if (asideActiveId === id) asideActiveId = 'site'
    }
    function syncAsideViews(el = document.getElementById('lsb-shell')) {
      const aside = document.getElementById('lsb-shell-aside') || el?.querySelector?.('#lsb-shell-aside')
      if (!(aside instanceof Element)) return
      const tabs = aside.firstElementChild?.id === 'lsb-shell-aside-tabs' ? aside.firstElementChild : aside.querySelector('#lsb-shell-aside-tabs')
      const panes = tabs?.nextElementSibling?.classList?.contains('lsb-shell-aside-panes') ? tabs.nextElementSibling : aside.querySelector('.lsb-shell-aside-panes')
      const site = panes?.firstElementChild?.getAttribute?.('data-lsb-shell-aside-pane') === 'site' ? panes.firstElementChild : panes?.querySelector('[data-lsb-shell-aside-pane="site"]')
      if (!(tabs instanceof Element) || !(panes instanceof Element) || !(site instanceof Element)) return
      const context = getContext(), wide = context.wide, visible = wide ? getViews(context) : []
      const next = new Map(visible.map((v) => [v.id, v]))
      for (const id of [...asideViews.keys()]) if (!next.get(id) || asideViews.get(id).view !== next.get(id)) removeAsideView(id)
      let siteTab = tabs.firstElementChild?.getAttribute?.('data-lsb-shell-aside-tab') === 'site' ? tabs.firstElementChild : tabs.querySelector('[data-lsb-shell-aside-tab="site"]')
      if (!siteTab) {
        siteTab = document.createElement('button')
        siteTab.type = 'button'; siteTab.setAttribute('role', 'tab'); siteTab.setAttribute('data-lsb-shell-aside-tab', 'site'); siteTab.textContent = '站点'
        siteTab.addEventListener('click', () => asideSetActive('site', aside, true))
        tabs.append(siteTab)
      }
      const orderedTabs = [siteTab], orderedPanes = [site]
      for (const view of visible) {
        let rec = asideViews.get(view.id)
        if (!rec) {
          const tab = document.createElement('button')
          tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.setAttribute('data-lsb-shell-aside-tab', view.id); tab.textContent = view.label
          tab.addEventListener('click', () => asideSetActive(view.id, aside, true))
          const pane = document.createElement('section')
          pane.setAttribute('role', 'tabpanel'); pane.setAttribute('data-lsb-shell-aside-pane', view.id); pane.setAttribute('aria-label', view.label); pane.tabIndex = 0
          panes.append(pane)
          let dispose = null
          if (view.windowId && view.windowId !== 'site') {
            pane.textContent = `${view.label}已在独立窗口打开`
            pane.setAttribute('data-lsb-shell-window-proxy', view.windowId)
          } else {
            try { dispose = view.render(pane, context) }
            catch (e) { pane.textContent = 'AI 视图加载失败'; console.error('[LSB skin] 右栏视图渲染失败', view.id, e) }
          }
          rec = { view, tab, pane, dispose: typeof dispose === 'function' ? dispose : null }
          asideViews.set(view.id, rec)
        }
        orderedTabs.push(rec.tab); orderedPanes.push(rec.pane)
      }
      for (const [container, nodes] of [[tabs, orderedTabs], [panes, orderedPanes]]) {
        let cursor = container.firstChild
        for (const node of nodes) { if (node !== cursor) container.insertBefore(node, cursor); cursor = node.nextSibling }
      }
      const hidden = !wide || visible.length === 0
      if (tabs.hidden !== hidden) tabs.hidden = hidden
      asideSetActive(wide ? asidePreferredId : 'site', aside)
    }
    const onAsideResize = () => { if (isEnabled()) syncAsideViews() }
    return {
      setActive: asideSetActive, sync: syncAsideViews,
      destroy: () => { for (const id of [...asideViews.keys()]) removeAsideView(id); asideActiveId = 'site' },
      bindResize: () => { if (!asideResizeBound) { asideResizeBound = true; window.addEventListener('resize', onAsideResize) } },
      unbindResize: () => { if (asideResizeBound) { window.removeEventListener('resize', onAsideResize); asideResizeBound = false } },
      get activeId() { return asideActiveId }, get preferredId() { return asidePreferredId },
    }
  }
  /** Owns skin configuration and persisted canvas preferences; no DOM or resources. */
  function createSkinConfigController({ getConfig, saveConfig, store, getLocation, getViewport, stateApi, sanitizeTokenValue, isHttpsUrl }) {
    const { CANVAS_STATE_KEY, CANVAS_STATE_VERSION, CANVAS_WIDTH_CLASSES, CANVAS_DEFAULT_APPEARANCE, defaultCanvasState, migrateLegacySkinState, canvasMerge, canvasCopy, mergeCanvasState, siteKeyFromLocation, widthClass } = stateApi
    const CLEAR_BG = { backgroundVideoUrl: '', backgroundVideoLocalKey: '', backgroundImageUrl: '', backgroundImageLocalKey: '' }
    const CLEAR_COLORS = { textColor: '', panelColor: '', accentColor: '' }
    const PRESETS = {
      'native-site': { opacity: 1, blur: 0, background: 'static', ...CLEAR_BG, fontFamily: '', fontUrl: '', fontLocalKey: '', fontSize: 14, ...CLEAR_COLORS, radius: 16, motion: 'auto', transparency: 'reduced' },
      'balanced-glass': { opacity: .72, blur: 18, background: 'static', ...CLEAR_BG, ...CLEAR_COLORS, motion: 'auto', transparency: 'auto' },
      'immersive-video': { opacity: .56, blur: 22, background: 'video', ...CLEAR_BG, ...CLEAR_COLORS, motion: 'auto', transparency: 'auto' },
      'static-readable': { opacity: .94, blur: 0, background: 'static', ...CLEAR_BG, ...CLEAR_COLORS, motion: 'reduced', transparency: 'reduced' },
    }
    const BOUNDS = { opacity: [.35, 1], blur: [0, 32], fontSize: [12, 32], radius: [8, 32] }
    let cfg = getConfig()
    const effectiveUiMode = () => (cfg?.uiMode === 'ios27' ? 'ios27' : 'legacy')
    try {
      if (store.get('topicSpaNewWorldDefaultMigrationV1') !== true) {
        saveConfig({ topicSpa: true })
        cfg = { ...cfg, topicSpa: true }
        store.set('topicSpaNewWorldDefaultMigrationV1', true)
      }
    } catch { /* keep resolved config */ }
    let canvasState = null
    let canvasEffective = null
    let canvasSiteKey = siteKeyFromLocation(getLocation())
    let canvasWidthClass = widthClass(getViewport().width)
    const saveCanvasState = () => { if (canvasState) try { store.set(CANVAS_STATE_KEY, canvasCopy(canvasState)) } catch { /* non-fatal */ } }
    const syncEffective = () => { canvasEffective = mergeCanvasState(canvasState, canvasState.sites?.[canvasSiteKey] || {}) }
    function readCanvasState() {
      let stored = null
      try { stored = store.get(CANVAS_STATE_KEY, null) } catch { stored = null }
      if (!stored || typeof stored !== 'object' || Number(stored.version) !== CANVAS_STATE_VERSION) {
        canvasState = migrateLegacySkinState(cfg)
        saveCanvasState()
      } else {
        canvasState = canvasMerge(defaultCanvasState(), stored)
        canvasState.version = CANVAS_STATE_VERSION
        canvasState.sites = stored.sites && typeof stored.sites === 'object' ? canvasCopy(stored.sites) : {}
      }
      canvasSiteKey = siteKeyFromLocation(getLocation())
      canvasWidthClass = widthClass(getViewport().width)
      syncEffective()
      return canvasEffective
    }
    function refreshContext() {
      canvasSiteKey = siteKeyFromLocation(getLocation())
      canvasWidthClass = widthClass(getViewport().width)
      if (canvasState) syncEffective()
    }
    function patchSiteAppearance(appearancePatch, defer = false) {
      canvasState.sites[canvasSiteKey] = canvasMerge(canvasState.sites[canvasSiteKey] || {}, { appearance: appearancePatch })
      syncEffective()
      if (!defer) saveCanvasState()
      return true
    }
    function deleteSiteKey(field) {
      const site = canvasState.sites?.[canvasSiteKey]
      if (site?.[field]) { const next = { ...site }; delete next[field]; canvasState.sites[canvasSiteKey] = next }
    }
    function tokenValues() {
      const a = canvasEffective?.appearance || {}
      return {
        baseFontSize: a.fontSize ?? cfg.baseFontSize, fontFamily: a.fontFamily || cfg.fontFamily,
        textColor: a.textColor, panelColor: a.panelColor, accentColor: a.accentColor,
        glassOpacity: a.opacity ?? (cfg.glass ? (cfg.glassOpacity ?? 0.72) : 0.72),
        glassBlur: a.blur ?? (cfg.glass ? (cfg.glassBlur ?? 18) : 18), density: cfg.density,
      }
    }
    function canvasSetAppearance(name, value, options = {}) {
      const key = String(name || '')
      if (!CANVAS_DEFAULT_APPEARANCE.hasOwnProperty(key) || !canvasState) return false
      let next = value
      if (BOUNDS[key]) {
        const n = Number(value)
        if (!Number.isFinite(n)) return false
        next = Math.min(BOUNDS[key][1], Math.max(BOUNDS[key][0], n))
      } else if (['textColor', 'panelColor', 'accentColor'].includes(key)) {
        const text = String(value || '').trim()
        if (text && !sanitizeTokenValue(key, text)) return false
        next = text
      } else if (key === 'fontFamily') {
        if (value && !sanitizeTokenValue('fontFamily', value)) return false
        next = value ? String(value) : ''
      } else if (['backgroundVideoUrl', 'backgroundImageUrl', 'fontUrl'].includes(key)) {
        if (value && !isHttpsUrl(value)) return false
        next = String(value || '').trim()
      }
      const patch = { [key]: next }
      if (key === 'backgroundVideoUrl') Object.assign(patch, next ? { background: 'video', backgroundImageUrl: '', backgroundImageLocalKey: '' } : { background: 'static' })
      if (key === 'backgroundImageUrl') Object.assign(patch, next ? { background: 'image', backgroundVideoUrl: '', backgroundVideoLocalKey: '' } : { background: 'static' })
      return patchSiteAppearance(patch, options.defer)
    }
    function canvasSetBackgroundMode(mode) {
      if (!canvasState) return false
      const nextMode = ['image', 'video'].includes(String(mode)) ? String(mode) : 'static'
      return patchSiteAppearance({
        background: nextMode,
        ...(nextMode !== 'image' ? { backgroundImageUrl: '', backgroundImageLocalKey: '' } : {}),
        ...(nextMode !== 'video' ? { backgroundVideoUrl: '', backgroundVideoLocalKey: '' } : {}),
      })
    }
    function canvasChoosePreset(preset) {
      if (!canvasState || !PRESETS[preset]) return false
      deleteSiteKey('appearance')
      canvasState.global = canvasMerge(canvasState.global, { preset, appearance: PRESETS[preset] })
      syncEffective(); saveCanvasState()
      return true
    }
    function canvasResetAppearance() {
      if (!canvasState) return false
      deleteSiteKey('appearance')
      canvasState.global = canvasMerge(canvasState.global, { preset: 'balanced-glass', appearance: canvasCopy(CANVAS_DEFAULT_APPEARANCE) })
      syncEffective(); saveCanvasState()
      return true
    }
    function canvasResetLayout() {
      if (!canvasState) return false
      deleteSiteKey('layout')
      syncEffective(); saveCanvasState()
      return true
    }
    function canvasPersistSurfaceRect(id, rect) {
      if (!canvasState || !canvasSiteKey || !CANVAS_WIDTH_CLASSES.includes(canvasWidthClass)) return false
      const site = canvasState.sites[canvasSiteKey] || {}
      const layout = site.layout && typeof site.layout === 'object' ? site.layout : {}
      const bucket = layout[canvasWidthClass] && typeof layout[canvasWidthClass] === 'object' ? layout[canvasWidthClass] : {}
      canvasState.sites[canvasSiteKey] = canvasMerge(site, { layout: { [canvasWidthClass]: { ...bucket, [id]: canvasCopy(rect) } } })
      syncEffective(); saveCanvasState()
      return true
    }
    function setMediaKey(kind, key) {
      if (!canvasState) return false
      const field = kind === 'video' ? 'backgroundVideoLocalKey' : kind === 'image' ? 'backgroundImageLocalKey' : 'fontLocalKey'
      return patchSiteAppearance({
        [field]: key,
        ...(kind === 'video' ? { background: 'video', backgroundVideoUrl: '', backgroundImageUrl: '', backgroundImageLocalKey: '' } : {}),
        ...(kind === 'image' ? { background: 'image', backgroundImageUrl: '', backgroundVideoUrl: '', backgroundVideoLocalKey: '' } : {}),
      })
    }
    function saveLegacyMedia(kind, key) {
      const configKey = kind === 'video' ? 'backgroundVideoLocalKey' : kind === 'image' ? 'backgroundImageLocalKey' : 'fontLocalKey'
      saveConfig({
        [configKey]: key,
        ...(kind === 'video' ? { backgroundVideoEnabled: true, backgroundVideoUrl: '', backgroundImageUrl: '', backgroundImageLocalKey: '' } : {}),
        ...(kind === 'image' ? { backgroundVideoEnabled: false, backgroundVideoUrl: '', backgroundVideoLocalKey: '' } : {}),
      })
      return (cfg = getConfig())
    }
    return {
      reload: () => (cfg = getConfig()), read: readCanvasState, save: saveCanvasState, refreshContext, effectiveUiMode, tokenValues,
      setAppearance: canvasSetAppearance, setBackgroundMode: canvasSetBackgroundMode, setMediaKey,
      choosePreset: canvasChoosePreset, resetAppearance: canvasResetAppearance,
      resetLayout: canvasResetLayout, persistSurfaceRect: canvasPersistSurfaceRect, saveLegacyMedia,
      get config() { return cfg }, get state() { return canvasState }, get effective() { return canvasEffective },
      get siteKey() { return canvasSiteKey }, get widthClass() { return canvasWidthClass },
    }
  }
  // Validates and commits SPA documents; event and request ownership stays with the caller.
  function createSkinSpaDocumentController({ window, document, getConfig, findRouteOutlet, nativeLeftRails, lifecycle, applyHistory }) {
    const { canvasStopSidebarWatch, canvasRestoreSiteSidebar, canvasRestoreProfile, restoreDetachedNativeSidebars, canvasStagePersistentSiteCardOrigins, canvasRebindPersistentSiteCardOrigins, markNative, syncOnlineBoot } = lifecycle
    let contentEnterAlternate = false
    let freshOnlineRoster = false
    const nativeControls = [
      '.user-follow-action-marker', '.user-block-action-marker', '.user-privacy-item input[type="checkbox"]',
      '[data-resource-vote-recent]', '.red-packet-compose', '.red-packet-topup-form',
      '[data-jubaopen-publish-url]', '[data-jubaopen-reply]',
      '[data-node-icon-editor]', '[data-node-composer-root]',
      '[data-topic-management-locked]', '[data-topic-management-closed]',
      '[data-topic-management][data-topic-locked="1"]', '[data-topic-management][data-topic-closed="1"]',
      '[data-human-verification-unavailable]', '[data-human-verification][data-human-refresh-failed]',
    ].join(', ')
    const HEAD_FIELDS = [
      ['link[rel="canonical"]', 'href', 'canonical'],
      ['meta[name="description"]', 'content', 'description'],
      ['meta[property="og:title"]', 'content', 'ogTitle'],
    ]
    const SPA_STATIC_PATHS = new Set(['/', '/index.php', '/topic_featured', '/hot_discussions', '/resource_vote_ranking', '/unread_topic_notice_footprint', '/topic_collections', '/topic_essence_review_list'])
    function requiresNativeLifecycle(root) {
      if (root?.matches?.(nativeControls) || root?.querySelector?.(nativeControls)) return true
      const verification = root?.matches?.('[data-human-verification]') || root?.querySelector?.('[data-human-verification]')
      return !!verification && !['ready', 'append', 'reset', 'register'].every((name) => typeof window.bbsHumanVerification?.[name] === 'function')
    }
    function socialListUrl(urlLike) {
      try {
        const url = new window.URL(urlLike, window.location.href)
        return ['/', '/index.php'].includes(url.pathname) && url.searchParams.get('sort') === 'following'
          && ['following', 'followers'].includes(url.searchParams.get('follow_view'))
      } catch { return false }
    }
    function canCommit(root, options = {}) {
      if (lifecycle.nativeListOwned?.() || requiresNativeLifecycle(document) || requiresNativeLifecycle(root)
        || socialListUrl(window.location.href) || socialListUrl(options.target?.href || options.target || window.location.href)) return false
      if (lifecycle.preparePersistentSiteCards?.() === true) return true
      const promotion = '.sidebar-promotions-card'
      return !root?.querySelector(`${promotion} [data-sidebar-promotions-ad-link], ${promotion}[data-sidebar-promotions-board], [data-lsb-canvas-site-origin="promotions"]`)
        && !document.querySelector(`${promotion} [data-sidebar-promotions-ad-link], ${promotion}[data-sidebar-promotions-board]`)
    }
    const containsTopicPostContent = (root) => {
      if (!root) return false
      const cl = root.classList
      if (cl && ((root.tagName === 'UL' && cl.contains('topic-post-list')) || (root.tagName === 'LI' && cl.contains('post-entry')))) return true
      if (typeof root.getElementsByClassName === 'function') {
        const posts = root.getElementsByClassName('post-entry')
        for (let i = 0; i < posts.length; i++) if (posts[i].tagName === 'LI') return true
        const lists = root.getElementsByClassName('topic-post-list')
        for (let i = 0; i < lists.length; i++) if (lists[i].tagName === 'UL') return true
        return false
      }
      return !!root.querySelector?.('ul.topic-post-list, li.post-entry')
    }
    function hideNativeSidebars(root) {
      if (!root?.querySelectorAll) return
      for (const el of root.querySelectorAll('aside.sidebar, [data-slot~="sidebar.stack"]')) {
        if (el.id !== 'mobile-menu-drawer' && !el.classList.contains('mobile-menu-drawer')) el.classList.add('lsb-native-sidebar-hidden')
      }
      for (const el of nativeLeftRails(root)) el.classList.add('lsb-native-left-hidden')
    }
    function topicSpaUrl(urlLike) {
      if (!getConfig().shell || getConfig().topicSpa !== true) return null
      let url
      try { url = new URL(urlLike, window.location.href) } catch { return null }
      if (url.origin !== window.location.origin) return null
      const match = (url.pathname.replace(/\/{2,}/g, '/') || '/').match(/^\/topic\/([1-9]\d*)\/?$/)
      return match && Number.isSafeInteger(Number(match[1])) ? url : null
    }
    function isSpaUrl(urlLike) {
      if (!getConfig().shell || lifecycle.nativeListOwned?.() || requiresNativeLifecycle(document)
        || socialListUrl(window.location.href) || socialListUrl(urlLike)) return false
      let url
      try { url = new URL(urlLike, window.location.href) } catch { return false }
      if (url.origin !== window.location.origin) return false
      const path = url.pathname.replace(/\/{2,}/g, '/') || '/'
      const cleanPath = path.length > 1 ? path.replace(/\/+$/, '') : path
      if (topicSpaUrl(url.href)) return true
      if (/^\/topic(?:\/|$)/.test(path) || /^\/topic_collection\/\d+\/?$/.test(path)) return false
      const node = path.match(/^\/node\/([1-9]\d*)\/?$/)
      if (node) return Number.isSafeInteger(Number(node[1]))
      return SPA_STATIC_PATHS.has(cleanPath) || /^\/(?:nodes\/?$|forum\/\d+|category\/\d+)/.test(path)
    }
    function viewCacheKey(href) {
      const u = new URL(href, window.location.href)
      let path = u.pathname.replace(/\/{2,}/g, '/') || '/'
      return (path === '/index.php' ? '/' : path) + u.search
    }
    const snapshotOutletAttrs = (el) => el instanceof window.Element ? [...el.attributes].map((a) => [a.name, a.value]) : []
    function routeHeadSnapshot(source = document) {
      const read = (sel, attr) => source.querySelector(sel)?.getAttribute(attr) ?? null
      return {
        title: source.title || '',
        canonical: read('link[rel="canonical"]', 'href'),
        description: read('meta[name="description"]', 'content'),
        ogTitle: read('meta[property="og:title"]', 'content'),
      }
    }
    function applyRouteHeadSnapshot(snapshot) {
      if (!snapshot) return
      document.title = String(snapshot.title || '')
      for (const [sel, attr, key] of HEAD_FIELDS) {
        const node = document.querySelector(sel)
        if (!node) continue
        const value = snapshot[key]
        if (value == null) node.removeAttribute(attr)
        else node.setAttribute(attr, String(value))
      }
    }
    function markRouteContentEnter(outlet) {
      if (!outlet) return
      contentEnterAlternate = !contentEnterAlternate
      outlet.setAttribute('data-lsb-route-content-enter', contentEnterAlternate ? 'a' : 'b')
    }
    function applyView(entry, outlet) {
      if (!outlet || !entry?.frag) return
      freshOnlineRoster = false
      canvasRestoreSiteSidebar(); canvasRestoreProfile(); restoreDetachedNativeSidebars()
      if (entry.attrs) {
        const attrs = new Map(entry.attrs.filter(([name]) => !name.startsWith('data-lsb-')))
        for (const name of outlet.getAttributeNames()) if (!attrs.has(name)) outlet.removeAttribute(name)
        for (const [name, value] of attrs) if (outlet.getAttribute(name) !== value) outlet.setAttribute(name, value)
      }
      outlet.replaceChildren(entry.frag)
      canvasRebindPersistentSiteCardOrigins(outlet)
      outlet.setAttribute('tabindex', '-1')
      markRouteContentEnter(outlet)
      if (entry.head) applyRouteHeadSnapshot(entry.head)
      else if (entry.title) document.title = entry.title
      outlet.removeAttribute('aria-busy')
      markNative(true)
    }
    function parseOutletFrag(html) {
      const pageDoc = html instanceof window.Document ? html : new window.DOMParser().parseFromString(html, 'text/html')
      const remote = findRouteOutlet(pageDoc)
      if (!remote) return null
      remote.querySelectorAll('script').forEach((node) => node.remove())
      hideNativeSidebars(remote)
      canvasStagePersistentSiteCardOrigins(remote)
      const frag = document.createDocumentFragment()
      for (const node of [...remote.childNodes]) frag.appendChild(document.importNode(node, true))
      canvasRebindPersistentSiteCardOrigins(frag)
      return { frag, title: pageDoc.title || '', head: routeHeadSnapshot(pageDoc), attrs: snapshotOutletAttrs(remote) }
    }
    function topicResponseMatches(pageDoc, finalUrl) {
      const target = topicSpaUrl(finalUrl)
      if (!target) return true
      const targetId = Number((target.pathname.match(/^\/topic\/(\d+)/) || [])[1])
      if (!Number.isSafeInteger(targetId) || targetId <= 0) return false
      const canonical = pageDoc.querySelector('link[rel="canonical"]')?.getAttribute('href') || ''
      if (!canonical) return false
      let canonicalUrl
      try { canonicalUrl = new URL(canonical, finalUrl) } catch { return false }
      const canonicalTopic = topicSpaUrl(canonicalUrl.href)
      if (!canonicalTopic || Number((canonicalTopic.pathname.match(/^\/topic\/(\d+)/) || [])[1]) !== targetId) return false
      const remote = findRouteOutlet(pageDoc)
      const list = remote?.querySelector('ul.topic-post-list')
      return !!remote && !!list && !!list.querySelectorAll('li.post-entry:not(.reply-pin-duplicate)')?.length
    }
    function commitRoute(pageDoc, remoteOutlet, targetUrl, historyMode) {
      const outlet = findRouteOutlet()
      if (!outlet || !remoteOutlet) throw new Error('no outlet')
      markNative(true)
      canvasStopSidebarWatch(); canvasRestoreSiteSidebar(); canvasRestoreProfile(); restoreDetachedNativeSidebars()
      remoteOutlet.querySelectorAll('script').forEach((node) => node.remove())
      hideNativeSidebars(remoteOutlet)
      canvasStagePersistentSiteCardOrigins(remoteOutlet)
      const kids = [...remoteOutlet.childNodes].map((node) => document.importNode(node, true))
      applyHistory(targetUrl, historyMode)
      applyRouteHeadSnapshot(routeHeadSnapshot(pageDoc))
      for (const attr of [...outlet.attributes]) {
        if (!attr.name.startsWith('data-lsb-') && attr.name !== 'aria-busy') outlet.removeAttribute(attr.name)
      }
      for (const attr of [...remoteOutlet.attributes]) { if (!attr.name.startsWith('data-lsb-')) outlet.setAttribute(attr.name, attr.value) }
      outlet.replaceChildren(...kids)
      freshOnlineRoster = syncOnlineBoot(pageDoc) === true
      canvasRebindPersistentSiteCardOrigins(outlet)
      outlet.setAttribute('tabindex', '-1')
      markRouteContentEnter(outlet)
      outlet.removeAttribute('aria-busy')
      markNative(true)
    }
    return {
      topicUrl: topicSpaUrl, accepts: isSpaUrl, cacheKey: viewCacheKey,
      containsTopicPostContent, snapshotOutletAttrs, captureHead: () => routeHeadSnapshot(document),
      parse: parseOutletFrag, matchesTopic: topicResponseMatches, canCommit, commit: commitRoute, applyView,
      get freshOnlineRoster() { return freshOnlineRoster },
    }
  }
  // Owns bounded live view fragments and background homepage refreshes.
  function createSkinViewCache({ window, document, request, online, getContext, parse, isTopic, cacheKey }) {
    const VIEW_CACHE_MAX = 5, HOME_STASH_REFRESH_MS = 30000
    const viewCache = new Map()
    let homeStashTimer = 0, homeStashInflight = null, homeSeedInflight = null, homeStashGen = 0, homeStashPending = false
    const requestHome = (signal) => {
      const opts = { queue: false, timeout: 15000, retry: 0, signal }
      return online ? online.requestHome(opts) : request('/', opts)
    }
    function rememberView(key, entry) {
      viewCache.delete(key)
      viewCache.set(key, entry)
      while (viewCache.size > VIEW_CACHE_MAX) viewCache.delete(viewCache.keys().next().value)
    }
    const rememberHome = (parsed) => rememberView('/', {
      frag: parsed.frag, title: parsed.title, head: parsed.head, scrollX: 0, scrollY: 0, live: false, attrs: parsed.attrs,
    })
    function takeView(key) {
      if (isTopic(key)) return null
      const entry = viewCache.get(key)
      if (!entry) return null
      viewCache.delete(key)
      return entry
    }
    const wantsHomeStashRefresh = () => getContext().enabled && getContext().viewKey !== '/' && viewCache.has('/')
    function stopHomeStashRefresh() {
      if (homeStashTimer) { window.clearTimeout(homeStashTimer); homeStashTimer = 0 }
      homeStashPending = false
      homeStashGen += 1
      const op = homeStashInflight
      homeStashInflight = null
      op?.controller.abort()
    }
    function scheduleHomeStashRefresh() {
      if (!wantsHomeStashRefresh()) { stopHomeStashRefresh(); return }
      if (homeStashTimer || homeStashInflight) return
      homeStashTimer = window.setTimeout(() => { homeStashTimer = 0; void refreshStashedHome() }, HOME_STASH_REFRESH_MS)
    }
    async function refreshStashedHome() {
      if (!wantsHomeStashRefresh()) return
      if (document.visibilityState === 'hidden') { homeStashPending = true; return }
      homeStashPending = false
      if (homeStashInflight) return homeStashInflight.promise
      const gen = homeStashGen
      const op = { controller: new window.AbortController(), promise: null }
      homeStashInflight = op
      op.promise = (async () => {
        try {
          const res = await requestHome(op.controller.signal)
          if (gen !== homeStashGen || homeStashInflight !== op || !res.ok || !wantsHomeStashRefresh()) return
          const parsed = parse(res.pageDoc || res.text)
          if (parsed && gen === homeStashGen && wantsHomeStashRefresh()) rememberHome(parsed)
        } catch { /* fallback to existing cache */ } finally {
          if (homeStashInflight === op) {
            homeStashInflight = null
            if (gen === homeStashGen) scheduleHomeStashRefresh()
          }
        }
      })()
      return op.promise
    }
    function seedHomeView() {
      if (!getContext().enabled || cacheKey(getContext().href) === '/' || viewCache.has('/')) return
      if (homeSeedInflight) return homeSeedInflight.promise
      const op = { controller: new window.AbortController(), promise: null }
      homeSeedInflight = op
      const current = () => homeSeedInflight === op && getContext().enabled && !viewCache.has('/') && getContext().viewKey !== '/'
      op.promise = (async () => {
        try {
          const res = await requestHome(op.controller.signal)
          if (!res.ok || !current()) return
          const parsed = parse(res.pageDoc || res.text)
          if (!parsed || !current()) return
          rememberHome(parsed)
          scheduleHomeStashRefresh()
        } catch { /* fallback to GET */ } finally { if (homeSeedInflight === op) homeSeedInflight = null }
      })()
      return op.promise
    }
    return {
      remember: rememberView, take: takeView, seed: seedHomeView, schedule: scheduleHomeStashRefresh,
      onVisible: () => { if (document.visibilityState === 'visible' && homeStashPending) { homeStashPending = false; void refreshStashedHome() } },
      stop: () => { stopHomeStashRefresh(); const op = homeSeedInflight; homeSeedInflight = null; op?.controller.abort() },
      clear: () => viewCache.clear(),
    }
  }
  // Owns SPA requests, browser events, cancellation, progress and route settlement.
  function createSkinSpaController({ window, document, getConfig, request, routeDocument, viewCacheController, historyController, hooks, perf, pendingClass }) {
    const history = window.history
    const { topicUrl: topicSpaUrl, accepts: isSpaUrl, cacheKey: viewCacheKey, matchesTopic: topicResponseMatches, canCommit, commit: commitRoute, applyView } = routeDocument
    const { take: takeView, seed: seedHomeView, schedule: scheduleHomeStashRefresh, onVisible: onHomeStashVisible } = viewCacheController
    const { rememberScroll: rememberHistoryScroll, apply: applyHistory } = historyController
    const h = hooks
    const { span: perfSpan, spanAsync: perfSpanAsync, emit: perfEmit } = perf
    let spaRouteChromeSerial = 0
    let spaSerial = 0
    let spaFilledSerial = 0
    let spaAbortController = null
    let spaPendingNavigation = null
    let spaProgressTimer = 0
    let spaIgnorePop = false
    let spaBound = false
    let spaViewKey = ''
    const clearSpaRouteChromeHold = () => { spaRouteChromeSerial = 0; document.documentElement.classList.remove(pendingClass) }
    const setRoutePhase = (serial, phase) => {
      if (serial !== spaSerial) return
      if (phase) document.documentElement.dataset.lsbRoutePhase = phase
      else delete document.documentElement.dataset.lsbRoutePhase
    }
    const settleSpaRoute = (serial) => {
      if (serial !== spaSerial) return
      delete document.documentElement.dataset.lsbRoutePhase
      if (spaRouteChromeSerial === serial) clearSpaRouteChromeHold()
    }
    const hasUnsavedEditor = () => [...document.querySelectorAll('textarea, [contenteditable="true"]')].some((el) =>
      !el.closest('#lsb-shell, .lsb-panel') && String(('value' in el ? el.value : el.textContent) || '').trim().length > 0)
    function ensureShellChild(id, tag, setup) {
      const shell = document.getElementById('lsb-shell')
      if (!shell) return null
      let el = document.getElementById(id)
      if (el) return el
      el = document.createElement(tag)
      el.id = id
      setup(el)
      shell.append(el)
      return el
    }
    function focusAndAnnounceRoute(source) {
      if (source === 'history') return
      const outlet = h.findRouteOutlet()
      if (!outlet) return
      if (outlet.getAttribute('tabindex') !== '-1') outlet.setAttribute('tabindex', '-1')
      try { outlet.focus({ preventScroll: true }) } catch { outlet.focus?.() }
      const announcer = ensureShellChild('lsb-route-announcer', 'span', (el) => { el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite') })
      if (announcer) announcer.textContent = `已打开：${document.title}`
    }
    function setProgress(phase, val) {
      const el = document.getElementById('lsb-shell-progress')
      if (!el) return
      el.dataset.phase = phase
      el.style.setProperty('--lsb-shell-progress', val)
    }
    function startProgress(serial) {
      const el = ensureShellChild('lsb-shell-progress', 'div', (node) => { node.setAttribute('aria-hidden', 'true'); node.innerHTML = '<span data-lsb-shell-progress-bar></span>' })
      if (!el) return
      setProgress('idle', '.08')
      window.clearTimeout(spaProgressTimer)
      spaProgressTimer = window.setTimeout(() => { if (serial === spaSerial) setProgress('loading', '.72') }, 90)
    }
    function stopProgress(serial, done = false) {
      window.clearTimeout(spaProgressTimer)
      spaProgressTimer = 0
      if (serial !== spaSerial) return
      if (!done) { setProgress('idle', '0'); return }
      setProgress('done', '1')
      spaProgressTimer = window.setTimeout(() => setProgress('idle', '0'), 220)
    }
    function notifyRoute() {
      spaIgnorePop = true
      try {
        const view = document.defaultView
        const Ev = view.PopStateEvent || view.Event
        view.dispatchEvent(new Ev('popstate'))
      } catch {
        try { window.dispatchEvent(new window.Event('popstate')) } catch { /* noop */ }
      } finally { spaIgnorePop = false }
    }
    function fallbackRoute(mode, targetUrl) {
      if (document.documentElement?.classList?.contains('lsb-canvas-mode') && topicSpaUrl(targetUrl)) {
        document.documentElement.classList.add('lsb-canvas-navigating')
        document.documentElement.setAttribute('data-lsb-navigation', 'leaving')
      }
      if (mode === 'none') window.location.reload()
      else if (mode === 'replace') window.location.replace(targetUrl)
      else window.location.assign(targetUrl)
    }
    function afterPaint(fn) {
      const raf = window.requestAnimationFrame
      if (typeof raf !== 'function' || document.visibilityState !== 'visible') { window.queueMicrotask(fn); return }
      raf.call(window, () => raf.call(window, fn))
    }
    function navigateSpa(href, options = {}) {
      const settings = { historyMode: 'push', force: false, source: 'user', ...options }
      let target
      try { target = new URL(href, window.location.href) } catch { return Promise.resolve(false) }
      if (!isSpaUrl(target.href)) return Promise.resolve(false)
      const p = spaPendingNavigation
      if (!settings.force && settings.historyMode !== 'none' && settings.source !== 'history'
        && p && !p.settings.force && p.href === target.href && p.settings.historyMode === settings.historyMode && p.settings.source === settings.source) return p.promise
      if (!settings.force && hasUnsavedEditor() && !window.confirm('当前编辑内容尚未保存，确定离开吗？')) return Promise.resolve(false)
      const op = { href: target.href, settings, promise: null }
      spaPendingNavigation = op
      op.promise = runSpaNavigation(target, settings).finally(() => { if (spaPendingNavigation === op) spaPendingNavigation = null })
      return op.promise
    }
    async function runSpaNavigation(target, settings) {
      historyController.cancelRestore()
      if (target.pathname === window.location.pathname && target.search === window.location.search && !settings.force) {
        if (target.hash) document.getElementById(decodeURIComponent(target.hash.slice(1)))?.scrollIntoView()
        return true
      }
      if (settings.historyMode !== 'none') rememberHistoryScroll()
      const fromKey = spaViewKey
      h.unbindHomeInfiniteScroll()
      const destKey = viewCacheKey(target.href)
      const cached = takeView(destKey)
      const serial = ++spaSerial
      spaAbortController?.abort()
      const requestController = new window.AbortController()
      spaAbortController = requestController
      const tTotal = perf.enabled() ? perf.now() : 0
      const outlet = h.findRouteOutlet()
      spaRouteChromeSerial = serial
      document.documentElement.classList.add(pendingClass)
      h.markNative(true)
      outlet?.setAttribute('aria-busy', 'true')
      setRoutePhase(serial, 'preparing')
      startProgress(serial)
      let committed = false
      const finishCommit = (finalHref, doneProgress, restoredEvent) => {
        scheduleHomeStashRefresh()
        perfSpan('spa.fillShell', () => { h.applyMarkers(); h.fillShell() })
        spaFilledSerial = serial
        h.cancelRefresh()
        stopProgress(serial, doneProgress)
        historyController.restoreScroll(settings.historyMode)
        if (tTotal) perfEmit('spa.total', perf.now() - tTotal)
        afterPaint(() => {
          if (serial !== spaSerial) return
          setRoutePhase(serial, 'settling')
          try {
            perfSpan('spa.notify', () => {
              notifyRoute()
              if (!h.refreshRouteEnhancements(serial)) return
              h.scrollToTopicTarget(finalHref)
              focusAndAnnounceRoute(settings.source)
            })
          } finally { settleSpaRoute(serial) }
          if (restoredEvent) { try { perf.emitGlobal('spa:view-restored', restoredEvent) } catch { /* noop */ } }
        })
        return true
      }
      try {
        if (cached) {
          if (!canCommit(cached.frag, { live: cached.live === true, target })) throw new Error('native document initialization required')
          setRoutePhase(serial, 'committing')
          h.stashView(fromKey)
          perfSpan('spa.commit', () => applyView(cached, h.findRouteOutlet() || outlet))
          committed = true
          applyHistory(target, settings.historyMode)
          spaViewKey = destKey
          return finishCommit(target.href, false, { href: destKey, live: !!cached.live })
        }
        setRoutePhase(serial, 'fetching')
        const res = await perfSpanAsync('spa.fetch', () =>
          request(`${target.pathname}${target.search}`, { queue: false, timeout: 15000, retry: 0, signal: requestController.signal }))
        if (serial !== spaSerial) return false
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const finalUrl = new URL(res.url || target.href, target.href)
        if (!finalUrl.hash && target.hash) finalUrl.hash = target.hash
        if (!isSpaUrl(finalUrl.href)) {
          stopProgress(serial, false); outlet?.removeAttribute('aria-busy'); settleSpaRoute(serial)
          fallbackRoute(settings.historyMode, finalUrl.href)
          return false
        }
        const pageDoc = perfSpan('spa.parse', () => new window.DOMParser().parseFromString(res.text, 'text/html'))
        const remoteOutlet = h.findRouteOutlet(pageDoc)
        if (!remoteOutlet) throw new Error('no remote outlet')
        if (!topicResponseMatches(pageDoc, finalUrl)) throw new Error('invalid topic response')
        if (!canCommit(remoteOutlet, { target: finalUrl })) throw new Error('native document initialization required')
        setRoutePhase(serial, 'committing')
        h.stashView(fromKey)
        perfSpan('spa.commit', () => commitRoute(pageDoc, remoteOutlet, finalUrl, settings.historyMode))
        committed = true
        spaViewKey = viewCacheKey(finalUrl.href)
        return finishCommit(finalUrl.href, true, null)
      } catch (err) {
        if (serial !== spaSerial) return false
        stopProgress(serial, false); settleSpaRoute(serial); outlet?.removeAttribute('aria-busy')
        if (!committed && !(requestController.signal.aborted || err?.name === 'AbortError')) fallbackRoute(settings.historyMode, target.href)
        return false
      } finally { if (spaAbortController === requestController) spaAbortController = null }
    }
    function onSpaClick(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = event.target?.closest?.('a[href]')
      if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')
        || /\bexternal\b/i.test(anchor.rel || '') || anchor.matches('[data-method], [data-confirm], [data-no-spa]')) return
      if (anchor.closest('.pagination-bar, .pagination') && (!topicSpaUrl(window.location.href) || !topicSpaUrl(anchor.href))) return
      if (!isSpaUrl(anchor.href)) return
      if (anchor.href === window.location.href) { if (cancelPendingSpaNavigation()) event.preventDefault(); return }
      event.preventDefault()
      void navigateSpa(anchor.href)
    }
    function onSpaSubmit(event) {
      if (event.defaultPrevented || !getConfig().shell) return
      const form = event.target instanceof window.HTMLFormElement ? event.target : null
      if (!form || String(form.method || 'get').toLowerCase() !== 'get' || (form.target && form.target !== '_self') || form.matches('[data-no-spa], [data-confirm], [data-method]')) return
      let target
      try {
        target = new URL(form.action || window.location.href, window.location.href)
        target.search = new window.URLSearchParams(event.submitter ? new window.FormData(form, event.submitter) : new window.FormData(form)).toString()
      } catch { return }
      if (!isSpaUrl(target.href)) return
      event.preventDefault()
      void navigateSpa(target.href)
    }
    function onSpaPop() {
      if (spaIgnorePop || !getConfig().shell) return
      if (!historyController.acceptPop(() => !hasUnsavedEditor() || window.confirm('当前编辑内容尚未保存，确定离开吗？'))) return
      if (!isSpaUrl(window.location.href)) {
        let paintedSpa = false
        try { paintedSpa = isSpaUrl(new URL(spaViewKey || '/', window.location.origin).href) } catch { /* noop */ }
        if (paintedSpa) window.location.reload()
        return
      }
      let targetHref = window.location.href
      try {
        const recorded = new URL(history.state?.lsbShellSpaUrl || '', window.location.href)
        if (recorded.origin === window.location.origin && recorded.href === window.location.href) targetHref = recorded.href
      } catch { /* noop */ }
      void navigateSpa(targetHref, { historyMode: 'none', force: true, source: 'history' })
    }
    function clearSpaTransaction() {
      spaSerial += 1
      spaPendingNavigation = null
      historyController.cancel()
      const c = spaAbortController
      spaAbortController = null
      c?.abort()
      window.clearTimeout(spaProgressTimer)
      spaProgressTimer = 0
      h.findRouteOutlet()?.removeAttribute('aria-busy')
      clearSpaRouteChromeHold()
      delete document.documentElement.dataset.lsbRoutePhase
      setProgress('idle', '0')
    }
    function cancelPendingSpaNavigation() {
      const root = document.documentElement
      if (!spaAbortController && !root.hasAttribute('data-lsb-route-phase') && !root.classList.contains(pendingClass)) return false
      clearSpaTransaction()
      try { spaViewKey = viewCacheKey(window.location.href) } catch { spaViewKey = '' }
      if (getConfig().shell) {
        h.applyMarkers()
        if (document.getElementById('lsb-shell')) h.fillShell()
        else h.syncHomeInfiniteScroll()
        h.refreshNativeRouteEnhancements()
      }
      return true
    }
    const onSpaPageShow = (event) => { if (event.persisted) clearSpaTransaction() }
    function bindSpa() {
      if (spaBound) return
      spaBound = true
      document.addEventListener('click', onSpaClick, true)
      document.addEventListener('submit', onSpaSubmit, true)
      window.addEventListener('popstate', onSpaPop)
      window.addEventListener('pageshow', onSpaPageShow)
      document.addEventListener('visibilitychange', onHomeStashVisible)
      historyController.bind()
      spaViewKey = viewCacheKey(window.location.href)
      seedHomeView()
      scheduleHomeStashRefresh()
    }
    function unbindSpa() {
      if (!spaBound) return
      spaBound = false
      clearSpaTransaction()
      historyController.dispose()
      document.removeEventListener('click', onSpaClick, true)
      document.removeEventListener('submit', onSpaSubmit, true)
      window.removeEventListener('popstate', onSpaPop)
      window.removeEventListener('pageshow', onSpaPageShow)
      document.removeEventListener('visibilitychange', onHomeStashVisible)
      viewCacheController.stop()
      document.getElementById('lsb-shell-progress')?.remove()
    }
    return {
      navigate: navigateSpa, bind: bindSpa, unbind: unbindSpa,
      clear: clearSpaTransaction, cancelPending: cancelPendingSpaNavigation, clearChrome: clearSpaRouteChromeHold,
      resetView() { spaViewKey = '' },
      isCurrent: (serial) => serial === spaSerial,
      markFilled(serial) { spaFilledSerial = serial },
      get bound() { return spaBound }, get viewKey() { return spaViewKey },
      get filled() { return !!spaFilledSerial && spaFilledSerial === spaSerial },
    }
  }
  // Owns homepage infinite loading, per-list records and route-aware cleanup.
  function createSkinHomeInfiniteController({ window, document, getConfig, request, cacheKey, containsTopicPostContent, getScrollRoot, nativeListOwned = () => false, nativeListConfig = () => null }) {
    let homeInf = null
    const homeInfRecords = new WeakMap()
    function isHomeInfPath(urlLike = window.location.href) {
      try {
        const url = new window.URL(urlLike, window.location.href)
        const path = url.pathname.replace(/\/{2,}/g, '/') || '/'
        if ((path !== '/' && path !== '/index.php') || url.searchParams.get('q')) return false
        return !(url.searchParams.get('sort') === 'following' && ['following', 'followers'].includes(url.searchParams.get('follow_view')))
      } catch { return false }
    }
    function homeInfEnabled() {
      if ((document.cookie.match(/(?:^|; )sb_infinite_scroll_enabled=([^;]*)/) || [])[1] === '0') return false
      return (nativeListConfig?.() || window.__sbInfiniteScrollConfig || window.__infiniteScrollConfig || {}).enabled !== false
    }
    function homeInfTopicKey(item) {
      if (!item || item.classList.contains('user-follow-user-item')) return ''
      const title = item.getElementsByClassName('post-title')[0]
      if (!title) return ''
      const anchor = title.tagName === 'A' && title.hasAttribute('href') ? title : title.getElementsByTagName('a')[0]
      const href = anchor?.getAttribute('href')
      if (!href) return ''
      const fast = href.match(/^\/topic\/([1-9]\d*)\/?$/)
      if (fast) return Number.isSafeInteger(Number(fast[1])) ? fast[1] : ''
      try {
        const url = new window.URL(href, window.location.href)
        const m = url.pathname.match(/^\/topic\/([1-9]\d*)\/?$/)
        return url.origin === window.location.origin && m && Number.isSafeInteger(Number(m[1])) ? m[1] : ''
      } catch { return '' }
    }
    function homeInfHasNext(root) {
      const pag = root?.classList?.contains('pagination-bar') ? root : (root?.getElementsByClassName?.('pagination-bar')?.[0] || root)
      if (!pag) return false
      const anchors = pag.getElementsByTagName ? pag.getElementsByTagName('a') : (pag.querySelectorAll?.('a') || [])
      const page = homeInf?.page || 1
      for (let i = 0; i < anchors.length; i++) {
        const txt = (anchors[i].textContent || '').trim()
        if (txt === '下一页' || parseInt(txt, 10) > page) return true
      }
      const spans = pag.getElementsByTagName ? pag.getElementsByTagName('span') : (pag.querySelectorAll?.('span') || [])
      for (let i = 0; i < spans.length; i++) {
        if (parseInt(spans[i].textContent, 10) > page) return true
      }
      return false
    }
    const rememberHomeInfState = (s) => { if (s?.list) homeInfRecords.set(s.list, { page: s.page, loaded: s.loaded, seen: s.seen, hasMore: s.hasMore }) }
    function unbindHomeInfiniteScroll() {
      if (!homeInf) return
      const state = homeInf
      rememberHomeInfState(state)
      for (const target of state.scrollTargets || [window]) target.removeEventListener?.('scroll', state.onScroll)
      if (state.scrollTimer) { window.clearTimeout(state.scrollTimer); state.scrollTimer = 0 }
      state.status?.remove()
      state.controller?.abort()
      const pag = state.pagination
      if (pag?.getAttribute('data-lsb-shell-inf') === '1') {
        if (!nativeListOwned()) {
          if (!state.paginationBefore.hidden) pag.classList.remove('sb-infinite-scroll-pagination-hidden')
          if (pag.getAttribute('aria-hidden') === 'true') {
            if (state.paginationBefore.aria === null) pag.removeAttribute('aria-hidden')
            else pag.setAttribute('aria-hidden', state.paginationBefore.aria)
          }
        }
        if (state.paginationBefore.marker === null) pag.removeAttribute('data-lsb-shell-inf')
        else pag.setAttribute('data-lsb-shell-inf', state.paginationBefore.marker)
      }
      homeInf = null
    }
    function findHomeChrome() {
      let list = null, pagination = null
      if (!document.body) return { list, pagination }
      const walk = (el) => {
        if (list && pagination) return
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
        const cl = el.classList
        if (!pagination && cl.contains('pagination-bar')) pagination = el
        if (!list && cl.contains('main-panel')) {
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
            if (c.tagName === 'UL' && c.classList.contains('post-list')
              && !c.classList.contains('topic-post-list') && !c.classList.contains('node-node-list')) {
              list = c
              break
            }
          }
        }
        if (tag === 'UL' && cl.contains('post-list')) return
        if (tag === 'LI' && cl.contains('post-item')) return
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(document.body)
      return { list, pagination }
    }
    function findHomeList() { return findHomeChrome().list }
    function homeInfStateActive(state) {
      if (!state || homeInf !== state || !isHomeInfPath() || nativeListOwned()) return false
      try {
        const { list, pagination } = findHomeChrome()
        return state.routeKey === cacheKey(window.location.href) && state.list?.isConnected && state.list === list
          && state.pagination?.isConnected && state.pagination === pagination
      } catch { return false }
    }
    function hideHomePagination(pag) {
      if (!(pag instanceof window.Element)) return
      pag.classList.add('sb-infinite-scroll-pagination-hidden')
      pag.setAttribute('aria-hidden', 'true')
      pag.setAttribute('data-lsb-shell-inf', '1')
    }
    function setHomeInfStatus(kind, text) {
      if (!homeInf?.pagination?.parentNode) return
      homeInf.status?.remove()
      if (!kind) { homeInf.status = null; return }
      const el = document.createElement('div')
      el.className = kind === 'end' ? 'infinite-scroll-end' : 'infinite-scroll-loader'
      el.setAttribute('data-lsb-inf-status', kind)
      el.textContent = text
      homeInf.pagination.parentNode.insertBefore(el, homeInf.pagination)
      homeInf.status = el
    }
    async function loadHomeInfPage() {
      const state = homeInf
      if (!homeInfStateActive(state) || state.loading || !state.hasMore) return
      state.loading = true
      setHomeInfStatus('loading', '加载中...')
      let next = state.page + 1
      while (state.loaded[next]) next += 1
      const url = new window.URL(window.location.href)
      url.searchParams.set('p', String(next))
      try {
        const res = await request(`${url.pathname}${url.search}`, { queue: false, timeout: 15000, retry: 0, ...(state.controller?.signal ? { signal: state.controller.signal } : {}) })
        if (!homeInfStateActive(state)) return
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const doc = new window.DOMParser().parseFromString(res.text, 'text/html')
        const remoteList = doc.querySelector('.main-panel > ul.post-list, ul.post-list')
        const items = remoteList ? [...remoteList.children].filter((item) => item.matches?.('.post-item') && !item.classList.contains('post-entry') && homeInfTopicKey(item)) : []
        if (!items.length) { state.hasMore = false; rememberHomeInfState(state); setHomeInfStatus('end', '没有更多内容了'); return }
        for (const item of state.list.children) {
          if (!item.matches?.('.post-item')) continue
          const key = homeInfTopicKey(item)
          if (key) state.seen[key] = true
        }
        const fresh = []
        for (const item of items) {
          const key = homeInfTopicKey(item)
          if (key && state.seen[key]) continue
          if (key) state.seen[key] = true
          fresh.push(document.importNode(item, true))
        }
        if (fresh.length) state.list.append(...fresh)
        const pagHtml = doc.querySelector('.pagination-bar')?.innerHTML
        if (pagHtml) state.pagination.innerHTML = pagHtml
        hideHomePagination(state.pagination)
        state.loaded[next] = true
        state.page = Math.max(state.page, next)
        if (!homeInfHasNext(doc)) { state.hasMore = false; setHomeInfStatus('end', '没有更多内容了') }
        else setHomeInfStatus(null)
        rememberHomeInfState(state)
        document.dispatchEvent(new window.CustomEvent('sb:topic-list-updated', { detail: { list: state.list, items: fresh, page: next, source: 'lsb_shell' } }))
      } catch { if (homeInf === state) setHomeInfStatus('end', '加载失败，继续滚动或点分页重试') } finally { if (homeInf === state) state.loading = false }
    }
    function bindHomeInfiniteScroll(list, pagination, precomputedSeen = null) {
      const paginationBefore = {
        hidden: pagination.classList.contains('sb-infinite-scroll-pagination-hidden'),
        aria: pagination.getAttribute('aria-hidden'),
        marker: pagination.getAttribute('data-lsb-shell-inf'),
      }
      const prior = homeInfRecords.get(list)
      const seen = prior?.seen || precomputedSeen || {}
      if (!prior && !precomputedSeen) {
        for (let item = list.firstElementChild; item; item = item.nextElementSibling) {
          if (item.classList.contains('post-item')) { const key = homeInfTopicKey(item); if (key) seen[key] = true }
        }
      }
      const pageFromUrl = parseInt(new window.URL(window.location.href).searchParams.get('p'), 10) || 1
      const loaded = prior?.loaded || {}
      loaded[pageFromUrl] = true
      const scrollRoot = getScrollRoot()
      const scrollTargets = scrollRoot ? [scrollRoot, window] : [window]
      const onScroll = () => {
        if (!homeInfStateActive(homeInf) || homeInf.loading || !homeInf.hasMore || homeInf.scrollTimer) return
        homeInf.scrollTimer = window.setTimeout(() => {
          if (homeInf) homeInf.scrollTimer = 0
          if (!homeInfStateActive(homeInf) || homeInf.list !== list) return
          const root = homeInf.scrollRoot instanceof window.Element ? homeInf.scrollRoot : null
          const rootRect = root?.getBoundingClientRect?.()
          const viewportBottom = root ? (Number(rootRect?.bottom) || Number(rootRect?.top || 0) + Number(root.clientHeight || 0)) : (window.innerHeight || 0)
          if (list.getBoundingClientRect().bottom - viewportBottom <= 100) void loadHomeInfPage()
        }, 80)
      }
      hideHomePagination(pagination)
      homeInf = {
        list, pagination, paginationBefore, routeKey: cacheKey(window.location.href), seen, loaded,
        page: Math.max(pageFromUrl, Number(prior?.page) || pageFromUrl), loading: false,
        hasMore: prior ? prior.hasMore : homeInfHasNext(pagination), onScroll, scrollRoot, scrollTargets,
        scrollTimer: 0, status: null, lastChildCount: list.childElementCount,
        controller: typeof window.AbortController === 'function' ? new window.AbortController() : null,
      }
      rememberHomeInfState(homeInf)
      if (!homeInf.hasMore) { setHomeInfStatus('end', '没有更多内容了'); return }
      for (const target of scrollTargets) target.addEventListener?.('scroll', onScroll, { passive: true })
    }
    function syncHomeInfiniteScroll() {
      if (!getConfig().shell || !isHomeInfPath() || !homeInfEnabled() || nativeListOwned()) { unbindHomeInfiniteScroll(); return }
      const { list, pagination } = findHomeChrome()
      if (!list || !pagination) { unbindHomeInfiniteScroll(); return }
      const routeKey = cacheKey(window.location.href)
      const scrollRoot = getScrollRoot()
      const sameBinding = homeInf?.list === list && homeInf.pagination === pagination && homeInf.routeKey === routeKey && homeInf.scrollRoot === scrollRoot
      if (sameBinding && homeInf.lastChildCount === list.childElementCount) return
      if (containsTopicPostContent(list)) { unbindHomeInfiniteScroll(); return }
      const precomputedSeen = {}
      for (let item = list.firstElementChild; item; item = item.nextElementSibling) {
        if (!item.classList.contains('post-item')) continue
        const key = homeInfTopicKey(item)
        if (!key) { unbindHomeInfiniteScroll(); return }
        precomputedSeen[key] = true
      }
      if (sameBinding) { homeInf.lastChildCount = list.childElementCount; return }
      unbindHomeInfiniteScroll()
      if (pagination.classList.contains('sb-infinite-scroll-pagination-hidden') && !pagination.hasAttribute('data-lsb-shell-inf')
        && (nativeListConfig?.() || window.__sbInfiniteScrollConfig || window.__infiniteScrollConfig)?.enabled === true) return
      bindHomeInfiniteScroll(list, pagination, precomputedSeen)
    }
    return { sync: syncHomeInfiniteScroll, unbind: unbindHomeInfiniteScroll }
  }
  // Owns native reply threads, verification widgets and their route lifecycle.
  function createSkinNativeEnhancementsController({ window, document, topicUrl, startOnline, findMarkerNodes }) {
    let nativeThreadObserver = null
    let nativeThreadList = null
    let nativeThreadInputs = null
    let nativeThreadBranches = new Map()
    let nativeThreadDirty = false
    let nativeThreadLocation = ''
    let nativeThreadBaseUri = ''
    let nativeThreadApplyTimer = 0
    let nativeThreadEpoch = 0
    let nativeThreadLifecycleBound = false
    const nativeReplyParentByForm = new WeakMap()
    const nativeThreadInferredParents = new WeakMap()
    let nativeCaptchaObserver = null
    let nativeCaptchaApplyTimer = 0
    let nativeCaptchaEpoch = 0
    const nativeCaptchaSolvers = new WeakMap()
    const NATIVE_THREAD_VISIBLE_LIMIT = 5
    const nativeThreadFloor = (v) => (/^[1-9]\d*$/.test(String(v || '')) ? String(v) : '')
    const nativeThreadReplyId = (row) => String(row?.id || '').match(/^post-([1-9]\d*)$/)?.[1] || ''
    const setClass = (row, name, on) => { if (row.classList.contains(name) !== on) row.classList.toggle(name, on) }
    function scanRowParts(row) {
      let content = null, meta = null
      const refs = [], links = [], contentLinks = []
      const walkContent = (el) => {
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
          const tag = c.tagName
          if (tag === 'SVG' || tag === 'svg' || tag === 'IMG' || tag === 'BR' || tag === 'HR') continue
          if (tag === 'A') { links.push(c); contentLinks.push(c) }
          if (c.firstElementChild) walkContent(c)
        }
      }
      const walk = (el) => {
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
          const tag = c.tagName
          if (tag === 'SVG' || tag === 'svg' || tag === 'IMG' || tag === 'BR' || tag === 'HR') continue
          const cn = c.className
          if (typeof cn === 'string' && cn.length > 0) {
            if (!content && cn.includes('post-content') && c.classList.contains('post-content')) {
              content = c
              if (c.firstElementChild) walkContent(c)
              continue
            }
            if (!meta && cn.includes('post-meta') && c.classList.contains('post-meta')) meta = c
            if (cn.includes('quote-threads-reference') && c.classList.contains('quote-threads-reference')) refs.push(c)
          }
          if (tag === 'A') links.push(c)
          if (c.firstElementChild) walk(c)
        }
      }
      walk(row)
      return { content, meta, refs, links, contentLinks, contentText: undefined }
    }
    function nativeThreadParentFromContent(row, replyRows, inferred = null, contentEl = undefined, contentLinks = undefined, parts = null) {
      const content = contentEl === undefined ? row.getElementsByClassName('post-content')[0] || null : contentEl
      if (!content) return null
      const currentTopic = topicUrl(window.location.href)
      if (!currentTopic) return null
      const baseHref = document.baseURI || window.location.href
      const baseHasParam = baseHref.indexOf('floor=') !== -1 || baseHref.indexOf('replyid=') !== -1 || baseHref.indexOf('reply_id=') !== -1
      const links = contentLinks || content.getElementsByTagName('a')
      for (let i = 0; i < links.length; i++) {
        const link = links[i]
        const rawHref = link.getAttribute('href')
        if (rawHref === null) continue
        const isHashOrEmpty = rawHref.length === 0 || rawHref.charCodeAt(0) === 35
        if ((!isHashOrEmpty || !baseHasParam)
          && rawHref.indexOf('floor=') === -1 && rawHref.indexOf('replyid=') === -1 && rawHref.indexOf('reply_id=') === -1) continue
        try {
          const url = new window.URL(link.href, window.location.href)
          if (url.origin !== currentTopic.origin || url.pathname !== currentTopic.pathname) continue
          const floor = nativeThreadFloor(url.searchParams.get('floor'))
          if (floor) return { floor, link }
          const replyId = nativeThreadFloor(url.searchParams.get('replyid') || url.searchParams.get('reply_id'))
          const parentFloor = replyId ? nativeThreadFloor(replyRows.get(replyId)?.dataset.floor) : ''
          if (parentFloor) return { floor: parentFloor, link }
          if (replyId && inferred?.link === link && inferred.href === link.href && inferred.rawHref === rawHref) return { floor: inferred.floor, link }
        } catch { /* ignore malformed quote link */ }
      }
      const text = content.textContent || ''
      if (parts) parts.contentText = text
      if (text.includes('@') && text.includes('#')) {
        const floor = nativeThreadFloor(text.match(/@[^\s#]+\s+#([1-9]\d*)\b/u)?.[1])
        if (floor) return { floor, link: null }
      }
      return null
    }
    function nativeThreadParentFromForm(form) {
      if (!(form instanceof window.HTMLFormElement)) return ''
      const explicit = nativeThreadFloor(form.dataset.quoteThreadsParentFloor
        || form.querySelector('[name="quote_threads_parent_floor"], [name="parent_floor"], [data-quote-threads-parent-floor]')?.value)
      if (explicit) return explicit
      const body = form.querySelector('textarea[name="body"], textarea[name="content"], [contenteditable="true"]')
      const text = 'value' in (body || {}) ? body.value : body?.textContent
      return nativeThreadFloor(String(text || '').match(/@[^ #]+ +#([1-9]\d*)/u)?.[1])
    }
    function addNativeThreadReference(row, parentFloor, metaEl = undefined, existingRefsList = undefined) {
      const floor = nativeThreadFloor(parentFloor)
      const meta = metaEl === undefined ? row.getElementsByClassName('post-meta')[0] || null : metaEl
      const existingRefs = existingRefsList !== undefined ? existingRefsList : row.getElementsByClassName('quote-threads-reference')
      let reference = null
      if (floor && meta) {
        for (let c = meta.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains('quote-threads-reference')) { reference = c; break }
      }
      if (existingRefs.length > (reference ? 1 : 0)) { for (const node of [...existingRefs]) if (node !== reference) node.remove() }
      if (!floor || !(meta instanceof window.Element)) return null
      if (!reference) { reference = document.createElement('span'); reference.className = 'quote-threads-reference'; meta.prepend(reference) }
      const label = `回复 #${floor}`
      if (reference.textContent !== label) reference.textContent = label
      if (reference.dataset.quoteThreadsParentFloor !== floor) reference.dataset.quoteThreadsParentFloor = floor
      return reference
    }
    function normalizeNativeThreadLinks(rows, byFloor, rowPartsMap = null) {
      const currentTopic = topicUrl(window.location.href)
      if (!currentTopic) return
      const locHref = window.location.href
      const baseHref = document.baseURI || locHref
      const baseHasFloor = locHref.indexOf('floor=') !== -1 || baseHref.indexOf('floor=') !== -1
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r]
        const ownReplyId = nativeThreadReplyId(row)
        const links = rowPartsMap ? rowPartsMap.get(row).links : row.getElementsByTagName('a')
        for (let i = 0; i < links.length; i++) {
          const link = links[i]
          if (!(link instanceof window.HTMLAnchorElement)) continue
          const rawHref = link.getAttribute('href')
          if (rawHref === null) continue
          const isFloorLink = link.classList.contains('post-floor')
          const isHashOrEmpty = rawHref.length === 0 || rawHref.charCodeAt(0) === 35
          if (!isFloorLink && (!isHashOrEmpty || !baseHasFloor) && rawHref.indexOf('floor=') === -1) continue
          let url
          try { url = new window.URL(rawHref || link.href, window.location.href) } catch { continue }
          if (url.origin !== currentTopic.origin || url.pathname !== currentTopic.pathname) continue
          const floor = nativeThreadFloor(url.searchParams.get('floor'))
          const replyId = (isFloorLink ? ownReplyId : '') || (floor ? nativeThreadReplyId(byFloor.get(floor)) : '')
          if (!replyId) continue
          url.searchParams.delete('floor'); url.searchParams.delete('p'); url.searchParams.delete('reply_id')
          url.searchParams.set('replyid', replyId)
          if (rawHref !== url.href) link.setAttribute('href', url.href)
        }
      }
    }
    function handleNativeReplySubmit(event) {
      const form = event.target instanceof window.HTMLFormElement ? event.target : event.target?.closest?.('form.ajax-reply-form')
      if (!(form instanceof window.HTMLFormElement)) return
      const parentFloor = nativeThreadParentFromForm(form)
      if (parentFloor) nativeReplyParentByForm.set(form, parentFloor)
      else nativeReplyParentByForm.delete(form)
    }
    function handleNativeReplySaved(event) {
      const detail = event.detail && typeof event.detail === 'object' ? event.detail : {}
      const form = detail.form instanceof window.HTMLFormElement ? detail.form : null
      if (form && !form.isConnected) return
      const cand = detail.reply || detail.post || detail.element || event.target
      const reply = cand instanceof window.Element ? (cand.matches('li.post-item.post-entry') ? cand : cand.closest('li.post-item.post-entry')) : null
      if (!reply?.isConnected) return
      const list = reply.closest('ul.post-list.topic-post-list')
      if (!list || list !== nativeThreadList) return
      const parentFloor = nativeThreadFloor(nativeReplyParentByForm.get(form)) || nativeThreadFloor(reply.dataset.quoteThreadsParentFloor)
        || nativeThreadParentFromContent(reply, new Map())?.floor
      if (form) nativeReplyParentByForm.delete(form)
      if (parentFloor) { nativeThreadInferredParents.delete(reply); reply.dataset.quoteThreadsParentFloor = parentFloor }
      const panel = form?.closest('#reply')
      const savedEditor = form?.isConnected && form.matches('form.ajax-reply-form') && panel instanceof window.HTMLElement && panel === document.getElementById('reply')
      const body = savedEditor ? form.querySelector('textarea[name="body"]') : null
      const emptyEditor = body instanceof window.HTMLTextAreaElement && body.value === ''
      if (emptyEditor && panel?.parentElement?.classList.contains('quick-reply-slot')) panel.querySelector('[data-quick-reply-collapse]')?.click()
      if (savedEditor) reply.classList.add('quick-reply-new-reply')
      refreshNativeThreadTree(list, savedEditor ? reply : null)
      if (emptyEditor) reply.scrollIntoView?.({ block: 'center' })
    }
    function bindNativeThreadLifecycle() {
      if (nativeThreadLifecycleBound) return
      nativeThreadLifecycleBound = true
      document.addEventListener('submit', handleNativeReplySubmit, true)
      document.addEventListener('bbs1:reply-saved', handleNativeReplySaved)
    }
    function unbindNativeThreadLifecycle() {
      if (!nativeThreadLifecycleBound) return
      nativeThreadLifecycleBound = false
      document.removeEventListener('submit', handleNativeReplySubmit, true)
      document.removeEventListener('bbs1:reply-saved', handleNativeReplySaved)
    }
    function renderNativeThreadCollapse({ rootRow, rows, button }) {
      const expanded = rootRow.dataset.quoteThreadsExpanded === '1'
      const end = expanded ? rows.length - 1 : NATIVE_THREAD_VISIBLE_LIMIT - 1
      rows.forEach((row, index) => {
        setClass(row, 'quote-threads-is-collapsed', !expanded && index >= NATIVE_THREAD_VISIBLE_LIMIT)
        setClass(row, 'quote-threads-thread-end', index === end)
      })
      const expandedValue = expanded ? '1' : '0'
      const ariaExpanded = expanded ? 'true' : 'false'
      const label = expanded ? '收起讨论串' : `展开剩余 ${rows.length - NATIVE_THREAD_VISIBLE_LIMIT} 条回复`
      if (button.dataset.expanded !== expandedValue) button.dataset.expanded = expandedValue
      if (button.getAttribute('aria-expanded') !== ariaExpanded) button.setAttribute('aria-expanded', ariaExpanded)
      if (button.textContent !== label) button.textContent = label
    }
    function rebuildNativeThreadTree(list, revealReply) {
      if (!(list instanceof window.Element)) return
      const toggleRows = []
      const rows = []
      for (let c = list.firstElementChild; c; c = c.nextElementSibling) {
        const cl = c.classList
        if (c.tagName === 'LI' && cl.contains('post-item') && cl.contains('post-entry')) rows.push(c)
        else if (cl.contains('quote-threads-toggle-row')) toggleRows.push(c)
      }
      const controls = new Map()
      for (let i = 0; i < toggleRows.length; i++) {
        const toggleRow = toggleRows[i]
        const button = toggleRow.querySelector('button[data-quote-threads-toggle]')
        if (button) controls.set(button.dataset.quoteThreadsToggle, { toggleRow, button })
      }
      if (list.dataset.quoteThreadsCollapseReady !== '1') list.dataset.quoteThreadsCollapseReady = '1'
      const byFloor = new Map()
      const replyRows = new Map()
      const parents = new Map()
      const roots = new Map()
      const branches = new Map()
      const branchRoots = []
      for (const row of rows) {
        if (row.dataset.quoteThreadsProcessed !== '1') row.dataset.quoteThreadsProcessed = '1'
        const floor = nativeThreadFloor(row.dataset.floor)
        if (floor) byFloor.set(floor, row)
        const replyId = nativeThreadReplyId(row)
        if (replyId) replyRows.set(replyId, row)
      }
      const rowParts = new Map()
      for (const row of rows) {
        const parts = scanRowParts(row)
        rowParts.set(row, parts)
        const floor = nativeThreadFloor(row.dataset.floor)
        let parentFloor = nativeThreadFloor(row.dataset.quoteThreadsParentFloor)
        const inferred = nativeThreadInferredParents.get(row)
        if (!parentFloor || parentFloor === inferred?.floor) {
          const parent = nativeThreadParentFromContent(row, replyRows, parentFloor ? inferred : null, parts.content, parts.contentLinks, parts)
          parentFloor = parent?.floor || ''
          if (parent) {
            if (row.dataset.quoteThreadsParentFloor !== parentFloor) row.dataset.quoteThreadsParentFloor = parentFloor
            nativeThreadInferredParents.set(row, parent)
          } else {
            if (inferred) delete row.dataset.quoteThreadsParentFloor
            nativeThreadInferredParents.delete(row)
          }
        } else nativeThreadInferredParents.delete(row)
        if (!floor || parentFloor === floor) parentFloor = ''
        parts.activeRef = addNativeThreadReference(row, parentFloor, parts.meta, parts.refs)
        if (parentFloor && byFloor.has(parentFloor)) parents.set(floor, parentFloor)
        setClass(row, 'quote-threads-cross-page', !!parentFloor && !byFloor.has(parentFloor))
      }
      normalizeNativeThreadLinks(rows, byFloor, rowParts)
      for (const row of rows) {
        const inferred = nativeThreadInferredParents.get(row)
        if (inferred?.link) { inferred.href = inferred.link.href; inferred.rawHref = inferred.link.getAttribute('href') }
      }
      const rootFloor = (floor) => {
        if (roots.has(floor)) return roots.get(floor)
        const trail = []
        const seen = new Set()
        let cur = floor
        let root = floor
        while (true) {
          if (roots.has(cur)) { root = roots.get(cur); break }
          if (seen.has(cur)) break
          seen.add(cur); trail.push(cur)
          const pf = parents.get(cur)
          if (!pf) { root = cur; break }
          cur = pf
        }
        for (const v of trail) roots.set(v, root)
        return root
      }
      rows.forEach((row, index) => {
        const floor = nativeThreadFloor(row.dataset.floor)
        const root = floor ? rootFloor(floor) : `@${index}`
        if (!branches.has(root)) { branches.set(root, []); branchRoots.push(root) }
        branches.get(root).push(row)
      })
      const orderedNodes = []
      const renderedBranches = new Map()
      const target = window.location.search ? new window.URL(window.location.href).searchParams : null
      for (const root of branchRoots) {
        const rootRow = byFloor.get(root)
        const storedBranch = branches.get(root)
        const branch = rootRow && storedBranch.length > 1 ? [rootRow, ...storedBranch.filter((r) => r !== rootRow)] : storedBranch
        const threaded = !!rootRow && branch.length > 1
        const crossPage = branch.length === 1 && branch[0].classList.contains('quote-threads-cross-page')
        const collapsible = threaded && branch.length > NATIVE_THREAD_VISIBLE_LIMIT
        branch.forEach((row, index) => {
          setClass(row, 'quote-threads-thread-item', threaded || crossPage)
          setClass(row, 'quote-threads-child', (threaded && row !== rootRow) || crossPage)
          if (!collapsible) {
            setClass(row, 'quote-threads-thread-end', (threaded || crossPage) && index === branch.length - 1)
            setClass(row, 'quote-threads-is-collapsed', false)
          }
          orderedNodes.push(row)
        })
        if (collapsible) {
          const containsTarget = target ? branch.some((row) =>
            row.classList.contains('post-highlight')
            || (target.get('replyid') && row.id === `post-${target.get('replyid')}`)
            || (target.get('floor') && row.dataset.floor === target.get('floor')))
            : branch.some((row) => row.classList.contains('post-highlight'))
          if (branch.includes(revealReply) || (containsTarget && rootRow.dataset.quoteThreadsTargetRevealed !== '1')) {
            if (rootRow.dataset.quoteThreadsExpanded !== '1') rootRow.dataset.quoteThreadsExpanded = '1'
          }
          if (containsTarget && rootRow.dataset.quoteThreadsTargetRevealed !== '1') rootRow.dataset.quoteThreadsTargetRevealed = '1'
          let control = controls.get(root)
          if (!control) {
            const toggleRow = document.createElement('li')
            toggleRow.className = 'quote-threads-toggle-row'
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'quote-threads-toggle'
            button.dataset.quoteThreadsToggle = root
            toggleRow.append(button)
            control = { toggleRow, button }
          }
          const state = { rootRow, rows: branch, ...control }
          renderNativeThreadCollapse(state)
          renderedBranches.set(root, state)
          orderedNodes.push(control.toggleRow)
        }
      }
      const retainedNodes = new Set(orderedNodes)
      for (const toggleRow of toggleRows) if (!retainedNodes.has(toggleRow)) toggleRow.remove()
      let cursor = list.firstElementChild
      for (const node of orderedNodes) {
        while (cursor && !retainedNodes.has(cursor)) cursor = cursor.nextElementSibling
        if (cursor === node) cursor = cursor.nextElementSibling
        else list.insertBefore(node, cursor)
      }
      nativeThreadBranches = renderedBranches
      return rowParts
    }
    function captureNativeThreadInputs(list, preScannedParts = null) {
      const rows = []
      const toggleRows = []
      for (let c = list.firstElementChild; c; c = c.nextElementSibling) {
        if (c.tagName === 'LI' && c.classList.contains('post-item') && c.classList.contains('post-entry')) rows.push(c)
        else if (c.classList.contains('quote-threads-toggle-row')) toggleRows.push(c)
      }
      const inputs = [list, window.location.href, document.baseURI, rows.length, toggleRows.length]
      const expansionIndexes = new Map()
      for (const tr of toggleRows) inputs.push(tr, tr.querySelector('[data-quote-threads-toggle]'))
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r]
        const parts = preScannedParts?.get(row) || scanRowParts(row)
        const content = parts.content
        const meta = parts.meta
        const ref = preScannedParts ? (parts.activeRef || null) : (parts.refs[0] || null)
        inputs.push(row, row.id, row.dataset.floor, row.dataset.quoteThreadsParentFloor)
        expansionIndexes.set(row, inputs.length)
        inputs.push(row.dataset.quoteThreadsExpanded, row.dataset.quoteThreadsTargetRevealed, row.classList.contains('post-highlight'), content, parts.contentText !== undefined ? parts.contentText : content?.textContent, meta, ref)
        const countIdx = inputs.length
        inputs.push(0)
        let linkCount = 0
        const links = parts.links
        const contentSet = parts.contentLinks.length ? new Set(parts.contentLinks) : null
        for (let i = 0; i < links.length; i++) {
          const link = links[i]
          const rawHref = link.getAttribute('href')
          if (rawHref === null) continue
          linkCount++
          inputs.push(link, rawHref, link.classList.contains('post-floor'), contentSet ? contentSet.has(link) : false)
        }
        inputs[countIdx] = linkCount
      }
      return { values: inputs, expansionIndexes }
    }
    const observeNativeThreadInputs = (list) => nativeThreadObserver?.observe(list, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ['id', 'class', 'href', 'data-floor', 'data-quote-threads-parent-floor', 'data-quote-threads-expanded', 'data-quote-threads-target-revealed'],
    })
    function refreshNativeThreadTree(list, revealReply = null) {
      if (!(list instanceof window.Element)) return
      const observed = nativeThreadList === list && nativeThreadObserver
      if (observed && nativeThreadObserver.takeRecords().length) nativeThreadDirty = true
      if (!revealReply && observed && nativeThreadInputs && !nativeThreadDirty
        && nativeThreadLocation === window.location.href && nativeThreadBaseUri === document.baseURI) return
      if (!revealReply && nativeThreadList === list && nativeThreadInputs) {
        const inputs = captureNativeThreadInputs(list)
        if (nativeThreadInputs.values.length === inputs.values.length && nativeThreadInputs.values.every((v, i) => v === inputs.values[i])) {
          nativeThreadDirty = false
          return
        }
      }
      if (observed) nativeThreadObserver.disconnect()
      try {
        const parts = rebuildNativeThreadTree(list, revealReply)
        if (nativeThreadList === list) {
          nativeThreadInputs = captureNativeThreadInputs(list, parts)
          nativeThreadLocation = window.location.href
          nativeThreadBaseUri = document.baseURI
          nativeThreadDirty = false
        }
      } finally { if (observed) observeNativeThreadInputs(list) }
    }
    function handleNativeThreadClick(event) {
      const list = event.currentTarget
      if (list !== nativeThreadList) return
      const button = event.target?.closest?.('[data-quote-threads-toggle]')
      if (!(button instanceof window.HTMLButtonElement)) return
      refreshNativeThreadTree(list)
      const branch = nativeThreadBranches.get(nativeThreadFloor(button.dataset.quoteThreadsToggle))
      if (!branch || branch.button !== button) return
      nativeThreadObserver?.disconnect()
      try {
        branch.rootRow.dataset.quoteThreadsExpanded = button.dataset.expanded === '1' ? '0' : '1'
        renderNativeThreadCollapse(branch)
        const idx = nativeThreadInputs?.expansionIndexes.get(branch.rootRow)
        if (idx !== undefined) nativeThreadInputs.values[idx] = branch.rootRow.dataset.quoteThreadsExpanded
      } finally { if (nativeThreadObserver) observeNativeThreadInputs(list) }
    }
    function clearNativeThreadObserver() {
      nativeThreadEpoch += 1
      nativeThreadObserver?.disconnect?.()
      nativeThreadObserver = null
      nativeThreadList?.removeEventListener('click', handleNativeThreadClick)
      if (nativeThreadList) delete nativeThreadList.dataset.lsbNativeThreadBound
      nativeThreadList = null
      nativeThreadInputs = null
      nativeThreadBranches = new Map()
      nativeThreadDirty = false
      nativeThreadLocation = ''
      nativeThreadBaseUri = ''
      if (nativeThreadApplyTimer) { window.clearTimeout(nativeThreadApplyTimer); nativeThreadApplyTimer = 0 }
    }
    function observeNativeThreadTree(list) {
      if (!(list instanceof window.Element)) { clearNativeThreadObserver(); return }
      bindNativeThreadLifecycle()
      if (nativeThreadList === list) { refreshNativeThreadTree(list); return }
      clearNativeThreadObserver()
      nativeThreadList = list
      list.dataset.lsbNativeThreadBound = '1'
      list.addEventListener('click', handleNativeThreadClick)
      refreshNativeThreadTree(list)
      if (typeof window.MutationObserver !== 'function') return
      nativeThreadObserver = new window.MutationObserver((records) => {
        if (!records.length) return
        nativeThreadDirty = true
        if (nativeThreadApplyTimer) return
        const epoch = nativeThreadEpoch
        nativeThreadApplyTimer = window.setTimeout(() => {
          nativeThreadApplyTimer = 0
          if (nativeThreadEpoch === epoch && nativeThreadList === list && list.isConnected) refreshNativeThreadTree(list)
        }, 0)
      })
      observeNativeThreadInputs(list)
    }
    function collectWidgets(root, attr) {
      if (root === document && typeof findMarkerNodes === 'function') return [...findMarkerNodes(attr)]
      const sel = `[${attr}]`
      const out = []
      if (root?.matches?.(sel)) out.push(root)
      root?.querySelectorAll?.(sel)?.forEach((w) => out.push(w))
      return out
    }
    function setCapStatus(root, message, error = false) {
      const status = root?.querySelector?.('[data-cap-verification-status]')
      if (!(status instanceof window.HTMLElement)) return
      status.textContent = message
      if (error) status.setAttribute('data-cap-error', '1')
      else status.removeAttribute('data-cap-error')
    }
    function loadCapWidget(root) {
      const scriptUrl = root?.getAttribute?.('data-cap-widget-script') || ''
      const wasmUrl = root?.getAttribute?.('data-cap-wasm-url') || ''
      if (wasmUrl) window.CAP_CUSTOM_WASM_URL = wasmUrl
      if (window.__capVerificationWidgetPromise) return Promise.resolve(window.__capVerificationWidgetPromise)
      if (window.customElements?.get?.('cap-widget') || !scriptUrl) return Promise.resolve()
      try {
        const promise = import(scriptUrl)
        window.__capVerificationWidgetPromise = promise
        promise.catch((err) => { window.__capVerificationWidgetError = err })
        return promise
      } catch (err) { return Promise.reject(err) }
    }
    function prepareNativeCapVerification(root = document) {
      for (const widget of collectWidgets(root, 'data-cap-verification')) {
        if (widget.dataset.capVerificationBound !== '1') {
          widget.dataset.capVerificationBound = '1'
          const cap = widget.querySelector('cap-widget')
          cap?.addEventListener?.('solve', () => setCapStatus(widget, '人机验证已完成，可以提交。'))
          cap?.addEventListener?.('error', () => {
            setCapStatus(widget, '人机验证失败，请重新验证。', true)
            const form = widget.closest('form')
            if (form && widget.closest('[data-human-verification]')) window.bbsHumanVerification?.reset?.(form)
          })
        }
        loadCapWidget(widget).then(() => {
          if (!widget.isConnected) return
          const token = widget.closest('form')?.querySelector('input[name="cap_token"]')
          if (!token || !String(token.value || '').trim()) setCapStatus(widget, '人机验证已加载，请完成验证。')
        }).catch(() => setCapStatus(widget, '人机验证加载失败，请刷新页面后重试。', true))
      }
    }
    async function solveNativeCaptcha(widget) {
      if (!(widget instanceof window.Element) || !widget.isConnected) return false
      const epoch = nativeCaptchaEpoch
      const powInput = widget.querySelector('input[name="native_captcha_pow"]')
      if (!powInput || powInput.value) return true
      const status = widget.querySelector('[data-native-captcha-status]')
      if (widget.dataset.powRequired === '0') { if (status) status.textContent = '微信浏览器已免除浏览器校验'; return true }
      const generation = widget.dataset.powGeneration || ''
      const prefix = widget.dataset.powPrefix || ''
      const zeroes = Math.max(2, Math.min(5, Number(widget.dataset.powZeroes || 3)))
      const cryptoApi = window.crypto
      const TextEncoderCtor = window.TextEncoder || globalThis.TextEncoder
      if (!cryptoApi?.subtle || typeof TextEncoderCtor !== 'function') {
        if (status) status.textContent = '当前浏览器不支持浏览器校验，请换用新版浏览器'
        return false
      }
      const target = '0'.repeat(zeroes)
      const encoder = new TextEncoderCtor()
      if (status) status.textContent = '校验准备中…'
      for (let i = 0; i < 2000000; i += 1) {
        const nonce = i.toString(16)
        const buf = await cryptoApi.subtle.digest('SHA-256', encoder.encode(`${prefix}:${nonce}`))
        if (epoch !== nativeCaptchaEpoch || !widget.isConnected) return false
        const digest = [...new Uint8Array(buf)].map((v) => v.toString(16).padStart(2, '0')).join('')
        if (digest.slice(0, zeroes) === target) {
          if ((widget.dataset.powGeneration || '') !== generation) return false
          powInput.value = nonce
          if (status) status.textContent = '校验已就绪'
          return true
        }
        if (i > 0 && i % 250 === 0) await new Promise((r) => window.setTimeout(r, 0))
      }
      if (status) status.textContent = '浏览器校验准备超时，请刷新页面后重试'
      return false
    }
    function prepareNativeCaptcha(root = document) {
      for (const widget of collectWidgets(root, 'data-native-captcha')) {
        if (nativeCaptchaSolvers.has(widget)) continue
        const task = solveNativeCaptcha(widget)
        nativeCaptchaSolvers.set(widget, task)
        const done = () => { if (nativeCaptchaSolvers.get(widget) === task) nativeCaptchaSolvers.delete(widget) }
        task.then(done, done)
      }
    }
    function clearNativeCaptchaObserver() {
      nativeCaptchaEpoch += 1
      nativeCaptchaObserver?.disconnect?.()
      nativeCaptchaObserver = null
      if (nativeCaptchaApplyTimer) { window.clearTimeout(nativeCaptchaApplyTimer); nativeCaptchaApplyTimer = 0 }
    }
    function bindNativeCaptchaObserver() {
      if (nativeCaptchaObserver || typeof window.MutationObserver !== 'function' || !document.body) return
      nativeCaptchaObserver = new window.MutationObserver((records) => {
        const roots = []
        for (const rec of records) {
          for (const node of rec.addedNodes) {
            if (node instanceof window.Element && (node.matches('[data-native-captcha], [data-cap-verification]') || node.querySelector('[data-native-captcha], [data-cap-verification]'))) roots.push(node)
          }
        }
        if (!roots.length || nativeCaptchaApplyTimer) return
        nativeCaptchaApplyTimer = window.setTimeout(() => {
          nativeCaptchaApplyTimer = 0
          for (const r of roots) { prepareNativeCaptcha(r); prepareNativeCapVerification(r) }
        }, 0)
      })
      nativeCaptchaObserver.observe(document.body, { childList: true, subtree: true })
    }
    function findTopicPostListFast() {
      if (!document.body) return null
      let found = null
      const walk = (el) => {
        if (found) return
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg' || (tag === 'DIV' && el.id === 'lsb-shell')) return
        if (tag === 'UL') {
          const cl = el.classList
          if (cl.contains('topic-post-list') && cl.contains('post-list')) { found = el; return }
          if (cl.contains('post-list')) return
        }
        if (tag === 'LI' && el.classList.contains('post-item')) return
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(document.body)
      return found
    }
    return {
      refresh() {
        const list = findTopicPostListFast()
        observeNativeThreadTree(list)
        prepareNativeCaptcha(document)
        prepareNativeCapVerification(document)
        bindNativeCaptchaObserver()
        startOnline()
      },
      clear() { clearNativeThreadObserver(); unbindNativeThreadLifecycle(); clearNativeCaptchaObserver() },
    }
  }
  // Owns the skin settings renderer and the current userscript menu registration.
  function createSkinSettingsController({ document, ui, getConfig, saveConfig, configController, mediaController, applyAll }) {
    function renderSkinSettings(host) {
      const section = document.createElement('section')
      section.className = 'lsb-skin-media-settings'
      section.innerHTML = '<h3>本地资源与窗口布局</h3><p class="lsb-row-desc">视频单文件不超过 50MB，字体单文件不超过 10MB；二进制只保存在本机 IndexedDB。</p>'
      for (const [kind, labelText, accept] of [['video', '选择本地视频', 'video/*'], ['image', '选择静态图片', 'image/*'], ['font', '选择本地字体', '.woff2,.woff,.ttf,.otf,font/*']]) {
        const label = document.createElement('label')
        label.className = 'lsb-field'
        const title = document.createElement('span')
        title.textContent = labelText
        const input = document.createElement('input')
        input.type = 'file'; input.accept = accept
        input.addEventListener('change', async () => {
          const file = input.files?.[0]
          if (!file || !ui.shellMedia) return
          if (!ui.shellMedia.validateMediaFile(file, { kind }).ok) {
            ui.toast?.(kind === 'video' ? '视频文件超过 50MB 或类型不受支持' : kind === 'image' ? '图片文件超过 20MB 或类型不受支持' : '字体文件超过 10MB 或类型不受支持', { type: 'error' })
            input.value = ''; return
          }
          try {
            const key = await mediaController.saveFile(kind, file)
            configController.saveLegacyMedia(kind, key); applyAll(); ui.toast?.('本地资源已保存', { type: 'success' })
          } catch (error) { if (error?.name !== 'AbortError') ui.toast?.('本地资源保存失败', { type: 'error' }) }
          finally { input.value = '' }
        })
        label.append(title, input); section.append(label)
      }
      const actions = document.createElement('div')
      actions.className = 'lsb-actions'
      for (const [text, fn] of [['一键整理窗口', () => ui.shellWindowArrange?.()], ['恢复默认布局', () => ui.shellWindowReset?.()]]) {
        const btn = document.createElement('button')
        btn.type = 'button'; btn.className = 'lsb-btn'; btn.textContent = text
        btn.addEventListener('click', fn)
        actions.append(btn)
      }
      section.append(actions); host.append(section)
    }
    let unregMenu = () => {}
    function syncGmMenu() {
      unregMenu()
      unregMenu = ui.menuCommand(getConfig().shell ? '氢壳：关闭，回到原版界面' : '氢壳：开启', () => saveConfig({ shell: !getConfig().shell }))
    }
    return { render: renderSkinSettings, syncMenu: syncGmMenu, clearMenu() { unregMenu() } }
  }
  // Owns topbar links, native appearance controls, and their original DOM positions.
  function createSkinTopbarController({ window, document, store, isEnabled, getWidthClass, getTopStatus, findMarkerNodes = null }) {
    const { Element, HTMLAnchorElement, MutationObserver, URL, location } = window
    const canvasStatusLinkHomes = new Map()
    const extrasHomes = new Map()
    const retiredExtraIdentities = new Set()
    const migratedExtraRows = new Map()
    let themeToggleHome = null
    let colorSchemeHome = null
    let colorSchemeModalHome = null
    let extrasObs = null
    let lastCanvasLinksSig = ''
    let lastCanvasLinksHost = null
    let lastCanvasPinnedHost = null
    let lastCanvasSourceNodes = null
    function findBodyTop() {
      for (let el = document.body?.firstElementChild; el; el = el.nextElementSibling) { if (el.classList.contains('top')) return el }
      return null
    }
    function restoreNode(el, home, cls) {
      if (!el) return
      el.classList.remove(cls)
      if (!home?.parent?.isConnected) { el.remove(); return }
      if (home.next?.parentNode === home.parent) home.parent.insertBefore(el, home.next)
      else home.parent.append(el)
    }
    const isIgnoredLabelNode = (node) => {
      const tag = (node.localName || node.tagName || '').toLowerCase()
      return tag === 'svg' || tag === 'img' || node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true'
        || node.classList.contains('icon') || node.classList.contains('badge') || node.classList.contains('notify-badge')
    }
    function collectLabelText(node, parts) {
      for (let c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { if (c.nodeValue) parts.push(c.nodeValue) }
        else if (c.nodeType === 1 && !isIgnoredLabelNode(c)) collectLabelText(c, parts)
      }
    }
    function extraLabel(a) {
      if (!(a instanceof Element)) return ''
      let directText = false
      const parts = []
      for (let c = a.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          if (c.nodeValue) { parts.push(c.nodeValue); if (!directText && c.nodeValue.trim()) directText = true }
        } else if (c.nodeType === 1 && !isIgnoredLabelNode(c)) collectLabelText(c, parts)
      }
      const text = parts.join('').replace(/\s+/g, ' ').trim()
      return directText ? text : (a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() || text
    }
    function isPersonalExtra(href, label) {
      if (/^我的/.test(String(label || '').replace(/\s+/g, ''))) return true
      try { return /^\/user\/\d+\/?$/.test(new URL(href, location.href).pathname) } catch { return false }
    }
    const isJunkExtra = (href, label) => {
      const name = String(label || '').replace(/\s+/g, '')
      return !name || /^\d+$/.test(name) || isPersonalExtra(href, label)
    }
    const extraIdentity = (href, label) => {
      try { return JSON.stringify([new URL(href, location.href).href, String(label || '').replace(/\s+/g, ' ').trim()]) } catch { return null }
    }
    function isRetiredTopExtra(node, href, label) {
      const identity = extraIdentity(href, label)
      if (node?.classList?.contains('lsb-ai-console-top') || node?.classList?.contains('lsb-ai-copilot-top')) {
        if (identity) retiredExtraIdentities.add(identity)
        return true
      }
      if (identity && retiredExtraIdentities.has(identity)) return true
      const name = String(label || '').replace(/\s+/g, '').replace(/^\u2728\uFE0F?/, '')
      if (/^AI(?:操作台|副驾|帖子副驾|工作台)$/.test(name)) return true
      try {
        const url = new URL(href, location.href)
        return url.origin === location.origin && (/^\/ai-(?:console|copilot|workbench)\/?$/.test(url.pathname) || /^#\/?ai-(?:console|copilot|workbench)\/?(?:\?.*)?$/.test(url.hash))
      } catch { return false }
    }
    function captureRetiredTopExtras() {
      if (!document.body) return
      const walk = (el) => {
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
        if (tag === 'UL' && el.classList.contains('post-list')) return
        if (tag === 'LI' && el.classList.contains('post-item')) return
        if (tag === 'A' && (el.classList.contains('lsb-ai-console-top') || el.classList.contains('lsb-ai-copilot-top'))) {
          isRetiredTopExtra(el, el.href, extraLabel(el))
        }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(document.body)
    }
    function migrateCachedNodeExtras() {
      const cached = store.get('topExtras') || []
      let changed = false
      const tabs = { mine: '我的节点', followed: '管理的节点', topics: '节点主题', everyone: '热门节点', popular: '热门节点', recommended: '推荐节点', latest: '最新节点' }
      const next = cached.map((item) => {
        if (!item?.href || !item.label) return item
        try {
          const url = new URL(item.href, location.href)
          if (url.origin !== location.origin || url.hash || [...url.searchParams.keys()].some((k) => k !== 'tab' && k !== 'p')) return item
          if (url.searchParams.getAll('tab').length > 1 || url.searchParams.getAll('p').length > 1) return item
          const pageRaw = url.searchParams.get('p')
          if (pageRaw != null && (!/^[1-9]\d*$/.test(pageRaw) || !Number.isSafeInteger(Number(pageRaw)))) return item
          let label = item.label
          if (url.pathname === '/topic_collections') {
            const tab = url.searchParams.get('tab')
            if (tab != null && !Object.hasOwn(tabs, tab)) return item
            url.pathname = '/nodes'
            if (tab === 'everyone') url.searchParams.set('tab', 'popular')
            if (['淘帖', '淘帖中心', '我的淘帖'].includes(label)) label = tabs[tab || 'mine']
          } else {
            const m = url.pathname.match(/^\/topic_collection\/([1-9]\d*)$/)
            if (!m || !Number.isSafeInteger(Number(m[1])) || url.searchParams.has('tab')) return item
            url.pathname = `/node/${Number(m[1])}`
            if (['淘帖', '淘帖中心'].includes(label)) label = '节点'
          }
          const row = { ...item, href: url.pathname + url.search, label }
          migratedExtraRows.set(new URL(row.href, location.href).href, row)
          changed = true
          return row
        } catch { return item }
      })
      if (changed) store.set('topExtras', next)
    }
    function gatherTopAnchors(top) {
      const out = []
      if (!top) return out
      for (const cls of ['forum-enhancements-custom-top-link', 'plugin-top-menu-link']) {
        for (const node of top.getElementsByClassName(cls)) if (node.tagName === 'A') out.push(node)
      }
      return out
    }
    function gatherCanvasSourceLinks(top) {
      const links = gatherTopAnchors(top)
      for (const box of document.getElementsByClassName('feature-links')) { for (const a of box.getElementsByTagName('a')) links.push(a) }
      for (const a of document.getElementsByClassName('mobile-menu-link')) {
        if (a.tagName === 'A' && a.closest('.mobile-menu-section')) links.push(a)
      }
      return links
    }
    function collectCanvasTopLinks(sourceLinks) {
      captureRetiredTopExtras()
      migrateCachedNodeExtras()
      const out = []
      const seen = new Set()
      const add = (node, fallback = {}) => {
        const href = node?.getAttribute?.('href') || fallback.href || fallback.url || ''
        const label = extraLabel(node) || String(fallback.label || fallback.name || '').replace(/\s+/g, ' ').trim()
        if (!href || !label || isRetiredTopExtra(node, href, label) || isJunkExtra(href, label)) return
        let absolute
        try { absolute = new URL(href, location.href).href } catch { return }
        if (seen.has(absolute)) return
        seen.add(absolute)
        out.push({ node: node instanceof HTMLAnchorElement ? node : null, href, label, target: node?.getAttribute?.('target') || (fallback.new_window ? '_blank' : ''), rel: node?.getAttribute?.('rel') || '' })
      }
      const topLinks = gatherTopAnchors(findBodyTop())
      for (const a of topLinks) add(a)
      const configNode = document.getElementsByClassName('forum-enhancements-config')[0]
      if (configNode) {
        try {
          const cfg = JSON.parse(configNode.getAttribute('data-config') || '{}')
          for (const item of Array.isArray(cfg.topCustomLinks) ? cfg.topCustomLinks : []) add(null, item)
        } catch { /* ignore malformed config */ }
      }
      const topSet = new Set(topLinks)
      for (const a of sourceLinks) if (!topSet.has(a)) add(a)
      for (const item of store.get('topExtras') || []) add(null, item)
      return out
    }
    function restoreCanvasTopLinks() {
      for (const [node, home] of canvasStatusLinkHomes) {
        isRetiredTopExtra(node, node.href, extraLabel(node))
        restoreNode(node, home, 'lsb-canvas-status-link')
      }
      canvasStatusLinkHomes.clear()
      lastCanvasLinksSig = ''
      lastCanvasLinksHost = lastCanvasPinnedHost = lastCanvasSourceNodes = null
    }
    function canvasTopLinksStateSig(widthClass) {
      const configAttr = document.getElementsByClassName('forum-enhancements-config')[0]?.getAttribute('data-config') || ''
      let storedSig = ''
      for (const it of store.get('topExtras') || []) storedSig += `${it?.href || ''}\x1f${it?.label || ''}\x1e`
      return `${widthClass}\x1d${location.href}\x1d${configAttr}\x1d${storedSig}`
    }
    function canSkipCanvasTopLinksRender(host, pinnedLinks, sig) {
      if (host !== lastCanvasLinksHost || pinnedLinks !== lastCanvasPinnedHost || !lastCanvasLinksSig || lastCanvasLinksSig !== sig || !lastCanvasSourceNodes) return false
      if (!pinnedLinks.lastElementChild?.hasAttribute('data-canvas-navigation-trigger')) return false
      for (const [node, home] of canvasStatusLinkHomes) {
        if (!home?.parent?.isConnected || (!host.contains(node) && !pinnedLinks.contains(node))) return false
      }
      for (const node of gatherCanvasSourceLinks(findBodyTop())) {
        if (lastCanvasSourceNodes.has(node) || host.contains(node) || pinnedLinks.contains(node)) continue
        const href = node.getAttribute('href') || ''
        const label = extraLabel(node)
        if (href && label && !isRetiredTopExtra(node, href, label) && !isJunkExtra(href, label)) return false
      }
      return true
    }
    function renderCanvasTopLinks() {
      const topStatus = getTopStatus()
      const host = topStatus?.querySelector('[data-canvas-status-links]')
      const pinnedLinks = topStatus?.querySelector('[data-canvas-pinned-links]')
      if (!(host instanceof Element) || !(pinnedLinks instanceof Element)) return
      const widthClass = getWidthClass()
      const sig = canvasTopLinksStateSig(widthClass)
      if (canSkipCanvasTopLinksRender(host, pinnedLinks, sig)) return
      restoreCanvasTopLinks()
      host.replaceChildren()
      pinnedLinks.replaceChildren()
      const freshLinks = gatherCanvasSourceLinks(findBodyTop())
      const items = collectCanvasTopLinks(freshLinks)
      const visibleItems = widthClass === 'narrow' ? items.slice(0, 4) : items
      let identityLink = null
      for (const item of visibleItems) {
        let link = item.node
        if (!(link instanceof HTMLAnchorElement)) {
          link = document.createElement('a')
          link.href = item.href
          link.textContent = item.label
          if (item.target) link.target = item.target
          if (item.rel) link.rel = item.rel
        }
        if (host.contains(link) || pinnedLinks.contains(link)) continue
        if (link.parentNode) canvasStatusLinkHomes.set(link, { parent: link.parentNode, next: link.nextSibling })
        link.classList.add('lsb-canvas-status-link')
        link.setAttribute('data-lsb-canvas-status-link', '')
        let identityPath = ''
        try { identityPath = new URL(item.href, location.href).pathname.replace(/\/+$/, '') } catch { /* noop */ }
        if (!identityLink && (identityPath === '/identity_center' || item.label === '认证中心')) { identityLink = link; pinnedLinks.append(link) }
        else host.append(link)
      }
      const navBtn = document.createElement('button')
      navBtn.type = 'button'
      navBtn.className = 'lsb-canvas-navigation-trigger'
      navBtn.setAttribute('data-canvas-open', 'navigation-sheet')
      navBtn.setAttribute('data-canvas-navigation-trigger', '')
      navBtn.setAttribute('aria-label', '导航')
      navBtn.textContent = '导航'
      pinnedLinks.append(navBtn)
      host.hidden = host.children.length === 0
      lastCanvasLinksSig = canvasTopLinksStateSig(widthClass)
      lastCanvasLinksHost = host
      lastCanvasPinnedHost = pinnedLinks
      lastCanvasSourceNodes = new Set(freshLinks)
    }
    function ejectExtra(node) {
      if (extrasHomes.has(node)) { restoreNode(node, extrasHomes.get(node), 'lsb-shell-extra-link'); extrasHomes.delete(node) }
      else node.remove()
    }
    function adoptTopExtras(host) {
      if (!(host instanceof Element)) return
      captureRetiredTopExtras()
      migrateCachedNodeExtras()
      for (const a of [...host.querySelectorAll('a[href]')]) {
        const label = extraLabel(a)
        if (isRetiredTopExtra(a, a.href, label) || isJunkExtra(a.href, label)) ejectExtra(a)
      }
      const have = new Set([...host.querySelectorAll('a[href]')].map((a) => a.href))
      const seen = new Set()
      for (const a of gatherTopAnchors(findBodyTop())) {
        const label = extraLabel(a)
        if (!label || isRetiredTopExtra(a, a.href, label) || isJunkExtra(a.href, label)) continue
        let abs
        try { abs = new URL(a.href, location.href).href } catch { continue }
        if (seen.has(abs)) continue
        seen.add(abs)
        if (host.contains(a)) continue
        if (have.has(a.href)) { a.remove(); continue }
        extrasHomes.set(a, { parent: a.parentNode, next: a.nextSibling })
        a.classList.add('lsb-shell-extra-link')
        host.append(a)
        have.add(a.href)
      }
      for (const item of store.get('topExtras') || []) {
        if (!item?.href || !item.label || isRetiredTopExtra(null, item.href, item.label) || isJunkExtra(item.href, item.label)) continue
        let abs
        try { abs = new URL(item.href, location.href).href } catch { continue }
        if (have.has(abs)) continue
        const a = document.createElement('a')
        a.setAttribute('href', item.href)
        a.textContent = item.label
        a.className = 'lsb-shell-extra-link'
        a.setAttribute('data-lsb-extra-keep', '1')
        host.append(a)
        have.add(abs)
      }
      const semantic = 'a, button, input, select, textarea, summary, [role], [tabindex], [contenteditable], [aria-label], [aria-labelledby], img[alt]'
      for (const node of [...host.childNodes]) {
        if (node.nodeType === 3 && /^\s*\d+\s*$/.test(node.textContent || '')) { node.remove(); continue }
        if (!(node instanceof Element)) continue
        const label = extraLabel(node)
        if (node.matches('a[href]') && (isRetiredTopExtra(node, node.getAttribute('href'), label) || isJunkExtra(node.getAttribute('href'), label))) { ejectExtra(node); continue }
        if (!node.matches(semantic) && !node.querySelector(semantic) && /^\d+$/.test((node.textContent || '').replace(/\s+/g, ''))) node.remove()
      }
      const links = [...host.querySelectorAll('a[href]')].filter((a) => !isRetiredTopExtra(a, a.getAttribute('href'), extraLabel(a)))
        .map((a) => ({ ...migratedExtraRows.get(a.href), href: a.getAttribute('href'), label: extraLabel(a) }))
        .filter((x) => x.href && x.label && !isJunkExtra(x.href, x.label))
      if (links.length) {
        const cached = store.get('topExtras') || []
        const preservedRows = cached.filter((item) => {
          if (!item?.href || !item.label) return false
          let migrated = false
          try { migrated = migratedExtraRows.has(new URL(item.href, location.href).href) } catch { /* noop */ }
          return (migrated && isPersonalExtra(item.href, item.label)) || (!isJunkExtra(item.href, item.label) && isRetiredTopExtra(null, item.href, item.label))
        })
        const preserved = new Set(preservedRows.map((item) => extraIdentity(item.href, item.label)))
        const next = [...preservedRows, ...links.filter((item) => !preserved.has(extraIdentity(item.href, item.label)))]
        if (JSON.stringify(next) !== JSON.stringify(cached)) store.set('topExtras', next)
      }
    }
    function restoreTopExtras() {
      for (const [a, home] of extrasHomes) {
        isRetiredTopExtra(a, a.href, extraLabel(a))
        restoreNode(a, home, 'lsb-shell-extra-link')
      }
      extrasHomes.clear()
    }
    function findChromeInDoc(className, requiredTag = '') {
      if (!document.body) return null
      let found = null
      const walk = (el) => {
        if (found) return
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
        if (tag === 'UL' && el.classList.contains('post-list')) return
        if (tag === 'LI' && el.classList.contains('post-item')) return
        if ((!requiredTag || tag === requiredTag) && el.classList.contains(className)) { found = el; return }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(document.body)
      return found
    }
    function adoptThemeToggle(host) {
      const modal = document.getElementById('color-scheme-modal')
      if (modal instanceof Element && modal.parentNode !== document.body) {
        if (!colorSchemeModalHome) colorSchemeModalHome = { parent: modal.parentNode, next: modal.nextSibling }
        modal.classList.add('lsb-shell-theme-modal')
        document.body.append(modal)
      }
      if (!(host instanceof Element)) return
      const top = findBodyTop()
      if (!host.getElementsByClassName('color-scheme-top-link').length) {
        const findScheme = (scope) => [...(scope?.getElementsByClassName('color-scheme-top-link') || [])].find((n) => n.tagName === 'A') || null
        const scheme = findScheme(top) || findChromeInDoc('color-scheme-top-link', 'A')
        if (scheme && !host.contains(scheme)) {
          if (!colorSchemeHome) colorSchemeHome = { parent: scheme.parentNode, next: scheme.nextSibling }
          scheme.classList.add('lsb-shell-theme-scheme')
          host.append(scheme)
        }
      }
      if (host.getElementsByClassName('dark-mode-control').length || (host.firstElementChild && host.querySelector('[data-themes-mode-toggle]'))) return
      let toggleNode = null
      if (typeof findMarkerNodes === 'function') {
        for (const n of findMarkerNodes('data-themes-mode-toggle')) { toggleNode = n; break }
      } else {
        toggleNode = document.querySelector('[data-themes-mode-toggle]')
      }
      const widget = top?.getElementsByClassName('dark-mode-control')[0] || findChromeInDoc('dark-mode-control') || toggleNode
      if (!widget || host.contains(widget)) return
      if (!themeToggleHome) themeToggleHome = { parent: widget.parentNode, next: widget.nextSibling }
      widget.classList.add('lsb-shell-theme-toggle')
      host.append(widget)
    }
    function restoreThemeToggle() {
      restoreNode(document.getElementsByClassName('lsb-shell-theme-toggle')[0], themeToggleHome, 'lsb-shell-theme-toggle')
      themeToggleHome = null
      restoreNode(document.getElementsByClassName('lsb-shell-theme-scheme')[0], colorSchemeHome, 'lsb-shell-theme-scheme')
      colorSchemeHome = null
      const modal = document.getElementsByClassName('lsb-shell-theme-modal')[0]
      if (modal instanceof Element && colorSchemeModalHome) restoreNode(modal, colorSchemeModalHome, 'lsb-shell-theme-modal')
      else modal?.classList.remove('lsb-shell-theme-modal')
      colorSchemeModalHome = null
    }
    function watchTopExtras() {
      if (extrasObs) return
      const top = findBodyTop()
      if (!top) return
      extrasObs = new MutationObserver(() => {
        const host = document.getElementById('lsb-shell')?.querySelector('[data-lsb-shell-extras]')
        if (host && isEnabled()) adoptTopExtras(host)
      })
      extrasObs.observe(top, { childList: true, subtree: true })
    }
    function stopExtrasWatch() { extrasObs?.disconnect(); extrasObs = null }
    return { renderCanvasTopLinks, restoreCanvasTopLinks, adoptTopExtras, restoreTopExtras, adoptThemeToggle, restoreThemeToggle, watchTopExtras, stopExtrasWatch }
  }
  // Owns the legacy topic timeline, scroll scheduling, and timeline performance sampling.
  function createSkinTimelineController({ window, document, getPage, getPostSelector, getScrollRoot, isEnabled, hasPerfProbe, emitPerf }) {
    const { performance, Date } = window
    const MOTION_EVENTS = ['transitionrun', 'transitionend', 'transitioncancel', 'animationstart', 'animationend', 'animationcancel']
    let timelineRaf = 0
    let windowListening = false
    let timelineEmitSec = -1
    let timelineEmitN = 0
    let timelineElement = null
    let timelineParts = null
    let active = false
    let postsCache = null
    let cachedSelector = ''
    let cachedRoute = ''
    let cachedPosts = new Set()
    let cachedLists = new Set()
    let postObserver = null
    let sizeObserver = null
    let prefix = null
    const motions = new Map()
    const timeElements = new Map()
    function clearPosts() {
      postsCache = null
      cachedPosts.clear(); cachedLists.clear(); timeElements.clear()
      prefix = null
      sizeObserver?.disconnect()
    }
    const routeKey = () => {
      const p = getPage()
      return `${p?.type}:${p?.id ?? ''}:${p?.page ?? ''}|${window.location.pathname}${window.location.search}`
    }
    function containsPost(node, removed = false) {
      if (node.nodeType !== 1) return false
      if (cachedPosts.has(node) || node.matches(cachedSelector)) return true
      if (!node.childElementCount) return false
      if (node.querySelector(cachedSelector)) return true
      if (removed) for (const post of cachedPosts) if (node.contains(post)) return true
      return false
    }
    function onPostMutations(records, schedule = true) {
      for (const target of motions.keys()) if (!target?.isConnected) motions.delete(target)
      if (schedule && timelineElement && (!timelineElement.isConnected || timelineElement.hidden || !isEnabled() || getPage()?.type !== 'topic')) {
        canUpdate()
        return
      }
      let changed = false
      for (const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement
        if (!target || timelineElement?.contains(target)) continue
        prefix = null
        const post = cachedPosts.has(target) ? target : target.closest?.('li.post-entry')
        const inPost = cachedPosts.has(post)
        if (record.type === 'childList') {
          if ([...record.addedNodes].some((n) => containsPost(n)) || [...record.removedNodes].some((n) => containsPost(n, true))) {
            postsCache = null; changed = true
          }
          if (inPost) { timeElements.delete(post); changed = true }
        } else if (record.type === 'attributes') {
          if ((record.attributeName === 'data-floor' && inPost) || (record.attributeName === 'class' && (cachedLists.has(target)
            || (target.tagName === 'UL' && target.querySelector(cachedSelector)) || cachedPosts.has(target) !== target.matches(cachedSelector)))) {
            postsCache = null; changed = true
          }
          if (inPost) {
            if (record.attributeName === 'class' || record.attributeName === 'data-performance-time') timeElements.delete(post)
            changed = true
          }
        } else if (inPost) changed = true
      }
      if (changed && schedule) scheduleTimeline()
    }
    function watchPosts() {
      if (postObserver || typeof window.MutationObserver !== 'function') return
      postObserver = new window.MutationObserver(onPostMutations)
      postObserver.observe(document.documentElement, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['class', 'data-floor', 'data-performance-time', 'hidden', 'style', 'open'],
      })
    }
    function topicPosts() {
      const sel = getPostSelector() || 'ul.topic-post-list > li.post-entry, ul.post-list > li.post-entry'
      const route = routeKey()
      if (sel !== cachedSelector || route !== cachedRoute) { clearPosts(); cachedSelector = sel; cachedRoute = route }
      if (postObserver) onPostMutations(postObserver.takeRecords(), false)
      if (!postsCache || !postObserver) {
        postsCache = [...document.querySelectorAll(sel)]
          .map((post, order) => { const f = Number(post.dataset?.floor); return { post, order, floor: Number.isFinite(f) && f > 0 ? f : 0 } })
          .sort((a, b) => a.floor - b.floor || a.order - b.order).map(({ post }) => post)
        cachedPosts = new Set(postsCache)
        cachedLists = new Set(postsCache.map((p) => p.parentElement))
        timeElements.clear()
        prefix = null
        sizeObserver?.disconnect()
        if (!sizeObserver && typeof window.ResizeObserver === 'function') sizeObserver = new window.ResizeObserver(invalidateGeometry)
        if (sizeObserver) for (const el of new Set([document.documentElement, ...cachedLists, ...cachedPosts])) sizeObserver.observe(el)
      }
      return postsCache
    }
    const scrollToPost = (post, block) => post?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: block || 'start',
    })
    function bindTimeline(timeline) {
      if (timeline.dataset.bound) return
      timeline.dataset.bound = '1'
      timeline.querySelector('.lsb-shell-edge[data-timeline-edge="start"]').addEventListener('click', () => { if (canUpdate(timeline)) scrollToPost(topicPosts()[0], 'start') })
      timeline.querySelector('.lsb-shell-edge[data-timeline-edge="end"]').addEventListener('click', () => { if (canUpdate(timeline)) scrollToPost(topicPosts().at(-1), 'center') })
      timeline.querySelector('.lsb-shell-track').addEventListener('click', (event) => {
        if (!canUpdate(timeline)) return
        const posts = topicPosts()
        if (!posts.length) return
        const rect = event.currentTarget.getBoundingClientRect()
        const ratio = rect.height > 0 ? Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) : 0
        scrollToPost(posts[Math.round(ratio * Math.max(0, posts.length - 1))], 'center')
      })
    }
    function ensureTimeline(shellEl) {
      let timeline = document.getElementById('lsb-shell-timeline')
      if (timeline && !shellEl.contains(timeline)) timeline = shellEl.querySelector('#lsb-shell-timeline')
      if (!isEnabled() || getPage()?.type !== 'topic') {
        unbindWindow()
        if (timeline && !timeline.hidden) timeline.hidden = true
        return null
      }
      active = true
      timelineElement = timeline
      watchPosts()
      if (!topicPosts().length) {
        unbindWindow()
        if (timeline && !timeline.hidden) timeline.hidden = true
        return null
      }
      if (!timeline) {
        timeline = document.createElement('nav')
        timeline.id = 'lsb-shell-timeline'
        timeline.setAttribute('aria-label', '楼层')
        timeline.innerHTML =
          '<button type="button" class="lsb-shell-edge" data-timeline-edge="start">主帖</button>' +
          '<div class="lsb-shell-now"><strong data-timeline-current>主帖</strong><span data-timeline-date></span></div>' +
          '<button type="button" class="lsb-shell-track" data-timeline-track role="scrollbar" aria-label="楼层轨道" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="lsb-shell-thumb" aria-hidden="true"></span></button>' +
          '<div data-timeline-total></div><button type="button" class="lsb-shell-edge" data-timeline-edge="end">最新</button>'
        shellEl.append(timeline)
        bindTimeline(timeline)
        timelineParts = null
      }
      if (timelineElement !== timeline || !timelineParts) {
        timelineElement = timeline
        timelineParts = {
          current: timeline.querySelector('[data-timeline-current]'),
          date: timeline.querySelector('[data-timeline-date]'),
          total: timeline.querySelector('[data-timeline-total]'),
          track: timeline.querySelector('.lsb-shell-track'),
        }
      }
      if (timeline.hidden) timeline.hidden = false
      return timeline
    }
    function canUpdate(timeline = timelineElement) {
      if (!active || !timeline || timeline !== timelineElement) return false
      if (!timeline.isConnected || timeline.hidden || !isEnabled() || getPage()?.type !== 'topic') {
        const shouldHide = !isEnabled() || getPage()?.type !== 'topic'
        unbindWindow()
        if (shouldHide && !timeline.hidden) timeline.hidden = true
        return false
      }
      return true
    }
    function currentTimelinePost(posts) {
      if (!posts.length) return { post: null, index: 0 }
      if (posts.length === 1) return { post: posts[0], index: 0 }
      const root = getScrollRoot?.()
      const offset = Math.max(56, root?.getBoundingClientRect().top || 0)
      const y = Number(root?.scrollTop ?? window.scrollY ?? 0)
      let index = -1, maximum = -Infinity, witness = null
      if (prefix && prefix.posts === posts && prefix.root === root && !motions.size) {
        const top = prefix.witness.getBoundingClientRect().top
        if (Math.abs(top - (prefix.maximum - y + prefix.y)) < 0.5 && top <= offset) { index = prefix.index; maximum = top; witness = prefix.witness }
      }
      for (let i = index + 1; i < posts.length; i += 1) {
        const top = posts[i].getBoundingClientRect().top
        if (top <= offset) { index = i; if (top > maximum) { maximum = top; witness = posts[i] } }
        else break
      }
      prefix = sizeObserver && postObserver && witness && !motions.size ? { posts, root, index, maximum, witness, y } : null
      index = Math.max(0, index)
      return { post: posts[index], index }
    }
    const invalidateGeometry = () => { prefix = null; scheduleTimeline() }
    function onMotion(event) {
      if (!active || timelineElement?.contains(event.target)) return
      const key = `${event.type.startsWith('transition') ? 't' : 'a'}:${event.propertyName || event.animationName || ''}`
      if (event.type === 'transitionrun' || event.type === 'animationstart') {
        if (!motions.has(event.target)) motions.set(event.target, new Set())
        motions.get(event.target).add(key)
      } else {
        motions.get(event.target)?.delete(key)
        if (!motions.get(event.target)?.size) motions.delete(event.target)
      }
      invalidateGeometry()
    }
    function updateTimelineBody() {
      if (!canUpdate()) return
      const timeline = timelineElement
      const posts = topicPosts()
      if (!posts.length) { timeline.hidden = true; unbindWindow(); return }
      const { post, index } = currentTimelinePost(posts)
      const floor = Number(post?.dataset?.floor)
      const progress = posts.length > 1 ? (index / (posts.length - 1)) * 100 : 0
      const progressText = `${progress}%`
      if (!timeElements.has(post)) timeElements.set(post, post.querySelector('time, span[data-performance-time], .post-time'))
      const date = (timeElements.get(post)?.textContent || '').trim().slice(0, 24)
      const current = Number.isFinite(floor) && floor > 1 ? `#${floor}` : '主帖'
      const total = `${Math.max(0, posts.length - 1)} 条回复`
      if (timeline.style.getPropertyValue('--lsb-timeline-progress') !== progressText) timeline.style.setProperty('--lsb-timeline-progress', progressText)
      if (timelineParts.current.textContent !== current) timelineParts.current.textContent = current
      if (timelineParts.date.textContent !== date) timelineParts.date.textContent = date
      if (timelineParts.total.textContent !== total) timelineParts.total.textContent = total
      const value = String(Math.round(progress))
      if (timelineParts.track.getAttribute('aria-valuenow') !== value) timelineParts.track.setAttribute('aria-valuenow', value)
    }
    function updateTimeline() {
      timelineRaf = 0
      if (!hasPerfProbe()) { updateTimelineBody(); return }
      const t0 = performance.now()
      try { updateTimelineBody() } finally {
        const ms = performance.now() - t0
        if (ms >= 8) {
          const sec = Math.floor(Date.now() / 1000)
          if (sec !== timelineEmitSec) { timelineEmitSec = sec; timelineEmitN = 0 }
          if (timelineEmitN < 2) { timelineEmitN += 1; emitPerf('timeline.update', ms) }
        }
      }
    }
    function scheduleTimeline() {
      if (!active || timelineRaf) return
      timelineRaf = typeof window.requestAnimationFrame === 'function' ? window.requestAnimationFrame.call(window, updateTimeline)
        : window.setTimeout(updateTimeline, 16)
    }
    const onPostLoad = (event) => { if (cachedPosts.has(event.target?.closest?.('li.post-entry'))) invalidateGeometry() }
    function bindWindow() {
      if (!active || windowListening) return
      windowListening = true
      window.addEventListener('scroll', scheduleTimeline, { passive: true })
      window.addEventListener('resize', invalidateGeometry)
      document.addEventListener('load', onPostLoad, true)
      for (const name of MOTION_EVENTS) document.addEventListener(name, onMotion, true)
      document.fonts?.addEventListener?.('loadingdone', invalidateGeometry)
    }
    function cancelPending() {
      if (!timelineRaf) return
      ;(window.cancelAnimationFrame || window.clearTimeout).call(window, timelineRaf)
      timelineRaf = 0
    }
    function unbindWindow() {
      if (windowListening) {
        windowListening = false
        window.removeEventListener('scroll', scheduleTimeline)
        window.removeEventListener('resize', invalidateGeometry)
        document.removeEventListener('load', onPostLoad, true)
        for (const name of MOTION_EVENTS) document.removeEventListener(name, onMotion, true)
        document.fonts?.removeEventListener?.('loadingdone', invalidateGeometry)
      }
      cancelPending()
      postObserver?.disconnect()
      postObserver = null
      active = false
      clearPosts()
      timelineElement = timelineParts = sizeObserver = null
      motions.clear()
      cachedSelector = cachedRoute = ''
    }
    return { ensure: ensureTimeline, schedule: scheduleTimeline, bind: bindWindow, unbind: unbindWindow, cancelPending }
  }
  // Owns canvas text selection, native context actions, and dismissal lifecycle.
  function createSkinSelectionController({ window, document, ui, getPill, getSurfaceHost, getActiveSheet, restoreFocus, getViewport, nextZIndex }) {
    const { Element, HTMLElement, SVGElement, navigator } = window
    let bound = false, handler = null, selectionPost = null, selectionText = '', dismissTimer = 0
    const ACTIONS = {
      reply: ['.reply-box', '.post-reply', '[data-reply-action]', '.reply-panel textarea[name="body"]', '.reply-panel textarea', 'textarea[name="body"]', '.btn-post[href="#reply"]'],
      quote: ['.quote-reply', '[data-quote-action]', 'a[href="#reply"]'],
      favorite: ['.favorite-action', '[data-favorite-action]', '.topic-favorites-action .fav-btn', '.topic-favorites-action button'],
    }
    function close(restore = false) {
      const pill = getPill()
      if (pill) {
        pill.hidden = true
        pill.setAttribute('aria-hidden', 'true')
        pill.setAttribute('data-canvas-surface-state', 'closed')
      }
      selectionPost = null; selectionText = ''
      if (dismissTimer) { window.clearTimeout(dismissTimer); dismissTimer = 0 }
      if (restore) restoreFocus()
    }
    function act(action) {
      const post = selectionPost, text = selectionText
      if (!(post instanceof Element)) return
      if (ACTIONS[action]) {
        for (const sel of ACTIONS[action]) {
          const target = post.querySelector(sel) || document.querySelector(sel)
          if (target instanceof HTMLElement || target instanceof SVGElement) { target.click?.(); target.focus?.(); return }
        }
        return
      }
      if (action === 'copy' && text) {
        try {
          if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(text)
          else {
            const area = document.createElement('textarea')
            area.value = text; area.setAttribute('aria-hidden', 'true'); area.style.cssText = 'position:fixed;left:-9999px;top:0'
            document.body.append(area); area.select(); document.execCommand?.('copy'); area.remove()
          }
          ui.toast?.('已复制选中文本', { type: 'success' })
        } catch { ui.toast?.('复制失败，请手动选择文本', { type: 'error' }) }
      }
    }
    function showPill(post, range) {
      const pill = getPill()
      if (!(pill instanceof Element) || !(post instanceof Element)) return
      const text = String(window.getSelection?.()?.toString?.() || '').trim()
      if (!text) return close()
      const rect = range?.getBoundingClientRect?.() || post.getBoundingClientRect?.()
      selectionPost = post; selectionText = text.slice(0, 2000)
      pill.hidden = false
      pill.setAttribute('aria-hidden', 'false')
      pill.style.zIndex = String(8020 + nextZIndex())
      const vp = getViewport(), box = pill.getBoundingClientRect?.()
      const w = Math.min(260, Math.max(180, box?.width || 220)), h = Math.max(36, box?.height || 42)
      pill.style.left = `${Math.round(Math.min(Math.max(8, Number(rect?.left || 0)), Math.max(8, vp.width - w - 8)))}px`
      pill.style.top = `${Math.round(Math.min(Math.max(8, Number(rect?.bottom || 0) + 8), Math.max(8, vp.height - h - 8)))}px`
      pill.style.right = pill.style.bottom = 'auto'
      if (dismissTimer) window.clearTimeout(dismissTimer)
      dismissTimer = window.setTimeout(() => { dismissTimer = 0; if (!pill.matches(':focus-within')) close() }, 8000)
    }
    function sync() {
      if (!getSurfaceHost() || getActiveSheet() === 'context-pill') return
      const sel = window.getSelection?.()
      const text = String(sel?.toString?.() || '').trim()
      const node = sel?.anchorNode
      const post = (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('.post-entry, .post-item')
      if (!text || !(post instanceof Element) || !document.documentElement.contains(post)) {
        if (!getPill()?.matches(':focus-within')) close()
        return
      }
      showPill(post, sel.getRangeAt?.(0))
    }
    function bind() {
      if (bound) return
      bound = true
      handler = () => (window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0)))(sync)
      document.addEventListener('selectionchange', handler, { passive: true })
      document.addEventListener('pointerup', handler, { passive: true })
    }
    function unbind() {
      if (!bound) return
      bound = false
      if (handler) { document.removeEventListener('selectionchange', handler); document.removeEventListener('pointerup', handler) }
      handler = null; close()
    }
    return { close, act, bind, unbind }
  }
  // Coordinates canvas appearance controls with the existing config and media controllers.
  function createSkinAppearanceController({
    window, document, ui, configController, mediaController,
    getSurfaceHost, getSurface, getShell, locationText,
    saveState, applyTokens, syncMedia, applySurfaceModes,
  }) {
    const { Element } = window
    const PRESET_LABELS = { 'native-site': 'D 原生站点', 'balanced-glass': 'A 平衡玻璃', 'immersive-video': 'B 沉浸视频', 'static-readable': 'C 静态可读' }
    const sheetRefs = new WeakMap()
    function getSheetRefs(sheet) {
      if (!(sheet instanceof Element)) return null
      let refs = sheetRefs.get(sheet)
      if (!refs) {
        refs = {
          status: sheet.querySelector('[data-canvas-appearance-status]'),
          presets: [...sheet.querySelectorAll('[data-canvas-preset]')],
          backgrounds: [...sheet.querySelectorAll('[data-canvas-background]')],
          controls: [...sheet.querySelectorAll('[data-canvas-appearance]')],
          mediaInputs: [...sheet.querySelectorAll('[data-canvas-media-file]')],
          saveBtn: sheet.querySelector('[data-canvas-save-appearance]'),
          resetAppearanceBtn: sheet.querySelector('[data-canvas-reset-appearance]'),
          resetLayoutBtn: sheet.querySelector('[data-canvas-reset-layout]'),
        }
        sheetRefs.set(sheet, refs)
      }
      return refs
    }
    function canvasSyncAppearance(feedback = '') {
      if (!(getSurfaceHost() instanceof Element)) return
      const appearance = configController.effective?.appearance || {}
      const refs = getSheetRefs(getSurface('appearance-sheet'))
      if (refs) {
        const preset = configController.effective?.preset || 'balanced-glass'
        const nextStatus = feedback || `当前预设：${PRESET_LABELS[preset] || PRESET_LABELS['balanced-glass']}`
        if (refs.status && refs.status.textContent !== nextStatus) refs.status.textContent = nextStatus
        for (const btn of refs.presets) {
          const pressed = btn.getAttribute('data-canvas-preset') === preset ? 'true' : 'false'
          if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed)
        }
        const rawBg = String(appearance.background || 'static')
        const bgMode = rawBg === 'image' ? 'image' : rawBg === 'video' ? 'video' : 'original'
        for (const btn of refs.backgrounds) {
          const pressed = btn.getAttribute('data-canvas-background') === bgMode ? 'true' : 'false'
          if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed)
        }
        for (const input of refs.controls) {
          const key = input.getAttribute('data-canvas-appearance')
          if (!key || document.activeElement === input || appearance[key] == null) continue
          const val = String(appearance[key])
          if (input.value !== val) input.value = val
        }
      }
      const siteSummary = getSurface('site-card')?.querySelector('[data-canvas-site-summary]')
      if (siteSummary) {
        const text = `${configController.siteKey.replace(/^https?:\/\//, '')} · ${locationText()}`
        if (siteSummary.textContent !== text) siteSummary.textContent = text
      }
      const shell = getShell()
      if (shell) {
        const nextOpacity = String(appearance.opacity ?? .72)
        if (shell._lsbCanvasOpacity !== nextOpacity) {
          shell.style.setProperty('--lsb-canvas-current-opacity', nextOpacity)
          shell._lsbCanvasOpacity = nextOpacity
        }
      }
    }
    const refreshAll = () => { applyTokens(); canvasSyncAppearance(); syncMedia() }
    function canvasSaveAppearance() {
      if (!configController.state) return
      const refs = getSheetRefs(getSurface('appearance-sheet'))
      for (const input of refs?.controls || []) {
        const key = input.getAttribute('data-canvas-appearance')
        if (key && String(configController.effective?.appearance?.[key] ?? '') !== String(input.value ?? '')) {
          configController.setAppearance(key, input.value, { defer: true })
        }
      }
      saveState(); refreshAll(); canvasSyncAppearance('\u5916\u89c2\u5df2\u4fdd\u5b58')
    }
    async function canvasSaveMediaFile(kind, file) {
      if (!file || !ui.shellMedia?.validateMediaFile) return
      if (!ui.shellMedia.validateMediaFile(file, { kind }).ok) {
        ui.toast?.(kind === 'video' ? '视频文件超过 50MB 或类型不受支持' : kind === 'image' ? '图片文件超过 20MB 或类型不受支持' : '字体文件超过 10MB 或类型不受支持', { type: 'error' })
        return
      }
      try {
        const key = await mediaController.saveFile(kind, file)
        if (!configController.setMediaKey(kind, key)) return
        canvasSyncAppearance(); syncMedia()
        ui.toast?.('本地资源已保存并应用', { type: 'success' })
      } catch (error) { if (error?.name !== 'AbortError') ui.toast?.('本地资源保存失败，已保留当前外观', { type: 'error' }) }
    }
    function bindOnce(el, event, fn) {
      if (!el || el.dataset.canvasBound === '1') return
      el.dataset.canvasBound = '1'
      el.addEventListener(event, fn)
    }
    function bindAppearanceControls() {
      const sheet = getSurface('appearance-sheet')
      if (!(sheet instanceof Element) || sheet.dataset.appearanceControlsBound === '1') return
      sheet.dataset.appearanceControlsBound = '1'
      const refs = getSheetRefs(sheet)
      if (!refs) return
      for (const btn of refs.presets) bindOnce(btn, 'click', () => { if (configController.choosePreset(btn.getAttribute('data-canvas-preset'))) refreshAll() })
      for (const btn of refs.backgrounds) bindOnce(btn, 'click', () => { if (configController.setBackgroundMode(btn.getAttribute('data-canvas-background'))) { canvasSyncAppearance(); syncMedia() } })
      for (const input of refs.controls) bindOnce(input, input.type === 'range' ? 'input' : 'change', () => { if (configController.setAppearance(input.getAttribute('data-canvas-appearance'), input.value)) refreshAll() })
      for (const input of refs.mediaInputs) bindOnce(input, 'change', () => { void canvasSaveMediaFile(input.getAttribute('data-canvas-media-file'), input.files?.[0]).finally(() => { input.value = '' }) })
      bindOnce(refs.saveBtn, 'click', canvasSaveAppearance)
      bindOnce(refs.resetAppearanceBtn, 'click', () => { if (configController.resetAppearance()) refreshAll() })
      bindOnce(refs.resetLayoutBtn, 'click', () => { if (configController.resetLayout()) applySurfaceModes() })
    }
    return { sync: canvasSyncAppearance, bind: bindAppearanceControls }
  }
  // Owns canvas surface geometry and pointer/keyboard layout interactions.
  function createSkinSurfaceLayoutController({
    window, configController, getSurfaceHost, getSurface, getViewport, stateApi,
    persistRect, setSiteStatusExpanded, syncSiteSidebar, nextZIndex, closeSurface,
  }) {
    const { Element, HTMLElement } = window
    const { CANVAS_DEFAULT_SURFACES, resolveSurfaceMode, clampSurfaceRect } = stateApi
    let canvasDragState = null
    let canvasDragRaf = 0
    function canvasSurfaceRect(surface) {
      if (!(surface instanceof Element)) return { x: 0, y: 0, width: 320, height: 240 }
      const rect = surface.getBoundingClientRect?.()
      const parse = (value, fallback) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback
      return {
        x: parse(rect?.left, parseFloat(surface.style.left) || 0),
        y: parse(rect?.top, parseFloat(surface.style.top) || 0),
        width: parse(rect?.width, parseFloat(surface.style.width) || 420),
        height: parse(rect?.height, parseFloat(surface.style.height) || 560),
      }
    }
    function canvasApplySurfaceModes() {
      if (!(getSurfaceHost() instanceof Element)) return
      for (const id of ['site-card', 'evidence-card']) {
        const surface = getSurface(id)
        if (!(surface instanceof Element)) continue
        const mode = resolveSurfaceMode(configController.widthClass, id)
        surface.dataset.surfaceMode = mode
        const resizeHandle = surface.querySelector('[data-canvas-resize-handle]')
        if (resizeHandle instanceof HTMLElement) resizeHandle.hidden = mode === 'rail'
        const stored = configController.effective?.layout?.[configController.widthClass]?.[id]
        if (mode === 'floating') {
          const viewport = getViewport()
          const key = id === 'site-card' ? 'siteCard' : 'evidenceCard'
          const configured = configController.effective?.surfaceDefaults?.[key] || CANVAS_DEFAULT_SURFACES[key] || {}
          const w = Number(configured.width) || 420
          const rect = clampSurfaceRect(stored || { x: Math.max(0, viewport.width - Math.max(240, w) - 24), y: 88, width: w, height: Number(configured.height) || 560 }, viewport, { width: 240, height: 160 })
          surface.style.left = `${rect.x}px`
          surface.style.top = `${rect.y}px`
          surface.style.width = `${rect.width}px`
          if (id === 'site-card' && !stored) surface.style.removeProperty('height')
          else surface.style.height = `${rect.height}px`
          surface.style.right = surface.style.bottom = 'auto'
        } else {
          for (const prop of ['left', 'top', 'width', 'height', 'right', 'bottom']) surface.style.removeProperty(prop)
          if (mode === 'rail') {
            const statusOwnsSiteCard = id === 'site-card' && configController.widthClass === 'wide'
            surface.hidden = statusOwnsSiteCard
            surface.setAttribute('aria-hidden', String(statusOwnsSiteCard))
            surface.setAttribute('data-canvas-surface-state', statusOwnsSiteCard ? 'closed' : 'open')
          }
        }
      }
      const statusHost = getSurface('site-status')?.querySelector('[data-canvas-site-status-host]')
      if (statusHost instanceof Element && configController.widthClass !== 'wide') setSiteStatusExpanded(statusHost, false, false)
      if (configController.widthClass === 'wide') syncSiteSidebar()
    }
    function canvasEndDrag(commit = true) {
      const state = canvasDragState
      if (!state) return
      if (canvasDragRaf) { (window.cancelAnimationFrame || window.clearTimeout)(canvasDragRaf); canvasDragRaf = 0 }
      window.removeEventListener('pointermove', state.move)
      window.removeEventListener('pointerup', state.up)
      window.removeEventListener('pointercancel', state.cancel)
      state.surface.removeAttribute('data-canvas-dragging')
      const resize = state.kind === 'resize'
      const finalRect = clampSurfaceRect({
        ...state.start,
        x: state.start.x + (resize ? 0 : state.dx), y: state.start.y + (resize ? 0 : state.dy),
        width: state.start.width + (resize ? state.dx : 0), height: state.start.height + (resize ? state.dy : 0),
      }, getViewport(), { width: 320, height: 220 })
      state.surface.style.transform = ''
      if (commit) {
        state.surface.style.left = `${finalRect.x}px`
        state.surface.style.top = `${finalRect.y}px`
        if (resize) { state.surface.style.width = `${finalRect.width}px`; state.surface.style.height = `${finalRect.height}px` }
        persistRect(state.id, finalRect)
      } else {
        state.surface.style.left = `${state.start.x}px`
        state.surface.style.top = `${state.start.y}px`
        if (resize) {
          if (state.styleWidth) state.surface.style.width = state.styleWidth; else state.surface.style.removeProperty('width')
          if (state.styleHeight) state.surface.style.height = state.styleHeight; else state.surface.style.removeProperty('height')
        }
      }
      state.surface.releasePointerCapture?.(state.pointerId)
      canvasDragState = null
    }
    function startPointer(event, surface, kind) {
      if (!(surface instanceof Element) || surface.dataset.surfaceMode !== 'floating' || (event.button != null && event.button !== 0)) return
      if (kind === 'drag' && event.target?.closest?.('[data-canvas-close],button,input,textarea,select,a')) return
      const pointerId = event.pointerId
      const state = {
        id: surface.getAttribute('data-surface') || '', surface, start: canvasSurfaceRect(surface),
        styleWidth: surface.style.width, styleHeight: surface.style.height, dx: 0, dy: 0, pointerId, kind,
        move: null, up: () => canvasEndDrag(true), cancel: () => canvasEndDrag(false),
      }
      state.move = (moveEvent) => {
        if (pointerId != null && moveEvent.pointerId != null && moveEvent.pointerId !== pointerId) return
        state.dx = Number(moveEvent.clientX || 0) - Number(event.clientX || 0)
        state.dy = Number(moveEvent.clientY || 0) - Number(event.clientY || 0)
        if (canvasDragRaf) return
        canvasDragRaf = (window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0)))(() => {
          canvasDragRaf = 0
          if (kind === 'resize') {
            surface.style.width = `${Math.max(1, Math.round(state.start.width + state.dx))}px`
            surface.style.height = `${Math.max(1, Math.round(state.start.height + state.dy))}px`
          } else surface.style.transform = `translate3d(${Math.round(state.dx)}px,${Math.round(state.dy)}px,0)`
        })
      }
      canvasDragState = state
      surface.dataset.canvasDragging = 'true'
      surface.setPointerCapture?.(pointerId)
      window.addEventListener('pointermove', state.move)
      window.addEventListener('pointerup', state.up, { once: true })
      window.addEventListener('pointercancel', state.cancel, { once: true })
      event.preventDefault?.()
    }
    function canvasKeyboardMove(event, surface) {
      if (!(surface instanceof Element) || surface.dataset.surfaceMode !== 'floating') return
      const id = surface.getAttribute('data-surface') || ''
      if (event.key === 'Home') { surface.style.zIndex = String(8010 + nextZIndex()); event.preventDefault(); return }
      if (event.key === 'End') { surface.style.zIndex = '8000'; event.preventDefault(); return }
      if (event.key === 'Escape') { closeSurface(id); return }
      const deltas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
      if (!deltas) return
      event.preventDefault()
      const step = event.shiftKey ? 16 : 8
      const next = { ...canvasSurfaceRect(surface) }
      if (event.shiftKey) { next.width += deltas[0] * step; next.height += deltas[1] * step }
      else { next.x += deltas[0] * step; next.y += deltas[1] * step }
      const clean = clampSurfaceRect(next, getViewport(), { width: 320, height: 220 })
      surface.style.left = `${clean.x}px`
      surface.style.top = `${clean.y}px`
      persistRect(id, clean)
    }
    return {
      applyModes: canvasApplySurfaceModes, endDrag: canvasEndDrag,
      beginDrag: (e, s) => startPointer(e, s, 'drag'), beginResize: (e, s) => startPointer(e, s, 'resize'),
      keyboardMove: canvasKeyboardMove,
      get dragging() { return !!canvasDragState },
    }
  }
  // Owns canvas scroll targets, frame scheduling, and window listener lifecycle.
  function createSkinCanvasScrollController({
    window, document, getSurface, getViewport, isAsideWide, getContentScroller,
    syncScrollBridge, updateProfileScroll, applyPageClass, applySurfaceModes,
  }) {
    const { Element } = window
    let canvasScrollBound = false, canvasScrollLast = 0, canvasScrollRaf = 0
    let canvasScrollHandler = null, canvasResizeHandler = null, canvasScrollTarget = null
    const canvasScrollY = () => canvasScrollTarget instanceof Element ? Number(canvasScrollTarget.scrollTop || 0)
      : Number(window.scrollY || document.documentElement?.scrollTop || 0)
    function canvasScrollSync() {
      canvasScrollRaf = 0
      const y = canvasScrollY(), status = getSurface('top-status')
      if (!status) return
      const previous = canvasScrollLast
      canvasScrollLast = y
      if (y > previous + 4 || y < previous - 4 || y <= 48) {
        const nextCompact = y > previous + 4 && y > 56 ? 'true' : 'false'
        if (status.dataset.compact !== nextCompact) status.dataset.compact = nextCompact
      }
      updateProfileScroll(y, previous)
    }
    function findNonDescending(root, className) {
      let found = null
      const walk = (el) => {
        if (found) return
        const tag = el.tagName
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
        if (tag === 'UL' && el.classList.contains('post-list')) return
        if (tag === 'LI' && el.classList.contains('post-item')) return
        if (el.classList.contains(className)) { found = el; return }
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      for (let c = root.firstElementChild; c && !found; c = c.nextElementSibling) walk(c)
      return found
    }
    function findMainPanel(container) {
      for (let child = container.firstElementChild; child; child = child.nextElementSibling) {
        if (child.classList.contains('home-shell')) {
          const mp = findNonDescending(child, 'main-panel')
          if (mp instanceof Element) return mp
        } else if (child.classList.contains('forum-enhancements-page-content')) {
          const mp = findMainPanel(child)
          if (mp) return mp
        }
      }
      return null
    }
    function canvasPanelScrollRoot() {
      const root = document.documentElement, cl = root.classList
      const canvasMode = cl.contains('lsb-canvas-mode')
      if (!cl.contains('lsb-skin-shell-on')) return null
      const home = cl.contains('lsb-skin-shell-home'), topic = cl.contains('lsb-skin-shell-topic')
      if (!home && !topic) return null
      if (canvasMode) {
        if (!cl.contains(home ? 'lsb-canvas-page-home' : 'lsb-canvas-page-topic') || getViewport().width < 700) return null
        for (let child = document.body?.firstElementChild; child; child = child.nextElementSibling) {
          if (child.classList.contains('lsb-canvas-content-root')) {
            const mp = findMainPanel(child)
            if (mp) return mp
          }
        }
        const cr = document.body ? findNonDescending(document.body, 'lsb-canvas-content-root') : null
        return cr ? findMainPanel(cr) : null
      }
      if (!isAsideWide()) return null
      for (let child = document.body?.firstElementChild; child; child = child.nextElementSibling) {
        if (child.tagName === 'MAIN' && child.classList.contains('wrap')) {
          const hs = findNonDescending(child, 'home-shell')
          const mp = hs ? findNonDescending(hs, 'main-panel') : null
          if (mp instanceof Element) return mp
        }
      }
      return null
    }
    const canvasHomeScrollRoot = () => document.documentElement.classList.contains('lsb-skin-shell-home') ? canvasPanelScrollRoot() : null
    const canvasScrollRoot = () => canvasPanelScrollRoot() || (getContentScroller() instanceof Element ? getContentScroller() : null)
    function canvasSyncScrollTarget() {
      const next = canvasScrollRoot()
      syncScrollBridge(next)
      if (next === canvasScrollTarget) return
      const prev = canvasScrollTarget
      const carry = !(prev instanceof Element) && next instanceof Element
      const carryX = carry ? Number(window.scrollX || document.documentElement?.scrollLeft || 0) : 0
      const carryY = carry ? Number(window.scrollY || document.documentElement?.scrollTop || 0) : 0
      if (prev instanceof Element && canvasScrollHandler) prev.removeEventListener('scroll', canvasScrollHandler)
      canvasScrollTarget = next
      if (canvasScrollTarget instanceof Element) {
        if (carryX > 0 && Number(canvasScrollTarget.scrollLeft || 0) === 0) canvasScrollTarget.scrollLeft = carryX
        if (carryY > 0 && Number(canvasScrollTarget.scrollTop || 0) === 0) canvasScrollTarget.scrollTop = carryY
        if (canvasScrollHandler) canvasScrollTarget.addEventListener('scroll', canvasScrollHandler, { passive: true })
      }
      canvasScrollLast = canvasScrollY()
    }
    function canvasScheduleScroll() {
      if (!canvasScrollRaf) canvasScrollRaf = (window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0)))(canvasScrollSync)
    }
    function canvasBindWindow() {
      if (canvasScrollBound) return
      canvasScrollBound = true
      canvasScrollHandler = canvasScheduleScroll
      canvasResizeHandler = () => { applyPageClass(); applySurfaceModes(); canvasScheduleScroll() }
      window.addEventListener('scroll', canvasScrollHandler, { passive: true })
      window.addEventListener('resize', canvasResizeHandler)
      canvasSyncScrollTarget()
      canvasScrollLast = canvasScrollY()
      updateProfileScroll(canvasScrollLast, canvasScrollLast)
    }
    function canvasUnbindWindow() {
      if (!canvasScrollBound) return
      canvasScrollBound = false
      if (canvasScrollHandler) window.removeEventListener('scroll', canvasScrollHandler)
      if (canvasResizeHandler) window.removeEventListener('resize', canvasResizeHandler)
      canvasScrollTarget?.removeEventListener('scroll', canvasScrollHandler)
      canvasScrollHandler = canvasResizeHandler = canvasScrollTarget = null
      if (canvasScrollRaf) { (window.cancelAnimationFrame || window.clearTimeout)(canvasScrollRaf); canvasScrollRaf = 0 }
    }
    return {
      homeRoot: canvasHomeScrollRoot, root: canvasScrollRoot, syncTarget: canvasSyncScrollTarget,
      schedule: canvasScheduleScroll, bind: canvasBindWindow, unbind: canvasUnbindWindow,
      get bound() { return canvasScrollBound }, get target() { return canvasScrollTarget },
    }
  }
  // Compatibility stub: windowed shell mode is retired (`enabled()` is always false).
  function createSkinWindowController({ window, document, contentController } = {}) {
    const externalViews = new Map()
    const registry = []
    const workspace = (el = document?.getElementById?.('lsb-shell')) => el?.querySelector?.('[data-lsb-shell-workspace]') || null
    const viewport = (ws) => ({
      width: Math.max(1, Number(ws?.clientWidth || window?.innerWidth || document?.documentElement?.clientWidth || 1)),
      height: Math.max(1, Number(ws?.clientHeight || (window?.innerHeight || document?.documentElement?.clientHeight || 1) - 48)),
    })
    return {
      enabled: () => false,
      workspace,
      viewport,
      host: () => null,
      focus: () => false,
      arrange: () => null,
      reset: () => null,
      unbind() {},
      mount() {},
      unmount() { contentController?.release?.() },
      get layout() { return null },
      get registry() { return registry },
      get externalViews() { return externalViews },
    }
  }
  // Owns the canvas host, panel presentation and delegated interactions.
  function createSkinCanvasHostController({ window, document, configController, pluginCatalog, siteCardsController, hooks }) {
    const { Element, HTMLElement, MutationObserver, history, queueMicrotask } = window
    const h = hooks
    const PAGE_NAMES = ['home', 'forum', 'topic', 'user', 'settings', 'page']
    const STATE_LABELS = { disabled: '已停用', skipped: '当前页面未启用', error: '异常', registered: '等待启用' }
    let canvasShell = null
    let canvasSurfaceHost = null
    const canvasSurfaceCache = new Map()
    let canvasChromeRefs = null
    let canvasActiveSheet = ''
    let canvasFocusReturn = null
    let canvasSearchOutsideHandler = null
    let canvasZIndex = 0
    let canvasSiteStatusLocked = false
    let canvasSidebarObserver = null
    let observedSidebars = []
    let lastCanvasPageType = ''
    const elOf = (tag, cls, text) => {
      const el = document.createElement(tag)
      if (cls) el.className = cls
      if (text != null) el.textContent = text
      return el
    }
    function renderPluginFeatureEntries() {
      const host = canvasSurface('plugin-features-sheet')?.querySelector('[data-plugin-feature-list]')
      if (!(host instanceof Element)) return
      host.replaceChildren()
      const entries = pluginCatalog.features()
      if (!entries.length) { host.append(elOf('p', 'lsb-empty', '目前没有可用的插件功能。')); return }
      for (const entry of entries) {
        const row = elOf('div', 'lsb-plugin-entry')
        row.setAttribute('data-plugin-feature-entry', entry.plugin)
        const action = elOf('button', 'lsb-plugin-entry-main', entry.label)
        action.type = 'button'
        action.setAttribute('data-plugin-feature-action', entry.plugin)
        row.append(action)
        if (entry.hasSettings) {
          const settings = elOf('button', 'lsb-plugin-entry-settings', '⚙')
          settings.type = 'button'
          settings.setAttribute('data-plugin-settings-open', entry.plugin)
          settings.setAttribute('aria-label', `打开${entry.label}设置`)
          settings.title = `${entry.label}设置`
          row.append(settings)
        }
        host.append(row)
      }
    }
    function renderPluginSettingsEntries() {
      const host = canvasSurface('plugin-settings-sheet')?.querySelector('[data-plugin-settings-list]')
      if (!(host instanceof Element)) return
      host.replaceChildren()
      const entries = pluginCatalog.settings()
      if (!entries.length) { host.append(elOf('p', 'lsb-empty', '没有声明配置项的插件。')); return }
      for (const entry of entries) {
        const button = elOf('button', 'lsb-plugin-settings-entry')
        button.type = 'button'
        button.setAttribute('data-plugin-settings-entry', entry.id)
        button.append(elOf('span', '', entry.name || entry.id))
        const state = STATE_LABELS[entry.state] || ''
        if (state) button.append(elOf('small', '', state))
        host.append(button)
      }
    }
    function canvasRestoreSiteSidebar(options) {
      siteCardsController.restore(options)
      canvasSiteStatusLocked = false
    }
    const canvasSiteStatusBody = () =>
      canvasChromeRefs?.siteStatusBody || canvasSurface('site-status')?.querySelector('[data-canvas-site-status-body]') || null
    function canvasSiteStatusSetExpanded(host, expanded, locked = canvasSiteStatusLocked) {
      if (!(host instanceof Element)) return
      const next = !!expanded
      canvasSiteStatusLocked = !!locked
      host.dataset.expanded = String(next)
      host.dataset.locked = String(canvasSiteStatusLocked)
      const label = host.querySelector('[data-canvas-site-status-label]')
      if (label instanceof HTMLElement) label.setAttribute('aria-expanded', String(next))
      const button = host.querySelector('[data-canvas-site-status-expand]')
      if (button instanceof HTMLElement) {
        const tip = next ? '收起站点信息' : '展开站点信息'
        button.setAttribute('aria-expanded', String(next))
        button.setAttribute('title', tip)
        button.setAttribute('aria-label', tip)
      }
    }
    function resolveSiteTarget(surface) {
      const statusSurface = canvasSurface('site-status')
      const statusHost = statusSurface?.querySelector('[data-canvas-site-status-host]')
      const useStatusHost = configController.widthClass === 'wide' && statusHost instanceof Element
      const host = useStatusHost ? canvasSiteStatusBody() : surface?.querySelector?.('[data-canvas-site-sidebar]')
      return { statusSurface, statusHost, useStatusHost, host }
    }
    function canvasSyncPersistentSiteCards(surface = canvasSurface('site-card')) {
      const { host } = resolveSiteTarget(surface)
      if (host instanceof Element) siteCardsController.sync(host, { persistentOnly: true })
    }
    function canvasSyncSiteSidebar(surface = canvasSurface('site-card')) {
      const { statusSurface, statusHost, useStatusHost, host } = resolveSiteTarget(surface)
      if (!(host instanceof Element)) return
      if (statusSurface instanceof HTMLElement) statusSurface.hidden = !useStatusHost
      if (statusHost instanceof HTMLElement) {
        statusHost.hidden = !useStatusHost
        if (!useStatusHost) canvasSiteStatusSetExpanded(statusHost, false, false)
      }
      siteCardsController.sync(host)
    }
    function canvasOpenSiteStatus(trigger = null) {
      const host = canvasSurface('site-status')?.querySelector('[data-canvas-site-status-host]')
      if (!(host instanceof Element)) return null
      if (canvasActiveSheet && canvasActiveSheet !== 'site-card') canvasCloseSurface(canvasActiveSheet, false)
      canvasFocusReturn = trigger instanceof Element ? trigger : (document.activeElement instanceof Element ? document.activeElement : null)
      canvasSyncSiteSidebar()
      host.hidden = false
      canvasSiteStatusSetExpanded(host, true, true)
      canvasActiveSheet = 'site-card'
      canvasSetBackdrop(false)
      host.style.zIndex = String(8010 + ++canvasZIndex)
      return host
    }
    function canvasWatchSidebar() {
      const sides = h.nativeSidebars()
      if (canvasSidebarObserver && sides.length === observedSidebars.length && sides.every((s, i) => s === observedSidebars[i])) return
      canvasStopSidebarWatch()
      if (!sides.length || typeof MutationObserver !== 'function') return
      canvasSidebarObserver = new MutationObserver(() => {
        if (!configController.config.shell) return
        h.canvasMountProfile(h.findRouteOutlet())
        const site = canvasSurface('site-card')
        canvasSyncPersistentSiteCards(site)
        if (canvasActiveSheet === 'site-card' || site?.dataset.surfaceMode === 'rail') canvasSyncSiteSidebar(site)
      })
      observedSidebars = sides
      for (const side of sides) canvasSidebarObserver.observe(side, { childList: true, subtree: true })
    }
    function canvasStopSidebarWatch() {
      canvasSidebarObserver?.disconnect?.()
      canvasSidebarObserver = null
      observedSidebars = []
    }
    function canvasApplyPageClass(knownOutlet = null) {
      const root = document.documentElement
      const pageType = h.canvasPageType()
      if (lastCanvasPageType !== pageType || !root.classList.contains(`lsb-canvas-page-${pageType}`)) {
        for (const name of PAGE_NAMES) if (name !== pageType) root.classList.remove(`lsb-canvas-page-${name}`)
        root.classList.add(`lsb-canvas-page-${pageType}`)
        lastCanvasPageType = pageType
      }
      const outlet = knownOutlet || h.findRouteOutlet()
      if (outlet && !outlet.classList.contains('lsb-canvas-content-root')) outlet.classList.add('lsb-canvas-content-root')
      configController.refreshContext()
      if (h.isCanvasScrollBound()) h.canvasSyncScrollTarget()
    }
    function canvasSurface(id) {
      const wanted = String(id || '')
      if (!wanted || !canvasSurfaceHost) return null
      if (canvasSurfaceCache.has(wanted)) {
        const cached = canvasSurfaceCache.get(wanted)
        if (!cached || cached.parentNode === canvasSurfaceHost) return cached
      }
      const found = canvasSurfaceHost.querySelector?.(`[data-surface="${wanted.replace(/"/g, '')}"]`) || null
      canvasSurfaceCache.set(wanted, found)
      return found
    }
    function canvasSetBackdrop(visible) {
      const backdrop = canvasChromeRefs?.backdrop || canvasSurfaceHost?.querySelector?.('[data-canvas-backdrop]')
      if (!(backdrop instanceof HTMLElement)) return
      if (backdrop.hidden !== !visible) backdrop.hidden = !visible
      const hiddenStr = String(!visible)
      if (backdrop.getAttribute('aria-hidden') !== hiddenStr) backdrop.setAttribute('aria-hidden', hiddenStr)
    }
    function canvasCloseSurface(id = canvasActiveSheet, restore = true) {
      if (id === 'site-card' && configController.widthClass === 'wide') {
        canvasSiteStatusSetExpanded(canvasSurface('site-status')?.querySelector('[data-canvas-site-status-host]'), false, false)
      } else {
        const surface = canvasSurface(id)
        if (surface) {
          surface.setAttribute('data-canvas-surface-state', 'closing')
          surface.hidden = true
          surface.setAttribute('aria-hidden', 'true')
          surface.setAttribute('data-canvas-surface-state', 'closed')
        }
        if (id === 'site-card') canvasRestoreSiteSidebar({ restorePersistent: true })
      }
      if (canvasActiveSheet === id) canvasActiveSheet = ''
      if (!canvasActiveSheet) canvasSetBackdrop(false)
      const trigger = canvasFocusReturn
      canvasFocusReturn = null
      if (restore && trigger?.isConnected) trigger.focus?.()
    }
    const closePluginMenuSurfaces = () => {
      for (const id of ['plugin-features-sheet', 'plugin-settings-sheet', 'tool-sheet']) canvasCloseSurface(id, false)
    }
    const openPluginFeature = (id) => { closePluginMenuSurfaces(); void pluginCatalog.openFeature(id) }
    const openPluginSettings = (id) => { closePluginMenuSurfaces(); pluginCatalog.openSettings(id) }
    function canvasOpenSurface(id, trigger = null) {
      const wanted = String(id || '')
      if (wanted === 'site-card' && configController.widthClass === 'wide') return canvasOpenSiteStatus(trigger)
      const surface = canvasSurface(wanted)
      if (!(surface instanceof Element)) return null
      if (wanted === 'plugin-features-sheet') renderPluginFeatureEntries()
      if (wanted === 'plugin-settings-sheet') renderPluginSettingsEntries()
      if (wanted !== 'context-pill') h.canvasCloseContextPill()
      if (canvasActiveSheet && canvasActiveSheet !== wanted) canvasCloseSurface(canvasActiveSheet, false)
      canvasFocusReturn = trigger instanceof Element ? trigger : (document.activeElement instanceof Element ? document.activeElement : null)
      surface.hidden = false
      surface.setAttribute('aria-hidden', 'false')
      surface.setAttribute('data-canvas-surface-state', 'opening')
      canvasActiveSheet = wanted
      if (wanted !== 'context-pill') canvasSetBackdrop(!(wanted === 'site-card' && surface.dataset.surfaceMode === 'rail'))
      if (wanted === 'site-card') canvasSyncSiteSidebar(surface)
      surface.style.zIndex = String(8010 + ++canvasZIndex)
      surface.querySelector('button:not([disabled]),a[href],input,textarea,select,[tabindex]:not([tabindex="-1"])')?.focus?.()
      const raf = window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0))
      const openSerial = String(++canvasZIndex)
      surface.dataset.canvasOpenSerial = openSerial
      raf(() => raf(() => {
        if (!surface.hidden && surface.getAttribute('aria-hidden') === 'false' && surface.dataset.canvasOpenSerial === openSerial) {
          surface.setAttribute('data-canvas-surface-state', 'open')
        }
      }))
      return surface
    }
    function canvasRenderNavigation(surface) {
      if (!(surface instanceof Element)) return
      const list = canvasChromeRefs?.navigationList || surface.querySelector('[data-canvas-navigation-list]')
      if (!(list instanceof Element)) return
      if (list.dataset.navClickBound !== '1') {
        list.dataset.navClickBound = '1'
        list.addEventListener('click', (event) => {
          if (event.target?.closest?.('[data-canvas-navigation-link]')) canvasCloseSurface('navigation-sheet', false)
        })
      }
      const entries = h.navigationEntries()
      let sig = ''
      for (let i = 0; i < entries.length; i++) sig += `${entries[i].href}\x1f${entries[i].label}\x1f${entries[i].group || ''}\x1e`
      if (list.dataset.navSig === sig) {
        let selected = false
        for (let link = list.firstElementChild; link; link = link.nextElementSibling) {
          const active = !selected && !!h.isActiveHref?.(link.getAttribute('href'))
          if (active) selected = true
          if (link.classList.contains('is-active') !== active) link.classList.toggle('is-active', active)
          if (active) { if (link.getAttribute('aria-current') !== 'page') link.setAttribute('aria-current', 'page') }
          else if (link.hasAttribute('aria-current')) link.removeAttribute('aria-current')
        }
        return
      }
      list.dataset.navSig = sig
      const frag = document.createDocumentFragment()
      let selected = false
      for (const item of entries) {
        const link = document.createElement('a')
        link.href = item.href
        link.textContent = item.label
        link.title = item.group || ''
        link.setAttribute('data-canvas-navigation-link', '')
        if (!selected && h.isActiveHref?.(item.href)) {
          link.classList.add('is-active')
          link.setAttribute('aria-current', 'page')
          selected = true
        }
        frag.appendChild(link)
      }
      list.replaceChildren(frag)
    }
    function canvasSyncText() {
      const title = canvasChromeRefs?.statusTitle || canvasSurface('top-status')?.querySelector('[data-canvas-status-title]')
      const currentPage = h.canvasPageType()
      const next = String((currentPage === 'topic' ? 'LINUX SB' : h.locationText()) ?? '')
      if (title instanceof HTMLElement && title.textContent !== next) {
        const prevTimer = Number(title.dataset.routeTransitionTimer || 0)
        if (prevTimer) { window.clearTimeout(prevTimer); delete title.dataset.routeTransitionTimer }
        title.removeAttribute('data-route-transition')
        title.textContent = next
        const raf = window.requestAnimationFrame || ((fn) => window.setTimeout(fn, 0))
        raf(() => {
          if (!title.isConnected || title.textContent !== next) return
          title.setAttribute('data-route-transition', 'in')
          const clear = () => {
            const id = Number(title.dataset.routeTransitionTimer || 0)
            if (id) { window.clearTimeout(id); delete title.dataset.routeTransitionTimer }
            if (title.isConnected && title.textContent === next) title.removeAttribute('data-route-transition')
          }
          title.addEventListener('animationend', clear, { once: true })
          title.dataset.routeTransitionTimer = String(window.setTimeout(clear, 260))
        })
      }
      canvasRenderNavigation(canvasSurface('navigation-sheet'))
      h.renderCanvasTopLinks()
      if (canvasSurfaceHost && canvasSurfaceHost.getAttribute('data-canvas-page') !== currentPage) {
        canvasSurfaceHost.setAttribute('data-canvas-page', currentPage)
      }
    }
    function canvasUnbindEvents() {
      if (!canvasSearchOutsideHandler) return
      document.removeEventListener('click', canvasSearchOutsideHandler, true)
      canvasSearchOutsideHandler = null
    }
    function canvasBindEvents() {
      if (!(canvasSurfaceHost instanceof Element) || canvasSurfaceHost.dataset.canvasEventsBound === '1') return
      canvasSurfaceHost.dataset.canvasEventsBound = '1'
      canvasSurfaceHost.addEventListener('click', (event) => {
        const hit = (sel) => event.target.closest?.(sel)
        let el
        if ((el = hit('[data-canvas-search-trigger]'))) {
          event.preventDefault()
          const host = el.closest('[data-canvas-search-host]')
          h.canvasSearchSetOpen(host, host?.dataset.searchOpen !== 'true')
        } else if (hit('[data-canvas-backdrop]')) { event.preventDefault(); canvasCloseSurface() }
        else if (hit('[data-canvas-back]')) { event.preventDefault(); if (history.length > 1) history.back() }
        else if ((el = hit('[data-canvas-close]'))) { event.preventDefault(); canvasCloseSurface(el.closest('[data-surface]')?.getAttribute('data-surface') || canvasActiveSheet) }
        else if ((el = hit('[data-context-action]'))) { event.preventDefault(); h.canvasNativeAction(el.getAttribute('data-context-action') || ''); h.canvasCloseContextPill(true) }
        else if ((el = hit('[data-canvas-site-status-host]')) && !hit('[data-canvas-site-status-body]')) {
          event.preventDefault()
          const next = el.dataset.locked !== 'true'
          canvasSiteStatusSetExpanded(el, next, next)
          canvasActiveSheet = next ? 'site-card' : ''
        } else if ((el = hit('[data-plugin-settings-open], [data-plugin-settings-entry]'))) {
          event.preventDefault()
          openPluginSettings(el.getAttribute('data-plugin-settings-open') || el.getAttribute('data-plugin-settings-entry') || '')
        } else if ((el = hit('[data-plugin-feature-action]'))) { event.preventDefault(); openPluginFeature(el.getAttribute('data-plugin-feature-action') || '') }
        else if ((el = hit('[data-plugin-settings-directory]'))) { event.preventDefault(); canvasOpenSurface('plugin-settings-sheet', el) }
        else if ((el = hit('[data-plugin-settings-back]'))) { event.preventDefault(); canvasOpenSurface('plugin-features-sheet', el) }
        else if ((el = hit('[data-canvas-open]'))) { event.preventDefault(); canvasOpenSurface(el.getAttribute('data-canvas-open'), el) }
        else if ((el = hit('[data-tool-action]'))) { event.preventDefault(); canvasCloseSurface('tool-sheet', false); canvasOpenSurface(el.getAttribute('data-tool-action'), el) }
      })
      canvasSearchOutsideHandler = (event) => {
        const host = canvasSurfaceHost?.querySelector('[data-canvas-search-host]')
        if (host?.dataset.searchOpen === 'true' && !host.contains(event.target)) h.canvasSearchSetOpen(host, false)
      }
      document.addEventListener('click', canvasSearchOutsideHandler, true)
      canvasSurfaceHost.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          const searchHost = canvasSurfaceHost.querySelector('[data-canvas-search-host]')
          if (searchHost?.dataset.searchOpen === 'true') { event.preventDefault(); event.stopPropagation(); h.canvasSearchSetOpen(searchHost, false, true); return }
          if (h.isSurfaceDragging()) { event.preventDefault(); h.canvasEndDrag(false); return }
          if (canvasActiveSheet) { event.preventDefault(); canvasCloseSurface(canvasActiveSheet) }
        }
        const surface = event.target.closest?.('[data-surface]')
        if (surface) h.canvasKeyboardMove(event, surface)
      })
      canvasSurfaceHost.addEventListener('pointerdown', (event) => {
        const surface = event.target.closest?.('[data-surface]')
        if (!surface) return
        if (event.target.closest?.('[data-canvas-resize-handle]')) h.canvasBeginResize(event, surface)
        else if (event.target.closest?.('[data-canvas-sheet-head]')) h.canvasBeginDrag(event, surface)
      })
    }
    function ensureCanvasShell() {
      let el = document.getElementById('lsb-shell')
      if (el && el.getAttribute('data-lsb-canvas-shell') !== 'true') { el.remove(); el = null }
      if (!el) {
        const head = (id, title) => `<div data-canvas-sheet-head><span data-canvas-sheet-grabber aria-hidden="true"></span><h2 id="${id}">${title}</h2><button type="button" data-canvas-close aria-label="关闭">×</button></div>`
        el = document.createElement('div')
        el.id = 'lsb-shell'
        el.setAttribute('data-lsb-canvas-shell', 'true')
        el.innerHTML =
          `<div id="lsb-shell-surfaces" data-lsb-canvas-surfaces>` +
          `<div data-canvas-backdrop hidden aria-hidden="true"></div>` +
          `<div data-canvas-profile-host hidden aria-label="当前用户资料"><button type="button" data-canvas-profile-expand aria-expanded="false" aria-label="展开个人资料卡" title="展开个人资料卡">⌄</button></div>` +
          `<section data-surface="top-status" role="status" aria-live="polite"><button type="button" data-canvas-action data-canvas-back aria-label="返回">‹</button><a class="lsb-shell-brand" data-canvas-home href="/" aria-label="回到首页">⌂</a><strong data-canvas-status-title>LINUX SB</strong><nav data-canvas-status-links aria-label="站点快捷入口"></nav><nav data-canvas-pinned-links aria-label="认证与导航"></nav><div data-canvas-search-host hidden aria-label="站点搜索"><button type="button" data-canvas-search-trigger aria-label="打开站点搜索" aria-expanded="false" aria-controls="lsb-canvas-search-panel"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.6"></circle><path d="m16 16 4.5 4.5"></path></svg></button><div id="lsb-canvas-search-panel" data-canvas-search-panel role="dialog" aria-label="站点搜索" hidden></div></div><button type="button" data-canvas-open="tool-sheet" data-canvas-action aria-label="打开工具">⋯</button></section>` +
          `<section data-surface="site-status" aria-label="站点信息栏" hidden><div data-canvas-site-status-host aria-label="站点信息" data-expanded="false" data-locked="false"><button type="button" data-canvas-site-status-label aria-expanded="false">站点信息</button><div data-canvas-site-status-body data-canvas-site-sidebar aria-label="原站右侧栏"><p data-canvas-site-empty-state hidden>当前页面没有原生站点信息栏内容</p></div><button type="button" data-canvas-site-status-expand aria-expanded="false" aria-label="展开站点信息" title="展开站点信息">⌄</button></div></section>` +
          `<section data-surface="tool-capsule" aria-label="工具入口"><button type="button" data-canvas-open="tool-sheet" aria-label="更多工具">⋯</button></section>` +
          `<section data-surface="tool-sheet" role="dialog" aria-modal="false" aria-hidden="true" aria-labelledby="lsb-canvas-tool-title" hidden>${head('lsb-canvas-tool-title', '工具')}<div data-tool-grid><button type="button" data-tool-action="site-card">站点信息</button><button type="button" data-tool-action="appearance-sheet">外观</button><button type="button" data-tool-action="plugin-features-sheet">插件功能</button></div></section>` +
          `<section data-surface="plugin-features-sheet" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-plugin-features-title" hidden>${head('lsb-canvas-plugin-features-title', '插件功能')}<section aria-labelledby="lsb-canvas-plugin-feature-list-title"><h3 id="lsb-canvas-plugin-feature-list-title">功能入口</h3><div data-plugin-feature-list></div></section><section aria-labelledby="lsb-canvas-plugin-settings-title"><h3 id="lsb-canvas-plugin-settings-title">插件设置</h3><p class="lsb-row-desc">浏览所有已声明设置项的插件。</p><button type="button" data-plugin-settings-directory>全部插件设置</button></section></section>` +
          `<section data-surface="plugin-settings-sheet" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-plugin-settings-sheet-title" hidden>${head('lsb-canvas-plugin-settings-sheet-title', '全部插件设置')}<button type="button" data-plugin-settings-back>返回插件功能</button><div data-plugin-settings-list></div></section>` +
          `<section data-surface="navigation-sheet" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-navigation-title" hidden>${head('lsb-canvas-navigation-title', '导航')}<nav data-canvas-navigation-list aria-label="站点板块"></nav></section>` +
          `<section data-surface="site-card" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-site-title" hidden>${head('lsb-canvas-site-title', '站点信息')}<div data-canvas-site-sidebar aria-label="原站右侧栏"><p data-canvas-site-empty-state hidden>当前页面没有原生站点信息栏内容</p></div><span data-canvas-resize-handle role="separator" aria-label="调整站点卡片大小"></span></section>` +
          `<section data-surface="context-pill" role="toolbar" aria-label="选中文本操作" aria-hidden="true" hidden><button type="button" data-context-action="reply">回复</button><button type="button" data-context-action="quote">引用</button><button type="button" data-context-action="favorite">收藏</button><button type="button" data-context-action="copy">复制</button></section>` +
          `<section data-surface="appearance-sheet" role="dialog" aria-hidden="true" aria-labelledby="lsb-canvas-appearance-title" hidden>${head('lsb-canvas-appearance-title', '外观')}` +
          `<div data-canvas-presets role="group" aria-label="外观预设"><button type="button" data-canvas-preset="native-site">D 原生站点</button><button type="button" data-canvas-preset="balanced-glass">A 平衡玻璃</button><button type="button" data-canvas-preset="immersive-video">B 沉浸视频</button><button type="button" data-canvas-preset="static-readable">C 静态可读</button></div>` +
          `<div data-canvas-background-modes role="group" aria-label="背景模式"><strong>背景</strong><button type="button" data-canvas-background="original" aria-pressed="false">原始背景</button><button type="button" data-canvas-background="image" aria-pressed="false">静态图片</button><button type="button" data-canvas-background="video" aria-pressed="false">视频背景</button></div>` +
          `<div data-canvas-appearance-controls><label>透明度 <input type="range" min="0.35" max="1" step="0.01" data-canvas-appearance="opacity"></label><label>模糊 <input type="range" min="0" max="32" step="1" data-canvas-appearance="blur"></label><label>字号 <input type="range" min="12" max="32" step="1" data-canvas-appearance="fontSize"></label><label>圆角 <input type="range" min="8" max="32" step="1" data-canvas-appearance="radius"></label><label>系统字体 <select data-canvas-appearance="fontFamily"><option value="">站点默认</option><option value="system-ui">System UI</option><option value="'PingFang SC'">苹方</option><option value="'Microsoft YaHei'">微软雅黑</option><option value="'Segoe UI'">Segoe UI</option></select></label><label>视频 URL（HTTPS） <input type="url" data-canvas-appearance="backgroundVideoUrl"></label><label>图片 URL（HTTPS） <input type="url" data-canvas-appearance="backgroundImageUrl"></label><label>字体 URL（HTTPS） <input type="url" data-canvas-appearance="fontUrl"></label><label>本地视频（≤50MB） <input type="file" accept="video/*" data-canvas-media-file="video"></label><label>本地图片（≤20MB） <input type="file" accept="image/*" data-canvas-media-file="image"></label><label>本地字体（≤10MB） <input type="file" accept=".woff2,.woff,.ttf,.otf,font/*" data-canvas-media-file="font"></label></div>` +
          `<div data-canvas-appearance-actions><button type="button" data-canvas-save-appearance>保存外观</button><button type="button" data-canvas-reset-appearance>恢复默认外观</button><button type="button" data-canvas-reset-layout>恢复默认布局</button></div><p data-canvas-appearance-status aria-live="polite"></p></section></div>`
        document.body.append(el)
      }
      const hostChanged = canvasShell !== el || !canvasSurfaceHost?.isConnected
      canvasShell = el
      if (hostChanged) {
        canvasSurfaceHost = el.querySelector('#lsb-shell-surfaces')
        canvasSurfaceCache.clear()
        if (canvasSurfaceHost) {
          for (let child = canvasSurfaceHost.firstElementChild; child; child = child.nextElementSibling) {
            const sid = child.getAttribute('data-surface')
            if (sid) canvasSurfaceCache.set(sid, child)
          }
          const q = (s) => canvasSurfaceHost.querySelector(s)
          canvasChromeRefs = {
            backdrop: q('[data-canvas-backdrop]'), profileHost: q('[data-canvas-profile-host]'),
            searchHost: q('[data-canvas-search-host]'), themeHost: q('[data-lsb-shell-theme]'),
            siteStatusHost: q('[data-canvas-site-status-host]'), siteStatusBody: q('[data-canvas-site-status-body]'),
            statusTitle: q('[data-canvas-status-title]'), navigationList: q('[data-canvas-navigation-list]'),
          }
        } else canvasChromeRefs = null
      }
      const statusHost = canvasChromeRefs?.siteStatusHost || canvasSurfaceHost?.querySelector('[data-canvas-site-status-host]')
      if (statusHost instanceof Element && statusHost.dataset.canvasSiteStatusBound !== '1') {
        statusHost.dataset.canvasSiteStatusBound = '1'
        canvasSiteStatusSetExpanded(statusHost, false, false)
      }
      canvasBindEvents()
      h.canvasBindSelection()
      return el
    }
    function mountCanvas({ nativeMarked = false } = {}) {
      const outlet = h.findRouteOutlet()
      if (!(outlet instanceof Element)) return null
      canvasApplyPageClass(outlet)
      if (!nativeMarked) h.markNative(true)
      const el = ensureCanvasShell()
      if (!(el instanceof Element) || !(canvasSurfaceHost instanceof Element)) return null
      h.adoptSearch(canvasChromeRefs?.searchHost || el.querySelector('[data-canvas-search-host]'))
      h.adoptThemeToggle(canvasChromeRefs ? canvasChromeRefs.themeHost : el.querySelector('[data-lsb-shell-theme]'))
      h.canvasMountProfile(outlet)
      canvasWatchSidebar()
      canvasSyncText()
      h.canvasSyncAppearance()
      h.canvasApplySurfaceModes()
      if (configController.widthClass !== 'wide') {
        if (canvasActiveSheet === 'site-card') canvasSyncSiteSidebar()
        else canvasSyncPersistentSiteCards()
      }
      h.canvasBindWindow()
      h.canvasScheduleScroll()
      h.bindAppearance()
      document.documentElement.classList.remove('lsb-canvas-boot')
      document.getElementById('lsb-shell-boot-frame')?.remove()
      return el
    }
    function unmountCanvas() {
      h.canvasEndDrag(false)
      h.canvasUnbindWindow()
      h.canvasUnbindSelection()
      canvasUnbindEvents()
      canvasStopSidebarWatch()
      canvasCloseSurface(canvasActiveSheet, false)
      canvasRestoreSiteSidebar({ releasePersistent: true })
      h.canvasRestoreProfile()
      h.restoreCanvasTopLinks()
      canvasSurfaceHost = null
      canvasSurfaceCache.clear()
      canvasChromeRefs = null
      lastCanvasPageType = ''
      h.restoreSearch()
      canvasShell?.remove()
      canvasShell = null
      canvasActiveSheet = ''
      canvasFocusReturn = null
      document.getElementsByClassName('lsb-canvas-content-root')[0]?.classList.remove('lsb-canvas-content-root')
      document.documentElement.classList.remove('canvas-mode', ...PAGE_NAMES.map((n) => `lsb-canvas-page-${n}`))
    }
    return {
      mount: mountCanvas, unmount: unmountCanvas, surface: canvasSurface, applyPageClass: canvasApplyPageClass,
      syncText: canvasSyncText, closeSurface: canvasCloseSurface, openPluginFeature,
      restoreSiteSidebar: canvasRestoreSiteSidebar, syncSiteSidebar: canvasSyncSiteSidebar,
      syncPersistentSiteCards: canvasSyncPersistentSiteCards, setSiteStatusExpanded: canvasSiteStatusSetExpanded,
      stopSidebarWatch: canvasStopSidebarWatch, watchSidebar: canvasWatchSidebar,
      nextZIndex: () => ++canvasZIndex,
      restoreFocus: () => { if (canvasFocusReturn?.isConnected) canvasFocusReturn.focus?.() },
      get shell() { return canvasShell },
      get surfaceHost() { return canvasSurfaceHost },
      get activeSheet() { return canvasActiveSheet },
      get selfProfileHost() { return canvasChromeRefs?.profileHost || canvasSurfaceHost?.querySelector('[data-canvas-profile-host]') || null },
    }
  }
  // Coordinates shell refresh, mode transitions and existing resource cleanup.
  function createSkinRuntimeController({
    window, document, configController, timelineController, mediaController,
    onlineController, viewCacheController, spaController, canvasHostController,
    shellTokenProps, getSettingsController, challengeAttr, isChallengeDocument, hooks,
  }) {
    const { Element, MutationObserver } = window
    const h = hooks
    const { effectiveUiMode, read: readCanvasState } = configController
    let mountedUiMode = null
    let pendingUiModeScroll = null
    let cloudflareChallengeObserver = null
    let uiModeResizeBound = false
    let uiModeWideSnapshot = null
    let refreshTimer = 0
    let pluginSyncQueued = false
    function onUiModeResize() {
      const wide = h.asideWide()
      if (wide === uiModeWideSnapshot) return
      uiModeWideSnapshot = wide
      scheduleRefresh(false)
    }
    function bindUiModeResize() {
      if (uiModeResizeBound) return
      uiModeResizeBound = true
      uiModeWideSnapshot = h.asideWide()
      window.addEventListener('resize', onUiModeResize)
    }
    function unbindUiModeResize() {
      if (!uiModeResizeBound) return
      window.removeEventListener('resize', onUiModeResize)
      uiModeResizeBound = false
      uiModeWideSnapshot = null
    }
    function bindCloudflareChallengeWatch() {
      if (cloudflareChallengeObserver || typeof MutationObserver !== 'function' || !document.documentElement) return
      cloudflareChallengeObserver = new MutationObserver(() => scheduleRefresh(false))
      cloudflareChallengeObserver.observe(document.documentElement, { attributes: true, attributeFilter: [challengeAttr] })
    }
    function unmountShellLayer({ preserveBootStyle = false } = {}) {
      spaController.clear()
      h.clearNativeRouteEnhancements()
      timelineController.cancelPending()
      spaController.clearChrome()
      delete document.documentElement.dataset.lsbRoutePhase
      h.unbindWindow(); h.unbindWindowInteractions(); h.unbindAsideResize()
      h.stopOnlineWatch(); h.stopExtrasWatch(); h.destroyAsideViews()
      h.unmountCanvas(); h.unmountShellWindows(); mediaController.reset()
      h.restoreAsideCards(); h.restoreAsidePersistentCards(); h.restoreUserCard()
      h.restoreTopExtras(); h.restoreThemeToggle(); h.restoreSearch()
      document.getElementById('lsb-shell')?.remove()
      h.markNative(false)
      const root = document.documentElement
      root.removeAttribute('data-lsb-shell-mode')
      root.removeAttribute('data-lsb-navigation')
      root.classList.remove(
        'lsb-skin-shell-on', 'lsb-skin-shell-home', 'lsb-skin-shell-topic', 'lsb-skin-shell-user', 'lsb-skin-shell-windowed',
        'lsb-skin-glass-on', 'lsb-skin-video-on', 'lsb-skin-image-on', 'lsb-canvas-mode',
        'lsb-canvas-reduced-motion', 'lsb-canvas-reduced-transparency',
        'lsb-canvas-boot', 'lsb-shell-boot', 'lsb-canvas-navigating',
        'lsb-canvas-page-home', 'lsb-canvas-page-forum', 'lsb-canvas-page-topic', 'lsb-canvas-page-user', 'lsb-canvas-page-settings', 'lsb-canvas-page-page',
      )
      for (const prop of shellTokenProps) root.style.removeProperty(prop)
      shellTokenProps.clear()
      root.style.removeProperty('--lsb-shell-font-family')
      if (!preserveBootStyle) document.getElementById('lsb-shell-boot-style')?.remove()
      document.getElementById('lsb-shell-boot-frame')?.remove()
      mountedUiMode = null
    }
    function teardownShell() {
      window.clearTimeout(refreshTimer); refreshTimer = 0
      unbindUiModeResize()
      cloudflareChallengeObserver?.disconnect?.(); cloudflareChallengeObserver = null
      spaController.unbind()
      h.unbindHomeInfiniteScroll()
      onlineController.stop()
      unmountShellLayer()
      viewCacheController.clear()
      spaController.resetView()
    }
    function refreshShell() {
      refreshTimer = 0
      const restoreScroll = (pos) => { if (pos) h.scrollCurrentRootTo(pos.x, pos.y) }
      if (!configController.config.shell) {
        const pos = pendingUiModeScroll; pendingUiModeScroll = null
        teardownShell(); h.restyle(); restoreScroll(pos)
        return
      }
      bindCloudflareChallengeWatch()
      if (isChallengeDocument(document)) {
        const pos = pendingUiModeScroll; pendingUiModeScroll = null
        unbindUiModeResize(); spaController.unbind(); h.unbindHomeInfiniteScroll(); onlineController.stop()
        unmountShellLayer({ preserveBootStyle: true }); restoreScroll(pos)
        return
      }
      bindUiModeResize()
      const mode = effectiveUiMode()
      const targetMode = mode === 'ios27' || h.asideWide() ? mode : null
      const modeChanged = mountedUiMode !== targetMode
      const pos = pendingUiModeScroll || (modeChanged ? { x: h.currentScrollX(), y: h.currentScrollY() } : null)
      pendingUiModeScroll = null
      if (modeChanged && (mountedUiMode !== null || !!document.getElementById('lsb-shell'))) unmountShellLayer()
      if (!targetMode) {
        h.unbindHomeInfiniteScroll(); h.restyle(); h.refreshNativeRouteEnhancements(); spaController.bind(); restoreScroll(pos)
        return
      }
      h.restyle(); h.markNative(true); h.bindAsideResize()
      try {
        const mounted = targetMode === 'ios27' ? h.mountCanvas({ nativeMarked: true }) : h.fillShell({ skipPostSync: true })
        if (!(mounted instanceof Element)) throw new Error(`${targetMode} shell did not mount`)
        mountedUiMode = targetMode
        h.syncHomeInfiniteScroll(); h.refreshNativeRouteEnhancements(); spaController.bind(); h.syncShellMedia()
        restoreScroll(pos)
      } catch (error) {
        h.unbindHomeInfiniteScroll(); unmountShellLayer(); spaController.bind(); restoreScroll(pos)
        console?.warn?.('[LSB skin] shell mount failed; restored native page', error)
      }
    }
    function scheduleRefresh(fromRoute) {
      if (fromRoute && spaController.filled) return
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(refreshShell, 50)
    }
    function schedulePluginSync() {
      if (!configController.config.shell) return
      const shell = document.getElementById('lsb-shell')
      if (!shell?.isConnected || mountedUiMode === null) { scheduleRefresh(false); return }
      if (pluginSyncQueued) return
      pluginSyncQueued = true
      const run = () => {
        pluginSyncQueued = false
        if (!configController.config.shell) return
        const curShell = document.getElementById('lsb-shell')
        if (!curShell?.isConnected || mountedUiMode === null) return
        if (mountedUiMode === 'legacy') {
          h.syncLegacyTools?.()
          h.syncAsideViews?.(curShell)
        } else if (mountedUiMode === 'ios27') {
          if (canvasHostController.activeSheet === 'plugin-features-sheet' || canvasHostController.activeSheet === 'plugin-settings-sheet') {
            scheduleRefresh(false)
          }
        }
      }
      if (typeof window.queueMicrotask === 'function') window.queueMicrotask(run)
      else Promise.resolve().then(run)
    }
    function onConfigChanged() {
      const prevMode = effectiveUiMode()
      const prevShell = configController.config.shell
      const pos = { x: h.currentScrollX(), y: h.currentScrollY() }
      configController.reload()
      const nextMode = effectiveUiMode()
      const nextShell = !!configController.config.shell
      const modeChanged = nextMode !== prevMode || nextShell !== prevShell
      if (modeChanged) pendingUiModeScroll = pos
      readCanvasState()
      const targetMode = nextShell ? (nextMode === 'ios27' || h.asideWide() ? nextMode : null) : null
      if (!modeChanged && nextShell && targetMode !== null && mountedUiMode === targetMode && document.getElementById('lsb-shell')?.isConnected && !isChallengeDocument(document)) {
        h.restyle()
        if (targetMode === 'ios27') h.canvasSyncAppearance?.()
        else h.syncLegacyTools?.()
        spaController.bind(); h.syncShellMedia()
      } else refreshShell()
      getSettingsController().syncMenu()
    }
    function onNativeNode() {
      if (!configController.config.shell) return
      const shell = document.getElementById('lsb-shell')
      if (!shell) return
      h.markNative(true)
      h.adoptSearch(h.shellSearchHost())
      h.adoptThemeToggle(shell.querySelector('[data-lsb-shell-theme]'))
      h.adoptUserCard(shell.querySelector('[data-lsb-shell-me]'))
      if (mountedUiMode === 'ios27') {
        h.canvasMountProfile(h.findRouteOutlet())
        const site = h.canvasSurface('site-card')
        if (canvasHostController.activeSheet === 'site-card' || site?.dataset.surfaceMode === 'rail') h.canvasSyncSiteSidebar(site)
      } else if (mountedUiMode === 'legacy') {
        h.adoptAsideCards?.(shell.querySelector('[data-lsb-shell-site]'))
        h.watchOnlineCard?.()
      }
    }
    function dispose() {
      h.disposeMarkers?.()
      mediaController.dispose()
      getSettingsController().clearMenu()
      teardownShell()
      const root = document.documentElement
      for (const c of [...root.classList]) if (c.startsWith('lsb-skin-')) root.classList.remove(c)
      document.getElementById('lsb-skin-style')?.remove()
    }
    return {
      applyAll: refreshShell,
      scheduleRefresh,
      schedulePluginSync,
      cancelRefresh() { window.clearTimeout(refreshTimer); refreshTimer = 0 },
      onConfigChanged,
      onNativeNode,
      dispose,
    }
  }
  const CLOUDFLARE_CHALLENGE_ATTR = 'data-lsb-cloudflare-challenge'
  const SPA_ROUTE_PENDING_CLASS = 'lsb-canvas-route-pending'
  const SPA_ROUTE_COMMITTED_EVENT = 'lsb:route-committed'
  const CLOUDFLARE_CHALLENGE_TITLE_COPY = /(?:just a moment|attention required|checking your browser|checking if (?:the )?site connection is secure)/i
  const CLOUDFLARE_CHALLENGE_BODY_COPY = /(?:checking your browser|verify (?:that )?you are human|enable javascript and cookies to continue|performing (?:a )?security (?:check|verification)|complete (?:the )?security check|请完成.{0,12}验证|请进行.{0,12}验证|正在验证|人机验证)/i
  const CLOUDFLARE_CHALLENGE_COPY_SELECTOR = 'h1, h2, h3, p, [role="heading"], #challenge-error-text, #challenge-body-text, [data-cf-challenge-message]'
  const STATIC_MARKER_ATTRS = ['data-cf-challenge', 'data-slot', 'data-native-captcha', 'data-cap-verification', 'data-online-users-ids', 'data-themes-mode-toggle']
  const STATIC_CHROME_CLASSES = ['cf-browser-verification', 'sidebar', 'forum-enhancements-left-fixed', 'user-card']
  const MARKER_SKIP_TAGS = new Set(['HEAD', 'SCRIPT', 'STYLE', 'SVG', 'svg', 'NOSCRIPT', 'IMG', 'BR', 'HR', 'LINK', 'META', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'POLYLINE', 'POLYGON', 'G'])
  function hasSpaceToken(value, token) {
    if (!value) return false
    if (value === token) return true
    return value.includes(token) && value.split(/[\t\n\f\r ]+/).includes(token)
  }
  function isNativeAdoptedTrigger(node) {
    const cl = node.classList
    if (
      cl.contains('dark-mode-control') || cl.contains('color-scheme-top-link')
      || cl.contains('search-page-link') || cl.contains('search-form')
      || cl.contains('meilisearch-search-top-form') || (cl.contains('user-card') && cl.contains('sidebar-card'))
      || (node.tagName === 'ASIDE' && cl.contains('sidebar') && node.id !== 'mobile-menu-drawer' && !cl.contains('mobile-menu-drawer'))
      || cl.contains('forum-enhancements-left-fixed')
      || (cl.contains('sidebar-card') && !node.hasAttribute('data-lsb-aside-keep') && !cl.contains('lsb-shell-aside-card') && !cl.contains('lsb-canvas-site-card') && !cl.contains('lsb-shell-user-card'))
      || node.hasAttribute('data-themes-mode-toggle')
    ) return true
    return node.tagName === 'FORM' && node.getAttribute('role') === 'search' && node.getAttribute('aria-label') === '站内搜索'
  }
  function subtreeHasNativeTrigger(root) {
    if (isNativeAdoptedTrigger(root)) return true
    for (let el = root.firstElementChild; el; el = el.nextElementSibling) { if (subtreeHasNativeTrigger(el)) return true }
    return false
  }
  function createDomMarkerIndex(doc, onNativeAdded) {
    const sets = new Map()
    const classSets = new Map()
    let initialized = false
    let disposed = false
    let obs = null
    let nativeQueued = false
    const queueNative = () => {
      if (nativeQueued || disposed || typeof onNativeAdded !== 'function') return
      nativeQueued = true
      const run = () => { nativeQueued = false; if (!disposed) onNativeAdded() }
      if (typeof queueMicrotask === 'function') queueMicrotask(run)
      else Promise.resolve().then(run)
    }
    const addElementMarkers = (el) => {
      for (let i = 0; i < STATIC_MARKER_ATTRS.length; i++) {
        const attr = STATIC_MARKER_ATTRS[i]
        if (el.hasAttribute(attr)) sets.get(attr).add(el)
      }
      const cn = el.className
      if (typeof cn === 'string' && cn.length > 0) {
        for (let i = 0; i < STATIC_CHROME_CLASSES.length; i++) {
          const cls = STATIC_CHROME_CLASSES[i]
          if (hasSpaceToken(cn, cls)) classSets.get(cls).add(el)
        }
      }
    }
    const scanElementTree = (root) => {
      if (!root) return
      const walk = (el) => {
        const tag = el.tagName
        if (MARKER_SKIP_TAGS.has(tag)) return
        if (tag === 'DIV' && el.id === 'lsb-shell') return
        const cn = el.className
        if (typeof cn === 'string' && cn.length > 0) {
          if (tag === 'UL' && hasSpaceToken(cn, 'post-list')) return
          if (tag === 'LI' && cn.includes('post-item')) return
          if (cn.includes('post-content') || cn.includes('post-meta') || cn.includes('post-ops') || cn.includes('post-avatar')) return
        }
        if (el.hasAttributes?.()) addElementMarkers(el)
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) walk(c)
      }
      walk(root)
    }
    const applyRecords = (records) => {
      let sawNative = false
      for (let i = 0; i < records.length; i++) {
        const rec = records[i]
        if (rec.type === 'attributes') {
          const set = sets.get(rec.attributeName)
          if (set) rec.target.hasAttribute(rec.attributeName) ? set.add(rec.target) : set.delete(rec.target)
          continue
        }
        if (rec.type !== 'childList') continue
        const next = records[i + 1]
        if (
          rec.removedNodes.length === 1 && !rec.addedNodes.length
          && next?.type === 'childList' && next.addedNodes.length === 1 && !next.removedNodes.length
          && rec.removedNodes[0] === next.addedNodes[0]
        ) { i++; continue }
        if (rec.removedNodes.length) {
          for (const set of sets.values()) { if (set.size) for (const el of set) if (!el.isConnected) set.delete(el) }
          for (const set of classSets.values()) { if (set.size) for (const el of set) if (!el.isConnected) set.delete(el) }
        }
        for (let j = 0; j < rec.addedNodes.length; j++) {
          const node = rec.addedNodes[j]
          if (node.nodeType !== 1 || node.id === 'lsb-shell') continue
          addElementMarkers(node)
          if (node.firstElementChild) scanElementTree(node)
          if (!sawNative && subtreeHasNativeTrigger(node)) sawNative = true
        }
      }
      if (sawNative) queueNative()
    }
    const ensureInit = () => {
      if (initialized || disposed) return
      initialized = true
      for (const attr of STATIC_MARKER_ATTRS) sets.set(attr, new Set())
      for (const cls of STATIC_CHROME_CLASSES) classSets.set(cls, new Set())
      if (doc.documentElement) {
        if (doc.documentElement.hasAttributes?.()) addElementMarkers(doc.documentElement)
        if (doc.body) scanElementTree(doc.body)
        else scanElementTree(doc.documentElement)
      }
      const Observer = doc.defaultView?.MutationObserver
      if (doc.documentElement && typeof Observer === 'function') {
        obs = new Observer(applyRecords)
        obs.observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: STATIC_MARKER_ATTRS })
      }
    }
    const syncPending = () => {
      if (!obs) return false
      const pending = obs.takeRecords()
      if (pending.length) applyRecords(pending)
      return true
    }
    const get = (attr) => {
      if (disposed) return new Set(doc.querySelectorAll?.(`[${attr}]`) || [])
      ensureInit()
      if (!syncPending()) return new Set(doc.querySelectorAll?.(`[${attr}]`) || [])
      return sets.get(attr) || new Set()
    }
    const getClass = (cls) => {
      if (disposed) return new Set(doc.getElementsByClassName?.(cls) || [])
      ensureInit()
      if (!syncPending()) return new Set(doc.getElementsByClassName?.(cls) || [])
      return classSets.get(cls) || new Set()
    }
    const findSlots = (token) => {
      const slotSet = get('data-slot')
      if (!slotSet.size) return []
      const out = []
      for (const el of slotSet) if (hasSpaceToken(el.getAttribute('data-slot'), token)) out.push(el)
      return out
    }
    const dispose = () => { disposed = true; obs?.disconnect(); obs = null; sets.clear(); classSets.clear(); initialized = false }
    return { get, getClass, findSlots, ensureInit, dispose }
  }
  function hasChallengeMarkerDoc(doc, markerIndex) {
    if (doc.getElementById?.('challenge-stage') || doc.getElementById?.('challenge-form')
      || doc.getElementById?.('challenge-running') || doc.getElementById?.('cf-challenge-running')) return true
    if (markerIndex && doc === document) {
      return markerIndex.getClass('cf-browser-verification').size > 0 || markerIndex.get('data-cf-challenge').size > 0
    }
    if (doc.getElementsByClassName?.('cf-browser-verification')?.length > 0) return true
    return !!doc.querySelector?.('[data-cf-challenge]')
  }
  function isCloudflareChallengeDocument(doc, markerIndex = null) {
    if (!doc?.querySelector) return false
    if (doc.documentElement?.getAttribute(CLOUDFLARE_CHALLENGE_ATTR) === 'true') return true
    if (!hasChallengeMarkerDoc(doc, markerIndex)) return false
    if (CLOUDFLARE_CHALLENGE_TITLE_COPY.test(String(doc.title || ''))) return true
    const view = doc.defaultView
    for (const node of doc.querySelectorAll(CLOUDFLARE_CHALLENGE_COPY_SELECTOR)) {
      if (!CLOUDFLARE_CHALLENGE_BODY_COPY.test(node.textContent || '')) continue
      let visible = true
      for (let cur = node; cur?.nodeType === 1; cur = cur.parentElement) {
        if (cur.hidden || cur.getAttribute('aria-hidden') === 'true') { visible = false; break }
        const st = view?.getComputedStyle?.(cur)
        if (st && (st.display === 'none' || st.visibility === 'hidden' || st.visibility === 'collapse' || st.opacity === '0')) { visible = false; break }
        if (cur === doc.body || !cur.parentElement) break
      }
      if (visible) return true
    }
    return false
  }
  function setup(api) {
    let runtimeControllerRef = null
    const markerIndex = createDomMarkerIndex(document, () => runtimeControllerRef?.onNativeNode())
    const isChallengeDoc = (doc) => isCloudflareChallengeDocument(doc, markerIndex)
    const esc = (s) => api.util.esc(String(s ?? ''))
    const setClass = (el, name, enabled) => { if (el.classList.contains(name) !== enabled) el.classList.toggle(name, enabled) }
    const canvasViewport = () => ({
      width: Math.max(1, Number(window.innerWidth || document.documentElement?.clientWidth || 1)),
      height: Math.max(1, Number(window.innerHeight || document.documentElement?.clientHeight || 1)),
    })
    const configController = createSkinConfigController({
      getConfig: () => api.config(), saveConfig: (patch) => api.saveConfig(patch), store: api.store,
      getLocation: () => location, getViewport: canvasViewport,
      stateApi: { CANVAS_STATE_KEY, CANVAS_STATE_VERSION, CANVAS_WIDTH_CLASSES, CANVAS_DEFAULT_APPEARANCE, defaultCanvasState, migrateLegacySkinState, canvasMerge, canvasCopy, mergeCanvasState, siteKeyFromLocation, widthClass },
      sanitizeTokenValue: (name, value) => api.ui.shellStyle?.sanitizeTokenValue?.(name, value),
      isHttpsUrl: (value) => api.ui.shellMedia?.isHttpsUrl?.(value),
    })
    const { effectiveUiMode, read: readCanvasState, save: saveCanvasState, persistSurfaceRect: canvasPersistSurfaceRect } = configController
    const { collectBoards, pagePath, locationText, isActiveHref, canvasPageType, siteEntries, navigationEntries } = createSkinNavigation({
      document, getPage: () => api.page, getForums: () => api.forums, readForums: (doc) => api.parse.forums?.(doc),
      getLocation: () => location, parseTopic: (doc) => api.parse.topic(doc), store: api.store,
      homeSorted: (sort) => api.routes.homeSorted(sort),
    })
    const canvasDebugSnapshot = () => {
      const host = document.getElementById('lsb-shell-surfaces')
      const selfHost = document.querySelector('[data-canvas-profile-host]')
      const profHost = document.querySelector('[data-lsb-canvas-profile]')
      return {
        enabled: configController.state?.enabled !== false && configController.config.shell !== false,
        version: CANVAS_STATE_VERSION, siteKey: configController.siteKey, widthClass: configController.widthClass,
        preset: configController.effective?.preset || 'balanced-glass',
        legacyLayoutSnapshot: canvasCopy(configController.state?.legacyLayoutSnapshot || null),
        surfaces: [...(host?.querySelectorAll?.('[data-surface]') || [])]
          .filter((n) => !n.hidden && !['top-status', 'tool-capsule'].includes(n.getAttribute('data-surface')))
          .map((n) => String(n.getAttribute('data-surface') || '')).filter(Boolean),
        user: {
          enabled: canvasPageType() === 'user',
          selfProfile: { mounted: !!selfHost?.querySelector('.lsb-canvas-self-user-card'), expanded: selfHost?.dataset.expanded === 'true', locked: selfHost?.dataset.locked === 'true' },
          profile: { scrollMode: profHost?.dataset.scrollMode || 'full', expanded: profHost?.dataset.expanded === 'true', mounted: !!profHost?.querySelector('.sidebar-card.user-card') },
          listMounted: !!document.querySelector('[data-lsb-canvas-list]'),
          topLinks: [...(host?.querySelectorAll?.('[data-canvas-status-links] a, [data-canvas-pinned-links] a') || [])].map((n) => String(n.textContent || '').trim()).filter(Boolean),
          gap: 12,
        },
      }
    }
    readCanvasState()
    const shellStyleApi = api.ui.shellStyle || null
    const contentController = createSkinContentController({
      window, document, isChallengeDocument: isChallengeDoc, findLeftRails: nativeLeftRails,
      createScrollBridge: api.ui.shellScrollBridge, findSlots: (token) => markerIndex.findSlots(token),
    })
    const { findOutlet: findRouteOutlet, restoreSidebars: restoreDetachedNativeSidebars, syncScrollBridge: syncShellScrollBridge } = contentController
    const historyController = createSkinHistoryController({
      window, document, getScrollRoot: currentScrollRoot,
      readScroll: () => ({ x: currentScrollX(), y: currentScrollY() }), scrollTo: scrollCurrentRootTo,
    })
    const { apply: applyHistory } = historyController
    const windowController = createSkinWindowController({ window, document, contentController })
    const { workspace: shellWorkspace, unbind: unbindWindowInteractions, unmount: unmountShellWindows } = windowController
    const shellTokenProps = new Set()
    const shellTokenValues = new Map()
    const canvasHostController = createSkinCanvasHostController({
      window, document, configController,
      pluginCatalog: {
        features: () => pluginCatalog.features(), settings: () => pluginCatalog.settings(),
        openFeature: (id) => pluginCatalog.openFeature(id), openSettings: (id) => pluginCatalog.openSettings(id),
      },
      siteCardsController: {
        sync: (host, options) => siteCardsController.sync(host, options),
        restore: (options) => siteCardsController.restore(options),
      },
      hooks: {
        canvasPageType, locationText, navigationEntries, isActiveHref, findRouteOutlet, nativeSidebars, markNative,
        renderCanvasTopLinks: () => renderCanvasTopLinks(), restoreCanvasTopLinks: () => restoreCanvasTopLinks(),
        canvasMountProfile: (outlet) => canvasMountProfile(outlet), canvasRestoreProfile: () => canvasRestoreProfile(),
        canvasSearchSetOpen: (host, open, restore) => canvasSearchSetOpen(host, open, restore),
        adoptSearch: (host) => adoptSearch(host), restoreSearch: () => restoreSearch(),
        adoptThemeToggle: (host) => adoptThemeToggle(host),
        canvasCloseContextPill: (restore) => canvasCloseContextPill(restore),
        canvasNativeAction: (action) => canvasNativeAction(action),
        canvasBindSelection: () => canvasBindSelection(), canvasUnbindSelection: () => canvasUnbindSelection(),
        canvasEndDrag: (commit) => canvasEndDrag(commit),
        canvasBeginDrag: (event, surface) => canvasBeginDrag(event, surface),
        canvasBeginResize: (event, surface) => canvasBeginResize(event, surface),
        canvasKeyboardMove: (event, surface) => canvasKeyboardMove(event, surface),
        canvasApplySurfaceModes: () => canvasApplySurfaceModes(),
        canvasSyncAppearance: () => canvasSyncAppearance(),
        bindAppearance: () => appearanceController.bind(),
        canvasBindWindow: () => canvasBindWindow(), canvasUnbindWindow: () => canvasUnbindWindow(),
        canvasScheduleScroll: () => canvasScheduleScroll(), canvasSyncScrollTarget: () => canvasSyncScrollTarget(),
        isCanvasScrollBound: () => canvasScrollController.bound,
        isSurfaceDragging: () => surfaceLayoutController.dragging,
      },
    })
    const {
      mount: mountCanvas, unmount: unmountCanvas, surface: canvasSurface, applyPageClass: canvasApplyPageClass,
      syncText: canvasSyncText, closeSurface: canvasCloseSurface, openPluginFeature,
      restoreSiteSidebar: canvasRestoreSiteSidebar, syncSiteSidebar: canvasSyncSiteSidebar,
      syncPersistentSiteCards: canvasSyncPersistentSiteCards, setSiteStatusExpanded: canvasSiteStatusSetExpanded,
      stopSidebarWatch: canvasStopSidebarWatch, watchSidebar: canvasWatchSidebar,
    } = canvasHostController
    const canvasScrollController = createSkinCanvasScrollController({
      window, document, getSurface: canvasSurface, getViewport: canvasViewport,
      isAsideWide: asideWide, getContentScroller: () => contentController.scroller,
      syncScrollBridge: syncShellScrollBridge, updateProfileScroll: (y, prev) => canvasUpdateProfileScroll(y, prev),
      applyPageClass: canvasApplyPageClass, applySurfaceModes: () => canvasApplySurfaceModes(),
    })
    const { homeRoot: canvasHomeScrollRoot, syncTarget: canvasSyncScrollTarget, schedule: canvasScheduleScroll, bind: canvasBindWindow, unbind: canvasUnbindWindow } = canvasScrollController
    if (typeof api.ui.shellWindowController === 'function') {
      api.ui.shellWindowController((action, value) => (
        action === 'focus' ? windowController.focus(value) : action === 'arrange' ? windowController.arrange()
            : action === 'reset' ? windowController.reset(value) : null
      ))
    }
    if (typeof api.ui.shellScrollRootController === 'function') api.ui.shellScrollRootController(currentScrollRoot)
    if (typeof api.ui.shellAsideController === 'function') {
      api.ui.shellAsideController((id) => asideSetActive(id, document.getElementById('lsb-shell-aside'), true))
    }
    const { host: shellSearchHost, adopt: adoptSearch, restore: restoreSearch, setOpen: canvasSearchSetOpen } = createSkinSearchController({ document })
    const onlineController = createSkinOnlineController({
      window, document, request: (path, options) => api.net.raw(path, options),
      isEnabled: () => configController.config.shell, isChallengeDocument: isChallengeDoc,
      findMarkerNodes: (attr) => markerIndex.get(attr),
    })
    const asideCardsController = createSkinAsideCardsController({
      window, document, store: api.store, getSidebars: nativeSidebars, getLeftRails: nativeLeftRails, getPage: () => api.page,
      isSelfUserCard: (card) => profileController.isSelfUserCard(card),
      isEnabled: () => configController.config.shell, syncOnlineDots: () => onlineController.syncDots(),
    })
    const { adopt: adoptAsideCards, restore: restoreAsideCards, restorePersistent: restoreAsidePersistentCards,
      pruneDetached: pruneDetachedAsideCards, watch: watchOnlineCard, stop: stopOnlineWatch } = asideCardsController
    const asideViewsController = createSkinAsideViewsController({
      window, document, store: api.store, getContext: asideContext,
      getViews: (context) => api.ui.shellAsideViews(context), isEnabled: () => configController.config.shell,
      onSelect() {},
    })
    const { setActive: asideSetActive, sync: syncAsideViews, destroy: destroyAsideViews, bindResize: bindAsideResize, unbindResize: unbindAsideResize } = asideViewsController
    const spaDocumentController = createSkinSpaDocumentController({
      window, document, getConfig: () => configController.config, findRouteOutlet, nativeLeftRails, applyHistory,
      lifecycle: {
        canvasStopSidebarWatch, canvasRestoreSiteSidebar, restoreDetachedNativeSidebars, markNative, preparePersistentSiteCards,
        nativeListOwned: () => api.runtime?.nativeListOwned?.() === true,
        canvasRestoreProfile: () => canvasRestoreProfile(),
        canvasStagePersistentSiteCardOrigins: (root) => canvasStagePersistentSiteCardOrigins(root),
        canvasRebindPersistentSiteCardOrigins: (root) => canvasRebindPersistentSiteCardOrigins(root),
        syncOnlineBoot: (pageDoc) => onlineController.syncBoot(pageDoc),
      },
    })
    const { topicUrl: topicSpaUrl, accepts: isSpaUrl, cacheKey: viewCacheKey, containsTopicPostContent, snapshotOutletAttrs, captureHead: captureRouteHead, parse: parseOutletFrag } = spaDocumentController
    const { refresh: refreshNativeRouteEnhancements, clear: clearNativeRouteEnhancements } = createSkinNativeEnhancementsController({
      window, document, topicUrl: topicSpaUrl, startOnline: () => onlineController.start(),
      findMarkerNodes: (attr) => markerIndex.get(attr),
    })
    const { sync: syncHomeInfiniteScroll, unbind: unbindHomeInfiniteScroll } = createSkinHomeInfiniteController({
      window, document, getConfig: () => configController.config,
      request: (path, options) => api.net.raw(path, options), cacheKey: viewCacheKey,
      containsTopicPostContent, getScrollRoot: canvasHomeScrollRoot,
      nativeListOwned: () => api.runtime?.nativeListOwned?.() === true,
      nativeListConfig: () => api.runtime?.nativeListConfig?.() || null,
    })
    const viewCacheController = createSkinViewCache({
      window, document, request: (path, options) => api.net.raw(path, options), online: onlineController,
      getContext: () => ({ enabled: spaController.bound && configController.config.shell, viewKey: spaController.viewKey, href: location.href }),
      parse: parseOutletFrag, isTopic: topicSpaUrl, cacheKey: viewCacheKey,
    })
    const { remember: rememberView } = viewCacheController
    const spaController = createSkinSpaController({
      window, document, getConfig: () => configController.config,
      request: (path, options) => api.net.raw(path, options), routeDocument: spaDocumentController,
      viewCacheController, historyController, pendingClass: SPA_ROUTE_PENDING_CLASS,
      hooks: {
        findRouteOutlet, stashView, markNative, applyMarkers, fillShell, refreshRouteEnhancements,
        scrollToTopicTarget, refreshNativeRouteEnhancements, unbindHomeInfiniteScroll, syncHomeInfiniteScroll,
        cancelRefresh: () => runtimeController.cancelRefresh(),
      },
      perf: {
        enabled: () => api.hasHandler('perf-probe:record'), now: () => performance.now(),
        span: perfSpan, spanAsync: perfSpanAsync, emit: perfEmit,
        emitGlobal: (name, detail) => api.emitGlobal(name, detail),
      },
    })
    const themesPresent = [...document.getElementsByTagName('style')].some((el) => el.hasAttribute('data-themes-plugin'))
    function applyShellTokens() {
      const root = document.documentElement
      const appearance = configController.effective?.appearance || {}
      const canvasOn = !!configController.config.shell && effectiveUiMode() === 'ios27'
      const shellOn = shellUiActive()
      setClass(root, 'lsb-canvas-reduced-motion', canvasOn && appearance.motion === 'reduced')
      setClass(root, 'lsb-canvas-reduced-transparency', canvasOn && appearance.transparency === 'reduced')
      if (!shellStyleApi) return
      if (!shellOn) {
        for (const prop of shellTokenProps) root.style.removeProperty(prop)
        shellTokenProps.clear()
        shellTokenValues.clear()
        root.classList.remove('lsb-skin-glass-on', 'lsb-canvas-reduced-motion', 'lsb-canvas-reduced-transparency')
        return
      }
      if (!shellTokenProps.size && shellTokenValues.size) shellTokenValues.clear()
      const cssText = shellStyleApi.tokenCss(shellStyleApi.mergeShellTokens(configController.tokenValues(), {}))
      const nextProps = new Set()
      const writeProp = (prop, value) => {
        if (!shellTokenProps.has(prop) || shellTokenValues.get(prop) !== value) {
          root.style.setProperty(prop, value)
          shellTokenValues.set(prop, value)
        }
        nextProps.add(prop)
      }
      for (const declaration of cssText.split(';')) {
        const index = declaration.indexOf(':')
        if (index <= 0) continue
        const prop = declaration.slice(0, index).trim()
        const value = declaration.slice(index + 1).trim()
        if (prop.startsWith('--lsb-shell-') && value) writeProp(prop, value)
      }
      writeProp('--lsb-shell-radius', `${Math.max(8, Math.min(32, canvasFinite(appearance.radius, 16)))}px`)
      for (const prop of shellTokenProps) { if (!nextProps.has(prop)) { root.style.removeProperty(prop); shellTokenValues.delete(prop) } }
      shellTokenProps.clear()
      for (const prop of nextProps) shellTokenProps.add(prop)
      setClass(root, 'lsb-skin-glass-on', shellOn)
    }
    const mediaController = createSkinMediaController({
      window, document, media: api.ui.shellMedia, style: shellStyleApi,
      getContext: () => {
        const canvasMode = canvasHostController.shell instanceof Element && canvasHostController.shell.getAttribute('data-lsb-canvas-shell') === 'true'
        return { config: configController.config, appearance: configController.effective?.appearance || {}, workspace: canvasMode ? document.body : shellWorkspace(), canvasMode }
      },
      toast: (message, options) => api.ui.toast?.(message, options),
    })
    const syncShellMedia = () => { void mediaController.sync() }
    function applyMarkers() {
      const root = document.documentElement
      const cfg = configController.config
      const shellOn = shellUiActive()
      const path = pagePath()
      setClass(root, 'lsb-skin-type-on', !!cfg.typography)
      setClass(root, 'lsb-skin-preview-images', cfg.compactPostImages === true)
      setClass(root, 'lsb-skin-density-compact', cfg.density === '紧凑')
      setClass(root, 'lsb-skin-code-on', !!cfg.codeblock)
      setClass(root, 'lsb-skin-floors-on', !!cfg.floors)
      setClass(root, 'lsb-skin-measure-on', !!cfg.measure)
      setClass(root, 'lsb-skin-shell-on', shellOn)
      setClass(root, 'lsb-skin-shell-home', shellOn && (path === '/' || path === '/index.php'))
      setClass(root, 'lsb-canvas-mode', !!cfg.shell && effectiveUiMode() === 'ios27')
      setClass(root, 'lsb-skin-shell-topic', shellOn && api.page?.type === 'topic')
      setClass(root, 'lsb-skin-shell-user', shellOn && api.page?.type === 'user')
      if (root.classList.contains('lsb-skin-shell-windowed')) root.classList.remove('lsb-skin-shell-windowed')
      if (root.hasAttribute('data-lsb-shell-mode')) root.removeAttribute('data-lsb-shell-mode')
    }
    let lastStyleEl = null
    let lastStyleCss = null
    function restyle() {
      applyMarkers()
      applyShellTokens()
      let el = lastStyleEl?.isConnected && lastStyleEl.id === 'lsb-skin-style' ? lastStyleEl : document.getElementById('lsb-skin-style')
      const css = skinCss(configController.config, { shellActive: shellUiActive(), uiMode: effectiveUiMode() })
      if (!el) {
        el = document.createElement('style')
        el.id = 'lsb-skin-style'
        el.textContent = css
        document.head.appendChild(el)
        lastStyleEl = el
        lastStyleCss = css
        return
      }
      lastStyleEl = el
      if (lastStyleCss !== css) {
        if (el.textContent !== css) el.textContent = css
        lastStyleCss = css
      }
    }
    function nativeHeaders() {
      const headers = new Set()
      const body = document.body
      if (!body) return []
      for (let el = body.firstElementChild; el; el = el.nextElementSibling) {
        const cl = el.classList
        if (el.tagName === 'HEADER' || cl.contains('top') || cl.contains('site-header') || el.hasAttribute('data-site-header')) headers.add(el)
      }
      for (const menu of markerIndex.findSlots('top.menu_links')) {
        if (menu.closest('#mobile-menu, #mobile-menu-drawer, .mobile-menu-drawer')) continue
        let header = menu
        while (header.parentElement && header.parentElement !== body) header = header.parentElement
        if (header.parentElement === body) headers.add(header)
      }
      return [...headers]
    }
    function nativeSidebars() {
      const seen = new Set()
      const out = []
      const push = (el, requireAside) => {
        if (!el.isConnected || (requireAside && el.tagName !== 'ASIDE') || el.id === 'mobile-menu-drawer' || el.classList.contains('mobile-menu-drawer') || seen.has(el)) return
        seen.add(el)
        out.push(el)
      }
      for (const el of markerIndex.getClass('sidebar')) push(el, true)
      for (const el of markerIndex.findSlots('sidebar.stack')) push(el, false)
      return out
    }
    function nativeLeftRails(scope = document) {
      if (scope === document) {
        const out = []
        for (const el of markerIndex.getClass('forum-enhancements-left-fixed')) if (el.isConnected) out.push(el)
        return out
      }
      return typeof scope?.getElementsByClassName === 'function' ? [...scope.getElementsByClassName('forum-enhancements-left-fixed')]
        : [...(scope?.querySelectorAll?.('.forum-enhancements-left-fixed') || [])]
    }
    function markNative(on) {
      for (const el of nativeHeaders()) setClass(el, 'lsb-native-header-hidden', on)
      for (const el of nativeSidebars()) setClass(el, 'lsb-native-sidebar-hidden', on)
      for (const el of nativeLeftRails()) setClass(el, 'lsb-native-left-hidden', on)
      for (const el of markerIndex.getClass('user-card')) {
        if (el.isConnected && el.classList.contains('sidebar-card') && el.hasAttribute('data-lsb-shell-me') !== on) el.toggleAttribute('data-lsb-shell-me', on)
      }
    }
    function asideWide() {
      try { if (typeof window.matchMedia === 'function') return !!window.matchMedia('(min-width: 1100px)').matches } catch { /* noop */ }
      return Number(window.innerWidth || document.documentElement?.clientWidth || 0) >= 1100
    }
    const shellUiActive = () => !!configController.config.shell && (effectiveUiMode() === 'ios27' || asideWide())
    function asideContext() { return { page: api.page, route: api.page, snapshot: api.snapshot, wide: asideWide() } }
    const pluginCatalog = createSkinPluginCatalog({
      getInfo: () => (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).LSB?.info?.(),
      ui: api.ui, request: (name) => api.request(name),
    })
    const profileController = createSkinProfileController({
      window, document, getPage: () => api.page, getMe: () => api.me, getSidebars: nativeSidebars,
      getSelfHost: () => canvasHostController.selfProfileHost, getViewport: canvasViewport,
    })
    const { adoptUserCard, restoreUserCard, mount: canvasMountProfile, restore: canvasRestoreProfile, updateScroll: canvasUpdateProfileScroll } = profileController
    const siteCardsController = createSkinSiteCardsController({ document, getSidebars: nativeSidebars, getLeftRails: nativeLeftRails })
    const { stageOrigins: canvasStagePersistentSiteCardOrigins, rebindOrigins: canvasRebindPersistentSiteCardOrigins } = siteCardsController
    const {
      renderCanvasTopLinks, restoreCanvasTopLinks, adoptTopExtras, restoreTopExtras,
      adoptThemeToggle, restoreThemeToggle, watchTopExtras, stopExtrasWatch,
    } = createSkinTopbarController({
      window, document, store: api.store, isEnabled: () => configController.config.shell,
      getWidthClass: () => configController.widthClass, getTopStatus: () => canvasSurface('top-status'),
      findMarkerNodes: (attr) => markerIndex.get(attr),
    })
    function renderLinks(links) {
      return links.map((link) => {
        const feature = link.plugin ? ` data-lsb-plugin-feature="${esc(link.plugin)}"` : ''
        if (link.rpc || link.panel) {
          const attr = link.rpc ? `data-lsb-rpc="${esc(link.rpc)}"` : `data-lsb-panel="${esc(link.panel)}"`
          return `<button type="button" class="lsb-shell-link" ${attr}${feature}><span class="lsb-shell-link-label">${esc(link.label)}</span></button>`
        }
        const active = isActiveHref(link.href) ? ' is-active' : ''
        const count = Number.isFinite(link.count) ? `<span class="lsb-shell-count">${esc(String(link.count))}</span>` : ''
        return `<a class="lsb-shell-link${active}" href="${esc(link.href)}"${active ? ' aria-current="page"' : ''}><span class="lsb-shell-link-label">${esc(link.label)}</span>${count}</a>`
      }).join('')
    }
    function paintActive(host) {
      if (!(host instanceof Element)) return
      const links = host.getElementsByClassName('lsb-shell-link')
      for (let i = 0; i < links.length; i++) {
        const a = links[i]
        if (a.tagName !== 'A') continue
        const active = isActiveHref(a.getAttribute('href'))
        a.classList.toggle('is-active', active)
        if (active) a.setAttribute('aria-current', 'page')
        else a.removeAttribute('aria-current')
      }
    }
    function setSection(host, title, links, collapsible = false) {
      if (!(host instanceof Element)) return
      const sig = `${collapsible}${title}${JSON.stringify(links)}`
      if (host.dataset.sig === sig) { paintActive(host); return }
      host.dataset.sig = sig
      host.hidden = collapsible && !links.length
      if (!links.length) {
        if (collapsible) host.querySelector('.lsb-shell-nav')?.replaceChildren()
        else host.innerHTML = ''
        return
      }
      if (collapsible) {
        let details = host.querySelector('details.lsb-shell-nav-section')
        if (!details) {
          details = document.createElement('details')
          details.className = 'lsb-shell-nav-section'
          details.innerHTML = '<summary class="lsb-shell-tools-toggle"></summary><div class="lsb-shell-nav"></div>'
          host.replaceChildren(details)
        }
        details.querySelector('summary').textContent = title
        details.querySelector('.lsb-shell-nav').innerHTML = renderLinks(links)
        return
      }
      host.innerHTML = `<section class="lsb-shell-nav-section">${title ? `<h2>${esc(title)}</h2>` : ''}<div class="lsb-shell-nav">${renderLinks(links)}</div></section>`
    }
    const timelineController = createSkinTimelineController({
      window, document, getPage: () => api.page, getPostSelector: () => api.sel?.topicPosts,
      getScrollRoot: currentScrollRoot, isEnabled: () => configController.config.shell,
      hasPerfProbe: () => api.hasHandler('perf-probe:record'), emitPerf: perfEmit,
    })
    const { ensure: ensureTimeline, schedule: scheduleTimeline, bind: bindWindow, unbind: unbindWindow } = timelineController
    const { close: canvasCloseContextPill, act: canvasNativeAction, bind: canvasBindSelection, unbind: canvasUnbindSelection } = createSkinSelectionController({
      window, document, ui: api.ui, getPill: () => canvasSurface('context-pill'),
      getSurfaceHost: () => canvasHostController.surfaceHost, getActiveSheet: () => canvasHostController.activeSheet,
      getViewport: canvasViewport, nextZIndex: () => canvasHostController.nextZIndex(), restoreFocus: () => canvasHostController.restoreFocus(),
    })
    const surfaceLayoutController = createSkinSurfaceLayoutController({
      window, configController, getSurfaceHost: () => canvasHostController.surfaceHost,
      getSurface: canvasSurface, getViewport: canvasViewport,
      stateApi: { CANVAS_DEFAULT_SURFACES, resolveSurfaceMode, clampSurfaceRect },
      persistRect: canvasPersistSurfaceRect, setSiteStatusExpanded: canvasSiteStatusSetExpanded,
      syncSiteSidebar: canvasSyncSiteSidebar, nextZIndex: () => canvasHostController.nextZIndex(), closeSurface: canvasCloseSurface,
    })
    const { applyModes: canvasApplySurfaceModes, endDrag: canvasEndDrag, beginDrag: canvasBeginDrag, beginResize: canvasBeginResize, keyboardMove: canvasKeyboardMove } = surfaceLayoutController
    const appearanceController = createSkinAppearanceController({
      window, document, ui: api.ui, configController, mediaController,
      getSurfaceHost: () => canvasHostController.surfaceHost, getSurface: canvasSurface,
      getShell: () => canvasHostController.shell, locationText, saveState: saveCanvasState,
      applyTokens: applyShellTokens, syncMedia: syncShellMedia, applySurfaceModes: canvasApplySurfaceModes,
    })
    const { sync: canvasSyncAppearance } = appearanceController
    function shellPartsOf(el) {
      if (el._lsbParts) return el._lsbParts
      const header = el.firstElementChild?.id === 'lsb-shell-header' ? el.firstElementChild : null
      const workspace = header?.nextElementSibling?.id === 'lsb-shell-workspace' ? header.nextElementSibling : null
      const rail = workspace?.firstElementChild?.id === 'lsb-shell-rail' ? workspace.firstElementChild : null
      const aside = rail?.nextElementSibling?.id === 'lsb-shell-aside' ? rail.nextElementSibling : null
      const railScroll = rail?.firstElementChild
      if (header && workspace && rail && aside && railScroll) {
        const h1 = header.firstElementChild
        const searchHost = h1?.nextElementSibling || null
        const extras = searchHost?.nextElementSibling || null
        const where = extras?.nextElementSibling || null
        const theme = where?.nextElementSibling || null
        const me = railScroll.firstElementChild || null
        const secHome = me?.nextElementSibling || null
        const secBoards = secHome?.nextElementSibling || null
        const secTools = secBoards?.nextElementSibling || null
        const site = aside.lastElementChild?.firstElementChild || null
        if (searchHost && extras && where && theme && me && secHome && secBoards && secTools && site) {
          return (el._lsbParts = { searchHost, extras, theme, me, site, where, secHome, secBoards, secTools })
        }
      }
      return (el._lsbParts = {
        searchHost: el.querySelector('.lsb-shell-search-host'),
        extras: el.querySelector('[data-lsb-shell-extras]'),
        theme: el.querySelector('[data-lsb-shell-theme]'),
        me: el.querySelector('[data-lsb-shell-me]'),
        site: el.querySelector('[data-lsb-shell-site]'),
        where: el.querySelector('[data-lsb-shell-where]'),
        secHome: el.querySelector('[data-lsb-shell-section="home"]'),
        secBoards: el.querySelector('[data-lsb-shell-section="boards"]'),
        secTools: el.querySelector('[data-lsb-shell-section="tools"]'),
      })
    }
    function findHeadIconHref() {
      const links = document.head?.getElementsByTagName?.('link')
      if (!links) return ''
      for (let i = 0; i < links.length; i++) {
        const rel = links[i].getAttribute('rel') || ''
        if (rel === 'icon' || hasSpaceToken(rel, 'icon')) return links[i].getAttribute('href') || ''
      }
      return ''
    }
    function ensureShell() {
      let el = document.getElementById('lsb-shell')
      if (el) {
        if (el.parentNode !== document.body) document.body.append(el)
        return el
      }
      el = document.createElement('div')
      el.id = 'lsb-shell'
      let bodyTop = null
      for (let c = document.body?.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains('top')) { bodyTop = c; break }
      const nativeBrand = bodyTop?.getElementsByClassName('brand')[0]
      const nativeLogo = nativeBrand?.tagName === 'A' ? nativeBrand.querySelector('img[src], source[src]') : null
      const logoSrc = (nativeLogo instanceof Element && nativeLogo.getAttribute('src'))
        || findHeadIconHref() || '/app/assets/index.svg'
      el.innerHTML =
        `<header id="lsb-shell-header"><a class="lsb-shell-brand" href="/"><img class="lsb-shell-logo" src="${esc(logoSrc)}" alt="" width="22" height="22">LINUX SB</a>` +
        `<div class="lsb-shell-search-host"></div><nav class="lsb-shell-extras" data-lsb-shell-extras aria-label="站点入口"></nav><div class="lsb-shell-where" data-lsb-shell-where></div><div class="lsb-shell-theme" data-lsb-shell-theme></div></header>` +
        `<div id="lsb-shell-workspace" data-lsb-shell-workspace><aside id="lsb-shell-rail" aria-label="氢导航"><div class="lsb-shell-rail-scroll"><div class="lsb-shell-me" data-lsb-shell-me></div><div data-lsb-shell-section="home"></div><div data-lsb-shell-section="boards"></div><div data-lsb-shell-section="tools"></div></div>` +
        `<div class="lsb-shell-rail-foot"><button type="button" class="lsb-shell-settings" data-lsb-shell-settings>设置</button></div></aside>` +
        `<aside id="lsb-shell-aside" aria-label="站点信息"><nav id="lsb-shell-aside-tabs" role="tablist" aria-label="右栏视图" hidden></nav><div class="lsb-shell-aside-panes"><section data-lsb-shell-aside-pane="site" data-lsb-shell-site aria-label="站点" tabindex="0"></section></div></aside></div>`
      el.querySelector('[data-lsb-shell-settings]').addEventListener('click', () => api.ui.openPanel('skin'))
      el.querySelector('#lsb-shell-rail').addEventListener('click', (e) => {
        const featureBtn = e.target.closest('[data-lsb-plugin-feature]')
        if (featureBtn) { e.preventDefault(); openPluginFeature(featureBtn.getAttribute('data-lsb-plugin-feature')); return }
        const rpcBtn = e.target.closest('[data-lsb-rpc]')
        if (rpcBtn) { e.preventDefault(); api.request(rpcBtn.getAttribute('data-lsb-rpc')); return }
        const btn = e.target.closest('[data-lsb-panel]')
        if (btn) { e.preventDefault(); api.ui.openPanel(btn.getAttribute('data-lsb-panel')) }
      })
      shellPartsOf(el)
      document.body.append(el)
      return el
    }
    function syncShellRoute(el = document.getElementById('lsb-shell')) {
      if (configController.config.shell && el?.getAttribute?.('data-lsb-canvas-shell') === 'true') {
        canvasApplyPageClass(); markNative(true); canvasSyncText(); canvasSyncAppearance(); canvasApplySurfaceModes(); canvasWatchSidebar()
        return
      }
      applyMarkers()
      if (!(el instanceof Element)) return
      const parts = shellPartsOf(el)
      if (parts.where) {
        const text = locationText()
        if (parts.where.textContent !== text) parts.where.textContent = text
      }
      paintActive(parts.secHome)
      paintActive(parts.secBoards)
      if (ensureTimeline(el)) { bindWindow(); scheduleTimeline() } else unbindWindow()
      syncAsideViews(el)
    }
    let filledRouteShell = null
    function syncShellContent(el, { skipOnlineDots = false } = {}) {
      const parts = shellPartsOf(el)
      pruneDetachedAsideCards()
      adoptSearch(parts.searchHost)
      adoptTopExtras(parts.extras)
      adoptThemeToggle(parts.theme)
      adoptUserCard(parts.me)
      adoptAsideCards(parts.site, { skipOnlineDots })
      watchOnlineCard()
      watchTopExtras()
      setSection(parts.secHome, '', siteEntries())
      setSection(parts.secBoards, '版块', collectBoards())
      setSection(parts.secTools, '工具', pluginCatalog.tools(), true)
      syncShellRoute(el)
    }
    function fillShell({ skipPostSync = false } = {}) {
      if (!(findRouteOutlet() instanceof Element)) return null
      const el = ensureShell()
      syncShellContent(el, { skipOnlineDots: skipPostSync })
      syncShellScrollBridge(currentScrollRoot())
      if (!skipPostSync) { syncHomeInfiniteScroll(); syncShellMedia() }
      filledRouteShell = el
      return el
    }
    function refreshShellAfterNotify() {
      if (!(findRouteOutlet() instanceof Element)) return
      const el = document.getElementById('lsb-shell')
      if (el !== filledRouteShell || el?.parentNode !== document.body) { fillShell(); return }
      syncShellContent(el)
      syncShellScrollBridge(currentScrollRoot())
      syncHomeInfiniteScroll()
    }
    function refreshRouteEnhancements(serial) {
      if (!spaController.isCurrent(serial)) return false
      applyMarkers()
      refreshShellAfterNotify()
      refreshNativeRouteEnhancements()
      onlineController.scheduleRefresh(0, true, !spaDocumentController.freshOnlineRoster)
      if (!spaController.isCurrent(serial)) return false
      try {
        const EventCtor = window.CustomEvent || CustomEvent
        document.dispatchEvent(new EventCtor(SPA_ROUTE_COMMITTED_EVENT, { detail: { href: location.href, serial } }))
      } catch { /* optional hook */ }
      spaController.markFilled(serial)
      return true
    }
    function preparePersistentSiteCards() {
      canvasSyncPersistentSiteCards()
      const host = document.querySelector('#lsb-shell-aside [data-lsb-shell-site]')
      if (host) adoptAsideCards(host)
      return asideCardsController.hasReadyPromotion() || siteCardsController.hasReadyPromotion()
    }
    function stashView(key) {
      if (!key) return
      try {
        const normalized = new URL(key, location.origin).href
        if (!isSpaUrl(normalized)) return
        preparePersistentSiteCards()
        if (topicSpaUrl(normalized)) return
      } catch { return }
      restoreAsideCards()
      canvasStopSidebarWatch()
      canvasRestoreSiteSidebar()
      canvasRestoreProfile()
      restoreDetachedNativeSidebars()
      const outlet = findRouteOutlet()
      if (!outlet?.firstChild || containsTopicPostContent(outlet)) return
      const frag = document.createDocumentFragment()
      while (outlet.firstChild) frag.appendChild(outlet.firstChild)
      rememberView(key, {
        frag, title: document.title, head: captureRouteHead(),
        scrollX: currentScrollX(), scrollY: currentScrollY(), live: true, attrs: snapshotOutletAttrs(outlet),
      })
    }
    function scrollToTopicTarget(urlLike = location.href) {
      const url = topicSpaUrl(urlLike)
      const replyid = url?.searchParams.get('replyid') || ''
      const floor = url?.searchParams.get('floor') || ''
      const selector = /^[1-9]\d*$/.test(replyid) ? `#post-${replyid}` : /^[1-9]\d*$/.test(floor) ? `[data-floor="${floor}"]` : ''
      let node = null
      if (selector) { try { node = document.querySelector(selector) } catch { node = null } }
      if (node) { node.scrollIntoView?.({ block: 'center' }); return true }
      let hash = ''
      try { hash = new URL(urlLike, location.href).hash } catch { return false }
      if (!hash) return false
      try { node = document.getElementById(decodeURIComponent(hash.slice(1))) || document.querySelector(hash) } catch { return false }
      node?.scrollIntoView?.()
      return !!node
    }
    function currentScrollRoot() { return canvasScrollController.root() }
    function currentScrollY() {
      const rootY = Number(currentScrollRoot()?.scrollTop || 0)
      return rootY > 0 ? rootY : Number(window.scrollY || window.pageYOffset || 0)
    }
    function currentScrollX() {
      const rootX = Number(currentScrollRoot()?.scrollLeft || 0)
      return rootX > 0 ? rootX : Number(window.scrollX || window.pageXOffset || 0)
    }
    function scrollCurrentRootTo(x = 0, y = 0) {
      const root = currentScrollRoot()
      if (root) {
        const nextX = Math.max(0, Number(x) || 0)
        const nextY = Math.max(0, Number(y) || 0)
        root.scrollLeft = nextX
        root.scrollTop = nextY
        window.scrollTo(nextX, nextY)
        canvasScheduleScroll()
        return
      }
      window.scrollTo(x, y)
    }
    function perfEmit(name, ms) {
      try {
        if (!api.hasHandler('perf-probe:record')) return
        let href = ''
        try { href = location.pathname + location.search } catch { /* noop */ }
        api.emitGlobal('perf:span', { name, plugin: 'skin', ms, href, t: Date.now() })
      } catch { /* noop */ }
    }
    function perfSpan(name, fn) {
      if (!api.hasHandler('perf-probe:record')) return fn()
      const t0 = performance.now()
      try { return fn() } finally { perfEmit(name, performance.now() - t0) }
    }
    async function perfSpanAsync(name, fn) {
      if (!api.hasHandler('perf-probe:record')) return fn()
      const t0 = performance.now()
      try { return await fn() } finally { perfEmit(name, performance.now() - t0) }
    }
    const runtimeController = createSkinRuntimeController({
      window, document, configController, timelineController, mediaController,
      onlineController, viewCacheController, spaController, canvasHostController, shellTokenProps,
      getSettingsController: () => settingsController,
      challengeAttr: CLOUDFLARE_CHALLENGE_ATTR, isChallengeDocument: isChallengeDoc,
      hooks: {
        asideWide, restyle, markNative, currentScrollX, currentScrollY, scrollCurrentRootTo,
        clearNativeRouteEnhancements, unbindWindow, unbindWindowInteractions, unbindAsideResize,
        stopOnlineWatch, stopExtrasWatch, destroyAsideViews, unmountCanvas, unmountShellWindows,
        restoreAsideCards, restoreAsidePersistentCards, restoreUserCard, restoreTopExtras,
        restoreThemeToggle, restoreSearch, unbindHomeInfiniteScroll, refreshNativeRouteEnhancements,
        bindAsideResize, mountCanvas, fillShell, syncHomeInfiniteScroll, syncShellMedia,
        adoptSearch, shellSearchHost, adoptThemeToggle, adoptUserCard, adoptAsideCards, watchOnlineCard, findRouteOutlet,
        canvasMountProfile, canvasSurface, canvasSyncSiteSidebar, canvasSyncAppearance,
        syncLegacyTools: () => {
          const el = document.getElementById('lsb-shell')
          if (el) setSection(shellPartsOf(el).secTools, '工具', pluginCatalog.tools(), true)
        },
        syncAsideViews: (el) => syncAsideViews(el),
        disposeMarkers: () => { markerIndex.dispose(); shellTokenValues.clear(); lastStyleEl = null; lastStyleCss = null },
      },
    })
    runtimeControllerRef = runtimeController
    const { applyAll, scheduleRefresh } = runtimeController
    const settingsController = createSkinSettingsController({
      document, ui: api.ui, getConfig: () => api.config(), saveConfig: (patch) => api.saveConfig(patch),
      configController, mediaController, applyAll,
    })
    api.ui.configTab({ name: '界面精修', order: 80, render: settingsController.render })
    settingsController.syncMenu()
    api.on('config:changed:skin', runtimeController.onConfigChanged)
    api.on('route:changed', () => {
      // Let the native lightbox release its gallery, gesture and focus state on a soft navigation.
      document.querySelector('.image-lightbox-overlay:not([hidden]) .image-lightbox-close')?.click()
      scheduleRefresh(true)
    })
    api.on('plugin:activated', () => runtimeController.schedulePluginSync())
    api.on('plugin:disabled', () => runtimeController.schedulePluginSync())
    api.on('topic:posts-added', scheduleTimeline)
    markerIndex.ensureInit()
    const onDomReady = () => scheduleRefresh(false)
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onDomReady, { once: true })
    api.onDispose(() => {
      document.removeEventListener('DOMContentLoaded', onDomReady)
      filledRouteShell = null
      runtimeController.dispose()
    })
    api.handle('skin:debug', () => ({
      active: { ...configController.config },
      markers: [...document.documentElement.classList].filter((c) => c.startsWith('lsb-skin-')),
      styleBytes: (document.getElementById('lsb-skin-style')?.textContent || '').length,
      themesPluginDetected: themesPresent,
      canvas: canvasDebugSnapshot(),
      shell: {
        on: !!configController.config.shell,
        mounted: !!document.getElementById('lsb-shell'),
        boards: collectBoards().length,
        location: locationText(),
        timeline: !!document.getElementById('lsb-shell-timeline'),
        me: !!document.querySelector('#lsb-shell .sidebar-card.user-card'),
        extras: document.querySelectorAll('.lsb-shell-extras a').length,
        aside: document.querySelectorAll('#lsb-shell-aside .sidebar-card').length,
        spa: spaController.bound,
        windows: [],
        layoutKey: '',
        scrollBridge: !!contentController.bridge,
      },
    }))
    applyAll()
    return {}
  }
  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else (w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
(function () {
  'use strict'

  const manifest = {
    id: 'live-feed', name: '实时流', version: '1.2.28',
    description: '新帖/新回复免刷新送达：视口锚点无感插入 + 打字免打扰 + 新动态高亮并同步评论数',
    author: 'you', requires: { base: '^0.1.0' }, permissions: ['read', 'storage', 'ui', 'events'],
    config: {
      pollSec: { type: 'number', label: '前台轮询间隔 (秒)', default: 30 },
      bgSec: { type: 'number', label: '后台标签轮询间隔 (秒)', default: 150 },
      toastOnNew: { type: 'switch', label: '发现新内容时弹提示', default: true },
      notifyDesktop: { type: 'switch', label: '桌面通知', default: false },
      autoInsert: { type: 'switch', label: '自动插入（时机合适时免点击）', default: true },
      anchorScroll: { type: 'switch', label: '视口锚点补偿（插入时画面不跳动）', default: true, desc: '关闭后仅在页面顶部自动插入，其余情况出横幅' },
      pauseWhileTyping: { type: 'switch', label: '写回复期间不自动插入', default: true, desc: '仍会照常检查并出横幅，写完自动补上' },
      highlightBumped: { type: 'switch', label: '老帖有新回复时原地高亮', default: true },
      trackTopicReplies: { type: 'switch', label: '跟踪当前帖新回复', default: true },
      maxInsert: { type: 'number', label: '单次最多加载数', default: 30 },
      jitterMs: { type: 'number', label: '选主随机延迟 (ms)', default: 800 },
    },
  }

  const ANCHOR_FRAMES = 8, USER_SCROLL_TOLERANCE = 24, MAX_PAGE_CATCHUP = 3, MAX_PROMOTION_PAGES = 16
  const LIST_TYPES = new Set(['home', 'forum', 'featured', 'hot_discussions', 'footprint'])
  const EDITOR_FOCUS_SELECTOR = 'textarea,[contenteditable="true"],[contenteditable=""],input:not([type=radio]):not([type=checkbox]):not([type=submit]):not([type=button]):not([type=reset])'
  const DRAFT_SELECTOR = 'form.ajax-reply-form textarea,form[action="/reply_edit"] textarea,form[action="/topic_edit"] textarea,textarea[name="body"],textarea[name="content"]'

  function setup(api) {
    let cfg = api.config()
    api.on('config:changed:live-feed', () => {
      cfg = api.config()
      if ((api.page.type === 'topic') !== (mode === 'topic') || (!cfg.trackTopicReplies && mode === 'topic')) init()
      if (shouldPoll()) scheduleNext()
    })

    let msgBase = null
    async function msgDelta() {
      try {
        const n = (await api.request('unread-sentinel:debug')).inbox().length
        if (msgBase == null) msgBase = n
        return Math.max(0, n - msgBase)
      } catch { return 0 }
    }

    let mode = null, ctx = {}, pending = [], banner = null, bannerAction = null
    let navGen = 0, disposed = false, election = null, anchorEpoch = 0, anchorFrames = 0
    let loadedTarget = null, loadedCount = 0, insertedRows = [], sharedTail = null
    let publication = 0, publicationPage = 0
    const receivedPages = new Map(), bumpTimers = new Map()
    const publisherSession = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
    let timer = null, nextAt = null, wakeTimer = null, catchupTimer = null, lastWake = 0
    let localWake = false, deferPromotion = false, inflight = null, promotionPoll = null
    let lastErr = null, lastFresh = 0, lastBumped = 0, failures = 0

    function currentRouteKey() {
      const url = new URL(location.href)
      url.pathname = url.pathname.replace(/\/+$/, '') || '/'
      if (url.pathname === '/index.php') url.pathname = '/'
      url.searchParams.sort()
      return url.pathname + url.search
    }

    const captureContext = () => ({ gen: navGen, mode, ul: ctx.ul || null, tid: mode === 'topic' ? Number(ctx.tid) || 0 : 0, routeKey: ctx.routeKey })
    const currentTopicUl = () => document.querySelector(api.sel?.topicUl || 'ul.topic-post-list, ul.post-list')
    const currentRoutePage = () => { try { return api.parse.detectPage(location) } catch { return api.page || {} } }
    const freshnessOf = (it) => `${it.replies ?? ''}#${it.lastActiveTs ?? 0}`

    function listRowId(li) {
      if (!li) return null
      const cl = li.classList
      if (cl.contains('notification-item') || cl.contains('post-entry')
        || cl.contains('user-follow-user-item') || cl.contains('topic-collections-collection-row')
        || cl.contains('node-node-row')) return null
      const pe = li.parentElement
      if (pe) {
        if (pe.classList.contains('node-node-list')) return null
        if (!pe.classList.contains('post-list') && li.closest('.node-node-list')) return null
      }
      const titles = li.getElementsByClassName('post-title')
      let href = ''
      for (let i = 0; i < titles.length; i++) {
        const a = titles[i]
        if (a.tagName === 'A' && !a.classList.contains('post-author')) { href = a.getAttribute('href') || ''; break }
      }
      if (!href) return null
      if (href.startsWith('/topic/')) {
        const fast = href.match(/^\/topic\/([1-9]\d*)\/?$/)
        if (fast) {
          const id = Number(fast[1])
          return Number.isSafeInteger(id) ? id : null
        }
      }
      try {
        const url = new URL(href, location.href)
        const m = url.pathname.match(/^\/topic\/([1-9]\d*)\/?$/)
        const id = m ? Number(m[1]) : null
        return url.origin === location.origin && Number.isSafeInteger(id) ? id : null
      } catch { return null }
    }
    const isListRow = (li) => listRowId(li) != null

    function currentListUl() {
      const sel = api.sel?.listUl || 'ul.post-list'
      const isNode = currentRoutePage().type === 'node'
      const checkUl = (ul) => {
        if (ul.tagName !== 'UL' || ul.classList.contains('topic-post-list') || ul.classList.contains('node-node-list')) return false
        if (isNode && !ul.classList.contains('node-topic-list')) return false
        for (let c = ul.firstElementChild; c; c = c.nextElementSibling) {
          const cl = c.classList
          if (cl.contains('post-entry') || (c.tagName === 'LI' && cl.contains('post-item') && !isListRow(c))) return false
        }
        return true
      }
      if (sel === 'ul.post-list') {
        const outlets = []
        const walkOutlets = (el) => {
          const tag = el.tagName
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
          if (tag === 'DIV' && el.id === 'lsb-shell') return
          if (tag === 'UL' && el.classList.contains('post-list')) return
          if (tag === 'LI' && el.classList.contains('post-item')) return
          const cl = el.classList
          if (cl.contains('lsb-canvas-content-root') || cl.contains('main-panel')) outlets.push(el)
          for (let c = el.firstElementChild; c; c = c.nextElementSibling) walkOutlets(c)
        }
        const winContent = document.getElementById('lsb-shell-window-content')
        if (winContent) for (const m of winContent.getElementsByTagName('main')) if (m.classList.contains('wrap')) outlets.push(m)
        if (document.body) walkOutlets(document.body)
        for (let i = 0; i < outlets.length; i++) {
          let found = null
          const walkUl = (el) => {
            if (found) return
            const tag = el.tagName
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') return
            if (tag === 'UL' && el.classList.contains('post-list')) {
              if (checkUl(el)) found = el
              return
            }
            if (tag === 'LI' && el.classList.contains('post-item')) return
            for (let c = el.firstElementChild; c; c = c.nextElementSibling) walkUl(c)
          }
          walkUl(outlets[i])
          if (found) return found
        }
        return null
      }
      for (const outlet of document.querySelectorAll('#lsb-shell-window-content main.wrap, .lsb-canvas-content-root, .main-panel')) {
        for (const ul of outlet.querySelectorAll(sel)) {
          if (checkUl(ul)) return ul
        }
      }
      return null
    }

    function listRowsById() {
      const rows = new Map()
      for (const li of ctx.ul.querySelectorAll(':scope > li.post-item')) {
        const id = listRowId(li)
        if (id && !rows.has(id)) rows.set(id, li)
      }
      return rows
    }

    function isSocialListPage() {
      const url = new URL(location.href)
      return ['/', '/index.php'].includes(url.pathname) && url.searchParams.get('sort') === 'following'
        && ['following', 'followers'].includes(url.searchParams.get('follow_view'))
    }
    const isUserTopicList = (p = api.page) => p?.type === 'user' && ['topics', 'replies'].includes(p.tab || 'topics')
    const isNodeTopicList = (p = api.page) =>
      p?.type === 'node' && Number.isSafeInteger(Number(p.id)) && Number(p.id) > 0 && Number(p.page || 1) === 1 && ['comment', 'new'].includes(p.sort || 'comment')
    const listSort = () => (api.page.type === 'node' ? api.page.sort : api.page.type === 'user' ? (api.page.tab === 'replies' ? 'comment' : 'post') : (api.page.sort === 'comment' ? 'comment' : 'post'))
    const isPublicationSort = () => ctx.sort === 'post' || ctx.sort === 'new'
    const shouldPoll = () => !disposed && !!mode && !!election?.isLeader
    const isTopicListPage = (p = api.page) => !isSocialListPage() && (LIST_TYPES.has(p?.type) || isNodeTopicList(p) || isUserTopicList(p))

    function contextActive(token) {
      if (disposed || !token || token.signal?.aborted || token.gen !== navGen || token.mode !== mode || token.routeKey !== currentRouteKey()) return false
      if (!(token.ul?.nodeType === 1) || !token.ul.isConnected || ctx.ul !== token.ul) return false
      const page = currentRoutePage()
      if (token.mode === 'topic') {
        return page.type === 'topic' && Number(page.id) === token.tid && api.page?.type === 'topic'
          && Number(api.page.id) === token.tid && Number(ctx.tid) === token.tid && currentTopicUl() === token.ul
      }
      return token.mode === 'list' && isTopicListPage(page) && currentListUl() === token.ul
    }

    function listUrl() {
      if (api.page.type === 'forum') return api.routes.forum(api.page.id, { sort: ctx.sort === 'post' ? 'post' : undefined })
      const q = new URLSearchParams(location.search)
      q.delete('p')
      const qs = q.toString()
      return location.pathname.replace(/\/+$/, '') + (qs ? '?' + qs : '') || '/'
    }

    function streamKey() {
      if (mode === 'topic') return `topic:${ctx.tid}`
      if (mode === 'list') {
        const url = new URL(listUrl(), location.origin)
        if (url.pathname === '/index.php') url.pathname = '/'
        url.searchParams.sort()
        return `list:${url.pathname}${url.search}`
      }
      return `inactive:${location.pathname}${location.search}`
    }

    function captureList() {
      const ul = currentListUl()
      if (!ul || ul.getElementsByClassName('notification-item').length) return false
      const seen = new Map()
      const capturedEls = new WeakSet()
      const byEl = api.snapshot?._listByEl
      let maxId = 0, maxTs = 0
      const items = ul.getElementsByClassName('post-item')
      for (let i = 0; i < items.length; i++) {
        const li = items[i]
        if (li.tagName !== 'LI' || !isListRow(li)) continue
        const it = byEl?.get(li) || api.parse.listItem(li)
        if (it?.id) {
          seen.set(it.id, freshnessOf(it))
          capturedEls.add(li)
          if (it.id > maxId) maxId = it.id
          if ((it.lastActiveTs || 0) > maxTs) maxTs = it.lastActiveTs || 0
        }
      }
      ctx = { ul, seen, capturedEls, maxId, maxTs, sort: listSort(), prime: listSort() === 'comment', routeKey: currentRouteKey() }
      mode = 'list'
      return true
    }

    function captureTopic() {
      const tid = api.page.type === 'topic' ? api.page.id : null
      const t = api.snapshot?.topic, ul = currentTopicUl()
      if (!tid || !t || !ul) return false
      const seenPosts = new Set()
      let maxPostId = 0
      const posts = api.dom.posts()
      for (let i = 0; i < posts.length; i++) {
        const li = posts[i]
        const id = Number((li.id || '').match(/^post-(\d+)/)?.[1] || 0)
        if (!id) continue
        seenPosts.add(id)
        if (id > maxPostId) maxPostId = id
      }
      ctx = { tid, ul, maxPostId, pages: t.pages || 1, seenPosts, routeKey: currentRouteKey() }
      mode = 'topic'
      return true
    }

    function ackLivePost(id) {
      if (!id || mode !== 'topic') return
      ;(ctx.seenPosts ||= new Set()).add(id)
    }
    const isKnownPost = (id) => !id || !!(ctx.seenPosts?.has(id) || document.getElementById('post-' + id))

    function clearBumps() {
      for (const [row, tid] of bumpTimers) { clearTimeout(tid); row.classList.remove('lsb-live-bumped') }
      bumpTimers.clear()
      document.querySelectorAll('li.post-item.lsb-live-bumped').forEach((r) => r.classList.remove('lsb-live-bumped'))
    }

    function teardown() {
      const op = inflight
      inflight = null; promotionPoll = null; op?.controller.abort()
      lastErr = null; lastFresh = 0; lastBumped = 0; failures = 0
      clearTimeout(wakeTimer); clearTimeout(catchupTimer); clearTimeout(timer)
      wakeTimer = catchupTimer = timer = nextAt = null; localWake = false
      anchorEpoch++; loadedTarget = null; loadedCount = 0; receivedPages.clear(); insertedRows = []; sharedTail = null
      clearBumps(); banner?.remove(); banner = null; bannerAction = null; pending = []; mode = null; ctx = {}
    }

    function init() {
      if (disposed) return
      teardown()
      navGen += 1
      if (api.page.type === 'topic' && cfg.trackTopicReplies) { if (!captureTopic()) mode = null }
      else if (!isTopicListPage() || !captureList()) mode = null
      election?.setScope(streamKey())
    }

    function pinnedCount() {
      if (!ctx.ul || mode !== 'list') return 0
      let c = 0
      for (const li of ctx.ul.children) {
        if (li.classList.contains('topic-pinned') || li.querySelector('.topic-badge.pinned')) c++
        else break
      }
      return c
    }

    api.ui.style(
      '.lsb-live-banner{cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;position:fixed;z-index:1200;top:var(--lsb-live-top,64px);left:var(--lsb-live-left,12px);width:var(--lsb-live-width,calc(100% - 24px));box-sizing:border-box;max-width:520px;margin:0;padding:9px 12px;border:1px solid var(--brand,#5eaaa0);border-radius:8px;background:var(--brand-soft,#eef7f5);color:var(--brand-hover,#3d7a72);list-style:none;font:600 13px/1.4 system-ui,sans-serif;text-align:center;white-space:normal;overflow-wrap:anywhere}' +
      '.lsb-live-banner:hover{border-style:solid}.lsb-live-banner:focus-visible{outline:2px solid var(--brand,#5eaaa0);outline-offset:2px}' +
      '.lsb-live-banner .lsb-live-dot{flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:var(--brand,#5eaaa0);animation:lsb-live-pulse 1.6s ease-in-out infinite}' +
      '.lsb-live-banner.is-quiet{border-style:solid;opacity:.85;font-weight:500}' +
      '@media(prefers-reduced-motion:reduce){.lsb-live-banner .lsb-live-dot{animation:none}}' +
      '@keyframes lsb-live-pulse{50%{opacity:.25}}' +
      'li.post-item.lsb-live-bumped{animation:lsb-live-bump 2.4s ease-out;opacity:1}' +
      'li.post-item.lsb-seen.lsb-live-bumped{opacity:1}li.post-item.lsb-seen.lsb-live-bumped .post-title{color:inherit}li.post-item.lsb-seen.lsb-live-bumped img{filter:none}' +
      '@keyframes lsb-live-bump{0%,28%{background:var(--brand-soft,#eef7f5);box-shadow:inset 4px 0 0 var(--brand,#5eaaa0)}100%{background:transparent;box-shadow:none}}',
    )

    function scrollRoot() {
      const root = api.ui.shellScrollRoot?.()
      return root?.isConnected && root.contains(ctx.ul) ? root : null
    }
    const scrollTop = () => scrollRoot()?.scrollTop ?? window.scrollY ?? window.pageYOffset ?? 0
    const nearTop = () => scrollTop() < 240

    function placeBanner() {
      if (!banner || banner.style.display === 'none' || !ctx.ul?.isConnected) return
      const root = scrollRoot()
      const r = (root || ctx.ul.closest('.main-panel') || ctx.ul).getBoundingClientRect()
      const left = Math.max(12, r.left + 12), right = Math.min(window.innerWidth - 12, r.right - 12)
      const w = Math.max(0, Math.min(520, right - left))
      banner.style.setProperty('--lsb-live-left', `${left + Math.max(0, (right - left - w) / 2)}px`)
      banner.style.setProperty('--lsb-live-width', `${w}px`)
      banner.style.setProperty('--lsb-live-top', `${Math.max(56, root ? r.top : 0) + 8}px`)
    }

    function showBanner(text, onClick, { asTopic = false, quiet = false, token = null } = {}) {
      if (token && !contextActive(token)) return false
      bannerAction = onClick
      if (!banner) {
        banner = document.createElement('button')
        banner.type = 'button'
        banner.className = 'lsb-live-banner' + (asTopic ? ' is-topic' : '')
        banner.innerHTML = '<span class="lsb-live-dot" aria-hidden="true"></span><span class="lsb-live-txt" aria-live="polite"></span>'
        banner.addEventListener('click', () => bannerAction?.())
        document.body.appendChild(banner)
      }
      banner.classList.toggle('is-quiet', !!quiet)
      banner.querySelector('.lsb-live-txt').textContent = text
      banner.style.display = ''
      placeBanner()
    }
    const hideBanner = () => { if (banner) banner.style.display = 'none'; bannerAction = null }

    const anchorItems = () => (mode === 'topic' ? [...document.querySelectorAll('li.post-entry')] : (ctx.ul ? [...ctx.ul.querySelectorAll(':scope > li.post-item')] : []))
    function anchorKeyOf(el) {
      if (mode === 'topic') { const m = (el.id || '').match(/^post-(\d+)$/); return m ? 'post-' + m[1] : null }
      const id = listRowId(el)
      return id ? 'topic-' + id : null
    }
    function findAnchorHit(anchor) {
      let rows = null
      for (const c of anchor.cands) {
        let el = c.el
        if (c.key.startsWith('post-')) el = document.getElementById(c.key)
        else {
          const id = Number(c.key.slice(6))
          if (el?.parentElement !== anchor.token.ul || !el.matches('li.post-item') || listRowId(el) !== id) {
            rows ||= listRowsById()
            el = rows.get(id) || null
          }
        }
        c.el = el
        if (el) return { c, el }
      }
      return null
    }
    function captureAnchor() {
      if (!cfg.anchorScroll) return null
      const root = scrollRoot(), bounds = root?.getBoundingClientRect()
      const top = bounds?.top || 0, vh = bounds?.bottom || window.innerHeight || 0, cands = []
      for (const el of anchorItems()) {
        const r = el.getBoundingClientRect?.()
        if (r && r.bottom > top && r.top < vh) {
          const key = anchorKeyOf(el)
          if (key) cands.push({ key, top: r.top, el })
          if (cands.length >= 3) break
        }
      }
      return cands.length ? { cands, scrollY: scrollTop(), root, token: captureContext(), epoch: ++anchorEpoch } : null
    }
    function restoreAnchor(anchor) {
      if (!anchor || typeof window.requestAnimationFrame !== 'function') return
      let expected = anchor.scrollY, frame = 0
      const step = () => {
        if (anchor.epoch !== anchorEpoch || !contextActive(anchor.token) || scrollRoot() !== anchor.root) return
        if (Math.abs(scrollTop() - expected) > USER_SCROLL_TOLERANCE) return
        const hit = findAnchorHit(anchor)
        if (!hit) return
        const delta = hit.el.getBoundingClientRect().top - hit.c.top
        if (Math.abs(delta) > 1) {
          if (anchor.root) anchor.root.scrollTop += delta
          else window.scrollBy?.(0, delta)
          expected = scrollTop()
          anchorFrames++
        }
        if (++frame < ANCHOR_FRAMES) requestAnimationFrame(step)
      }
      requestAnimationFrame(() => requestAnimationFrame(step))
    }

    function isTyping() {
      if (!cfg.pauseWhileTyping) return false
      const a = document.activeElement
      if (a && a !== document.body && a.matches?.(EDITOR_FOCUS_SELECTOR)) return true
      for (const ta of document.querySelectorAll(DRAFT_SELECTOR)) {
        if (!ta.disabled && !ta.hidden && !ta.closest('[hidden]') && String(ta.value ?? '').trim() !== '') return true
      }
      return false
    }

    const liveDoc = (path, signal) => api.net.doc(path, { queue: false, signal })
    const numericMetaSpans = (root) => [...(root?.querySelectorAll?.('.post-meta span') || [])].filter((el) => /^\d[\d,]*$/.test(el.textContent.trim()))

    function syncReplyCount(row, src, replies) {
      if (replies == null) return
      const target = numericMetaSpans(row).at(-1)
      if (!target) return
      const display = numericMetaSpans(src).at(-1)?.textContent.trim() || String(replies)
      const walker = document.createTreeWalker(target, 4), nodes = []
      let node
      while ((node = walker.nextNode())) nodes.push(node)
      if (nodes.length) nodes.forEach((n, i) => { n.nodeValue = i === nodes.length - 1 ? display : '' })
      else target.appendChild(document.createTextNode(display))
    }

    function attachNativeUnread(row, src) {
      const from = src?.querySelector?.('a.unread-topic-notice')
      if (!row || !from || row.querySelector('a.unread-topic-notice')) return
      const node = document.importNode(from, true)
      const title = row.querySelector('a.post-title:not(.post-author)')
      if (title) title.after(node)
      else row.querySelector('.post-title-row')?.appendChild(node)
    }

    function markBumped(items, token = captureContext()) {
      if (!contextActive(token)) return false
      lastBumped = items.length
      if (!items.length || !ctx.ul) return
      const href = location.href, updated = [], rows = listRowsById()
      for (const it of items) {
        const row = rows.get(it.id)
        if (!row) continue
        syncReplyCount(row, it.el, it.replies)
        attachNativeUnread(row, it.el)
        if (cfg.highlightBumped) { clearTimeout(bumpTimers.get(row)); row.classList.remove('lsb-live-bumped') }
        updated.push({ row, id: it.id })
      }
      if (cfg.highlightBumped && updated.length) void ctx.ul.offsetWidth
      for (const { row, id } of updated) {
        if (disposed || token.gen !== navGen || token.mode !== mode || ctx.ul !== token.ul || !token.ul.isConnected || location.href !== href) return false
        if (cfg.highlightBumped) {
          row.classList.add('lsb-live-bumped')
          bumpTimers.set(row, setTimeout(() => { row.classList.remove('lsb-live-bumped'); bumpTimers.delete(row) }, 2600))
        }
        try { api.emitGlobal('live-feed:list-row-updated', { id }) } catch { /* ignore */ }
      }
      return location.href === href
    }

    function announceNew(kind, n) {
      if (!n) return
      if (cfg.toastOnNew) api.ui.toast(`发现 ${n} 条新${kind}`, { title: '实时流' })
      if (cfg.notifyDesktop && typeof Notification !== 'undefined') {
        try {
          if (Notification.permission === 'granted') new Notification(`linux.sb · ${n} 条新${kind}`)
          else if (Notification.permission === 'default') Notification.requestPermission()
        } catch { /* ignore */ }
      }
    }

    async function cycleList(sharedDoc = null, token = captureContext()) {
      const seen = ctx.seen
      if (!contextActive(token) || !seen) return 0
      const path = listUrl()
      const doc = sharedDoc || await liveDoc(path, token.signal)
      if (!contextActive(token) || ctx.seen !== seen) return 0
      const remoteList = api.page.type === 'node' ? doc.querySelector('ul.node-topic-list:not(.node-node-list)') : doc
      if (!remoteList) throw new Error('节点响应缺少主题列表')
      if (!sharedDoc) publishPage(doc, path, token)
      const isPost = isPublicationSort(), priming = !!ctx.prime && !isPost, bumped = []
      let added = 0
      for (const li of remoteList.querySelectorAll('li.post-item')) {
        if (!isListRow(li)) continue
        const it = api.parse.listItem(li)
        if (!it?.id) continue
        const fp = freshnessOf(it)
        if (it.pinned) { ctx.seen.set(it.id, fp); continue }
        const prev = ctx.seen.get(it.id)
        if (prev === undefined) {
          if (!priming && (isPost ? it.id > ctx.maxId : (it.lastActiveTs || 0) > ctx.maxTs)) { pending.push(it); added++ }
          ctx.seen.set(it.id, fp)
          if (priming) { ctx.maxTs = Math.max(ctx.maxTs, it.lastActiveTs || 0); ctx.maxId = Math.max(ctx.maxId, it.id) }
        } else if (prev !== fp) {
          const q = pending.findIndex((x) => x.id === it.id)
          if (q >= 0) pending[q] = it
          bumped.push(it)
          ctx.seen.set(it.id, fp)
        }
      }
      if (priming) ctx.prime = false
      if (markBumped(bumped, token) === false || !contextActive(token)) return 0
      if (!pending.length) {
        if (bumped.length) {
          const target = ctx.ul.querySelector(`a.post-title[href="/topic/${bumped[0].id}"]`)?.closest('li.post-item')
          if (target && !loadedTarget) {
            showBanner(`↑ ${bumped.length} 个帖子有新回复`, () => {
              if (!contextActive(token)) return
              hideBanner(); anchorEpoch++; target.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
            }, { token })
          }
        }
        return 0
      }
      if (!contextActive(token)) return 0
      announceNew('帖', added)
      ctx.maxId = Math.max(ctx.maxId, ...pending.map((x) => x.id))
      ctx.maxTs = Math.max(ctx.maxTs, ...pending.map((x) => x.lastActiveTs || 0))
      const n = pending.length
      if (!contextActive(token)) return 0
      await flushOrOffer(token)
      return n
    }

    const canFlushNow = () => !!(cfg.autoInsert && pending.length && document.visibilityState !== 'hidden' && !isTyping() && (cfg.anchorScroll || nearTop()))

    async function flushOrOffer(token) {
      if (!contextActive(token) || !pending.length) return
      if (canFlushNow()) { autoInsertList(token); return }
      const m = await msgDelta()
      if (!contextActive(token) || !pending.length) return
      showBanner(`▲ ${pending.length} 条新帖${m ? ` · ${m} 条新消息` : ''} — 点击加载${isTyping() ? '（写完自动加载）' : ''}`, () => loadList(token), { token })
    }

    function autoInsertList(token) {
      const away = !nearTop()
      const n = insertPending(true, token)
      if (n && contextActive(token) && away && !pending.length) {
        showBanner(`▲ 已加载 ${n} 条新帖 — 点击回到顶部`, () => {
          if (!contextActive(token)) return
          hideBanner(); anchorEpoch++; window.scrollTo?.({ top: 0, behavior: 'smooth' })
        }, { quiet: true, token })
      }
      return n
    }

    function insertPending(silent = false, token = captureContext()) {
      if (!contextActive(token) || !pending.length) return 0
      const anchor = captureAnchor()
      hideBanner()
      const limit = Math.max(1, Math.min(200, Math.floor(Number(cfg.maxInsert) || 30)))
      const order = (a, b) => (isPublicationSort() ? b.id - a.id : (b.lastActiveTs || 0) - (a.lastActiveTs || 0) || b.id - a.id)
      pending.sort(order)
      const batch = pending.splice(0, limit)
      insertedRows = insertedRows.filter((item) => item.node.parentNode === ctx.ul)
      const additions = [], rows = listRowsById()
      for (const it of batch) {
        if (rows.has(it.id)) continue
        const node = document.importNode(it.el, true)
        ;[...node.querySelectorAll('a.unread-topic-notice')].slice(1).forEach((n) => n.remove())
        additions.push({ ...it, node })
        rows.set(it.id, node)
      }
      for (const item of additions) {
        const next = insertedRows.find((o) => order(item, o) < 0), prev = insertedRows.at(-1)
        const ref = next?.node || prev?.node.nextSibling || ctx.ul.children[pinnedCount()]
        if (prev && !next && !prev.node.nextSibling) ctx.ul.appendChild(item.node)
        else ctx.ul.insertBefore(item.node, ref || null)
        insertedRows.push(item)
        insertedRows.sort(order)
      }
      restoreAnchor(anchor)
      if (!silent) api.ui.toast(`已加载 ${additions.length} 条新帖`, { title: '实时流', type: 'success' })
      if (pending.length) showBanner(`▲ 还有 ${pending.length} 条新帖 — 继续加载`, () => loadList(token), { token })
      return additions.length
    }

    function loadList(token) {
      const n = insertPending(false, token)
      if (n) { anchorEpoch++; window.scrollTo?.({ top: 0, behavior: 'smooth' }) }
      return n
    }

    function mergeTopic(t, page) {
      const fresh = new Map(pending.map((p) => [p.postId, p]))
      let added = 0
      for (const p of t.posts) {
        if (!p.postId || p.el?.classList?.contains('quote-threads-child') || isKnownPost(p.postId)) continue
        if (!fresh.has(p.postId)) added++
        fresh.set(p.postId, p)
      }
      pending = [...fresh.values()].sort((a, b) => (a.floor || a.postId) - (b.floor || b.postId))
      ctx.pages = Math.max(ctx.pages || 1, page)
      return added
    }

    function scheduleCatchup(token) {
      clearTimeout(catchupTimer)
      catchupTimer = setTimeout(() => { catchupTimer = null; if (contextActive(token)) void cycle() }, Math.min(30000, 1000 * 2 ** Math.min(failures, 5)))
    }

    async function cycleTopic(token = captureContext()) {
      const tid = token.tid
      if (!contextActive(token) || !tid) return 0
      let page = Math.max(1, ctx.pages || 1), added = 0, pausedForPromotion = false
      try {
        for (let i = 0; i <= MAX_PAGE_CATCHUP; i++) {
          const path = api.routes.topic(tid, page)
          const doc = await liveDoc(path, token.signal)
          if (!contextActive(token)) return 0
          const t = api.parse.topic(doc)
          if (!doc.querySelector('ul.topic-post-list, li.post-entry')) throw new Error('帖子响应缺少楼层容器')
          added += mergeTopic(t, page)
          ctx.targetPages = Math.max(1, t.pages)
          if (ctx.pages > ctx.targetPages) ctx.pages = ctx.targetPages
          publishPage(doc, path, token)
          if (page >= t.pages) break
          if (promotionPoll?.token === token && promotionPoll.pages.size >= MAX_PROMOTION_PAGES) { pausedForPromotion = true; break }
          page++
        }
      } finally {
        if (contextActive(token)) {
          announceNew('回复', added)
          await offerFloors(token)
          if (contextActive(token) && ctx.pages < ctx.targetPages && (!pausedForPromotion || shouldPoll())) scheduleCatchup(token)
        }
      }
      return added
    }

    async function offerFloors(token) {
      if (!contextActive(token) || !pending.length) return
      if (cfg.autoInsert && !isTyping() && document.visibilityState !== 'hidden') { insertFloors(true, token); return }
      const m = await msgDelta()
      if (!contextActive(token) || !pending.length) return 0
      showBanner(`↓ ${pending.length} 条新回复${m ? ` · ${m} 条新消息` : ''} — 点击加载${isTyping() ? '（写完自动加载）' : ''}`, () => insertFloors(false, token), { asTopic: true, token })
    }

    function insertFloors(silent = false, token = captureContext()) {
      if (!contextActive(token) || !pending.length) return 0
      const anchor = captureAnchor(), frag = document.createDocumentFragment()
      let n = 0, first = null
      for (const p of pending) {
        if (p.postId && document.getElementById('post-' + p.postId)) { ackLivePost(p.postId); ctx.maxPostId = Math.max(ctx.maxPostId || 0, p.postId); continue }
        if (p.el?.classList?.contains('quote-threads-child')) { ackLivePost(p.postId); continue }
        const node = document.importNode(p.el, true)
        if (!first) first = node
        frag.appendChild(node)
        if (p.postId) { ackLivePost(p.postId); ctx.maxPostId = Math.max(ctx.maxPostId || 0, p.postId) }
        n += 1
      }
      pending = []
      ctx.ul.appendChild(frag)
      hideBanner()
      if (silent) {
        restoreAnchor(anchor)
        if (first) {
          loadedTarget ||= first; loadedCount += n
          showBanner(`↓ 已加载 ${loadedCount} 条新回复 — 查看新回复`, () => {
            if (!contextActive(token)) return
            const t = loadedTarget
            loadedTarget = null; loadedCount = 0; anchorEpoch++; hideBanner()
            t?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
          }, { asTopic: true, quiet: true, token })
        }
      } else {
        loadedTarget = null; loadedCount = 0; anchorEpoch++
        first?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        if (n) api.ui.toast(`已加载 ${n} 条新回复`, { title: '实时流', type: 'success' })
      }
      return n
    }

    function tryFlush() {
      const token = captureContext()
      if (!contextActive(token) || !pending.length) return false
      if (token.mode === 'topic') return !!(cfg.autoInsert && !isTyping() && document.visibilityState !== 'hidden') && insertFloors(true, token) > 0
      return canFlushNow() && autoInsertList(token) > 0
    }

    const sharePage = (page) => api.tabs.post('page', { ...page, leader: election.id, session: publisherSession, seq: ++publicationPage })

    function publishPage(doc, path, token) {
      if (!contextActive(token)) return
      const queued = promotionPoll?.token === token ? promotionPoll : null
      if (!shouldPoll() && !queued) return
      const list = doc.querySelector(mode === 'topic' ? 'ul.topic-post-list' : api.page.type === 'node' ? 'ul.node-topic-list:not(.node-node-list)' : 'ul.post-list')
      if (!list) return
      const html = list.outerHTML + (doc.querySelector('.pagination')?.outerHTML || '')
      if (html.length > 2000000) return
      const page = { key: streamKey(), path, html, batch: publication }
      if (shouldPoll()) sharePage(page)
      else queued.pages.set(path, page)
    }

    api.tabs.on('page', (data) => {
      if (disposed || !mode || !data || data.key !== streamKey() || data.leader !== election?.leaderId) return
      if (typeof data.html !== 'string' || data.html.length > 2000000 || !Number.isSafeInteger(data.seq) || !Number.isSafeInteger(data.batch)) return
      if (typeof data.session !== 'string' || data.session.length > 100) return
      let url
      try { url = new URL(data.path, location.origin) } catch { return }
      if (url.origin !== location.origin) return
      const prev = receivedPages.get(url.href)
      if (prev?.leader === data.leader && prev.session === data.session && data.seq <= prev.seq) return
      const token = captureContext()
      if (!contextActive(token)) return
      receivedPages.set(url.href, { leader: data.leader, session: data.session, seq: data.seq })
      if (receivedPages.size > 16) receivedPages.delete(receivedPages.keys().next().value)
      const doc = new DOMParser().parseFromString(data.html, 'text/html')
      if (mode === 'list') {
        const cur = new URL(listUrl(), location.origin)
        for (const u of [url, cur]) { if (u.pathname === '/index.php') u.pathname = '/'; u.searchParams.sort() }
        if (url.href !== cur.href) return
        void cycleList(doc, token).catch((e) => api.log('实时流共享列表失败', String(e)))
      } else {
        if (url.pathname.replace(/\/$/, '') !== `/topic/${ctx.tid}`) return
        const page = Number(url.searchParams.get('p') || 1)
        if (!Number.isSafeInteger(page) || page < 1) return
        if (page > ctx.pages + 1 || (page > ctx.pages && (sharedTail?.page !== ctx.pages || sharedTail?.batch !== data.batch || sharedTail?.leader !== data.leader || sharedTail?.session !== data.session))) {
          requestWake(true); return
        }
        const added = mergeTopic(api.parse.topic(doc), page)
        sharedTail = { page, batch: data.batch, leader: data.leader, session: data.session }
        announceNew('回复', added)
        void offerFloors(token)
      }
    })

    function perfEmitCycle(ms) {
      try {
        if (!api.hasHandler('perf-probe:record')) return
        api.emitGlobal('perf:span', { name: 'cycle', plugin: 'live-feed', ms, href: location.pathname + location.search, t: Date.now() })
      } catch { /* ignore */ }
    }

    async function cycle() {
      if (disposed || navigator.onLine === false) return 0
      if (!mode) init()
      if (!mode) return 0
      const token = captureContext()
      if (!contextActive(token)) return 0
      if (inflight && contextActive(inflight.token)) return inflight.promise
      inflight?.controller.abort()
      const controller = new AbortController(), key = streamKey()
      const prev = promotionPoll?.key === key && contextActive(promotionPoll.token) ? promotionPoll : null
      const op = { token: { ...token, signal: controller.signal }, controller, promise: null, key, pages: prev?.pages || new Map(), completedAt: null }
      inflight = op
      promotionPoll = !shouldPoll() && !election?.leaderId ? op : null
      clearTimeout(catchupTimer); catchupTimer = null; publication++
      const timed = api.hasHandler('perf-probe:record'), t0 = timed ? performance.now() : 0
      op.promise = (async () => {
        try {
          const fresh = token.mode === 'list' ? await cycleList(null, op.token) : await cycleTopic(op.token)
          if (inflight !== op || !contextActive(op.token)) return 0
          lastFresh = fresh; failures = 0; lastErr = null; op.completedAt = Date.now()
          return lastFresh
        } catch (e) {
          if (inflight !== op || !contextActive(op.token)) return 0
          failures++; lastErr = String(e?.message || e); api.log('实时流巡检失败', lastErr)
          return 0
        } finally {
          if (inflight === op) {
            inflight = null
            if (contextActive(op.token)) { if (timed) perfEmitCycle(performance.now() - t0); if (shouldPoll()) scheduleNext() }
          }
        }
      })()
      return op.promise
    }

    const intervalMs = () => { const s = Number(document.hidden ? cfg.bgSec : cfg.pollSec); return Math.max(1, Number.isFinite(s) ? s : 30) * 1000 }
    function scheduleNext(since = Date.now()) {
      if (timer) clearTimeout(timer)
      timer = null; nextAt = null
      if (!shouldPoll()) return
      const delay = Math.min(600000, intervalMs() * 2 ** Math.min(failures, 4))
      nextAt = Math.max(Date.now(), since + delay)
      timer = setTimeout(() => { timer = null; nextAt = null; if (shouldPoll()) void cycle() }, Math.max(0, nextAt - Date.now()))
    }

    const JITTER = Number.isFinite(Number(cfg.jitterMs)) ? Math.max(0, Number(cfg.jitterMs)) : 800
    init()
    election = api.election({
      scope: streamKey(), jitter: JITTER,
      onPromote: () => {
        const prev = promotionPoll
        promotionPoll = null
        if (prev && prev.key === streamKey() && contextActive(prev.token)) {
          deferPromotion = false
          for (const page of prev.pages.values()) sharePage({ ...page, batch: publication })
          if (prev.completedAt != null) {
            scheduleNext(prev.completedAt)
            if (mode === 'topic' && ctx.pages < ctx.targetPages) scheduleCatchup(prev.token)
            return
          }
        }
        if (deferPromotion) { deferPromotion = false; scheduleNext() }
        else void cycle()
      },
      onDemote: () => { promotionPoll = null; if (timer) clearTimeout(timer); timer = null; nextAt = null },
    })
    if (shouldPoll()) cycle()

    function requestWake(local = false) {
      if (disposed || !mode || navigator.onLine === false) return
      localWake ||= local
      if (wakeTimer) return
      const token = captureContext()
      wakeTimer = setTimeout(async () => {
        wakeTimer = null
        const force = localWake; localWake = false
        if (!contextActive(token)) return
        lastWake = Date.now()
        if (inflight) await inflight.promise
        if (!contextActive(token)) return
        if (force || shouldPoll() || !election.leaderId) void cycle()
        else api.tabs.post('wake', { key: streamKey() })
      }, Math.max(80, lastWake + 1000 - Date.now()))
    }
    api.tabs.on('wake', (d) => { if (shouldPoll() && d?.key === streamKey()) requestWake() })

    const onFocusOut = () => setTimeout(tryFlush, 0)
    const onVisible = () => { if (document.visibilityState === 'visible') { tryFlush(); requestWake() } else if (shouldPoll()) scheduleNext() }
    const onOnline = () => requestWake()
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('resize', placeBanner)
    api.on('config:changed:skin', () => requestAnimationFrame(placeBanner))
    api.onDispose(() => {
      disposed = true; navGen++; teardown()
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('resize', placeBanner)
    })

    msgDelta().catch(() => {})
    api.on('route:changed', () => { deferPromotion = true; init(); if (shouldPoll() && !timer) scheduleNext() })
    api.on('spa:view-restored', () => {
      deferPromotion = false; init()
      const token = captureContext()
      if (!contextActive(token)) return
      if (shouldPoll() || !election.leaderId || election.leaderId === election.id) void cycle()
      else requestWake()
    })
    api.on('topic:posts-added', (posts) => {
      if (mode !== 'topic') return
      for (const p of posts) ackLivePost(p.postId)
      pending = pending.filter((p) => p.postId && !ctx.seenPosts.has(p.postId) && !document.getElementById('post-' + p.postId))
      if (!pending.length && !loadedTarget) hideBanner()
    })
    api.dom.each('li.post-entry', (li) => {
      if (mode !== 'topic') return
      const id = Number((li.id || '').match(/^post-(\d+)/)?.[1] || 0)
      if (id) ackLivePost(id)
    })
    api.dom.each(api.sel?.listItems || 'ul.post-list > li.post-item', (li) => {
      if (mode !== 'list' || !ctx.seen || ctx.capturedEls?.has(li) || !ctx.ul?.contains(li)) return
      const cl = li.classList
      if (cl.contains('notification-item') || cl.contains('post-entry') || cl.contains('user-follow-user-item')
        || cl.contains('topic-collections-collection-row') || cl.contains('node-node-row')) return
      const it = api.snapshot?._listByEl?.get(li) || api.parse.listItem(li)
      if (!it?.id) return
      if (it.url && !/^\/topic\/[1-9]\d*\/?$/.test(it.url) && !isListRow(li)) return
      ctx.seen.set(it.id, freshnessOf(it))
    })

    api.handle('live-feed:debug', () => ({
      role: () => election.role, election: () => election.state(), mode: () => mode, pending: () => pending.length,
      baseline: () => ({ ...ctx, seen: ctx.seen ? ctx.seen.size : undefined }), autoInsert: () => !!cfg.autoInsert,
      lastErr: () => lastErr, lastFresh: () => lastFresh, lastBumped: () => lastBumped, nextAt: () => nextAt,
      intervalFor: (hidden) => (hidden ? cfg.bgSec : cfg.pollSec) * 1000, pollOnce: () => cycle(), demote: () => election.demote(),
      load: () => { const t = captureContext(); return t.mode === 'topic' ? insertFloors(false, t) : insertPending(false, t) },
      bannerVisible: () => !!banner && banner.style.display !== 'none',
      bannerText: () => banner?.querySelector('.lsb-live-txt')?.textContent || '',
      clickBanner: () => bannerAction?.(), typing: () => isTyping(), canFlush: () => canFlushNow(), tryFlush,
      anchorFrames: () => anchorFrames, freshness: (id) => ctx.seen?.get(Number(id)),
    }))
    return {}
  }

  const w = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w.LSB && w.LSB.register) w.LSB.register(manifest, setup)
  else ;(w.LSB_PLUGINS = w.LSB_PLUGINS || []).push({ manifest, setup })
})()

;
/* ══════════════ 套件中心（suite-core） ══════════════ */
;(function () {
  'use strict'
  const manifest = {
    id: 'suite', name: '重装套件', version: '2.0.100',
    description: '全家桶总览：各模块状态卡片、快捷开关、跨模块关键指标',
    author: 'you', requires: { base: '^2.4.1' }, permissions: ['read', 'ui', 'events'],
  }
  const MEMBERS = ["floor-stats","resume-reading","read-mark","home-return","topic-preview","unread-sentinel","checkin-calendar","points-ledger","data-migration","annual-report","skin","live-feed"]
  const ERROR_KINDS = ['module-error', 'plugin-error', 'uncaught', 'rejection']
  const STATE_LABELS = { active: '运行中', disabled: '已停用', error: '出错', skipped: '本页不适用', registered: '等待依赖' }

  function setup(api) {
    const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
    const today = () => { const x = new Date(), p = (n) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}` }

    async function statLines(cachedErrors = null) {
      const jobs = [
        ['⚠ 错误(7天)', () => {
          const cutoff = Date.now() - 7 * 864e5, list = cachedErrors || (W.LSB.errors ? W.LSB.errors() : [])
          let n = 0
          for (const e of list) if (ERROR_KINDS.includes(e.kind) && e.t > cutoff) n += e.n || 1
          return Promise.resolve(n + ' 条')
        }],
        ['📖 阅读记录', () => api.request('resume-reading:debug').then((d) => Object.keys(d.all()).length + ' 帖'), 'resume-reading'],
        ['✅ 今日签到', () => api.request('checkin-calendar:debug').then((d) => (d.recs()[today()]?.s === 'ok' ? '已签 · 连击 ' + d.streak() : d.streak() + ' 天连击待续')), 'checkin-calendar'],
        ['📈 积分快照', () => api.request('points-ledger:series', { days: 7 }).then((s) => (s.length ? '最新 ' + s[s.length - 1].p + ' 分 / ' + s.length + ' 点' : '暂无')), 'points-ledger'],
        ['🔔 消息箱', () => api.request('unread-sentinel:debug').then((d) => d.inbox().length + ' 条动态'), 'unread-sentinel'],
        ['🎯 机会命中', () => api.request('forum-watch:debug').then((d) => d.hits().length + ' 条'), 'forum-watch'],
        ['卡顿记录', () => api.request('perf-probe:debug').then((d) => { const s = d.slowest(); return s ? `最慢 ${s.ms}ms ${s.name}` : '未开记录' }).catch(() => '未开记录'), 'perf-probe'],
      ]
      return Promise.all(jobs.filter((j) => !j[2] || MEMBERS.includes(j[2])).map(async ([label, fn]) => {
        try { return { label, value: await fn() } } catch { return { label, value: '—' } }
      }))
    }

    api.ui.tab({
      name: '套件总览', order: -1,
      render(host) {
        host.innerHTML = '<div class="lsb-row-desc" style="margin-bottom:6px">开关即时改写注册表，刷新页面后完全应用。</div>'
        const grid = document.createElement('div')
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;margin-bottom:14px'
        host.appendChild(grid)

        let pluginStateById = new Map()
        function renderCards() {
          const byId = new Map(W.LSB.info().plugins.map((p) => [p.id, p]))
          const errBy = {}
          let errorsList = []
          try {
            errorsList = W.LSB.errors ? W.LSB.errors() : []
            const cutoff = Date.now() - 7 * 864e5
            for (const e of errorsList) if ((e.kind === 'module-error' || e.kind === 'plugin-error') && e.t >= cutoff) errBy[e.id] = (errBy[e.id] || 0) + (e.n || 1)
          } catch { /* ignore */ }
          pluginStateById = new Map()
          grid.innerHTML = MEMBERS.map((id) => {
            const p = byId.get(id)
            if (!p) return ''
            pluginStateById.set(id, p.state)
            const cls = p.state === 'active' ? ' is-on' : p.state === 'error' ? ' is-err' : ''
            return `<div class="lsb-suite-card"><div class="lsb-row-name">${api.util.esc(p.name)}<span class="lsb-badge">v${api.util.esc(p.version)}</span>${errBy[id] ? `<span class="lsb-badge is-err">⚠${errBy[id]}</span>` : ''}<span class="lsb-badge${cls}">${STATE_LABELS[p.state] || ''}</span></div><div class="lsb-row-desc">${api.util.esc(p.description || p.id)}</div><button type="button" class="lsb-btn" data-suite-toggle="${api.util.esc(id)}">${p.state === 'disabled' ? '启用' : '停用'}</button></div>`
          }).join('')
          return errorsList
        }
        grid.addEventListener('click', (e) => {
          const btn = e.target?.closest?.('[data-suite-toggle]')
          if (!btn || !grid.contains(btn)) return
          const id = btn.getAttribute('data-suite-toggle')
          if (pluginStateById.get(id) === 'disabled') W.LSB.enable(id)
          else W.LSB.disable(id)
          renderCards()
        })
        const initialErrors = renderCards()
        const statBox = document.createElement('div')
        statBox.className = 'lsb-row-desc'; statBox.textContent = '指标汇总中…'
        host.appendChild(statBox)
        statLines(initialErrors).then((rows) => {
          statBox.innerHTML = '<div style="margin:4px 0 6px;font-weight:600">关键指标</div>' +
            rows.map((r) => `<div class="lsb-row"><span>${r.label}</span><strong style="margin-left:auto">${api.util.esc(String(r.value))}</strong></div>`).join('')
        })
      },
    })

    api.ui.style('.lsb-suite-card{border:1px solid var(--line,#ddd);border-radius:8px;padding:9px 11px;display:flex;flex-direction:column;gap:6px;background:var(--bg,#fafafa)}.lsb-suite-card .lsb-btn{align-self:flex-start}')
    return {}
  }

  const w0 = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  if (w0.LSB && w0.LSB.register) w0.LSB.register(manifest, setup)
  else ;(w0.LSB_PLUGINS = w0.LSB_PLUGINS || []).push({ manifest, setup })
})()

})()
