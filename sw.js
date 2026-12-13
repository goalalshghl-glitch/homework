const CACHE='hw-v6';
const SHELL=['./','./index.html','./manifest.json','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET') return;
  const url=new URL(e.request.url);
  if(url.origin===location.origin){
    // network first for the page so updates arrive, cache fallback offline
    e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(CACHE).then(c=>c.put(e.request,cp));return r;}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('./index.html'))));
  } else if(/fonts\.(googleapis|gstatic)\.com/.test(url.host)){
    e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{const cp=res.clone();caches.open(CACHE).then(c=>c.put(e.request,cp));return res;})));
  }
});
// إشعارات من بوت مدرستي وتذكير الجدول
self.addEventListener('push',e=>{
  let d={}; try{d=e.data?e.data.json():{};}catch(_){d={title:'دفتر الواجبات',body:e.data&&e.data.text()};}
  e.waitUntil(self.registration.showNotification(d.title||'دفتر الواجبات',{
    body:d.body||'', icon:'icon-192.png', badge:'icon-192.png', dir:'rtl', lang:'ar',
    tag:d.tag||undefined, data:{url:d.url||'index.html'}
  }));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const target=new URL(e.notification.data&&e.notification.data.url||'index.html',self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const c of list){ if(c.url.startsWith(self.registration.scope)&&'focus' in c){ c.navigate(target).catch(()=>{}); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});
