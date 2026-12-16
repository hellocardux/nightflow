const assert=require("node:assert/strict")
function user(){
 const jar={}
 return async(op,args={},status=200)=>{
 const res=await fetch('http://127.0.0.1:8082/live.php',{method:'POST',headers:{'X-Nightflow':'1',cookie:Object.values(jar).join('; ')},body:JSON.stringify({op,invite,...args})})
 for(const c of res.headers.getSetCookie()) jar[c.split('=')[0]]=c.split(';')[0]
 const data=await res.json()
 if(status)assert.equal(res.status,status,op+JSON.stringify(data))
 return data
 }
}
let invite
;(async()=>{
 const host=user(), outsider=user(), clients=Array.from({length:24},user)
 invite=(await host('open')).invite
 const first=await host('manage')
 assert.equal(first.phase,'Registration')
 await outsider('poll')
 await outsider('freeze',{rev:first.rev},403)
 await outsider('register',{name:'\n'},422)
 await Promise.all(clients.map(async u=>assert.equal((await u('poll')).registered,null)))
 await Promise.all(clients.map(async(u,i)=>{
   const name='Giocatore '+i
   const response=await u('register',{name})
   assert.equal(response.registered,name)
   assert(!response.roster && !response.role)
 }))
 await outsider('register',{name:'extra'},409)
 await host('freeze',{rev:first.rev},409)
 const full=await host('manage')
 assert.equal(full.roster.length,24)
 assert.equal((await clients[0]('register',{name:'bis'})).registered,'Giocatore 0')
 let {rev,roster}=await host('freeze',{rev:full.rev})
 await outsider('register',{name:'late'},409)
 await host('arrange',{rev,order:[roster[0],roster[0]]},400)
 assert.deepEqual((await host('manage')).roster,roster)
 const sorted=clients.map((u,i)=>roster.find(p=>p.name==='Giocatore '+i)).reverse()
 sorted[0].name='Nuovo nome'
 sorted[23]={seat:0,name:'Manuale'}
 rev=(await host('arrange',{rev,order:sorted})).rev
 assert.equal((await clients[23]('poll')).registered,'Nuovo nome')
 assert.equal((await clients[0]('poll')).registered,null)
 await host('reopen',{rev:rev-1},409)
 const roles=sorted.map((_,i)=>i===0?'seer':i===1?'werewolf':'villager')
 const deal='test-round-1'
 rev=(await host('deal',{roles,rev,deal})).rev
 assert.equal((await host('manage')).round,deal)
 await outsider('join',{seat:24},409)
 await outsider('register',{name:'late'},409)
 await Promise.all(clients.slice(1).map(async(u,i)=>{
   const data=await u('poll')
   assert.equal(data.seat,23-i)
   assert.equal(data.role,roles[22-i])
   assert(data.roster.every(p=>!p.role))
 }))
 await clients[23]('seen',{rev})
 assert((await host('manage')).roster[0].revealed)
 const snapshot={phase:'Night',players:roles.map(role=>({role,alive:true})),history:[]}
 rev=(await host('sync',{rev,snapshot,opId:'night-0001'})).rev
 await host('rematch',{rev},409)
 snapshot.phase='Ended';snapshot.winner='wolves'
 rev=(await host('sync',{rev,snapshot,opId:'ended-0001'})).rev
 rev=(await host('rematch',{rev})).rev
 const wait=await clients[23]('poll')
 assert.equal(wait.registered,'Nuovo nome')
 assert(!wait.role && !wait.roster)
 rev=(await host('deal',{rev,roles:roles.reverse(),deal:'test-round-2'})).rev
 assert.equal((await clients[23]('poll')).role,'villager')
 assert(!(await host('manage')).roster[0].revealed)
 rev=(await host('regroup',{rev})).rev
 rev=(await host('freeze',{rev})).rev
 rev=(await host('arrange',{rev,order:[{seat:1,name:'Solo'}]})).rev
 await host('deal',{rev,roles:['seer'],deal},400)
 await host('reopen',{rev})
 await outsider('register',{name:'Altro'})
 await host('close')
 await clients[0]('poll',{},410)
 console.log('PASS lobby, 24 concurrent players, permissions, order, rematch and regroup')
})().catch(e=>{console.error(e);process.exit(1)})
