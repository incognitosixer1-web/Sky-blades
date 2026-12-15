// Sky Blades — authoritative game server. Run: npm install && npm start
const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const PORT=process.env.PORT||3000,MAXP=8,PUB=path.join(__dirname,'public');
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const srv=http.createServer((q,s)=>{
  let u=q.url.split('?')[0];if(u==='/')u='/index.html';
  const f=path.join(PUB,u);
  if(!f.startsWith(PUB)||!fs.existsSync(f)||!fs.statSync(f).isFile()){s.writeHead(404);return s.end('Not found')}
  s.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s);
});
// Map: [type,x,topY,z,a,b,color]  c=cylinder(a=radius)  b=box(a=halfW,b=halfD)
const MAP={
  plats:[
    ['c',0,0,0,14,0,'#6ee7b7'],['c',34,0,0,8,0,'#fcd34d'],['c',-34,0,0,8,0,'#f9a8d4'],
    ['c',0,0,34,8,0,'#93c5fd'],['c',0,0,-34,8,0,'#c4b5fd'],
    ['c',17,2,17,5,0,'#fdba74'],['c',-17,2,17,5,0,'#fda4af'],['c',17,2,-17,5,0,'#86efac'],['c',-17,2,-17,5,0,'#a5b4fc'],
    ['b',20,-.15,0,6,1.5,'#a16207'],['b',-20,-.15,0,6,1.5,'#a16207'],['b',0,-.15,20,1.5,6,'#a16207'],['b',0,-.15,-20,1.5,6,'#a16207']],
  spawns:[[34,1,0],[-34,1,0],[0,1,34],[0,1,-34],[17,3,17],[-17,3,17],[17,3,-17],[-17,3,-17]],
  killY:-25};
const SW={ // unique abilities: classic=lunge dash, heavy=quake shockwave, dagger=haste
  classic:{dmg:20,range:4,cd:550,kb:14,acd:5000},
  heavy:{dmg:34,range:4.6,cd:1100,kb:24,acd:9000},
  dagger:{dmg:11,range:3.2,cd:280,kb:7,acd:7000}};
const rooms=new Map(),byTok=new Map();let nid=1;
const send=(p,m)=>{if(p.ws&&p.ws.readyState===1)p.ws.send(JSON.stringify(m))};
const bc=(r,m)=>{for(const p of r.players.values())send(p,m)};
const mkCode=()=>{let c;do{c=Array.from({length:5},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random()*32|0]).join('')}while(rooms.has(c));return c};
const BAD=/(fuck\w*|shit\w*|bitch\w*|asshole|cunt|nigg\w*|fag\w*|dick\w*|bastard)/gi;
const clean=s=>String(s).replace(/[<>&]/g,'').trim().slice(0,120).replace(BAD,m=>'*'.repeat(m.length));
const roster=r=>bc(r,{t:'roster',l:[...r.players.values()].map(p=>[p.id,p.name])});
function spawn(p){
  const s=MAP.spawns[Math.random()*MAP.spawns.length|0];
  Object.assign(p,{x:s[0],y:s[1],z:s[2],hp:100,alive:true,inv:Date.now()+2000,lt:Date.now(),kb:0});
  send(p,{t:'spawn',x:p.x,y:p.y,z:p.z});
}
function die(p,r,killer){
  if(!p.alive)return;p.alive=false;p.d++;if(killer&&killer!==p)killer.k++;
  bc(r,{t:'kill',v:p.id,a:killer&&killer!==p?killer.id:0,vn:p.name,an:killer&&killer!==p?killer.name:''});
  setTimeout(()=>{if(p.room===r&&r.players.has(p.id))spawn(p)},3000);
}
function dmg(v,a,amt,kb,dx,dz,r){
  const d=Math.hypot(dx,dz)||1,now=Date.now();
  v.hp=Math.max(0,v.hp-amt);v.last={by:a,t:now};v.kb=now+900;
  const kx=dx/d*kb,kz=dz/d*kb;
  send(v,{t:'impulse',x:kx,y:7,z:kz});
  bc(r,{t:'hit',v:v.id,a:a.id,hp:v.hp,x:v.x,y:v.y+1.5,z:v.z});
  if(v.hp<=0)die(v,r,a);
}
function leave(p){
  const r=p.room;if(!r)return;r.players.delete(p.id);p.room=null;
  if(!r.players.size)rooms.delete(r.code);else{bc(r,{t:'sys',m:p.name+' left'});roster(r)}
}
function join(p,r){
  if(r.players.size>=MAXP)return send(p,{t:'err',m:'Room is full (max '+MAXP+')'});
  if(p.room===r)return;leave(p);p.room=r;r.players.set(p.id,p);p.k=p.d=0;spawn(p);
  send(p,{t:'joined',code:r.code,priv:r.priv,map:MAP,id:p.id,max:MAXP});
  roster(r);bc(r,{t:'sys',m:p.name+' joined'});
}
const newRoom=priv=>{const r={code:mkCode(),priv,players:new Map()};rooms.set(r.code,r);return r};
const wss=new WebSocketServer({server:srv});
wss.on('connection',ws=>{
  let p=null;
  ws.on('message',raw=>{
    let m;try{m=JSON.parse(raw)}catch{return}
    const now=Date.now();
    if(m.t==='hello'){
      const ex=m.token&&byTok.get(m.token);
      if(ex){p=ex;clearTimeout(p.dcT);p.ws=ws;send(p,{t:'welcome',id:p.id,token:p.token,resumed:true});
        if(p.room){send(p,{t:'joined',code:p.room.code,priv:p.room.priv,map:MAP,id:p.id,max:MAXP});roster(p.room)}return}
      const id=nid++;
      p={id,ws,token:Math.random().toString(36).slice(2)+Date.now().toString(36),name:String(m.name||'').replace(/[^\w \-]/g,'').trim().slice(0,14)||'Player'+id,
        room:null,x:0,y:0,z:0,r:0,hp:100,alive:false,k:0,d:0,sw:'classic',ls:0,la:0,inv:0,kb:0,lt:now,last:null};
      byTok.set(p.token,p);return send(p,{t:'welcome',id,token:p.token});
    }
    if(!p)return;const r=p.room;
    switch(m.t){
      case 'list':send(p,{t:'rooms',l:[...rooms.values()].filter(x=>!x.priv).map(x=>({code:x.code,n:x.players.size,max:MAXP}))});break;
      case 'quick':{const r2=[...rooms.values()].find(x=>!x.priv&&x.players.size<MAXP)||newRoom(false);join(p,r2);break}
      case 'create':join(p,newRoom(!!m.priv));break;
      case 'join':{const r2=rooms.get(String(m.code||'').toUpperCase().trim());r2?join(p,r2):send(p,{t:'err',m:'No room with that code'});break}
      case 'leave':leave(p);break;
      case 'rename':p.name=String(m.name||'').replace(/[^\w \-]/g,'').trim().slice(0,14)||p.name;if(r)roster(r);break;
      case 'sword':if(SW[m.id]&&r)p.sw=m.id;break;
      case 'p':{ // movement is client-driven but speed-validated by the server
        if(!r||!p.alive||![m.x,m.y,m.z,m.r].every(Number.isFinite))break;
        const dt=Math.min((now-p.lt)/1000,.5);p.lt=now;
        const lim=(now<p.kb?90:32)*dt+3;
        if(Math.hypot(m.x-p.x,m.z-p.z)>lim||m.y>p.y+(now<p.kb?60:25)*dt+3){send(p,{t:'snap',x:p.x,y:p.y,z:p.z});break}
        p.x=m.x;p.y=Math.max(-60,m.y);p.z=m.z;p.r=m.r;break}
      case 'swing':{
        if(!r||!p.alive||now<p.ls)break;const s=SW[p.sw];p.ls=now+s.cd*.9;bc(r,{t:'swing',id:p.id});
        for(const v of r.players.values()){
          if(v===p||!v.alive||now<v.inv)continue;
          const dx=v.x-p.x,dz=v.z-p.z,d=Math.hypot(dx,dz);
          if(d>s.range+1||Math.abs(v.y-p.y)>3)continue;
          if(d>.8&&(dx*Math.sin(p.r)+dz*Math.cos(p.r))/d<.45)continue;
          dmg(v,p,s.dmg,s.kb,dx,dz,r);
        }break}
      case 'ability':{
        if(!r||!p.alive||now<p.la)break;const s=SW[p.sw];p.la=now+s.acd;
        if(p.sw==='classic'){p.kb=now+700;send(p,{t:'impulse',x:Math.sin(p.r)*26,y:3,z:Math.cos(p.r)*26})}
        else if(p.sw==='dagger')send(p,{t:'haste',ms:3000});
        else{bc(r,{t:'fx',x:p.x,y:p.y,z:p.z});
          for(const v of r.players.values()){if(v===p||!v.alive||now<v.inv)continue;
            const dx=v.x-p.x,dz=v.z-p.z;if(Math.hypot(dx,dz)<7&&Math.abs(v.y-p.y)<3)dmg(v,p,12,22,dx,dz,r)}}
        send(p,{t:'abil',cd:s.acd});break}
      case 'chat':{
        if(!r||now<(p.lc||0))break;p.lc=now+800;const msg=clean(m.m||'');
        if(msg)bc(r,{t:'chat',id:p.id,n:p.name,m:msg});break}
    }
  });
  ws.on('close',()=>{if(!p||p.ws!==ws)return;p.ws=null;
    p.dcT=setTimeout(()=>{leave(p);byTok.delete(p.token)},20000)}); // 20s reconnect grace
});
setInterval(()=>{
  const now=Date.now();
  for(const r of rooms.values()){
    const st={};
    for(const p of r.players.values()){
      if(p.alive&&p.y<MAP.killY)die(p,r,p.last&&now-p.last.t<5000?p.last.by:null);
      st[p.id]=[+p.x.toFixed(2),+p.y.toFixed(2),+p.z.toFixed(2),+p.r.toFixed(2),p.hp,p.k,p.d,p.sw,p.alive?1:0];
    }
    bc(r,{t:'s',p:st});
  }
},50);
srv.listen(PORT,()=>console.log('Sky Blades server on http://localhost:'+PORT));
