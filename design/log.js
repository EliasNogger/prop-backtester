// Reads the chosen strategy: info.js, trades.js and, if there is one, stops.js. Nothing after this file knows which strategy it is.
// Contract sizes are counted in tenths of a full contract, which is one micro.
var IN=INFO.inst,CODE=IN.code,MICRO=IN.micro||'',PT=IN.point,TICK=IN.tick,UP=PT/10,FEEL=INFO.cost?.fee??4.5,REAL={NQ:[3.78,1.22]}[CODE],FEE=REAL?.[0]??FEEL,FEEM=MICRO?REAL?.[1]??FEE/10:0,MXF=MICRO?(10*FEEM-FEE)/PT:0,TKS=INFO.cost?.ticks??1,SLIP=2*TICK,COST=FEE/PT+SLIP*TKS;
// Commission for buying and selling one contract, everything included: Topstep's price list of September 30, 2026. FEEL is what the log was made with, FEE the real one for a full contract, FEEM for a micro.
// Results in this file are per full contract. MXF: how many points more the same position costs in micros.
var HASM=typeof MARKET!='undefined',BARS=typeof MKT!='undefined'&&MKT.bars?MKT:null,MNAME=typeof MKT!='undefined'?MKT.name:CODE+' futures',PATHS_=typeof STOPS!='undefined'?STOPS:{},STRATEGY=INFO.name;
var dplus=(d,k)=>new Date(Date.parse(d)+k*864e5).toISOString().slice(0,10),wday=d=>new Date(d+'T12:00Z').getUTCDay(),mins=h=>+h.slice(0,2)*60+ +h.slice(3,5);
// A trading day runs from 18:00 the evening before to 17:00, so an evening trade belongs to the next weekday.
var tdate=(d,h)=>{let x=h>='18:00'?dplus(d,1):d;while(wday(x)%6==0)x=dplus(x,1);return x},smin=h=>mins(h)-(h>='18:00'?1440:0);
var BADROWS=[];var LOCKN=0;
var TR=LOG.rows.map((r,i)=>{const t={};LOG.cols.forEach((c,k)=>t[c]=r[k]);const c0=t.d,num=k=>t[k]==null||t[k]===''?null:+t[k];
t.n??=i+1;t.s=typeof t.s=='string'&&isNaN(t.s)?(/^(l|b)/i.test(t.s)?1:-1):+t.s;t.et=t.et.slice(0,5);t.xt=t.xt.slice(0,5);t.ep=+t.ep;t.xp=+t.xp;t.d=tdate(c0,t.et);t.xd=t.xd?tdate(t.xd,t.xt):smin(t.xt)<smin(t.et)?tdate(dplus(t.d,1),'12:00'):t.d;
const net=num('p');t.p=net??(t.xp-t.ep)*t.s;if(net==null||INFO.cost?.included===false)t.p-=COST-(INFO.cost?.limit==t.why&&t.why?TICK*TKS:0);const inc=net!=null&&INFO.cost?.included!==false?(FEEL-FEE)/PT:0;t.p+=inc;t.mae=num('mae');if(t.mae!=null)t.mae+=inc;t.mfe=num('mfe');t.w=num('w')??1;if(t.w!=1)for(const k of['p','mae','mfe'])if(t[k]!=null)t[k]*=t.w;t.al=num('low');if(t.al!=null)t.al+=inc*t.w;t.why=t.why||'';t.tp=num('tp');t.cx=num('cx')||0;t.est=num('est')==1;t.sp=t.w*(t.why&&t.why==INFO.cost?.limit?.5:1);t.lv=(INFO.levels||[]).filter(([k])=>num(k)!=null).map(([k,x])=>[+t[k],x]);t.sl=num('sl');
if(![t.s,t.ep,t.xp,t.p].every(Number.isFinite)||!/^\d{4}-\d\d-\d\d$/.test(c0)){BADROWS.push(t.n);return null}if(INFO.lock&&(t.d>=INFO.lock||t.xd>=INFO.lock)){LOCKN++;return null}return t}).filter(Boolean).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:smin(a.et)-smin(b.et));
// Stop prices every 5 minutes from entry. A single price is a fixed stop. No stop in the log: null, never a guess.
var stopOf=t=>t.st??(PATHS_[t.n]?.length?PATHS_[t.n]:t.sl!=null?[t.sl]:null);
var HASSTOP=TR.every(stopOf),TRAILS=TR.some(t=>stopOf(t)?.some((v,i,a)=>v!=a[0])),HASMAE=TR.every(t=>t.mae!=null),HASMFE=TR.every(t=>t.mfe!=null),WHY=TR.some(t=>t.why),HELD=TR.filter(t=>t.xd>t.d).length;
// Overnight, worked out from the times in the log: HELD counts trades kept past the end of their trading day, NIGHTS the longest of them, ATNIGHT the other trades that are open before 09:30.
var NIGHTS=Math.max(...TR.map(t=>Math.round((Date.parse(t.xd)-Date.parse(t.d))/864e5))),ATNIGHT=TR.filter(t=>t.xd==t.d&&smin(t.et)<570).length,LATER=h=>TR.filter(t=>t.xd==t.d&&smin(t.xt)>mins(h)).length;
// sp: share of the usual slippage. An exit filled by a limit order (cost.limit names that exit reason) has none, only its entry does. tp: price of the target.
var costOf=t=>FEE/PT*t.w+SLIP*TKS*t.sp;
// Without a worst open loss, the closed result is all there is.
TR.forEach(t=>t.low=Math.min(0,t.mae??t.p));
// w: a trade can use only a share of the chosen size, for strategies made of parts; its results are already scaled here.
// al: what the account rules look at. With several trades open at once the log can give the worst total in column low; otherwise it is the trade's own worst open loss.
var JOINT=TR.every(t=>t.al!=null),WAVG=TR.reduce((s,t)=>s+t.w,0)/TR.length,OVER=TR.filter((t,i)=>{const q=TR[i-1];return q&&(q.xd>t.d||q.xd==t.d&&smin(q.xt)>smin(t.et))}).length;TR.forEach(t=>t.al??=t.low);
// Without a closing time (h empty) overnight trades are fine.
// HEDGED: trades opened while an opposite one is still open. PROPS: what stops the log from being used on a prop account that closes at h. Empty: nothing found in the log.
var HEDGED=(()=>{let o=[],k=0;for(const t of TR){o=o.filter(q=>q.xd>t.d||q.xd==t.d&&smin(q.xt)>smin(t.et));if(o.some(q=>q.s!=t.s))k++;o.push(t)}return k})();
var PROPS=h=>{const n=v=>v.toLocaleString('en-US'),l=h?LATER(h):0,s=(k,a,b)=>k==1?'1 trade '+a:n(k)+' trades '+b;return[h&&HELD&&(HELD==TR.length?'every trade is held overnight':s(HELD,'is held overnight','are held overnight')),l&&s(l,'is','are')+' still open at '+h,HEDGED&&s(HEDGED,'opens','open')+' against another open trade'].filter(Boolean)};
var FIRST=TR[0].d,LAST=TR.at(-1).d,END_=INFO.end||LAST,yr_=d=>d.slice(0,4),PERS=INFO.periods||[{id:'all',all:true,name:yr_(FIRST)==yr_(LAST)?yr_(FIRST):yr_(FIRST)+'–'+yr_(LAST)}],PER=id=>PERS.find(p=>p.id==id)||PERS[0],PER0=PER(INFO.start).id,BASE=PERS.filter(p=>!p.all&&!p.combo).sort((a,b)=>a.from<b.from?-1:1),inPer=(d,id)=>{const p=PER(id);return p.all||d>=p.from&&d<=p.to},perOf=d=>BASE.find(p=>d>=p.from&&d<=p.to)?.id??PERS.find(p=>p.all)?.id??PER0;
// Quick-pick sizes when the info file has none: the smallest moves the account by about $180 on a usual day.
// Two stretches every strategy has, next to its own periods: 2020 to 2023 to pick on, 2024 to its last day to judge on. Only where the log has a year of it, and not twice.
for(const[id,a,b]of[['Q','2020-01-01','2023-12-31'],['J','2024-01-01',END_]]){const X=TR.filter(t=>t.d>=a&&t.d<=b),z=b<END_?b:END_,k=X.length?X[0].d.slice(0,7)<=a.slice(0,4)+'-04'?a:X[0].d:'';if(X.length<5||(Date.parse(z)-Date.parse(k))/864e5<364||PERS.some(p=>p.id==id||!p.all&&p.from==a&&p.to==z))continue;
const m=+z.slice(5,7),y=yr_(z),part=z.slice(5)<'12-31'&&!(m==12&&!X.some(t=>t.est)),name=(yr_(k)==y?'':yr_(k)+'–')+(part?['Jan','Feb','March','April','May','June','July','Aug','Sept','Oct','Nov','Dec'][m-1]+' ':'')+y+(X.some(t=>t.est)?', partly estimated':'');PERS=[...PERS,{id,from:a,to:z,begin:X[0].d,combo:true,name}]}
var autoSizes=id=>{const m={};TR.forEach(t=>{if(inPer(t.d,id))m[t.d]=(m[t.d]||0)+t.p*UP});const v=Object.values(m),a=v.reduce((x,y)=>x+y,0)/v.length,s=Math.sqrt(v.reduce((x,y)=>x+(y-a)**2,0)/v.length),u=Math.max(1,Math.min(6,Math.round(180/s)||1));return[1,2,3,4,6,8].map(k=>k*u)},SZ=Object.fromEntries(PERS.map(p=>[p.id,p.sizes||autoSizes(p.id)]));
// Saved runs and searches belong to one strategy.
var store=k=>INFO.oldStore?k:k+'|'+INFO.id;
