/* Public browser fixture from https://linux.sb/app/assets/plugins.js?v=090102f08615, SHA-256 090102f086158cb44f908f01ed193584c6e2f77f5d02471b790e651ad8eda307.
   Modules are unchanged apart from line endings. nb_editor retains its image load, scan and mutation paths only. */
/* invite_relay */
(function () {
    function syncInventorySelection(form) {
        const choices = Array.from(form.querySelectorAll('input[name="code_ids[]"]'));
        const count = choices.filter((input) => input.checked).length;
        const all = form.querySelector('[data-invite-relay-select-all]');
        if (all) { all.checked = count > 0 && count === choices.length; all.indeterminate = count > 0 && count < choices.length; }
        const status = form.querySelector('[data-invite-relay-selection]');
        if (status) status.textContent = '已选 ' + count + ' 项';
        form.querySelectorAll('button[name="inventory_op"]').forEach((button) => { button.disabled = count === 0; });
    }
    function initInventorySelection() {
        document.querySelectorAll('.invite-relay-inventory-batch').forEach(syncInventorySelection);
    }
    document.addEventListener('change', (event) => {
        const input = event.target;
        const form = input.closest('.invite-relay-inventory-batch');
        if (!form) return;
        if (input.matches('[data-invite-relay-select-all]')) {
            form.querySelectorAll('input[name="code_ids[]"]').forEach((item) => { item.checked = input.checked; });
        }
        syncInventorySelection(form);
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initInventorySelection);
    else initInventorySelection();
    function syncCompose() {
        document.querySelectorAll('.invite-relay-compose[data-topic-extension]').forEach((root) => {
            root.toggleAttribute('data-invite-relay-enhanced', !!root.closest('.topic-extension-form'));
            const radio = root.querySelector('[data-topic-extension-toggle]');
            const fields = root.querySelector('[data-topic-extension-fields]');
            if (radio && fields) { fields.disabled = !radio.checked; fields.hidden = !radio.checked; }
        });
    }
    document.addEventListener('change', (event) => {
        if (event.target.matches('[data-topic-extension-toggle], [name="topic_special_type"]')) syncCompose();
    });
    document.addEventListener('click', (event) => {
        const card = event.target.closest('.topic-extension-card');
        if (!card) return;
        const container = card.closest('.topic-extension');
        const panels = container?.querySelector('.topic-extension-form');
        const panel = panels?.children[Array.from(card.parentElement.children).indexOf(card)];
        const radio = panel?.querySelector('.invite-relay-choice [data-topic-extension-toggle]');
        if (radio) {
            const form = radio.closest('form');
            form?.querySelectorAll('[data-topic-extension-toggle], input[name="topic_special_type"]').forEach((item) => {
                item.checked = card.classList.contains('active') && item === radio;
                item.dispatchEvent(new Event('change', {bubbles: true}));
            });
        } else {
            container?.querySelectorAll('.invite-relay-choice [data-topic-extension-toggle]').forEach((item) => {
                item.checked = false;
                item.dispatchEvent(new Event('change', {bubbles: true}));
            });
        }
        syncCompose();
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncCompose);
    else syncCompose();
    window.addEventListener('DOMContentLoaded', syncCompose);
    let dialog, title, body, content, status, back, close, confirmation, confirmationText;
    let opener, currentUrl, loading, submitting = false, pendingConfirmation;
    const history = [];

    function showStatus(message, error = false) {
        status.textContent = message;
        status.toggleAttribute('data-error', error);
    }

    async function request(url, options = {}) {
        const target = new URL(url, location.href);
        if (target.origin !== location.origin) throw new Error('请求地址无效');
        const response = await fetch(target, {
            credentials: 'same-origin', cache: 'no-store', redirect: 'error',
            headers: {'X-Requested-With': 'XMLHttpRequest'}, ...options
        });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.message || '操作失败，请重试');
        return data;
    }

    function prepareVerification() {
        const root = content.querySelector('[data-cap-verification]');
        const widget = root?.querySelector('cap-widget');
        if (!widget) return;
        const hint = root.querySelector('[data-cap-verification-status]');
        const setHint = (message) => { if (hint) hint.textContent = message; };
        widget.addEventListener('solve', () => setHint('人机验证已完成，可以提交。'));
        widget.addEventListener('error', () => setHint('人机验证失败，请重新验证。'));
        const script = root.dataset.capWidgetScript;
        if (!customElements.get('cap-widget') && !window.__capVerificationWidgetPromise && script) {
            window.CAP_CUSTOM_WASM_URL = root.dataset.capWasmUrl || '';
            window.__capVerificationWidgetPromise = import(script);
        }
        window.__capVerificationWidgetPromise?.then(() => {
            if (!root.closest('form')?.querySelector('[name="cap_token"]')?.value) {
                setHint('人机验证已加载，请完成验证。');
            }
        }).catch(() => setHint('人机验证加载失败，请重试。'));
    }

    function cancelConfirmation() {
        const button = pendingConfirmation?.submitter;
        const standalone = pendingConfirmation && !dialog.contains(pendingConfirmation.form);
        pendingConfirmation = null;
        confirmation.hidden = true;
        content.hidden = false;
        if (standalone && dialog.open) dialog.close();
        if (button?.isConnected) button.focus();
    }

    async function load(url, notice = '') {
        loading?.abort();
        const controller = new AbortController();
        loading = controller;
        currentUrl = url;
        back.hidden = history.length === 0;
        cancelConfirmation();
        title.textContent = '邀请码接力';
        content.replaceChildren();
        body.setAttribute('aria-busy', 'true');
        showStatus('正在加载…');
        try {
            const data = await request(url, {signal: controller.signal});
            if (controller.signal.aborted) return;
            title.textContent = data.title || '邀请码接力';
            content.innerHTML = data.html;
            prepareVerification();
            content.querySelectorAll('[data-invite-relay-copy]').forEach((copy) => { copy.hidden = false; });
            body.scrollTop = 0;
            showStatus(notice);
            title.focus();
        } catch (error) {
            if (controller.signal.aborted) return;
            showStatus(error instanceof SyntaxError || error instanceof TypeError ? '加载失败，请重试' : error.message, true);
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.textContent = '重试';
            retry.addEventListener('click', () => load(url, notice), {once: true});
            content.append(retry);
        } finally {
            if (loading === controller) {
                loading = null;
                body.removeAttribute('aria-busy');
            }
        }
    }

    async function submit(form, button) {
        const payload = new FormData(form);
        if (button?.name) payload.append(button.name, button.value);
        submitting = true;
        close.disabled = back.disabled = true;
        if (button) button.disabled = true;
        showStatus('正在提交…');
        try {
            const data = await request(form.action, {method: 'POST', body: payload});
            const panel = document.querySelector('[data-invite-relay-panel="' + Number(data.topic_id) + '"]');
            if (panel && data.panel_html) panel.outerHTML = data.panel_html;
            const topicTitle = document.querySelector('.post-topic-title');
            const stats = topicTitle?.querySelector('.post-content-stats');
            if (typeof data.stats_html === 'string' && topicTitle) {
                if (stats) stats.outerHTML = data.stats_html;
                else if (data.stats_html) topicTitle.insertAdjacentHTML('beforeend', data.stats_html);
            }
            await load(data.view_url, data.notice || data.tip || '已保存');
        } catch (error) {
            showStatus(error instanceof SyntaxError || error instanceof TypeError ? '提交失败，请重试' : error.message, true);
        } finally {
            submitting = false;
            close.disabled = back.disabled = false;
            if (button) button.disabled = false;
        }
    }

    function createDialog() {
        dialog = document.createElement('dialog');
        dialog.className = 'invite-relay-dialog invite-relay-page';
        dialog.setAttribute('aria-labelledby', 'invite-relay-dialog-title');
        dialog.innerHTML = '<div class="invite-relay-dialog-head"><h2 id="invite-relay-dialog-title" tabindex="-1">邀请码接力</h2>'
            + '<div class="invite-relay-actions"><button type="button" data-invite-relay-back hidden>返回</button><button type="button" data-invite-relay-close>关闭</button></div></div>'
            + '<p class="invite-relay-dialog-status" role="status" aria-live="polite"></p>'
            + '<div class="invite-relay-dialog-body"><div data-invite-relay-content></div><div data-invite-relay-confirmation hidden>'
            + '<p data-invite-relay-confirmation-text tabindex="-1"></p><div class="invite-relay-actions">'
            + '<button type="button" data-invite-relay-cancel>取消</button><button type="button" data-invite-relay-accept>确认</button></div></div></div>';
        title = dialog.querySelector('h2');
        status = dialog.querySelector('[role="status"]');
        body = dialog.querySelector('.invite-relay-dialog-body');
        content = dialog.querySelector('[data-invite-relay-content]');
        back = dialog.querySelector('[data-invite-relay-back]');
        close = dialog.querySelector('[data-invite-relay-close]');
        confirmation = dialog.querySelector('[data-invite-relay-confirmation]');
        confirmationText = dialog.querySelector('[data-invite-relay-confirmation-text]');
        document.body.append(dialog);
        close.addEventListener('click', () => dialog.close());
        back.addEventListener('click', () => load(history.pop()));
        dialog.querySelector('[data-invite-relay-cancel]').addEventListener('click', cancelConfirmation);
        dialog.querySelector('[data-invite-relay-accept]').addEventListener('click', () => {
            if (!pendingConfirmation) return;
            const {form, submitter} = pendingConfirmation;
            const standalone = !dialog.contains(form);
            cancelConfirmation();
            if (standalone) HTMLFormElement.prototype.submit.call(form);
            else void submit(form, submitter);
        });
        dialog.addEventListener('cancel', (event) => {
            if (submitting || pendingConfirmation) {
                event.preventDefault();
                cancelConfirmation();
            }
        });
        dialog.addEventListener('close', () => {
            if (dialog.open) return;
            loading?.abort();
            history.length = 0;
            currentUrl = null;
            cancelConfirmation();
            content.replaceChildren();
            showStatus('');
            if (opener?.isConnected) opener.focus();
            else document.querySelector('[data-invite-relay-panel] [data-invite-relay-open]')?.focus();
        });
        dialog.addEventListener('submit', (event) => {
            if (event.defaultPrevented) return;
            event.preventDefault();
            event.stopPropagation();
            if (submitting || loading) return;
            const {target: form, submitter} = event;
            const message = submitter?.dataset.inviteRelayConfirm || form.dataset.inviteRelayConfirm;
            if (!message) {
                void submit(form, submitter);
                return;
            }
            showConfirmation(form, submitter, message);
        });
    }


    function showConfirmation(form, submitter, message) {
        pendingConfirmation = {form, submitter};
        const isPublish = form.dataset.inviteRelayPublishConfirm === '1';
        const isClaim = submitter?.dataset.inviteRelayClaimConfirm === '1';
        confirmationText.textContent = message;
        if (isPublish) {
            const code = document.createElement('strong');
            code.className = 'invite-relay-confirm-code';
            code.textContent = form.elements.namedItem('code').value.trim();
            confirmationText.replaceChildren('请核对邀请码 ', code, ' 是否正确，如果无效将会失去全站接力参与资格。');
        }
        confirmationText.classList.toggle('invite-relay-claim-warning', isClaim);
        dialog.querySelector('[data-invite-relay-accept]').textContent = isClaim ? '已了解，确认领取' : (isPublish ? '确认发布' : '确认');
        content.hidden = true;
        confirmation.hidden = false;
        confirmationText.focus();
    }

    document.addEventListener('click', (event) => {
        const trigger = event.target.closest('[data-invite-relay-open]');
        if (!trigger || submitting) return;
        if (!dialog) createDialog();
        if (dialog.open) {
            if (currentUrl) history.push(currentUrl);
        } else {
            history.length = 0;
            opener = trigger;
            dialog.showModal();
        }
        void load(trigger.dataset.inviteRelayOpen);
    });
    document.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-invite-relay-copy]');
        const input = button?.closest('.invite-relay-code')?.querySelector('[data-invite-relay-code]');
        if (!input) return;
        try {
            await navigator.clipboard.writeText(input.value);
            button.textContent = '已复制';
        } catch {
            input.select();
            button.textContent = '请手动复制';
        }
    });
    document.querySelectorAll('.invite-relay-page [data-invite-relay-copy]').forEach((button) => {
        button.hidden = false;
    });
    document.addEventListener('submit', (event) => {
        if (event.defaultPrevented || !event.target.closest('.invite-relay-page')) return;
        const message = event.submitter?.dataset.inviteRelayConfirm || event.target.dataset.inviteRelayConfirm;
        if (event.target.dataset.inviteRelayPublishConfirm === '1') {
            event.preventDefault();
            if (!dialog) createDialog();
            opener = event.submitter;
            title.textContent = '确认发布邀请码';
            if (!dialog.open) dialog.showModal();
            showConfirmation(event.target, event.submitter, message);
        } else if (message && !window.confirm(message)) event.preventDefault();
    });
})();

/* direct_messages */
(function direct_messages_main() {
    const rewrite = root => {
        const selector = 'a[href*="a=notify"],a[href*="/notify"]';
        const links = [
            ...(root.matches?.(selector) ? [root] : []),
            ...(root.querySelectorAll?.(selector) ?? []),
        ];
        links.forEach(link => {
            if (link.getAttribute('onclick')?.includes('openNotify(')) return;
            try {
                const source = new URL(link.href, location.href);
                const pretty = source.pathname.match(/\/notify\/(\d+)\/?$/);
                const id = source.searchParams.get('id') || pretty?.[1];
                if (!id) return;
                if (source.searchParams.get('a') === 'notify') source.searchParams.set('a', 'direct_messages');
                else if (pretty) source.pathname = source.pathname.replace(/\/notify\/(\d+)\/?$/, '/direct_messages/$1');
                else return;
                const quote = source.searchParams.get('quote');
                if (quote) {
                    source.searchParams.delete('quote');
                    source.searchParams.set('draft', '> ' + quote + '\n');
                }
                link.href = source.href;
                link.removeAttribute('onclick');
                if (link.textContent.trim() === '私信TA') link.querySelector('span') ? link.querySelector('span').textContent = '私信对话' : null;
            } catch (_) {}
        });
    };
    const bindComposeTools = form => {
        const file = form.querySelector('input[type="file"]');
        const selection = form.querySelector('.direct-messages-selection');
        const thumbnail = selection.querySelector('img');
        let reader;
        const updateSelection = () => {
            if (reader?.readyState === FileReader.LOADING) reader.abort();
            thumbnail.removeAttribute('src');
            const image = file.files[0];
            selection.hidden = !image;
            thumbnail.hidden = true;
            if (!image || image.size > Number(file.dataset.maxBytes)) return;
            const preview = new FileReader();
            reader = preview;
            preview.addEventListener('load', () => {
                thumbnail.src = preview.result;
                thumbnail.hidden = false;
            });
            preview.readAsDataURL(image);
        };
        file.addEventListener('change', updateSelection);
        form.querySelector('textarea[name="content"]').addEventListener('paste', event => {
            if (file.disabled || file.closest('[hidden]') || form.querySelector('button[type="submit"]:disabled')) return;
            const image = Array.from(event.clipboardData?.files ?? []).find(item => item.type.startsWith('image/'));
            if (!image) return;

            const transfer = new DataTransfer();
            transfer.items.add(image);
            file.files = transfer.files;
            event.preventDefault();
            file.dispatchEvent(new Event('change', {bubbles: true}));
        });
        selection.querySelector('button').addEventListener('click', () => {
            file.value = '';
            file.setCustomValidity('');
            updateSelection();
        });
        return {file, selection, updateSelection};
    };
    const mountQuickForms = root => {
        const template = document.getElementById('direct-messages-quick-tools');
        if (!template) return;
        const selector = 'form.notify-form:not([data-direct-messages-quick])';
        const forms = [...(root.matches?.(selector) ? [root] : []), ...(root.querySelectorAll?.(selector) ?? [])];
        forms.forEach(form => {
            const textarea = form.querySelector('textarea[name="content"]');
            const actions = form.querySelector('.notify-actions');
            const source = new URL(form.action, location.href);
            const partnerId = source.searchParams.get('id') || source.pathname.match(/\/notify\/(\d+)\/?$/)?.[1];
            if (!textarea || !actions || source.origin !== location.origin || !/^\d+$/.test(partnerId || '')) return;
            const partner = document.createElement('input');
            partner.type = 'hidden';
            partner.name = 'partner_id';
            partner.value = partnerId;
            const tools = template.content.cloneNode(true);
            const conversation = tools.querySelector('.direct-messages-quick-conversation');
            if (conversation) {
                const url = new URL(conversation.href, location.href);
                url.searchParams.set('id', partnerId);
                conversation.href = url.href;
            }
            actions.before(partner, tools);
            form.dataset.directMessagesQuick = '1';
            form.action = template.dataset.sendUrl;
            form.enctype = 'multipart/form-data';
            textarea.required = false;
            textarea.maxLength = Number(template.dataset.maxLength);
            const {file} = bindComposeTools(form);
            file.addEventListener('change', () => {
                file.setCustomValidity(file.files[0]?.size > Number(file.dataset.maxBytes) ? '请选择 2 MB 以内的图片' : '');
                if (!file.validity.valid) file.reportValidity();
            });
            form.addEventListener('submit', event => {
                if (textarea.value.trim() || file.files.length) return;
                event.preventDefault();
                textarea.setCustomValidity('请输入私信内容或选择图片');
                textarea.reportValidity();
                textarea.setCustomValidity('');
            });
        });
    };
    const start = () => {
        rewrite(document);
        mountQuickForms(document);
        new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
            if (node.nodeType !== 1) return;
            rewrite(node);
            mountQuickForms(node);
        }))).observe(document.body, {childList:true,subtree:true});
        const search = document.querySelector('.direct-messages-user-search input[name="q"]');
        if (search && matchMedia('(max-width:720px)').matches && document.activeElement === search) requestAnimationFrame(() => search.blur());
        const thread = document.querySelector('.direct-messages-thread');
        if (thread && !new URL(location.href).searchParams.has('before')) thread.scrollTop = thread.scrollHeight;
        const form = document.querySelector('.direct-messages-compose');
        const liveUrl = thread?.dataset.liveUrl;
        if (!thread || !form) return;
        const textarea = form.querySelector('textarea[name="content"]');
        const button = form.querySelector('button[type="submit"]');
        const status = form.querySelector('.direct-messages-compose-status');
        const csrf = form.querySelector('input[name="_csrf"]')?.value || '';
        const partnerId = form.querySelector('input[name="partner_id"]')?.value || '';
        const seen = new Set([...thread.querySelectorAll('[data-message-id]')].map(node => node.dataset.messageId));
        let lastId = Number(thread.dataset.lastId || 0);
        let conversationsLastId = Number(thread.dataset.conversationsLastId || 0);
        let polling = false;
        let stopped = false;
        const setStatus = (message = '', error = false) => {
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('is-error', error);
        };
        const {file, selection, updateSelection} = bindComposeTools(form);
        const quoteInput = form.querySelector('input[name="quote_id"]');
        const quotePreview = form.querySelector('.direct-messages-quote-preview');
        const quoteText = quotePreview.querySelector('span');
        const cancelQuote = quotePreview.querySelector('button');
        const setQuote = (id = '', text = '') => {
            quoteInput.value = id;
            quotePreview.hidden = !id;
            quoteText.textContent = text;
        };
        thread.addEventListener('click', event => {
            const quote = event.target.closest('.direct-messages-quote-button');
            if (!quote || form.classList.contains('is-sending')) return;
            setQuote(quote.closest('[data-message-id]').dataset.messageId, quote.dataset.quoteText);
            textarea.focus();
        });
        cancelQuote.addEventListener('click', () => {
            setQuote();
            textarea.focus();
        });
        if (!liveUrl) return;
        const updateConversation = (preview, mine, time) => {
            const active = document.querySelector('.direct-messages-conversation.is-active');
            if (!active) return;
            const text = active.querySelector('.direct-messages-list-main small');
            const clock = active.querySelector('.direct-messages-list-main time');
            if (text && preview) text.textContent = (mine ? '我：' : '') + preview;
            if (clock && time) clock.textContent = time;
            active.querySelector('em')?.remove();
        };
        const appendHtml = (html, forceScroll = false) => {
            if (!html) return 0;
            const nearBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 120;
            const template = document.createElement('template');
            template.innerHTML = html;
            let added = 0;
            template.content.querySelectorAll('[data-message-id]').forEach(message => {
                const id = message.dataset.messageId;
                if (!id || seen.has(id)) return;
                seen.add(id);
                thread.append(message);
                lastId = Math.max(lastId, Number(id) || 0);
                added++;
            });
            if (added) {
                thread.querySelector('.direct-messages-thread-empty')?.remove();
                thread.dataset.lastId = String(lastId);
                if (forceScroll || nearBottom) thread.scrollTop = thread.scrollHeight;
            }
            return added;
        };
        const schedulePoll = delay => window.setTimeout(poll, delay);
        const poll = async () => {
            if (stopped || polling) return;
            if (document.visibilityState === 'hidden') {
                schedulePoll(2000);
                return;
            }
            polling = true;
            try {
                const body = new FormData();
                body.append('_csrf', csrf);
                body.append('partner_id', partnerId);
                body.append('after_id', String(lastId));
                body.append('conversations_after_id', String(conversationsLastId));
                const response = await fetch(liveUrl, {method:'POST',headers:{'X-Requested-With':'XMLHttpRequest'},body,credentials:'same-origin',cache:'no-store'});
                const data = await response.json();
                if (data.redirect) {
                    stopped = true;
                    polling = false;
                    setStatus('登录状态已失效，请重新登录', true);
                    return;
                }
                if (!response.ok || !data.ok) throw new Error(data.message || '新消息获取失败');
                appendHtml(data.messages_html);
                lastId = Math.max(lastId, Number(data.last_id) || 0);
                if (data.conversations_changed) {
                    const list = document.querySelector('.direct-messages-conversations');
                    if (list) list.innerHTML = data.conversations_html || '';
                    const count = document.querySelector('.direct-messages-list-head>span');
                    if (count) count.textContent = '最近 ' + Number(data.conversations_count || 0) + ' 个联系人';
                }
                conversationsLastId = Math.max(conversationsLastId, Number(data.conversations_last_id) || 0);
                thread.dataset.conversationsLastId = String(conversationsLastId);
                updateConversation(data.preview, Boolean(data.mine), data.time);
                if (status?.textContent === '连接中断，正在重试') setStatus();
                polling = false;
                schedulePoll(data.has_more ? 0 : 2000);
            } catch (error) {
                if (error instanceof Error && error.message === '请求已过期') {
                    stopped = true;
                    polling = false;
                    setStatus('登录状态已失效，请重新登录', true);
                    return;
                }
                if (!form.classList.contains('is-sending') && !status?.textContent) setStatus('连接中断，正在重试', true);
                polling = false;
                schedulePoll(5000);
            }
        };
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (form.classList.contains('is-sending')) return;
            const content = textarea?.value.trim() || '';
            if (!content && !file.files.length) {
                setStatus('请输入私信内容或选择图片', true);
                textarea?.focus();
                return;
            }
            if (file.files[0]?.size > Number(file.dataset.maxBytes)) {
                setStatus('请选择 2 MB 以内的图片', true);
                return;
            }
            const payload = new FormData(form);
            form.classList.add('is-sending');
            file.disabled = true;
            textarea.readOnly = true;
            cancelQuote.disabled = true;
            selection.querySelector('button').disabled = true;
            if (button) button.disabled = true;
            setStatus('发送中…');
            try {
                const response = await fetch(form.action, {method:'POST',headers:{'X-Requested-With':'XMLHttpRequest'},body:payload,credentials:'same-origin'});
                const data = await response.json();
                if (data.redirect) {
                    stopped = true;
                    throw new Error('登录状态已失效，请重新登录后发送');
                }
                if (!response.ok || !data.ok) throw new Error(data.message || '私信发送失败');
                appendHtml(data.message_html, true);
                lastId = Math.max(lastId, Number(data.last_id) || 0);
                updateConversation(data.preview, true, data.time);
                textarea.value = '';
                setQuote();
                file.value = '';
                updateSelection();
                setStatus('已发送');
                window.setTimeout(() => { if (status?.textContent === '已发送') setStatus(); }, 1500);
            } catch (error) {
                setStatus(error instanceof Error ? error.message : '私信发送失败', true);
            } finally {
                form.classList.remove('is-sending');
                file.disabled = false;
                textarea.readOnly = false;
                cancelQuote.disabled = false;
                textarea.focus();
                selection.querySelector('button').disabled = false;
                if (button) button.disabled = false;
            }
        });
        textarea?.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            form.requestSubmit();
        });
        window.addEventListener('pagehide', () => { stopped = true; }, {once:true});
        schedulePoll(2000);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();

/* post_random_rewards */
(function () {
    function showReward() {
        var popup = document.querySelector('.post-random-rewards-popup');
        if (!popup || !popup.hidden) return;
        var match = document.cookie.match(/(?:^|;\s*)post_random_rewards_popup=([^;]*)/);
        if (!match) return;
        var value;
        try { value = decodeURIComponent(match[1]); } catch (_) { value = ''; }
        var parts = value.match(/^(\d+):(\d+):(\d+)(?::((?:topic|reply|sofa|ur_reply)=\d+(?:,(?:topic|reply|sofa|ur_reply)=\d+)*)(?::([^:]+))?)?$/);
        if (!parts || parts[1] !== popup.dataset.postRandomRewardsUser || Number(parts[2]) > 100 || Number(parts[3]) > 3000000) return;
        var labels = { topic: '每日首个主帖奖励', reply: '每日首个回帖奖励', sofa: '抢沙发奖励', ur_reply: '互动奖励' };
        var rewards = parts[4] ? parts[4].split(',').map(function (item) {
            var pair = item.split('=');
            return { kind: pair[0], label: labels[pair[0]], points: Number(pair[1]) };
        }) : [];
        if (rewards.some(function (item) { return item.points > 1000000; })) return;
        if (rewards.length && rewards.reduce(function (sum, item) { return sum + item.points; }, 0) !== Number(parts[3])) return;
        var interaction = rewards.find(function (item) { return item.kind === 'ur_reply'; });
        var interactionLabel = '';
        if (interaction && parts[5]) {
            try { interactionLabel = decodeURIComponent(parts[5]); } catch (_) {}
        }
        var title = rewards.length === 1 ? rewards[0].label : '发帖奖励';
        var detail = rewards.map(function (item) { return item.label + ' ' + item.points + ' 积分'; }).join(' + ');
        var message = '根据当前活跃度 ' + parts[2] + '，' + (detail ? detail + '，共获得 ' : '你获得了 ') + parts[3] + ' 积分！';
        if (interactionLabel) {
            var otherRewards = rewards.filter(function (item) { return item !== interaction; }).map(function (item) {
                return item.label + ' ' + item.points + ' 积分';
            });
            title = '【' + interactionLabel + '】互动奖励';
            message = '和尊贵的【' + interactionLabel + '】互动，根据你的活跃度 ' + parts[2] + '，获得互动奖励 ' + interaction.points + ' 积分'
                + (otherRewards.length ? '，另获' + otherRewards.join('、') : '') + '，共 ' + parts[3] + ' 积分！';
        }
        popup.querySelector('#post-random-rewards-popup-title').textContent = title;
        popup.querySelector('[data-post-random-rewards-message]').textContent = message;
        popup.hidden = false;
        popup.querySelector('[data-post-random-rewards-confirm]').focus();
    }
    document.addEventListener('click', function (event) {
        var button = event.target.closest('[data-post-random-rewards-confirm]');
        if (!button) return;
        document.cookie = 'post_random_rewards_popup=; Max-Age=0; Path=/; SameSite=Lax';
        button.closest('.post-random-rewards-popup').hidden = true;
    });
    document.addEventListener('bbs1:reply-saved', showReward);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showReward);
    else showReward();
})();

(function () {
    var scaledImageSelector = 'img[data-nb-editor-image-scale]';
    var setScaledImageWidth = function (image) {
        if (!image.naturalWidth) return;
        var scale = Number(image.dataset.nbEditorImageScale);
        image.width = Math.max(1, Math.round(image.naturalWidth * scale / 100));
    };
    document.addEventListener('load', function (event) {
        if (event.target.matches?.(scaledImageSelector)) setScaledImageWidth(event.target);
    }, true);

    var scan = function (node) {
        if (node.matches?.(scaledImageSelector)) setScaledImageWidth(node);
        node.querySelectorAll?.(scaledImageSelector).forEach(setScaledImageWidth);
    };
    scan(document);
    if (document.body && window.MutationObserver) {
        new MutationObserver(function (mutations) {
            mutations.forEach(function (mutation) {
                mutation.addedNodes.forEach(function (node) {
                    if (node.nodeType === 1) scan(node);
                });
            });
        }).observe(document.body, {childList: true, subtree: true});
    }
}());
