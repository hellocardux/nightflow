const prefix="nightflow:"+self.registration.scope+":";
const version=prefix+"0.5.0";
const assets=[
  "./","./index.html","./styles.css","./app.js","./qr.js","./live.js","./play.html","./play.js","./engine.js","./storage.js","./i18n.js","./manifest.webmanifest",
  "./icons/icon.svg","./icons/nightflow-192.png","./icons/nightflow-512.png","./assets/cover/village.webp",
  ...["Inter_400Regular","Inter_700Bold","Lora_700Bold"].map(k=>"./assets/fonts/"+k+".ttf"),
  ...["villager","werewolf","bodyguard","seer","medium","possessed","mason","werehamster","mythomaniac","ghost","hidden"].map(k=>"./assets/roles/"+k+".svg")
];
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(version).then(cache=>cache.addAll(assets.map(path=>new Request(path,{cache:"reload"})))));
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) if(key.startsWith(prefix) && key!==version) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET" || !request.url.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    const cached=await cache.match(request);
    if(cached)return cached;
    try{return await fetch(request)}
    catch(err){
      if(request.mode==="navigate")return await cache.match(request.url.split("?")[0].endsWith("/play.html")?"./play.html":"./index.html");
      throw err;
    }
  })());
});
