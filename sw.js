/* Andalus Academy Service Worker — unified portal cache v67 */
const CACHE='andalus-v68-photo-cache';
const ASSETS=['./student-ai-assistant.js?v=20261103-4','./assets/andalus-owner-avatar.svg?v=1','./manifest.json','./student-portal-bootstrap.js?v=4','./student-passkey.js?v=2','./study-summary-receipt-admin.js?v=2','./student-ai-subscriptions-admin-v1.js?v=3','./staff-attendance-entry.js?v=2','./student-portal-services.js?v=3','./academy-video-library.js?v=2'];
self.addEventListener('install',e=>{e.waitUntil((async()=>{const c=await caches.open(CACHE);await Promise.allSettled(ASSETS.map(async u=>{try{const r=await fetch(u,{cache:'no-store'});if(r.ok)await c.put(u,r)}catch(_){}}));})());self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim()})())});
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 // Let the browser HTTP cache handle public storage files (saves Supabase egress)
 if(e.request.url.includes('/storage/v1/object/public/'))return;
 e.respondWith((async()=>{
  try{
   const r=await fetch(e.request,{cache:'no-store'});
   if(r?.ok&&e.request.url.startsWith(self.location.origin)&&e.request.destination==='document'){
    const path=new URL(e.request.url).pathname;
    if(path==='/staff-attendance.html')return r;
    if(path==='/'||path==='/index.html'){
     const type=r.headers.get('content-type')||'';
     if(type.includes('text/html')){
      const text=await r.clone().text();let injected=text;
      const scripts=[
       ['student-portal-bootstrap.js','<script src="./student-portal-bootstrap.js?v=4"></script>'],
       ['study-summary-receipt-admin.js','<script src="./study-summary-receipt-admin.js?v=2"></script>'],
       // The main document already loads gateway v6; never inject the old v5 beside it.
       ['student-ai-subscriptions-admin-v1.js','<script src="./student-ai-subscriptions-admin-v1.js?v=3"></script>'],
       ['staff-attendance-entry.js','<script src="./staff-attendance-entry.js?v=2"></script>'],
       ['student-portal-services.js','<script src="./student-portal-services.js?v=3"></script>']
      ];
      for(const [name,tag] of scripts)if(!injected.includes(name))injected=injected.replace('</head>',tag+'\n</head>');
      if(injected!==text){const headers=new Headers(r.headers);headers.delete('content-length');headers.delete('content-encoding');headers.set('cache-control','no-store');return new Response(injected,{status:r.status,statusText:r.statusText,headers})}
     }
    }
   }
   if(r?.ok&&e.request.url.startsWith(self.location.origin)&&e.request.destination!=='document'){const c=await caches.open(CACHE);c.put(e.request,r.clone()).catch(()=>{})}
   return r;
  }catch(_){return await caches.match(e.request)||Response.error()}
 })())
});
