/* node */
(function node_main() {
    document.addEventListener('DOMContentLoaded', () => {
        const panel=document.querySelector('[data-node-icon-editor]');if(!panel)return;
        const form=panel.querySelector('[data-node-icon-form]'),input=panel.querySelector('[data-node-icon-file]'),crop=panel.querySelector('[data-node-icon-crop]'),canvas=panel.querySelector('[data-node-icon-canvas]'),zoom=panel.querySelector('[data-node-icon-zoom]'),save=panel.querySelector('[data-node-icon-save]'),choose=panel.querySelector('[data-node-icon-choose]'),status=panel.querySelector('[data-node-icon-status]');
        const context=canvas.getContext('2d');let image=null,url='',scale=1,minScale=1,x=0,y=0,drag=false,px=0,py=0,busy=false;
        const clear=()=>{if(url)URL.revokeObjectURL(url);url='';image=null;input.value='';crop.hidden=true;};
        const draw=()=>{if(!image)return;x=Math.min(0,Math.max(canvas.width-image.naturalWidth*scale,x));y=Math.min(0,Math.max(canvas.height-image.naturalHeight*scale,y));context.clearRect(0,0,canvas.width,canvas.height);context.drawImage(image,x,y,image.naturalWidth*scale,image.naturalHeight*scale);};
        choose.addEventListener('click',()=>{if(!busy){input.value='';input.click();}});
        input.addEventListener('change',()=>{const file=input.files?.[0];if(!file)return;if(!file.type.startsWith('image/')){status.textContent='请选择图片文件';return;}if(file.size>10*1024*1024){status.textContent='原图不能超过 10MB';return;}clear();url=URL.createObjectURL(file);const next=new Image();next.onload=()=>{image=next;minScale=Math.max(canvas.width/image.naturalWidth,canvas.height/image.naturalHeight);scale=minScale;x=(canvas.width-image.naturalWidth*scale)/2;y=(canvas.height-image.naturalHeight*scale)/2;zoom.value='100';draw();crop.hidden=false;status.textContent='拖动图片调整位置，缩放后保存。';};next.onerror=()=>{clear();status.textContent='图片读取失败，请换一张图片';};next.src=url;});
        zoom.addEventListener('input',()=>{if(!image)return;const old=scale;scale=minScale*Number(zoom.value)/100;x=canvas.width/2-(canvas.width/2-x)*scale/old;y=canvas.height/2-(canvas.height/2-y)*scale/old;draw();});
        canvas.addEventListener('pointerdown',event=>{if(!image||busy)return;drag=true;px=event.clientX;py=event.clientY;canvas.setPointerCapture(event.pointerId);});
        canvas.addEventListener('pointermove',event=>{if(!drag||busy)return;const ratio=canvas.width/canvas.getBoundingClientRect().width;x+=(event.clientX-px)*ratio;y+=(event.clientY-py)*ratio;px=event.clientX;py=event.clientY;draw();});
        ['pointerup','pointercancel'].forEach(type=>canvas.addEventListener(type,()=>{drag=false;}));
        panel.querySelector('[data-node-icon-cancel]').addEventListener('click',()=>{if(!busy){clear();status.textContent='';}});
        save.addEventListener('click',async()=>{if(!image||busy)return;busy=true;save.disabled=true;choose.disabled=true;try{const output=document.createElement('canvas');output.width=output.height=200;const ctx=output.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,200,200);ctx.drawImage(canvas,0,0,canvas.width,canvas.height,0,0,200,200);const blob=await new Promise(resolve=>output.toBlob(resolve,'image/jpeg',0.9));if(!blob||blob.size>1048576)throw new Error('裁切后的图标不能超过 1MB，请换一张图片');const body=new FormData(form);body.append('node_icon',blob,'node-icon.jpg');status.textContent='正在保存…';const response=await fetch(form.action,{method:'POST',body,credentials:'same-origin',headers:{'X-Requested-With':'XMLHttpRequest'}});const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.message||'图标保存失败');window.location.assign(data.redirect||window.location.href);}catch(error){status.textContent=error?.message||'图标保存失败，请重试';}finally{busy=false;save.disabled=false;choose.disabled=false;}});
    });
    const createValue = '__node_create__';
    const removeAllValue = '__node_remove_all__';
    let createFormHtml = '';
    let composerRoot = null;
    const composerNodes = new Map();
    const renderComposer = () => {
        if (!composerRoot) return;
        const tags = composerRoot.querySelector('[data-node-composer-tags]');
        const inputs = composerRoot.querySelector('[data-node-composer-inputs]');
        tags.replaceChildren(); inputs.replaceChildren();
        composerNodes.forEach(node => {
            const tag = document.createElement('span'); tag.className = 'node-current-tag';
            const text = document.createElement('span'); text.textContent = node.name;
            const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×'; remove.dataset.nodeComposeRemove = node.id; remove.setAttribute('aria-label', '移除节点：' + node.name);
            tag.append(text, remove); tags.append(tag);
            const hidden = document.createElement('input'); hidden.type = 'hidden'; hidden.name = 'node_composer_ids[]'; hidden.value = node.id; inputs.append(hidden);
        });
    };
    document.addEventListener('DOMContentLoaded', () => {
        const root = document.querySelector('[data-node-composer-root]');
        if (!root) return; composerRoot = root;
        JSON.parse(root.dataset.nodeInitial || '[]').forEach(node => composerNodes.set(String(node.id),node)); renderComposer();
        const form = root.closest('form');
        let anchor = null;
        const move = () => {
            if (anchor?.isConnected && root.nextElementSibling === anchor) return;
            anchor = form?.querySelector('[data-topic-extension-heading]') || form?.querySelector('[data-topic-type-group]');
            if (anchor && root.nextElementSibling !== anchor) anchor.before(root);
        };
        move(); const observer = new MutationObserver(move); observer.observe(root.closest('form'), {childList:true,subtree:true});
    });
    const modalBody = () => document.getElementById('notify-modal-body');
    const pendingSelections = new WeakMap();
    const pendingFor = picker => {
        if (!pendingSelections.has(picker)) pendingSelections.set(picker,new Map());
        return pendingSelections.get(picker);
    };
    const renderPending = picker => {
        const pending = pendingFor(picker);
        const tags = picker.querySelector('[data-node-pending-tags]');
        const inputs = picker.querySelector('[data-node-pending-inputs]');
        if (!tags || !inputs) return;
        tags.replaceChildren(); inputs.replaceChildren();
        pending.forEach(node => {
            const tag = document.createElement('span'); tag.className = 'node-current-tag';
            const label = document.createElement('span'); label.textContent = node.name;
            const remove = document.createElement('button'); remove.type='button'; remove.textContent='×'; remove.dataset.nodePendingRemove=node.id; remove.setAttribute('aria-label','取消选择节点：'+node.name);
            tag.append(label,remove); tags.append(tag);
            const hidden = document.createElement('input'); hidden.type='hidden'; hidden.name='node_batch_ids[]'; hidden.value=node.id; inputs.append(hidden);
        });
        picker.querySelectorAll('[data-node-result]').forEach(result => {
            const chosen = pending.has(String(result.dataset.nodeId));
            if (chosen && !result.disabled) { result.dataset.nodePendingDisabled='1'; result.disabled=true; }
            else if (!chosen && result.dataset.nodePendingDisabled) { result.disabled=false; delete result.dataset.nodePendingDisabled; }
        });
        const action=picker.querySelector('[data-node-action]'); if(action) action.value='item_batch_add';
        const button=picker.querySelector('[data-node-add-btn]'); if(button){button.disabled=!pending.size;button.textContent=pending.size?'添加（'+pending.size+'）':'添加';}
    };
    const syncAddForm = form => {
        if (!form) return;
        if (form.querySelector('[data-node-pending-tags]')) { renderPending(form); return; }
        const select = form.querySelector('[data-node-select]');
        const action = form.querySelector('[data-node-action]');
        const button = form.querySelector('[data-node-add-btn]');
        if (!select || !action || !button) return;
        const option = select.selectedOptions?.[0] || select;
        const isIncluded = !!option && option.dataset.included === '1';
        const isRemoveAll = select.value === removeAllValue;
        const needsFollow = !!option && option.dataset.followed === '0' && /^\d+$/.test(select.value);
        action.value = isRemoveAll ? 'item_remove_all' : (isIncluded ? 'item_remove' : (needsFollow ? 'item_follow_add' : 'item_add'));
        button.classList.toggle('is-remove', isIncluded || isRemoveAll);
        button.textContent = isRemoveAll ? '全部移除' : (isIncluded ? '移出节点' : (needsFollow ? '关注并添加' : '添加'));
        button.disabled = !select.value;
    };
    const loadPanel = async button => {
        const url = button.dataset.nodeUrl || '';
        if (!url || button.dataset.nodeLoading === '1') return;
        button.dataset.nodeLoading = '1';
        try {
            const response = await fetch(url, {credentials:'same-origin', headers:{'X-Requested-With':'XMLHttpRequest','Accept':'application/json'}});
            const data = await response.json();
            if (!response.ok || !data.ok) throw new Error(data.message || '加载失败');
            createFormHtml = data.create_html || '';
            openModal('添加节点', data.form_html || '');
            const form = modalBody()?.querySelector('[data-node-add-form]');
            if (form?.dataset?.nodeComposer === '1') composerNodes.forEach(node => pendingFor(form).set(String(node.id),node));
            syncAddForm(form);
            if (form) showResults(form, true);
            (form?.querySelector('[data-node-search]') || form?.querySelector('[data-node-select]'))?.focus();
        } catch (error) {
            showToast(error?.message || '加载失败');
        } finally {
            delete button.dataset.nodeLoading;
        }
    };
    const pickerStates = new WeakMap();
    const pickerState = picker => {
        if (!pickerStates.has(picker)) {
            pickerStates.set(picker, {version:0, timer:null, controller:null});
        }
        return pickerStates.get(picker);
    };
    const showResults = (picker, open) => {
        const dropdown = picker.querySelector('[data-node-dropdown]');
        if (dropdown) dropdown.hidden = !open;
        picker.querySelector('[data-node-search]')?.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    document.addEventListener('focusin', event => {
        const input = event.target.closest('[data-node-search]');
        const picker = input?.closest('[data-node-picker]');
        if (picker) showResults(picker, true);
    });
    document.addEventListener('focusout', event => {
        const picker = event.target.closest('[data-node-picker]');
        if (picker && event.relatedTarget && !picker.contains(event.relatedTarget)) showResults(picker, false);
    });
    document.addEventListener('pointerdown', event => {
        document.querySelectorAll('[data-node-picker]').forEach(picker => {
            if (!picker.contains(event.target)) showResults(picker, false);
        });
    });
    document.addEventListener('keydown', event => {
        const picker = event.target.closest('[data-node-picker]');
        if (picker && event.key === 'Escape') { showResults(picker, false); event.stopPropagation(); }
    });
    const removeCurrent = async (picker, button) => {
        const token = picker.querySelector('input[name="_csrf"]');
        if (!token || button.disabled) return;
        button.disabled = true;
        try {
            const body = new URLSearchParams({_csrf:token.value, node_action:'item_remove', node_id:button.dataset.nodeRemove, topic_id:picker.dataset.nodeTopicId});
            const response = await fetch(picker.action, {method:'POST', credentials:'same-origin', body, headers:{'X-Requested-With':'XMLHttpRequest','Accept':'application/json'}});
            const data = await response.json();
            if (!response.ok || !data.ok) throw new Error(data.message || '移除失败');
            const tag = button.closest('.node-current-tag');
            const href = tag?.querySelector('a')?.getAttribute('href');
            tag?.remove();
            if (href) document.querySelectorAll('.node-topic-tags a.node-topic-tag').forEach(link => {
                if (link.getAttribute('href') === href) link.remove();
            });
            const select = picker.querySelector('[data-node-select]');
            if (select?.value === button.dataset.nodeRemove) {
                select.value = '';
                delete select.dataset.followed;
                delete select.dataset.included;
                syncAddForm(picker);
            }
            const state = pickerState(picker);
            clearTimeout(state.timer);
            state.controller?.abort();
            await searchPicker(picker, ++state.version);
        } catch (error) { showToast(error?.message || '移除失败'); button.disabled = false; }
    };
    const searchPicker = async (picker, version) => {
        const state = pickerState(picker);
        const input = picker.querySelector('[data-node-search]');
        const results = picker.querySelector('[data-node-results]');
        const status = picker.querySelector('[data-node-search-status]');
        if (!input || !results || !status || version !== state.version || !picker.isConnected) return;
        state.controller = new AbortController();
        const url = new URL(picker.dataset.nodeSearchUrl, window.location.href);
        url.searchParams.set('q', input.value.trim());
        status.textContent = '搜索中…';
        results.setAttribute('aria-busy', 'true');
        try {
            const response = await fetch(url.toString(), {credentials:'same-origin', signal:state.controller.signal, headers:{'X-Requested-With':'XMLHttpRequest','Accept':'application/json'}});
            const data = await response.json();
            if (version !== state.version || !picker.isConnected) return;
            if (!response.ok || !data.ok) throw new Error(data.message || '搜索失败，请重试');
            results.innerHTML = data.html || '';
            syncAddForm(picker);
            status.textContent = data.count ? (input.value.trim() ? '找到 ' + data.count + ' 个匹配节点，精确名称优先。' : '') : '没有匹配的节点。';
            if (!data.count && !input.value.trim()) status.textContent = '';
            if (!data.count && input.value.trim() && !data.can_create && data.create_hint) status.append(document.createTextNode(' ' + data.create_hint));
            if (!data.count && data.can_create && input.value.trim()) {
                const create = document.createElement('button');
                create.type = 'button';
                create.className = 'node-quick-create';
                create.dataset.nodeQuickCreate = '';
                create.textContent = '+ 新建并添加';
                if (data.create_price_hint) status.append(document.createTextNode(' ' + data.create_price_hint));
                create.title = '新建「' + input.value.trim() + '」';
                status.append(document.createTextNode(' '), create);
            }
        } catch (error) {
            if (version === state.version && picker.isConnected && error?.name !== 'AbortError') status.textContent = error?.message || '搜索失败，请重试';
        } finally {
            if (version === state.version) results.removeAttribute('aria-busy');
        }
    };
    const quickCreate = async (picker, button) => {
        const input = picker.querySelector('[data-node-search]');
        const status = picker.querySelector('[data-node-search-status]');
        const token = picker.closest('form')?.querySelector('input[name="_csrf"]');
        const state = pickerState(picker);
        const name = input?.value.trim() || '';
        if(pendingFor(picker).size>=Number(picker.dataset.nodeMaxSelect ?? 100)){status.textContent='已达本次选择上限，请减少选择后再新建';return;}
        if (!name || state.creating || !token || !status) return;
        state.creating = true;
        button.disabled = true;
        input.disabled = true;
        try {
            const costMessage = picker.dataset.nodeCreateConfirm || '';
            const confirmMessage = costMessage + (picker.dataset.nodeComposer === '1' ? (costMessage ? '\n' : '') + '节点将立即创建，帖子将在发布成功后添加。是否继续？' : '');
            if (confirmMessage && !await openConfirm(confirmMessage, '确认新建节点')) return;
            const body = new URLSearchParams({_csrf:token.value, name, topic_id:'0', composer:'1'});
            const response = await fetch(picker.dataset.nodeCreateUrl, {method:'POST', credentials:'same-origin', body, headers:{'X-Requested-With':'XMLHttpRequest','Accept':'application/json'}});
            const data = await response.json();
            if (!response.ok || !data.ok) throw new Error(data.message || '新建失败，请重试');
            if (data.node) { pendingFor(picker).set(String(data.node.id),data.node); renderPending(picker); input.value=''; status.textContent='节点已新建并选中，点击下方添加提交。'; showResults(picker,true); }
        } catch (error) {
            if (picker.isConnected) {
                status.textContent = error?.message || '新建失败，请重试';
                status.append(document.createTextNode(' '), button);
            }
        } finally {
            state.creating = false;
            button.disabled = false;
            input.disabled = false;
        }
    };
    document.addEventListener('input', event => {
        const input = event.target.closest('[data-node-search]');
        const picker = input?.closest('[data-node-picker]');
        if (!picker) return;
        const state = pickerState(picker);
        showResults(picker, true);
        const select = picker.querySelector('[data-node-select]');
        if (select) { select.value = ''; delete select.dataset.followed; syncAddForm(picker); }
        state.version++;
        const status = picker.querySelector('[data-node-search-status]');
        if (status) status.textContent = '搜索中…';
        state.controller?.abort();
        clearTimeout(state.timer);
        const version = state.version;
        state.timer = setTimeout(() => searchPicker(picker, version), 200);
    });
    document.addEventListener('click', event => {
        const pendingRemove = event.target.closest('[data-node-pending-remove]');
        if(pendingRemove){const picker=pendingRemove.closest('[data-node-picker]');if(picker){pendingFor(picker).delete(String(pendingRemove.dataset.nodePendingRemove));renderPending(picker);}return;}
        const removeCompose = event.target.closest('[data-node-compose-remove]');
        if (removeCompose) { composerNodes.delete(String(removeCompose.dataset.nodeComposeRemove)); removeCompose.closest('.node-current-tag')?.remove(); renderComposer(); return; }
        const search = event.target.closest('[data-node-search]');
        if (search) { const picker = search.closest('[data-node-picker]'); if (picker) showResults(picker, true); }
        const result = event.target.closest('[data-node-result]');
        if (result) {
            const picker = result.closest('[data-node-picker]');
            if (!picker || result.disabled) return;
            const maxSelect=Number(picker.dataset.nodeMaxSelect ?? 100);
            if (pendingFor(picker).size >= maxSelect) { showToast(maxSelect>0?'本次最多可选择 '+maxSelect+' 个节点':'帖子关联节点数量已达上限，请先移除不需要的节点'); return; }
            pendingFor(picker).set(String(result.dataset.nodeId), {id:result.dataset.nodeId,name:result.dataset.nodeName});
            renderPending(picker);
            showResults(picker,true);
            return;
        }
        const remove = event.target.closest('[data-node-remove]');
        if (remove) { const picker = remove.closest('[data-node-picker]'); if (picker) removeCurrent(picker, remove); return; }
        if (event.target.closest('[data-node-new]')) {
            if (createFormHtml) { openModal('新建节点', createFormHtml); modalBody()?.querySelector('input[name="name"]')?.focus(); }
            return;
        }
        const create = event.target.closest('[data-node-quick-create]');
        if (create) {
            const picker = create.closest('[data-node-picker]');
            if (picker) {
                event.preventDefault();
                quickCreate(picker, create);
            }
            return;
        }
        const trigger = event.target.closest('[data-node-open]');
        if (!trigger) return;
        event.preventDefault();
        loadPanel(trigger);
    });
    document.addEventListener('submit', event => {
        const picker = event.target.closest('[data-node-picker]');
        if (!picker || picker.dataset.nodeComposer !== '1') return;
        event.preventDefault(); event.stopImmediatePropagation();
        composerNodes.clear();
        pendingFor(picker).forEach((node,id)=>composerNodes.set(id,node));
        renderComposer(); closeModal();
    }, true);
    document.addEventListener('change', event => {
        const select = event.target.closest('[data-node-select]');
        if (!select) return;
        if (select.value === createValue) {
            if (createFormHtml) {
                openModal('新建节点', createFormHtml);
                modalBody()?.querySelector('input[name="name"]')?.focus();
            }
            return;
        }
        syncAddForm(select.closest('[data-node-add-form]'));
    });
})();
