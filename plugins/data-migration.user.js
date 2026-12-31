// ==UserScript==
// @name         LSB·配置迁移
// @namespace    https://linux.sb/
// @version      1.1.0
// @description  本地分类备份、导入预览与验证恢复；保留旧版备份兼容。
// @author       you
// @match        https://linux.sb/*
// @grant        none
// @run-at       document-end
// @noframes
// ==/UserScript==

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
