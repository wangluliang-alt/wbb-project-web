const CACHE='wbb-project-1.2.1+dbbd22c7af68', ENTRY='./app.dbbd22c7af68.js';
const SHELL=['./','./index.html',ENTRY,'./icon.svg','./icon-192.png','./icon-512.png','./manifest.webmanifest','https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js'];
const scope=new URL(self.registration.scope);
const shellURLs=new Set(SHELL.map(path=>new URL(path,scope).href));
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(SHELL.map(path=>new Request(new URL(path,scope),{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('wbb-project-')&&key!==CACHE)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET')return;
 const local=url.origin===scope.origin&&url.pathname.startsWith(scope.pathname);
 if(local&&(url.pathname.endsWith('/release.json')||url.pathname.endsWith('/sw.js')))return;
 const navigation=local&&request.mode==='navigate';
 if(!navigation&&!shellURLs.has(url.href))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{
   const response=await fetch(request,{cache:'no-store'});
   if(response.ok||response.type==='opaque')return response;
   throw Error('Network response unavailable');
  }catch{
   return (await cache.match(request))||(navigation?await cache.match(new URL('./index.html',scope).href):null)||Response.error();
  }
 })());
});
