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
 for(const size of [8,12,16,24]){
 const master=user(),players=Array.from({length:size},(_,i)=>({name:'Anna '+i,role:i===0?'seer':i<3?'werewolf':'villager'}))
 invite=(await master('create',{players})).invite
 const clients=players.map(()=>user())
 await Promise.all(clients.map(async u=>assert(!JSON.stringify(await u('poll')).includes('seer'))))
 const all=await Promise.all(clients.map(u=>u('join',{seat:1},0)))
 assert.equal(all.filter(v=>v.role==='seer').length,1)
 const winner=all.findIndex(v=>v.role)
 const [one]=clients.splice(winner,1)
 await Promise.all(clients.map(async(u,i)=>assert.equal((await u('join',{seat:i+2})).role,players[i+1].role)))
 assert.equal((await one('join',{seat:2})).role,'seer')
 await one('manage',{},403)
 await one('seen')
 assert((await master('manage')).roster[0].revealed)
 const snapshot={phase:'Night',history:[],players:players.map(p=>({...p,alive:true}))}
 await master('sync',{rev:0,snapshot,opId:'test-1234'})
 await master('sync',{rev:0,snapshot,opId:'test-1235'},409)
 assert(!JSON.stringify(await one('poll')).includes('werewolf'))
 await master('release',{seat:1})
 assert(!(await one('poll')).role)
 const replacement=user()
 await replacement("poll")
 await replacement("join",{seat:1})
 snapshot.phase="Discussion";snapshot.players[2].alive=false; snapshot.players[3].role="seer"
 await master("sync",{rev:1,snapshot,opId:"test-1236"})
 await master("sync",{rev:1,snapshot,opId:"test-1236"})
 assert.equal((await clients[2]("poll")).role,"seer")
 assert.equal((await clients[1]("poll")).roster[2].alive,false)
 snapshot.phase="Ended";snapshot.winner="wolves"
 await master("sync",{rev:2,snapshot,opId:"test-1237"})
 assert.equal((await replacement("poll")).roster[1].role,"werewolf")
 await master('close')
 await one('poll',{},410)
 console.log('PASS',size)
 }
})().catch(e=>{console.error(e);process.exit(1)})
