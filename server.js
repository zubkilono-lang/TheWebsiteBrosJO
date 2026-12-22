const http=require('http'),fs=require('fs'),crypto=require('crypto');
// Start-screen notice. Edit this text, or change it live in the admin panel (live edits reset on restart)
let notice='Chats may be saved and reviewed to keep people safe.';
// Owner login is stored only as hashes
const OWNER='46eced2486634e586be7e9186fc22de5a65bc5f5c88dffa184be22270b96e4a6';
const SALT='9c863c39f447c06df0abf71f0d6c6b35';
const PASS='422f2fc35d3263f12d85a1458b1a00ce41f07cb7f8cfa910bf5bc962fa16bd60';
const NAMES=['yza','apeh','buddy','bro','mika','kai','sunny','jay','momo','lex'];
const users=new Map(),bans=new Map(),tries=new Map();let reports=[],paused=false,past=[];
const rnd=()=>crypto.randomBytes(16).toString('hex');
const send=(u,type,d={})=>u.res&&u.res.write(`data: ${JSON.stringify({type,...d})}\n\n`);
const banned=ip=>(bans.get(ip)||0)>Date.now();
function unpair(u){const p=u.partner;if(!p)return;u.partner=p.partner=null;u.last=p.id;p.last=u.id;u.at=p.at=Date.now();p.want=true;send(p,'left')}
function match(){if(paused)return;const w=[...users.values()].filter(u=>u.res&&u.want&&!u.partner).sort(()=>Math.random()-.5);
 for(const a of w){if(a.partner)continue;const b=w.find(b=>b!==a&&!b.partner&&!a.blocked.has(b.ip)&&!b.blocked.has(a.ip)&&!(a.last===b.id&&Date.now()-a.at<10000));
  if(!b)continue;const m=rnd();a.partner=b;b.partner=a;a.match=b.match=m;a.want=b.want=false;send(a,'match',{m,name:b.name,init:true});send(b,'match',{m,name:a.name});for(const[x,y]of[[a,b],[b,a]])x.log.push({t:Date.now(),from:'--',text:'matched with '+y.name})}}
function drop(u){unpair(u);users.delete(u.id);if(u.log.length&&!u.owner){past.push({name:u.name,ip:u.ip,log:u.log,t:Date.now()});past=past.filter(x=>Date.now()-x.t<864e5).slice(-50)}if(u.res)u.res.end();match()}
function ban(ip,mins=1440){bans.set(ip,Date.now()+mins*6e4);for(const u of[...users.values()])if(u.ip===ip&&!u.owner){send(u,'banned');drop(u)}}
const state=v=>{const us=[...users.values()],f=typeof v==='string'?us.find(x=>x.id===v):null,o=typeof v==='number'?past[v]:null,w=f||o;
 return{online:us.length,paused,notice,users:us.map(u=>({id:u.id,name:u.name,ip:u.ip,owner:u.owner,with:u.partner&&u.partner.name})),reports:reports.slice(-50).reverse(),
 past:past.map((x,i)=>({i,name:x.name,n:x.log.length})),bans:[...bans].filter(([,t])=>t>Date.now()).map(([ip,t])=>({ip,mins:Math.ceil((t-Date.now())/6e4)})),
 view:w&&{name:w.name,ip:w.ip,id:f&&f.id,with:f&&f.partner&&f.partner.name,old:!!o,log:w.log}}};
function join(b,ip){
  if(!b.adult)return{error:'You must be 18 or older.'};
 const name=String(b.name||'').trim();if(!name)return{error:'Type a display name.'};
 let owner=false;const isO=crypto.createHash('sha256').update(String(b.name||'').trim().toLowerCase()).digest('hex')===OWNER;
 if(!isO&&banned(ip))return{error:'You are banned for now.'};
 if(isO){
  let t=tries.get(ip);if(!t||Date.now()>t.until)t={n:0,until:Date.now()+9e5};
  if(t.n>=5)return{error:'Too many tries. Wait 15 minutes.'};
  if(!b.password)return{needPassword:true};
  const h=crypto.scryptSync(String(b.password),SALT,32);
  if(!crypto.timingSafeEqual(h,Buffer.from(PASS,'hex'))){t.n++;tries.set(ip,t);return{needPassword:true,error:'Wrong password.'}}
  owner=true}
 const u={id:rnd(),ip,owner,name:owner?NAMES[crypto.randomInt(NAMES.length)]:name.slice(0,20),blocked:new Set(),log:[],born:Date.now()};
 users.set(u.id,u);return{id:u.id,name:u.name,owner}}
function act(u,{type,data:d={}}){
 if(type==='start'&&!u.partner){u.want=true;match()}
 if(type==='next'){const left=(u.cool||0)-Date.now();if(left>0)return{wait:left};u.cool=Date.now()+8000;unpair(u);u.want=true;match()}
 const p=u.partner;
 if(type==='signal'&&p&&d.m===u.match)send(p,'signal',d);
 if(type==='chat'&&p){const text=String(d.text).slice(0,500),l={t:Date.now(),from:u.name,text};for(const x of[u,p]){x.log.push(l);x.log=x.log.slice(-100)}send(p,'chat',{text})}
 if(type==='report'&&p){const r={id:p.id,name:p.name,ip:p.ip,by:u.ip,time:new Date().toISOString(),reason:String(d.reason||'').slice(0,40),text:String(d.text||'').slice(0,300),log:u.log.slice(-20)};reports.push(r);reports=reports.slice(-500);for(const x of users.values())if(x.owner)send(x,'report',{name:r.name,reason:r.reason});u.blocked.add(p.ip);unpair(u);u.want=true;
  if(new Set(reports.filter(r=>r.ip===p.ip).map(r=>r.by)).size>=3)ban(p.ip);match()}
 if(type==='admin'&&u.owner){if(d.ban)ban(d.ban);if(d.unban)bans.delete(d.unban);if(typeof d.notice==='string')notice=d.notice.slice(0,300);if(d.kick)ban(d.kick.ip,+d.kick.mins||60);
  if(d.pause!==undefined){paused=!!d.pause;if(paused)for(const x of users.values())unpair(x);else match()}return state(d.view)}
 return{}}
http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x'),ip=req.headers['cf-connecting-ip']||(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0];
 const json=(o,c=200)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
 if(url.pathname==='/events'){const u=users.get(url.searchParams.get('id'));if(!u||u.res)return json({},404);
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.write(':ok\n\n');u.res=res;send(u,'ready');
  req.on('close',()=>users.has(u.id)&&drop(u));return}
 if(url.pathname==='/config'){const ice=[{urls:'stun:stun.l.google.com:19302'}],e=process.env;if(e.TURN_URL)ice.push({urls:e.TURN_URL,username:e.TURN_USER,credential:e.TURN_PASS});return json({iceServers:ice,notice})}
 if(req.method==='POST'){let s='';req.on('data',c=>{s+=c;if(s.length>1e5)req.destroy()});req.on('end',()=>{try{const b=JSON.parse(s);
   if(url.pathname==='/join')return json(join(b,ip));const u=users.get(b.id);u?json(act(u,b)):json({},404)}catch{json({},400)}});return}
 if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(__dirname+'/index.html'))}
 json({},404)}).listen(process.env.PORT||3000);
setInterval(()=>{for(const u of users.values()){if(u.res)u.res.write(':ping\n\n');else if(Date.now()-u.born>12e4)users.delete(u.id)}},20000);
setInterval(match,2000);
