/* topic_management */
function topicManagementAskReason(action,label,target,done){
  if(document.querySelector('.topic-management-reason-dialog'))return;
  var dialog=document.createElement('dialog');dialog.className='topic-management-reason-dialog';
  var form=document.createElement('form');
  var title=document.createElement('strong');title.textContent='“'+label+'”的操作理由';form.appendChild(title);
  var hint=document.createElement('small');hint.textContent='理由将通知'+target+'。可选择常用理由后修改，也可自行填写。';form.appendChild(hint);
  var input=document.createElement('textarea');input.required=true;input.minLength=2;input.maxLength=200;input.setAttribute('aria-label','操作理由');
  var marker=document.querySelector('[data-topic-management-reasons]');var choices={};
  try{choices=JSON.parse(marker?marker.dataset.topicManagementReasons:'{}');}catch(ignore){}
  var reasons=choices[action]||[];
  if(reasons.length){
    var caption=document.createElement('small');caption.textContent='常用理由（来自近期同类操作）';form.appendChild(caption);
    var list=document.createElement('div');list.className='topic-management-reason-choices';
    reasons.forEach(function(reason){var button=document.createElement('button');button.type='button';button.textContent=reason;button.addEventListener('click',function(){input.value=reason;input.setCustomValidity('');input.focus();});list.appendChild(button);});form.appendChild(list);
  }
  form.appendChild(input);
  var buttons=document.createElement('div');buttons.className='topic-management-reason-buttons';
  var cancel=document.createElement('button');cancel.type='button';cancel.textContent='取消';cancel.addEventListener('click',function(){dialog.close();});
  var submit=document.createElement('button');submit.type='submit';submit.textContent='确认操作';buttons.append(cancel,submit);form.appendChild(buttons);dialog.appendChild(form);
  var previous=document.activeElement;
  dialog.addEventListener('close',function(){dialog.remove();if(previous&&previous.isConnected)previous.focus();});
  input.addEventListener('input',function(){input.setCustomValidity('');});
  form.addEventListener('submit',function(event){event.preventDefault();var reason=input.value.trim();if(reason.length<2){input.setCustomValidity('请填写至少 2 个字的操作理由');input.reportValidity();return;}dialog.close();done(reason);});
  document.body.appendChild(dialog);dialog.showModal();input.focus();
}
document.addEventListener('DOMContentLoaded',function(){
  var lockedMarker=document.querySelector('[data-topic-management-locked],[data-topic-management][data-topic-locked="1"]');
  var closedMarker=document.querySelector('[data-topic-management-closed],[data-topic-management][data-topic-closed="1"]');
  var marker=lockedMarker||closedMarker;
  if(!marker)return;
  var panel=document.querySelector('.reply-panel');
  if(!panel)return;
  var locked=!!lockedMarker;
  var form=panel.querySelector('form.ajax-reply-form');
  if(form)form.remove();
  var status=panel.querySelector('.reply-status');
  if(status)status.textContent=locked?'回复已锁定':'回复已关闭';
  if(!panel.querySelector('.topic-management-reply-disabled')){
    var notice=document.createElement('div');notice.className='reply-login-box disabled topic-management-reply-disabled';notice.textContent=locked?'本帖已锁定，不能回复':'管理员已关闭本帖回复';panel.appendChild(notice);
  }
});
document.addEventListener('click',function(event){
  var button=event.target.closest&&event.target.closest('[data-topic-management-reply-delete-button]');
  if(!button)return;
  var form=document.getElementById('topic-management-reply-delete-form');
  if(!form)return;
  var topicId=form.querySelector('input[name="topic_id"]');
  var replyId=form.querySelector('input[name="reply_id"]');
  var reasonField=form.querySelector('input[name="management_reason"]');
  if(!topicId||!replyId||!reasonField)return;
  topicManagementAskReason('delete_reply','删除回帖','回帖作者',function(reason){
    topicId.value=button.dataset.topicId||'';
    replyId.value=button.dataset.replyId||'';
    reasonField.value=reason;
    form.requestSubmit();
  });
});
document.addEventListener('submit',function(event){
  var form=event.target.closest&&event.target.closest('form');
  if(!form)return;
  var fields=form.querySelectorAll('input[name="management_reason"]');
  if(!fields.length||Array.prototype.some.call(fields,function(field){return field.value.trim()!=='';}))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  var button=event.submitter||form.querySelector('button[type="submit"]:focus')||form.querySelector('button[type="submit"]');
  var label=button?(button.textContent.trim()||button.getAttribute('title')||button.getAttribute('aria-label')||'管理'):'管理';
  var target='帖子作者';
  var actionField=form.querySelector('[name="management_action"]');
  var typeField=form.querySelector('[name="type"]');
  var action=actionField?actionField.value:(typeField&&typeField.value==='replies'?'delete_reply':'delete');
  topicManagementAskReason(action,label,target,function(reason){
    Array.prototype.forEach.call(fields,function(field){field.value=reason;});
    window.setTimeout(function(){form.requestSubmit(button||undefined);},0);
  });
},true);
