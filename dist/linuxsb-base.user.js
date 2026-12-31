// ==UserScript==
// @name         LINUX.SB 氢
// @name:en      LINUX.SB Hydrogen
// @namespace    https://linux.sb/
// @version      2.4.27
// @description  linux.sb 脚本基座：站点解析、统一网络请求、设置面板与插件挂载。请与「LINUX.SB 氧」一起使用。
// @description:en  Userscript base for linux.sb: site parsing, networked requests, settings panel, plugin host. Install LINUX.SB Oxygen for features.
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
