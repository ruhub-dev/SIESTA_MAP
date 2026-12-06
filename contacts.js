/* SOSЕDI v9: private contacts. Does NOT modify the shared plot/payment JSON. */
(() => {
  'use strict';
  const cfg = window.SODEDI_BACKEND || {};
  const url = cfg.supabaseUrl || cfg.url || '';
  const key = cfg.publishableKey || cfg.anonKey || cfg.supabaseAnonKey || '';
  const detail = document.getElementById('plot-detail');
  if (!detail) return;
  let db, lastPlot = '', loading = false, currentContacts = [], dialog, started = false;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const isAdminMap = () => document.body.classList.contains('admin-map-active') && !document.getElementById('admin-map-toolbar')?.hidden;
  const selectedPlot = () => detail.dataset.privatePlotId || '';
  function client() {
    if (!db) {
      if (!url || !key || !window.supabase?.createClient) throw new Error('Проверьте backend-config.js и загрузку Supabase SDK.');
      db = window.supabase.createClient(url, key, {auth:{persistSession:true,autoRefreshToken:true}});
    }
    return db;
  }
  async function checkSession() {
    const {data, error} = await client().auth.getSession();
    if (error) throw error;
    if (!data.session) throw new Error('Для работы с телефонами войдите в Supabase через форму ниже.');
    return data.session;
  }
  function ensureStyle() {
    if (document.getElementById('sosedi-v9-private-style')) return;
    const style=document.createElement('style');style.id='sosedi-v9-private-style';
    style.textContent=`
      .private-contacts{margin:18px 0 12px;padding:17px;border-radius:15px;background:#eef5ef;border:1px solid #b1c9b8;color:#183726}
      .private-contacts h3{margin:0 0 5px;font-weight:800;font-size:17px;color:#153a27}
      .private-contacts p{margin:5px 0 12px;font-size:13px;line-height:1.55;color:#425b49}
      .private-contacts button,.private-actions button{background:#1d603f;border:0;border-radius:10px;color:white;font-size:14px;font-weight:750;min-height:44px;padding:10px 15px;cursor:pointer}
      .private-contacts button:disabled,.private-actions button:disabled{opacity:.5;cursor:wait}
      .private-contacts .private-note{font-size:12px;color:#3e5a48}
      .private-contact-list{display:grid;gap:8px;margin:12px 0}
      .private-contact-item{border-radius:11px;background:white;border:1px solid #c8dacc;padding:11px 12px;font-size:14px;color:#203b2c;display:grid;gap:4px}
      .private-contact-item a{color:#145c40;font-weight:800;word-break:break-all;text-decoration:underline}
      dialog#sosedi-contacts-dialog{border:0;border-radius:18px;max-width:min(94vw,480px);width:100%;padding:23px;background:#fff;color:#203b2c;box-shadow:0 15px 70px #11241877}
      #sosedi-contacts-dialog::backdrop{background:#10241a91}
      #sosedi-contacts-dialog h2{margin:0 0 8px;font-size:23px;color:#163b28}
      #sosedi-contacts-dialog p{font-size:13px;color:#44604d;line-height:1.5}
      #sosedi-contacts-dialog label{display:grid;gap:6px;margin:12px 0;font-size:13px;font-weight:700}
      #sosedi-contacts-dialog input{width:100%;min-height:45px;padding:10px 12px;border:1px solid #9aafa0;border-radius:10px;background:white;color:#1c3426;font-size:16px;box-sizing:border-box}
      #sosedi-contacts-dialog .private-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
      #sosedi-contacts-dialog button.secondary{background:#e5eee7;color:#234830}
      #sosedi-contacts-dialog button.danger{background:#9e342b}
      #sosedi-contacts-dialog [role=alert]{color:#a12727;margin-top:8px;font-size:13px}
      @media(max-width:780px){.private-contacts{padding:14px}.private-contact-item{font-size:15px}}
    `;
    document.head.append(style);
  }
  function ensureDialog() {
    ensureStyle();
    if (dialog) return dialog;
    dialog=document.createElement('dialog');dialog.id='sosedi-contacts-dialog';
    document.body.append(dialog);
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
    return dialog;
  }
  async function list(plotId) {
    await checkSession();
    const {data,error}=await client().from('sosedi_private_contacts').select('id,plot_id,contact_name,phone,description').eq('plot_id',plotId).order('created_at',{ascending:true});
    if(error) throw error;
    return data || [];
  }
  async function showContacts(plotId) {
    const target=detail.querySelector('#sosedi-v9-contacts');
    if(!target||!isAdminMap()||selectedPlot()!==plotId) return;
    if(loading) return;
    loading=true;
    target.innerHTML='<h3>Контакты участка</h3><p>Загружаем защищённые данные…</p>';
    try {
      currentContacts=await list(plotId);
      if (!target.isConnected||selectedPlot()!==plotId||!isAdminMap()) return;
      const rows=currentContacts.map(c=>`<div class="private-contact-item"><strong>${escape(c.contact_name||'Контакт')}</strong><a href="tel:${escape(c.phone.replace(/[^+\d]/g,''))}">${escape(c.phone)}</a>${c.description?`<span>${escape(c.description)}</span>`:''}<button type="button" data-contact-edit="${escape(c.id)}">Изменить / удалить</button></div>`).join('');
      target.innerHTML=`<h3>Контакты участка</h3><p class="private-note">Только для администратора. Эти данные не публикуются для жителей.</p><div class="private-contact-list">${rows || '<p>Телефоны пока не указаны.</p>'}</div><button type="button" data-contact-add="1">+ Добавить телефон</button>`;
    } catch (e) {
      if(target.isConnected)target.innerHTML=`<h3>Контакты участка</h3><p>${escape(e.message||'Ошибка загрузки')}</p><button type="button" data-contact-login="1">Войти для контактов</button>`;
    } finally {loading=false;}
  }
  function refreshWidget() {
    const plotId=selectedPlot();
    const old=detail.querySelector('#sosedi-v9-contacts');
    if(!isAdminMap()||!plotId){if(old)old.remove();lastPlot='';return;}
    if(old && lastPlot===plotId)return;
    if(old)old.remove();
    const anchor=document.createElement('section');anchor.id='sosedi-v9-contacts';anchor.className='private-contacts';anchor.innerHTML='<h3>Контакты участка</h3><p>Загружаем…</p>';
    detail.append(anchor);
    lastPlot=plotId;
    showContacts(plotId);
  }
  function openLogin() {
    const dlg=ensureDialog();
    dlg.innerHTML=`<h2>Вход для контактов</h2><p>Используйте ту же учётную запись Supabase, что и для администрирования. Пароль не сохраняется в файлах GitHub.</p><form id="sosedi-contact-login-form"><label>Почта<input name="email" type="email" autocomplete="username" required value="${escape(cfg.adminEmail||'')}"></label><label>Пароль<input name="password" type="password" autocomplete="current-password" required></label><div role="alert" id="sosedi-contact-error"></div><div class="private-actions"><button type="submit">Войти</button><button type="button" class="secondary" data-contact-cancel>Отмена</button></div></form>`;
    dlg.showModal();
    dlg.querySelector('[data-contact-cancel]').onclick=()=>dlg.close();
    dlg.querySelector('form').onsubmit=async e=>{
      e.preventDefault();const f=e.currentTarget,button=f.querySelector('[type=submit]');button.disabled=true;
      try{const {error}=await client().auth.signInWithPassword({email:f.elements.email.value.trim(),password:f.elements.password.value});if(error)throw error;dlg.close();lastPlot='';refreshWidget();}
      catch(err){dlg.querySelector('#sosedi-contact-error').textContent=err.message||'Не удалось войти';}
      finally{button.disabled=false;}
    };
  }
  function openForm(existing) {
    const plotId=selectedPlot();if(!plotId||!isAdminMap())return;
    const dlg=ensureDialog();
    const edit=!!existing;
    dlg.innerHTML=`<h2>${edit?'Изменить контакт':'Добавить телефон'}</h2><p>Контакты хранятся отдельно от публичных данных участка.</p><form id="sosedi-contact-form"><label>Имя / подпись<input maxlength="100" name="name" placeholder="Например: собственник" value="${escape(existing?.contact_name||'')}"></label><label>Телефон<input maxlength="30" name="phone" type="tel" required placeholder="+7 999 123-45-67" value="${escape(existing?.phone||'')}"></label><label>Примечание<input maxlength="200" name="description" placeholder="Например: основной контакт" value="${escape(existing?.description||'')}"></label><div role="alert" id="sosedi-contact-form-error"></div><div class="private-actions"><button type="submit">Сохранить</button>${edit?'<button type="button" class="danger" data-contact-delete>Удалить</button>':''}<button type="button" class="secondary" data-contact-cancel>Отмена</button></div></form>`;
    dlg.showModal();
    dlg.querySelector('[data-contact-cancel]').onclick=()=>dlg.close();
    dlg.querySelector('form').onsubmit=async e=>{
      e.preventDefault();const f=e.currentTarget;const btn=f.querySelector('[type=submit]');btn.disabled=true;
      try{
        await checkSession();
        const contact_name=f.elements.name.value.trim(),phone=f.elements.phone.value.trim(),description=f.elements.description.value.trim();
        if(!/^\+?[\d\s()\-]{7,30}$/.test(phone)||phone.replace(/\D/g,'').length<7)throw new Error('Укажите телефон с 7–15 цифрами.');
        const data={contact_name,phone,description};
        let result=edit?await client().from('sosedi_private_contacts').update(data).eq('id',existing.id):await client().from('sosedi_private_contacts').insert({...data,plot_id:plotId});
        if(result.error)throw result.error;
        dlg.close();showContacts(plotId);
      }catch(err){dlg.querySelector('#sosedi-contact-form-error').textContent=err.message||'Не удалось сохранить';}
      finally{btn.disabled=false;}
    };
    const del=dlg.querySelector('[data-contact-delete]');
    if(del)del.onclick=async()=>{
      if(!confirm('Удалить этот номер телефона из базы?'))return;
      del.disabled=true;
      try{await checkSession();const {error}=await client().from('sosedi_private_contacts').delete().eq('id',existing.id);if(error)throw error;dlg.close();showContacts(plotId);}
      catch(err){dlg.querySelector('#sosedi-contact-form-error').textContent=err.message||'Не удалось удалить';del.disabled=false;}
    };
  }
  detail.addEventListener('click',event=>{
    const b=event.target.closest('[data-contact-add],[data-contact-edit],[data-contact-login]');
    if(!b||!isAdminMap())return;
    event.stopPropagation();
    if(b.hasAttribute('data-contact-login'))return openLogin();
    if(b.hasAttribute('data-contact-add'))return openForm(null);
    const row=currentContacts.find(c=>c.id===b.dataset.contactEdit);if(row)openForm(row);
  },true);
  ensureStyle();
  const observer=new MutationObserver(()=>{if(started)return;started=true;queueMicrotask(()=>{started=false;refreshWidget();});});
  observer.observe(detail,{childList:true});
  observer.observe(document.getElementById('admin-map-toolbar')||document.body,{attributes:true,attributeFilter:['hidden']});
  observer.observe(document.body,{attributes:true,attributeFilter:['class']});
  refreshWidget();
})();
