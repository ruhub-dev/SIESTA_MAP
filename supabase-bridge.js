/* GitHub Pages <-> Supabase adapter. No privileged keys in browser. */
(function(){
  'use strict';
  const cfg=window.SODEDI_BACKEND||{};
  const valid=/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.supabaseUrl||'') &&
    /^(sb_publishable_|eyJ)/.test(cfg.publishableKey||'') &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.adminEmail||'');
  if(!valid){window.SODEDI_REMOTE_READY=false;return;}
  window.SODEDI_REMOTE_READY=true;
  const serverMeta=document.createElement('meta');serverMeta.name='sosedi-server';serverMeta.content='supabase';document.head.appendChild(serverMeta);
  const originalFetch=window.fetch.bind(window);
  const url=cfg.supabaseUrl.replace(/\/$/,'');
  const apiKey=cfg.publishableKey;
  const SESSION='sosedi_supabase_auth_v1';
  let auth=null;
  try { auth=JSON.parse(localStorage.getItem(SESSION)||'null'); } catch(e){}
  const seed=JSON.parse(document.getElementById('seed-data').textContent);
  const makeResponse=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store'}});
  const fail=(message,status)=>makeResponse({error:message},status||500);
  function authHeaders(useUser){
    const h={'apikey':apiKey,'Accept':'application/json'};
    if(useUser&&auth?.access_token)h.Authorization='Bearer '+auth.access_token;
    else if(apiKey.startsWith('eyJ'))h.Authorization='Bearer '+apiKey;
    return h;
  }
  async function req(path,options={}){
    const response=await originalFetch(url+path,{...options,cache:'no-store'});
    const txt=await response.text();let data;
    try {data=txt?JSON.parse(txt):null;}catch(e){data={message:txt.slice(0,200)}}
    if(!response.ok){const err=new Error(data?.msg||data?.message||data?.error_description||data?.error||('HTTP '+response.status));err.status=response.status;throw err;}
    return data;
  }
  async function refresh(){
    if(!auth?.refresh_token) return false;
    try{
      const next=await req('/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{...authHeaders(false),'Content-Type':'application/json'},body:JSON.stringify({refresh_token:auth.refresh_token})});
      auth=next;localStorage.setItem(SESSION,JSON.stringify(next));return true;
    }catch(e){auth=null;localStorage.removeItem(SESSION);return false;}
  }
  async function user(){
    if(!auth?.access_token)return null;
    if(auth.expires_at && Date.now()/1000>auth.expires_at-60){if(!await refresh())return null;}
    try{return await req('/auth/v1/user',{headers:authHeaders(true)});}
    catch(e){if(e.status===401&&await refresh())return req('/auth/v1/user',{headers:authHeaders(true)});return null;}
  }
  const restoreImage=state=>{
    const st=structuredClone(state||seed);
    if(!st.map)st.map=structuredClone(seed.map);
    st.map.imageData=seed.map.imageData;
    if(!Array.isArray(st.history))st.history=[];
    return st;
  };
  const stripPublic=(state)=>{
    const st=structuredClone(state);st.history=[];
    for(const plot of st.plots||[])plot.note='';
    return st;
  };
  async function publicState(){
    const rows=await req('/rest/v1/public_village_state?select=state,revision&id=eq.1&limit=1',{headers:authHeaders(false)});
    const row=rows?.[0];if(!row)throw new Error('В таблице public_village_state не найдена строка id=1');
    return {state:restoreImage(row.state||stripPublic(seed)),revision:row.revision||0};
  }
  async function adminState(){
    if(!await user()){const e=new Error('Требуется вход администратора');e.status=401;throw e;}
    const rows=await req('/rest/v1/village_state?select=state,revision&id=eq.1&limit=1',{headers:authHeaders(true)});
    const row=rows?.[0];if(!row){const e=new Error('Нет доступа администратора к базе');e.status=403;throw e;}
    return {state:restoreImage(row.state||seed),revision:row.revision||0};
  }
  const handler=async(path,options={})=>{
    const method=(options.method||'GET').toUpperCase();
    const body=options.body?JSON.parse(options.body):{};
    if(path==='/api/health'){
      await publicState();return {ok:true};
    }
    if(path==='/api/state'&&method==='GET')return publicState();
    if(path==='/api/revision'){const d=await publicState();return {revision:d.revision};}
    if(path==='/api/session')return {authenticated:!!(await user()),csrfToken:'supabase-bearer',setupRequired:false};
    if(path==='/api/admin/state')return adminState();
    if(path==='/api/login'&&method==='POST'){
      auth=await req('/auth/v1/token?grant_type=password',{method:'POST',headers:{...authHeaders(false),'Content-Type':'application/json'},body:JSON.stringify({email:cfg.adminEmail,password:body.password})});
      // Verify RLS rights: only the configured admin UID is authorized to edit.
      localStorage.setItem(SESSION,JSON.stringify(auth));
      try{await adminState();}catch(e){auth=null;localStorage.removeItem(SESSION);const x=new Error('Этот аккаунт не назначен администратором в Supabase SQL');x.status=403;throw x;}
      return {csrfToken:'supabase-bearer'};
    }
    if(path==='/api/logout'&&method==='POST'){
      if(auth?.access_token)await req('/auth/v1/logout',{method:'POST',headers:authHeaders(true)}).catch(()=>{});
      auth=null;localStorage.removeItem(SESSION);return {ok:true};
    }
    if(path==='/api/state'&&method==='PUT'){
      if(!await user()){const e=new Error('Не выполнен вход');e.status=401;throw e;}
      const next=structuredClone(body.state);
      // Never send image bytes into the database; it is deployed as map.jpg.
      if(next.map)next.map.imageData='map.jpg';
      const response=await req('/rest/v1/rpc/update_village_state',{method:'POST',headers:{...authHeaders(true),'Content-Type':'application/json'},body:JSON.stringify({expected_revision:body.revision,new_state:next})});
      if(response===null || response===undefined){const e=new Error('Данные уже изменены другим администратором');e.status=409;throw e;}
      return {revision:response};
    }
    const e=new Error('Неизвестный метод: '+path);e.status=404;throw e;
  };
  window.fetch=async function(input,options){
    const p=(typeof input==='string'?input:input?.url)||'';
    if(!/^\/api\//.test(p))return originalFetch(input,options);
    try{return makeResponse(await handler(p,options));}
    catch(e){
      const conflict=/concurrent_revision_conflict/.test(e.message||'');
      const status=conflict?409:(e.status===400?400:e.status===401?401:e.status===403?403:503);
      return fail(conflict?'Другой администратор уже изменил данные.':e.message||'Ошибка связи с Supabase',status);
    }
  };
})();
