/* human_verification */
(function(){
    function removeDuplicateWidgets(){
        document.querySelectorAll('form').forEach(function(form){
            var roots=form.querySelectorAll('[data-cap-verification]');
            for(var i=1;i<roots.length;i++)roots[i].remove();
        });
    }
    function setStatus(root, message, isError){
        var status=root.querySelector('[data-cap-verification-status]');
        if(!status)return;
        status.textContent=message;
        if(isError)status.setAttribute('data-cap-error','1');else status.removeAttribute('data-cap-error');
    }
    function preventLabelOverlap(widget){
        var shadow=widget&&widget.shadowRoot;
        if(!shadow||shadow.querySelector('style[data-cap-no-label-overlap]'))return;
        var style=document.createElement('style');
        style.setAttribute('data-cap-no-label-overlap','1');
        style.textContent='.label{transition:none!important;transform:none!important;filter:none!important;opacity:1!important}.label:not(.active),.label.exit{display:none!important}';
        shadow.appendChild(style);
    }
    function resetWidget(root, message){
        var widget=root.querySelector('cap-widget');
        var form=root.closest('form');
        var token=form&&form.querySelector('input[name="cap_token"]');
        if(widget&&typeof widget.reset==='function'){
            try{widget.reset();}catch(error){}
        }
        if(token)token.value='';
        setStatus(root,message||'请重新完成人机验证。',false);
    }
    function bindRoot(root){
        if(root.dataset.capVerificationBound==='1')return;
        root.dataset.capVerificationBound='1';
        var widget=root.querySelector('cap-widget');
        preventLabelOverlap(widget);
        if(widget){
            widget.addEventListener('solve',function(){setStatus(root,'人机验证已完成，可以提交。',false);});
            widget.addEventListener('error',function(){resetWidget(root,'人机验证失败，请重新验证。');});
        }
    }
    function load(){
        var roots=Array.prototype.slice.call(document.querySelectorAll('[data-cap-verification]'));
        if(!roots.length)return;
        roots.forEach(bindRoot);
        var scriptUrl=roots[0].getAttribute('data-cap-widget-script');
        var wasmUrl=roots[0].getAttribute('data-cap-wasm-url');
        if(!scriptUrl)return;
        window.CAP_CUSTOM_WASM_URL=wasmUrl||'';
        if(!window.__capVerificationWidgetPromise){
            window.__capVerificationWidgetPromise=import(scriptUrl).catch(function(error){
                window.__capVerificationWidgetError=error;
                throw error;
            });
        }
        window.__capVerificationWidgetPromise.then(function(){
            roots.forEach(function(root){
                preventLabelOverlap(root.querySelector('cap-widget'));
                var form=root.closest('form');
                var token=form&&form.querySelector('input[name="cap_token"]');
                if(!token||String(token.value||'').trim()==='')setStatus(root,'人机验证已加载，请完成验证。',false);
            });
        }).catch(function(){
            roots.forEach(function(root){setStatus(root,'人机验证加载失败，请刷新页面后重试。',true);});
        });
    }
    function init(){
        window.setTimeout(function(){
            removeDuplicateWidgets();

            load();
        },0);
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();/* bbs1.org 工作量证明插件客户端:点击"开始验证"计算 SHA-256 前导零 proof,通过后放行表单提交。 */
(function human_verification_pow_work() {
    'use strict';

    var HUMAN_VERIFICATION_POW_MAX_ITERATIONS = 16777216;

    function human_verification_pow_rotr(n, x) {
        return (x >>> n) | (x << (32 - n));
    }

    function human_verification_pow_sha256_js(input) {
        var K = [
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
            0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
            0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
            0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
            0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
            0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
            0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
        ];
        var H = [
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
        ];
        var bytes = [];
        for (var i = 0; i < input.length; i++) {
            var code = input.charCodeAt(i);
            if (code < 0x80) {
                bytes.push(code);
            } else if (code < 0x800) {
                bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
            } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
                var next = input.charCodeAt(i + 1);
                if (next >= 0xdc00 && next <= 0xdfff) {
                    var point = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
                    bytes.push(0xf0 | (point >> 18), 0x80 | ((point >> 12) & 0x3f), 0x80 | ((point >> 6) & 0x3f), 0x80 | (point & 0x3f));
                    i++;
                    continue;
                }
                bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
            } else {
                bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
            }
        }
        var bitLen = bytes.length * 8;
        bytes.push(0x80);
        while (bytes.length % 64 !== 56) bytes.push(0);
        var lenHigh = Math.floor(bitLen / 4294967296);
        var lenLow = bitLen >>> 0;
        bytes.push((lenHigh >>> 24) & 0xff, (lenHigh >>> 16) & 0xff, (lenHigh >>> 8) & 0xff, lenHigh & 0xff);
        bytes.push((lenLow >>> 24) & 0xff, (lenLow >>> 16) & 0xff, (lenLow >>> 8) & 0xff, lenLow & 0xff);
        for (var offset = 0; offset < bytes.length; offset += 64) {
            var w = new Array(64);
            for (var t = 0; t < 16; t++) {
                w[t] = (bytes[offset + t * 4] << 24) | (bytes[offset + t * 4 + 1] << 16) | (bytes[offset + t * 4 + 2] << 8) | bytes[offset + t * 4 + 3];
            }
            for (var u = 16; u < 64; u++) {
                var s0 = human_verification_pow_rotr(7, w[u - 15]) ^ human_verification_pow_rotr(18, w[u - 15]) ^ (w[u - 15] >>> 3);
                var s1 = human_verification_pow_rotr(17, w[u - 2]) ^ human_verification_pow_rotr(19, w[u - 2]) ^ (w[u - 2] >>> 10);
                w[u] = (w[u - 16] + s0 + w[u - 7] + s1) | 0;
            }
            var a = H[0], b2 = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
            for (var j = 0; j < 64; j++) {
                var S1 = human_verification_pow_rotr(6, e) ^ human_verification_pow_rotr(11, e) ^ human_verification_pow_rotr(25, e);
                var ch = (e & f) ^ (~e & g);
                var temp1 = (h + S1 + ch + K[j] + w[j]) | 0;
                var S0 = human_verification_pow_rotr(2, a) ^ human_verification_pow_rotr(13, a) ^ human_verification_pow_rotr(22, a);
                var maj = (a & b2) ^ (a & c) ^ (b2 & c);
                var temp2 = (S0 + maj) | 0;
                h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b2; b2 = a; a = (temp1 + temp2) | 0;
            }
            H[0] = (H[0] + a) | 0; H[1] = (H[1] + b2) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
            H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
        }
        var hex = '';
        for (var n = 0; n < 8; n++) {
            var word = H[n] >>> 0;
            for (var k = 7; k >= 0; k--) hex += ((word >>> (k * 4)) & 0xf).toString(16);
        }
        return hex;
    }

    function human_verification_pow_zeros(n) {
        var s = '';
        while (n-- > 0) s += '00';
        return s;
    }

    function human_verification_pow_bits_ok(hex, bits) {
        var full = Math.floor(bits / 8);
        if (hex.slice(0, full * 2) !== human_verification_pow_zeros(full)) return false;
        var remain = bits % 8;
        if (remain === 0) return true;
        return parseInt(hex.slice(full * 2, full * 2 + 2), 16) < (1 << (8 - remain));
    }

    function human_verification_pow_proof_hex(n) {
        return ('0000000000000000' + n.toString(16)).slice(-16);
    }

    function human_verification_pow_set_status(box, text, state) {
        var status = box.querySelector('[data-pow-status]');
        if (status) status.textContent = text;
        box.classList.remove('is-ok', 'is-error', 'is-working');
        if (state) box.classList.add(state);
    }

    function human_verification_pow_set_button(box, label, check, state) {
        var button = box.querySelector('[data-pow-start]');
        var labelEl = box.querySelector('[data-pow-label]');
        var checkEl = box.querySelector('[data-pow-check]');
        var againEl = box.querySelector('[data-pow-again]');
        if (button) {
            button.disabled = false;
            button.classList.remove('is-working', 'is-ok', 'is-error');
        }
        if (againEl) againEl.hidden = state !== 'is-ok';
        if (checkEl) {
            checkEl.classList.remove('is-loading');
            if (state === 'is-working') checkEl.classList.add('is-loading');
            else if (check !== null) checkEl.textContent = check;
        }
        if (labelEl) labelEl.textContent = label;
        if (button && state) button.classList.add(state);
    }

    function human_verification_pow_reset_box(box) {
        delete box.dataset.powVerified;
        delete box.dataset.powWorking;
        var progress = box.querySelector('[data-pow-progress]');
        if (progress) { progress.hidden = true; progress.style.setProperty('--pow-progress', '0%'); }
        human_verification_pow_set_button(box, '点击开始验证', '✓', '');
        human_verification_pow_set_status(box, '待验证', '');
    }

    function human_verification_pow_fetch_json(url, ok, fail) {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) return;
            if (xhr.status === 200) {
                try { ok(JSON.parse(xhr.responseText)); } catch (e) { fail(); }
            } else { fail(); }
        };
        xhr.send();
    }

    // 分块计算(ES5 setTimeout 让出 UI),带进度条与挑战过期自动续期
    function human_verification_pow_run(box, button) {
        var form = box.closest('form');
        var challengeInput = form.querySelector('input[name="human_verification_pow_challenge"]');
        var progress = box.querySelector('[data-pow-progress]');
        if (!challengeInput) return;
        var chunk = 512;
        var bits = 12;
        var maxIter = 8192;
        var proof = 0;
        var done = 0;

        // 从 challenge 读取难度(与后端同源),challenge 异常时回退到 data-pow-bits
        function setup() {
            var parts = challengeInput.value.split('.');
            var parsed = parts.length === 6 ? parseInt(parts[3], 10) : NaN;
            if (isNaN(parsed) || parsed < 1) parsed = parseInt(challengeInput.dataset.powBits || '12', 10);
            bits = isNaN(parsed) || parsed < 1 ? 12 : parsed;
            maxIter = Math.min(Math.max(8192, (1 << bits) * 8), HUMAN_VERIFICATION_POW_MAX_ITERATIONS);
            proof = 0;
            done = 0;
            if (progress) { progress.hidden = true; progress.style.setProperty('--pow-progress', '0%'); }
        }

        function finish(candidate) {
            var proofInput = form.querySelector('input[name="human_verification_pow_proof"]');
            if (!proofInput) {
                proofInput = document.createElement('input');
                proofInput.type = 'hidden';
                proofInput.name = 'human_verification_pow_proof';
                form.appendChild(proofInput);
            }
            proofInput.value = candidate;
            box.dataset.powVerified = '1';
            if (progress) { progress.hidden = true; }
            human_verification_pow_set_button(box, '验证通过', '✓', 'is-ok');
            human_verification_pow_set_status(box, '已通过', 'is-ok');
        }

        function fail() {
            box.closest('[data-human-verification]').dataset.humanRefreshFailed = '1';
            delete box.dataset.powWorking;
            if (progress) { progress.hidden = true; }
            human_verification_pow_set_button(box, '重新验证', '✗', 'is-error');
            human_verification_pow_set_status(box, '验证失败', 'is-error');
        }

        function step() {
            var limit = Math.min(proof + chunk, maxIter);
            for (; proof < limit; proof++) {
                var candidate = human_verification_pow_proof_hex(proof);
                if (human_verification_pow_bits_ok(human_verification_pow_sha256_js(challengeInput.value + candidate), bits)) {
                    finish(candidate);
                    return;
                }
            }
            done += chunk;
            if (progress) {
                progress.hidden = false;
                progress.style.setProperty('--pow-progress', Math.min(100, Math.floor(done / maxIter * 100)) + '%');
            }
            if (proof < maxIter) {
                setTimeout(step, 0);
                return;
            }
            fail();
        }

        // 挑战过期:自动获取新挑战后重新计算(新挑战可能携带不同难度,重新 setup)
        var parts = challengeInput.value.split('.');
        var expire = parts.length === 6 ? parseInt(parts[2], 10) : NaN;
        if (!isNaN(expire) && Date.now() / 1000 > expire) {
            var refreshUrl = box.dataset.powRefreshUrl || '';
            var action = challengeInput.dataset.powAction || '';
            if (refreshUrl) {
                human_verification_pow_set_status(box, '挑战已更新,重新验证中', 'is-working');
                human_verification_pow_fetch_json(refreshUrl + (refreshUrl.indexOf('?') >= 0 ? '&' : '?') + 'action=' + encodeURIComponent(action),
                    function (data) {
                        if (data && data.ok && data.challenge) {
                            challengeInput.value = data.challenge;
                            setup();
                            setTimeout(step, 0);
                        } else { fail(); }
                    }, fail);
                return;
            }
        }
        setup();
        setTimeout(step, 30);
    }

    function human_verification_pow_start(box, button) {
        if (box.dataset.powVerified === '1' || box.dataset.powWorking === '1') return;
        box.dataset.powWorking = '1';
        human_verification_pow_set_button(box, '正在验证…', null, 'is-working');
        human_verification_pow_set_status(box, '计算中', 'is-working');
        setTimeout(function () { human_verification_pow_run(box, button); }, 30);
    }

    window.humanVerificationPowReset = human_verification_pow_reset_box;

    document.addEventListener('click', function (event) {
        var target = event.target;
        var again = target && target.closest ? target.closest('[data-pow-again]') : null;
        if (again) {
            event.preventDefault();
            var box = again.closest('[data-pow-verify]');
            var start = box ? box.querySelector('[data-pow-start]') : null;
            if (box && start) {
                window.bbsHumanVerification.reset(box.closest('form')).then(function () { if (!box.closest('[data-human-verification]').dataset.humanRefreshFailed) human_verification_pow_start(box, start); });
            }
            return;
        }
        var button = target && target.closest ? target.closest('[data-pow-start]') : null;
        if (!button) return;
        var box = button.closest('[data-pow-verify]');
        if (!box) return;
        var root = box.closest('[data-human-verification]');
        if (root.dataset.humanRefreshing === '1') return;
        if (root.dataset.humanRefreshFailed === '1') {
            window.bbsHumanVerification.reset(box.closest('form')).then(function () {
                if (!root.dataset.humanRefreshFailed) human_verification_pow_start(box, button);
            });
            return;
        }
        human_verification_pow_start(box, button);
    }, true);

    document.addEventListener('submit', function (event) {
        var form = event.target && event.target.closest ? event.target.closest('form') : null;
        if (!form) return;
        var box = form.querySelector('[data-pow-verify]');
        if (!box) return;
        if (box.dataset.powVerified === '1') {
            // 已验证:放行提交;延迟重置组件,页面跳转(核心约 800ms 后)则随卸载自动取消,保持"验证通过"状态至提交结束

            return;
        }
        event.preventDefault();
        if (box.dataset.powWorking === '1') return;
        human_verification_pow_set_status(box, '请先完成验证', 'is-error');
        human_verification_pow_set_button(box, '点击开始验证', '✗', 'is-error');
    }, true);
})();(function () {
    'use strict';
    var adapters = {};
    var nativeFetch = window.fetch;
    function root(form) { return form && form.querySelector('[data-human-verification]'); }
    function adapter(form) { var box = root(form); return box && adapters[box.dataset.humanProvider]; }
    function ready(form) {
        var box = root(form), api = adapter(form);
        if (!box) return !form.querySelector('[data-human-verification-unavailable]');
        return box.dataset.humanRefreshing !== '1' && !box.dataset.humanRefreshFailed && !!api && api.ready(form, box);
    }
    function append(form, body) {
        var api = adapter(form);
        if (!ready(form)) throw new Error('请先完成人机验证');
        if (api) api.append(form, body);
        return body;
    }
    function reset(form) {
        var box = root(form), api = adapter(form);
        if (!box || !api) return Promise.resolve();
        if (box._humanReset) return box._humanReset;
        box.dataset.humanRefreshing = '1';
        box._humanReset = Promise.resolve().then(function () { return api.reset(form, box); }).then(function () { delete box.dataset.humanRefreshFailed; }).catch(function () {
            box.dataset.humanRefreshFailed = '1';
            var status = box.querySelector('[data-pow-status]');
            if (status) status.textContent = '刷新失败，请重新验证';
        }).finally(function () { delete box.dataset.humanRefreshing; delete box._humanReset; });
        return box._humanReset;
    }
    window.bbsHumanVerification = {
        ready: ready, append: append, reset: reset,
        register: function (id, api) { adapters[id] = api; }
    };
    adapters.pow = {
        matches: function (form, body) { var field = form.querySelector('[name=human_verification_pow_challenge]'); return !!field && body.get(field.name) === field.value; },
        ready: function (form, box) {
            return !box.dataset.humanRefreshFailed && box.querySelector('[data-pow-verify]').dataset.powVerified === '1' && !!form.querySelector('[name=human_verification_pow_proof]')?.value;
        },
        append: function (form, body) {
            ['human_verification_pow_challenge','human_verification_pow_proof'].forEach(function (name) { body.set(name, form.querySelector('[name='+name+']').value); });
        },
        reset: function (form, box) {
            var verify = box.querySelector('[data-pow-verify]');
            window.humanVerificationPowReset(verify);
            var proof = form.querySelector('[name=human_verification_pow_proof]');
            if (proof) proof.value = '';
            return nativeFetch(box.dataset.humanRefresh + (box.dataset.humanRefresh.indexOf('?') >= 0 ? '&' : '?') + 'action=' + encodeURIComponent(box.dataset.humanAction), {credentials:'same-origin',cache:'no-store'})
                .then(function (response) { if (!response.ok) throw new Error('刷新失败'); return response.json(); })
                .then(function (data) {
                    if (!data.ok || !data.challenge) throw new Error('刷新失败');
                    var input = form.querySelector('[name=human_verification_pow_challenge]');
                    input.value = input.defaultValue = data.challenge;
                    delete box.dataset.humanRefreshFailed;
                });
        }
    };
    adapters.cap = {
        matches: function (form, body) { var field = form.querySelector('[name=cap_token]'); return !!field && !!field.value && body.get(field.name) === field.value; },
        ready: function (form) { return !!form.querySelector('[name=cap_token]')?.value.trim(); },
        append: function (form, body) { body.set('cap_token', form.querySelector('[name=cap_token]').value.trim()); },
        reset: function (form, box) {
            var widget = box.querySelector('cap-widget');
            if (widget && typeof widget.reset === 'function') widget.reset();
            var token = form.querySelector('[name=cap_token]');
            if (token) token.value = '';
        }
    };
    document.addEventListener('submit', function (event) {
        if (!ready(event.target)) {
            event.preventDefault(); event.stopImmediatePropagation();
            var box = root(event.target);
            var button = box && box.querySelector('[data-pow-start],cap-widget');
            if (button) button.focus();
        }
    }, true);
    // Every POST carrying proof may have consumed it, including business errors/network failures.
    window.fetch = function (input, init) {
        var body = init && init.body, form = null;
        if (body instanceof FormData) {
            document.querySelectorAll('form').forEach(function (candidate) {
                var box = root(candidate), api = adapter(candidate);
                if (!box || !api) return;
                if (typeof api.matches === 'function' && api.matches(candidate, body)) form = candidate;
            });
        }
        return nativeFetch.apply(this, arguments).finally(function () { if (form) reset(form); });
    };
    document.addEventListener('bbs1:reply-saved', function (event) { reset(event.detail.form); });
    function deduplicate() {
        document.querySelectorAll('.topic-form-panel [data-human-verification]').forEach(function (box) {
            var form = box.closest('form'), actions = form && form.querySelector('.topic-form-actions');
            if (actions && actions.parentNode) actions.parentNode.insertBefore(box, actions);
        });
        document.querySelectorAll('form').forEach(function (form) {
            var roots = form.querySelectorAll('[data-human-verification]');
            for (var i=1; i<roots.length; i++) roots[i].remove();
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', deduplicate); else deduplicate();
})();
