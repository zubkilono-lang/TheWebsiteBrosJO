const http=require('http'),fs=require('fs'),crypto=require('crypto');
// Owner login is stored only as hashes
const OWNER='46eced2486634e586be7e9186fc22de5a65bc5f5c88dffa184be22270b96e4a6';
const SALT='9c863c39f447c06df0abf71f0d6c6b35';
const PASS='422f2fc35d3263f12d85a1458b1a00ce41f07cb7f8cfa910bf5bc962fa16bd60';
const NAMES=['yza','apeh','buddy','bro','mika','kai','sunny','jay','momo','lex'];
const users=new Map(),bans=new Map(),tries=new Map();let reports=[],paused=false;
const rnd=()=>crypto.randomBytes(16).toString('hex');
const send=(u,type,d={})=>u.res&&u.res.write(`data: ${JSON.stringify({type,...d})}\n\n`);
const banned=ip=>(bans.get(ip)||0)>Date.now();
function unpair(u){const p=u.partner;if(!p)return;u.partner=p.partner=null;u.last=p.id;p.last=u.id;u.at=p.at=Date.now();p.want=true;send(p,'left')}
function match(){if(paused)return;const w=[...users.values()].filter(u=>u.res&&u.want&&!u.partner).sort(()=>Math.random()-.5);
 for(const a of w){if(a.partner)continue;const b=w.find(b=>b!==a&&!b.partner&&!a.blocked.has(b.ip)&&!b.blocked.has(a.ip)&&!(a.last===b.id&&Date.now()-a.at<10000));
  if(!b)continue;const m=rnd();a.partner=b;b.partner=a;a.match=b.match=m;a.want=b.want=false;send(a,'match',{m,name:b.name,init:true});send(b,'match',{m,name:a.name})}}
function drop(u){unpair(u);users.delete(u.id);if(u.res)u.res.end();match()}
function ban(ip){bans.set(ip,Date.now()+864e5);for(const u of[...users.values()])if(u.ip===ip&&!u.owner){send(u,'banned');drop(u)}}
const state=()=>({online:users.size,paused,reports:reports.slice(-50).reverse(),bans:[...bans.keys()].filter(banned)});
function join(b,ip){
 if(banned(ip))return{error:'You are banned for now.'};
 if(!b.adult)return{error:'You must be 18 or older.'};
 const name=String(b.name||'').trim();if(!name)return{error:'Type a display name.'};
 let owner=false;
 if(crypto.createHash('sha256').update(name.toLowerCase()).digest('hex')===OWNER){
  let t=tries.get(ip);if(!t||Date.now()>t.until)t={n:0,until:Date.now()+9e5};
  if(t.n>=5)return{error:'Too many tries. Wait 15 minutes.'};
  if(!b.password)return{needPassword:true};
  const h=crypto.scryptSync(String(b.password),SALT,32);
  if(!crypto.timingSafeEqual(h,Buffer.from(PASS,'hex'))){t.n++;tries.set(ip,t);return{needPassword:true,error:'Wrong password.'}}
  owner=true}
 const u={id:rnd(),ip,owner,name:owner?NAMES[crypto.randomInt(NAMES.length)]:name.slice(0,20),blocked:new Set(),born:Date.now()};
 users.set(u.id,u);return{id:u.id,name:u.name,owner}}
function act(u,{type,data:d={}}){
 if(type==='start'&&!u.partner){u.want=true;match()}
 if(type==='next'){const left=(u.cool||0)-Date.now();if(left>0)return{wait:left};u.cool=Date.now()+8000;unpair(u);u.want=true;match()}
 const p=u.partner;
 if(type==='signal'&&p&&d.m===u.match)send(p,'signal',d);
 if(type==='chat'&&p)send(p,'chat',{text:String(d.text).slice(0,500)});
 if(type==='report'&&p){reports.push({name:p.name,ip:p.ip,by:u.ip,time:new Date().toISOString()});reports=reports.slice(-500);u.blocked.add(p.ip);unpair(u);u.want=true;
  if(new Set(reports.filter(r=>r.ip===p.ip).map(r=>r.by)).size>=3)ban(p.ip);match()}
 if(type==='admin'&&u.owner){if(d.ban)ban(d.ban);if(d.unban)bans.delete(d.unban);
  if(d.pause!==undefined){paused=!!d.pause;if(paused)for(const x of users.values())unpair(x);else match()}return state()}
 return{}}
http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x'),ip=req.headers['cf-connecting-ip']||(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0];
 const json=(o,c=200)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
 if(url.pathname==='/events'){const u=users.get(url.searchParams.get('id'));if(!u||u.res)return json({},404);
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.write(':ok\n\n');u.res=res;send(u,'ready');
  req.on('close',()=>users.has(u.id)&&drop(u));return}
 if(url.pathname==='/config'){const ice=[{urls:'stun:stun.l.google.com:19302'}],e=process.env;if(e.TURN_URL)ice.push({urls:e.TURN_URL,username:e.TURN_USER,credential:e.TURN_PASS});return json({iceServers:ice})}
 if(req.method==='POST'){let s='';req.on('data',c=>{s+=c;if(s.length>1e5)req.destroy()});req.on('end',()=>{try{const b=JSON.parse(s);
   if(url.pathname==='/join')return json(join(b,ip));const u=users.get(b.id);u?json(act(u,b)):json({},404)}catch{json({},400)}});return}
 if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(__dirname+'/index.html'))}
 json({},404)}).listen(process.env.PORT||3000);
setInterval(()=>{for(const u of users.values()){if(u.res)u.res.write(':ping\n\n');else if(Date.now()-u.born>12e4)users.delete(u.id)}},20000);
setInterval(match,2000);
