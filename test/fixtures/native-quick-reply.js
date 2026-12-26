/* quick_reply */
(function quick_reply_init() {
    'use strict';

    const quick_reply_panel = () => document.getElementById('reply');
    const quick_reply_replacements = new WeakMap();
    const quick_reply_is_last_entry = entry => {
        const entries = Array.from(entry.parentElement?.children || []).filter(child => child.classList.contains('post-entry'));
        return entries[entries.length - 1] === entry;
    };
    const quick_reply_clear_body = () => {
        const textarea = quick_reply_panel()?.querySelector('textarea[name="body"]');
        if (!textarea?.value) return;
        textarea.value = '';
        textarea.dispatchEvent(new Event('input', {bubbles: true}));
    };
    const quick_reply_collapse = (panel, visible) => {
        const head = panel?.querySelector('.reply-panel-head');
        if (!head) return;
        let text = head.querySelector('[data-quick-reply-collapse]');
        if (!text) {
            text = document.createElement('span');
            text.className = 'quick-reply-collapse';
            text.dataset.quickReplyCollapse = '1';
            text.textContent = '收起';
            head.append(text);
        }
        text.hidden = !visible;
    };
    const quick_reply_source = () => {
        let source = document.querySelector('.quick-reply-main-action');
        if (source) return source;
        const entries = Array.from(document.querySelectorAll('.topic-post-list .post-entry'));
        const entry = entries[entries.length - 1];
        if (!entry) return null;
        source = document.createElement('div');
        source.className = 'quick-reply-main-action';
        const input = document.createElement('input');
        input.type = 'text';
        input.placeholder = '快速回复';
        input.setAttribute('aria-label', '快速回复');
        input.readOnly = true;
        input.dataset.quickReplyAction = '1';
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.quickReplyAction = '1';
        button.textContent = '回复';
        source.append(input, button);
        source.hidden = true;
        entry.append(source);
        return source;
    };

    const quick_reply_home = panel => {
        let home = document.querySelector('[data-quick-reply-home]');
        if (home) return home;
        const source = quick_reply_source();
        if (!source) return null;
        home = document.createElement('div');
        home.className = 'reply-panel quick-reply-home';
        home.dataset.quickReplyHome = '1';
        home.hidden = true;
        const controls = document.createElement('div');
        controls.className = 'quick-reply-main-action';
        source.querySelectorAll('[data-quick-reply-action]').forEach(control => {
            const clone = control.cloneNode(true);
            clone.removeAttribute('data-quick-reply-action');
            clone.removeAttribute('data-quick-reply-topic-author');
            clone.setAttribute('data-quick-reply-restore', '1');
            controls.appendChild(clone);
        });
        home.appendChild(controls);
        panel.before(home);
        return home;
    };

    const quick_reply_slot = (entry, replaceAction) => {
        let slot = Array.from(entry.children).find(child => child.classList.contains('quick-reply-slot'));
        const content = Array.from(entry.children).find(child => child.classList.contains('post-content'));
        if (!content) return null;
        if (!slot) {
            slot = document.createElement('div');
            slot.className = 'quick-reply-slot';
        }
        const action = Array.from(entry.children).find(child => child.classList.contains('quick-reply-main-action'));
        if (replaceAction && action && !quick_reply_replacements.has(slot)) {
            const marker = document.createComment('quick-reply');
            action.replaceWith(marker);
            quick_reply_replacements.set(slot, {action, marker});
        }
        content.after(slot);
        entry.classList.add('quick-reply-host-before');
        entry.classList.remove('quick-reply-host-after');
        return slot;
    };

    const quick_reply_clear_slot = slot => {
        if (!slot || slot.children.length > 0) return;
        const entry = slot.parentElement;
        const replacement = quick_reply_replacements.get(slot);
        if (replacement?.marker.parentNode) replacement.marker.replaceWith(replacement.action);
        slot.remove();
        entry?.classList.remove('quick-reply-host-after', 'quick-reply-host-before');
    };

    const quick_reply_move = (entry, replaceAction = false) => {
        const panel = quick_reply_panel();
        const home = panel ? quick_reply_home(panel) : null;
        const slot = panel ? quick_reply_slot(entry, replaceAction) : null;
        if (!slot || !panel || !home) return null;
        const previousSlot = panel.parentElement?.classList.contains('quick-reply-slot') ? panel.parentElement : null;
        if (panel.parentElement !== slot) slot.appendChild(panel);
        if (previousSlot !== slot) quick_reply_clear_slot(previousSlot);
        quick_reply_collapse(panel, true);
        home.hidden = !replaceAction && quick_reply_is_last_entry(entry);
        return panel;
    };

    const quick_reply_restore = () => {
        const panel = quick_reply_panel();
        const home = document.querySelector('[data-quick-reply-home]');
        if (!panel || !home) return null;
        const slot = panel.parentElement?.classList.contains('quick-reply-slot') ? panel.parentElement : null;
        quick_reply_clear_body();
        home.after(panel);
        quick_reply_collapse(panel, false);
        home.hidden = true;
        quick_reply_clear_slot(slot);
        return panel;
    };

    const quick_reply_watch_submit = () => {
        const panel = quick_reply_panel();
        const form = panel?.querySelector('.ajax-reply-form');
        if (!form) return;
        document.addEventListener('bbs1:reply-saved', event => {
            const detail = event.detail || {};
            if (detail.form !== form || !panel.parentElement?.classList.contains('quick-reply-slot')) return;
            const slot = panel.parentElement;
            const host = slot.parentElement?.classList.contains('post-entry') ? slot.parentElement : null;
            if (detail.reply instanceof Element) detail.reply.classList.add('quick-reply-new-reply');
            if (host && detail.reply instanceof Element) host.after(detail.reply);
            quick_reply_restore();
            if (detail.reply instanceof Element) detail.reply.scrollIntoView({block: 'center'});
        });
    };

    const quick_reply_add_mention = () => {
        const panel = quick_reply_panel();
        const form = panel?.querySelector('.ajax-reply-form');
        const author = document.querySelector('[data-quick-reply-topic-author]')?.dataset.quickReplyTopicAuthor?.trim() || '';
        const button = form?.querySelector('button[type="submit"]');
        if (!form || !author || !button || form.querySelector('[data-quick-reply-mention]')) return;
        const link = document.createElement('a');
        link.className = 'quick-reply-mention';
        link.href = '#reply';
        link.dataset.quickReplyMention = '1';
        link.dataset.quickReplyMentionUser = author;
        link.textContent = '@楼主';
        const actions = document.createElement('div');
        actions.className = 'quick-reply-actions';
        button.before(actions);
        actions.append(link, button);
    };

    document.addEventListener('click', event => {
        const target = event.target instanceof Element ? event.target : null;
        const collapse = target?.closest('[data-quick-reply-collapse]');
        if (collapse) {
            event.preventDefault();
            quick_reply_restore();
            return;
        }
        const mention = target?.closest('[data-quick-reply-mention]');
        if (mention) {
            event.preventDefault();
            const textarea = mention.closest('.ajax-reply-form')?.querySelector('textarea[name="body"]');
            const text = '@' + (mention.dataset.quickReplyMentionUser || '');
            if (!textarea || text === '') return;
            if (!textarea.value.includes(text)) {
                textarea.value += (textarea.value && !textarea.value.endsWith('\n') ? '\n' : '') + text + ' ';
                textarea.dispatchEvent(new Event('input', {bubbles: true}));
            } else if (typeof showToast === 'function') {
                showToast('已经@啦');
            }
            textarea.focus();
            textarea.setSelectionRange(textarea.value.length, textarea.value.length);
            return;
        }
        const restore = target?.closest('[data-quick-reply-restore]');
        if (restore) {
            event.preventDefault();
            const panel = quick_reply_restore();
            if (!panel) return;
            panel.scrollIntoView({block: 'center'});
            panel.querySelector('textarea[name="body"]')?.focus();
            return;
        }
        const action = target?.closest('[data-quick-reply-action]');
        const quote = target?.closest('.quote-reply');
        const trigger = action || quote;
        if (!trigger) return;
        const entry = trigger.closest('.topic-post-list .post-entry');
        if (!entry) return;
        const activeSlot = quick_reply_panel()?.parentElement;
        if (quote && activeSlot?.classList.contains('quick-reply-slot') && activeSlot.parentElement === entry) {
            event.preventDefault();
            event.stopImmediatePropagation();
            quick_reply_restore();
            return;
        }
        if (quote) quick_reply_clear_body();
        const panel = quick_reply_move(entry, !!action);
        if (!action || !panel) return;
        event.preventDefault();
        panel.scrollIntoView({block: 'center'});
        panel.querySelector('textarea[name="body"]')?.focus();
    }, true);

    document.addEventListener('focusin', event => {
        const target = event.target instanceof Element ? event.target : null;
        const restore = target?.closest('[data-quick-reply-restore]');
        if (restore) {
            const panel = quick_reply_restore();
            panel?.querySelector('textarea[name="body"]')?.focus();
            return;
        }
        const action = target?.closest('[data-quick-reply-action]');
        if (!action) return;
        const entry = action.closest('.topic-post-list .post-entry');
        const panel = entry ? quick_reply_move(entry, true) : null;
        panel?.querySelector('textarea[name="body"]')?.focus();
    }, true);

    quick_reply_source();
    quick_reply_add_mention();
    quick_reply_watch_submit();
}());
