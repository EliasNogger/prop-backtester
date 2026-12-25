// Funded stage, payouts and fees. Topstep 50K Standard, rules read from help.topstep.com on December 23, 2026.
// scale: most NQ contracts by balance, taking effect the next session. caps: highest payout per request on each path.
// The plans in the menu. goal: profit to reach; loss: how far the balance may fall; trail: the floor follows the best end-of-day balance up to the start;
// cons: best day at most this share of the target; k: everything measured against Topstep's $2,000 loss, for sizes and risk amounts. lev, wlev: most leverage, and over a weekend. taker: fee per side as a share of the position.
// Vest: rules read from docs.vestmarkets.com on December 23, 2026. An Instant account costs exactly its drawdown, so its goal here is to earn that price back after the 95% split.
var FIRMS=[{id:'ts50',firm:'Topstep',name:'Topstep 50K',on:'a',cap:50000,nq:5,mnq:50,flat:'16:10',goal:3000,loss:2000,trail:1,cons:.55,k:1},
...[[500,10],[5000,200],[10000,400],[25000,1000],[50000,2000]].map(([c,d])=>({id:'vest'+c,firm:'Vest Instant',name:`Vest Instant $${c.toLocaleString('en-US')}`,on:'a',inst:1,cap:c,nq:0,mnq:50*d/2000,flat:null,goal:d/.95,loss:d,fee:d,split:.95,lev:50,wlev:5,taker:.000025,k:d/2000}))];
var r6=v=>+(+v).toPrecision(6);
// Vest lists the Nasdaq 100, so its plans are only offered for a Nasdaq log.
var FIRMS_=typeof CODE!='undefined'&&CODE!='NQ'?FIRMS.slice(0,1):FIRMS,PLAN=(()=>{let k;try{k=typeof location!='undefined'&&new URLSearchParams(location.search).get('plan')||localStorage.getItem('design-plan')}catch{}return FIRMS_.find(f=>f.id==k)||FIRMS_[0]})();
var VEST=!!PLAN.inst;
// Does this loss end the account? Topstep counts reaching the floor, Vest only going below it.
var dead=(v,fl)=>VEST?v<fl-TIE:v<=fl+TIE;
// Vest replaces the futures commission with a fee on the position's value, on both sides. In points for one full trade.
var feeX=t=>VEST?(PLAN.taker*(t.ep+t.xp)-FEE/PT)*t.w:0;
// Most micros the leverage allows for this trade. A strategy that keeps trades over a weekend always trades within the lower weekend leverage, so nothing has to be cut on a Friday.
var overWeekend=t=>{for(let d=t.d;d<t.xd;d=dplus(d,1))if(wday(d)==5)return true;return false},WKND=VEST&&TR.filter(overWeekend).length;
var levCap=t=>PLAN.cap*(WKND?PLAN.wlev:PLAN.lev)/(t.ep*UP);
var FUND={loss:2000,scale:[[1500,2],[2000,3],[Infinity,5]],caps:{c:3000,s:2000},share:.5,min:125,split:.9,fee:30,idle:30,best:.4,cdays:3,sdays:5,sday:150};
var FEES={s:{month:49,act:149},n:{month:95,act:0}};
// Reaching a limit exactly counts as hitting it; TIE keeps decimal noise from deciding that.
var TIE=1e-6;var tier=b=>FUND.scale.findIndex(([v])=>b<v),fsz=s=>s.fz=='same'?s.sz:s.fz;
var addMonths=(d,k)=>{const[y,m,q]=d.split('-').map(Number),e=new Date(Date.UTC(y,m-1+k+1,0)).getUTCDate();return new Date(Date.UTC(y,m-1+k,Math.min(q,e))).toISOString().slice(0,10)};
var addDays=(d,k)=>new Date(Date.parse(d)+k*864e5).toISOString().slice(0,10),between=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
// Your trading days in points after slippage.
function points(s){const cut=s.slip*SLIP,m=new Map,live=s.cap===Infinity;for(const t of TR)if(inPer(t.d,s.per)){if(!m.has(t.d))m.set(t.d,[]);const x=live?0:feeX(t);m.get(t.d).push({t,p:t.p-cut*t.sp-x,m:t.al-x})}return[...m]}
// Size of one trade in micros. A size is a number of contracts, or 'R500': as many as fit $500 of planned loss, rounded down.
// The planned loss counts the distance from entry to the starting stop plus costs. cap: the most micros the account allows. 0: the stop is too wide, no trade.
var isR=v=>String(v)[0]=='R',lossOf=(t,slip,live)=>UP*(Math.max(0,(t.ep-stopOf(t)[0])*t.s)+COST+(VEST&&!live?feeX(t)/t.w:MXF)+SLIP*slip);
// A perpetual has no whole contracts, so on Vest a risk size is rounded down to a tenth of the smallest size in the menu.
var qty=(t,sz,slip,cap)=>{const live=cap===Infinity;if(VEST&&!live)cap=Math.min(cap,levCap(t));if(!isR(sz))return Math.min(mq(sz),cap);if(VEST&&!live){const u=PLAN.k/10;return r6(Math.floor(Math.min(sz.slice(1)/lossOf(t,slip),cap)/u+1e-9)*u)}const n=Math.min(Math.floor(sz.slice(1)/lossOf(t,slip,live)+1e-9),cap);return MICRO?n:n-n%10};
// The days in dollars. q: micros, n: the size really traded, for labels. A day without a trade stays in as an empty day, so all lists line up.
// Coin flip: the same trades with their average profit taken off in dollars.
// Results in points hold the commission of a full contract; every size not chosen as full contracts pays that of micros.
var microX=(sz,cap)=>VEST&&cap!==Infinity||String(sz)[0]=='N'?0:MXF;
function sized(D,sz,cap,s,ne){const mx=microX(sz,cap),V=D.map(([d,xs])=>[d,xs.map(x=>{const q=qty(x.t,sz,s.slip,cap),k=q*UP;return{t:x.t,p:(x.p-mx*x.t.w)*k,m:(x.m-mx*x.t.w)*k,q,...(isR(sz)?{n:q*x.t.w}:{})}}).filter(x=>x.q)]);let mean=0;if(ne){let a=0,n=0;for(const[,xs]of V)for(const x of xs){a+=x.p;n++}mean=a/n}
// Third part of a day: the day with a trade before it and the day itself, to see how long the account stood still.
let last=null;return V.map(([d,xs])=>{const gap=last&&xs.length?[last,d]:null;if(xs.length)last=d;return[d,capped(ne?xs.map(x=>({...x,p:x.p-mean})):xs,+s.stop||0),gap]})}
// Coin flip days are drawn at random into one long line of days.
function drawDays(D){const gap=(between(D[0][0],D.at(-1)[0])+1)/D.length;let z=7;return Array.from({length:4000},(_,i)=>{z=(z*48271)%2147483647;return[addDays('2001-01-01',Math.floor(i*gap)),Math.floor(z/2147483647*D.length)]})}
// One funded account from day i: starts at $0 with a $2,000 floor, open losses count, contracts follow the balance.
function funded(L,i,s){let b=0,fl=-FUND.loss,n=0,w=0,best=0,net=0,days=0;const pays=[],cap=FUND.caps[s.path],path=[0],floor=[fl],N=L[0].length;for(let j=i;j<N;j++){const[d,xs,gap]=L[tier(b)][j];if(!xs.length){path.push(b);floor.push(fl);continue}if(days&&gap&&between(...gap)>FUND.idle)return{i,e:j-1,end:'fail',pays,path,floor};days++;let day=0;for(const x of xs){if(b+x.m<=fl+TIE||b+x.p<=fl+TIE)return{i,e:j,end:'fail',pays,path,floor};b+=x.p;day+=x.p}
n++;net+=day;best=Math.max(best,day);w+=day>=FUND.sday;fl=Math.min(0,Math.max(fl,b-FUND.loss));
const ok=s.path=='s'?w>=FUND.sdays&&net>=.01:n>=FUND.cdays&&net>0&&best<=FUND.best*net,amt=Math.min(b*FUND.share,cap);
if(ok&&amt>=FUND.min&&(s.when=='a'||amt>=cap)){b-=amt;fl=0;pays.push({j,d,days,amt,got:amt*FUND.split-FUND.fee});n=w=best=net=0}path.push(b);floor.push(fl)}return{i,e:N-1,end:'open',pays,path,floor}}
// One Vest account from day i: funded at once, a floor that never moves, and profit can be taken on any day that ends without an open trade.
// when: '1' takes everything above the start once it reaches that share of the price; 'b1' leaves one price as a cushion and takes what is above it.
var WHENV={a:[0,0],h:[.5,0],1:[1,0],2:[2,0],b1:[1.5,1],b2:[2.5,2]};
function vestAcc(V,i,s){const fl=-PLAN.loss,[at,keep]=(WHENV[s.when]||WHENV[1]).map(v=>v*PLAN.loss),pays=[],path=[0],floor=[fl],N=V.length;let b=0,days=0;for(let j=i;j<N;j++){const[d,xs]=V[j];if(xs.length)days++;for(const x of xs){if(dead(b+x.m,fl)||dead(b+x.p,fl))return{i,e:j,end:'fail',pays,path,floor};b+=x.p}
const amt=b-keep;if(xs.length&&b>=at-TIE&&amt*PLAN.split>=1){b=keep;pays.push({j,d:xs.reduce((q,x)=>x.t.xd>q?x.t.xd:q,d),days,amt,got:amt*PLAN.split});days=0}path.push(b);floor.push(fl)}return{i,e:N-1,end:'open',pays,path,floor}}
// One account slot from day i: buy an evaluation, trade it, activate when it passes, trade the funded account, buy again the next trading day after a loss.
function slot(X,i,until){const{D,E,F,fee}=X,ev=[],r={i,ev,evals:0,passed:0},price=X.price??(VEST?PLAN.fee:0);if(price)while(i<D.length&&D[i][0]<until){r.evals++;ev.push([D[i][0],-price,'account']);const f=F(i);if(f.pays.length)r.passed++;for(const p of f.pays)if(p.d<until)ev.push([p.d,p.got,'payout']);if(f.end=='open')break;i=f.e+1}else while(i<D.length&&D[i][0]<until){const a=E.call?E(i):E[i],d0=D[i][0],last=i+a.path.length-2,d1=D[Math.min(last,D.length-1)][0];r.evals++;for(let k=0,d=d0;d<=d1&&d<until;d=addMonths(d0,++k))ev.push([d,-fee.month,k?'month':'evaluation']);if(a.end=='open'||d1>=until)break;if(a.end=='pass'){r.passed++;if(fee.act)ev.push([d1,-fee.act,'activation']);if(last+1>=D.length)break;const f=F(last+1);for(const p of f.pays)if(p.d<until)ev.push([p.d,p.got,'payout']);i=f.e+1}else i=last+1}
ev.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);let c=0,low=0;r.paid=r.spent=r.payouts=0;for(const[,v]of ev){c+=v;low=Math.min(low,c);if(v>0){r.paid+=v;r.payouts++}else r.spent-=v}r.net=c;r.low=low;return r}
var qtl=(a,f)=>{if(!a.length)return NaN;const b=[...a].sort((x,y)=>x-y),k=(b.length-1)*f,i=Math.floor(k);return b[i]+(b[Math.min(i+1,b.length-1)]-b[i])*(k-i)};
var ecm={};function econ(s,ne){const key=JSON.stringify([s.per,s.sz,s.slip,s.stop,s.fz,s.path,s.when,s.fee,!!ne]);if(ecm[key])return ecm[key];
const D0=points(s),R=ne&&drawDays(D0),D=R||D0,of=(sz,cap)=>{const v=sized(D0,sz,cap,s,ne);return R?R.map(([d,k])=>[d,v[k][1],v[k][2]]):v},V=of(s.sz,PLAN.mnq),E=VEST?[]:D.map((_,i)=>run(V,i)),L=VEST?[V]:FUND.scale.map(([,c])=>of(fsz(s),10*c)),fm=[],F=i=>fm[i]??=VEST?vestAcc(V,i,s):funded(L,i,s),X={D,E,F,fee:FEES[s.fee]},A=D.map((_,i)=>i).filter(i=>L[0][i][1].length).map(F),
end=D.at(-1)[0],Y=D.map(([d],i)=>addDays(d,365)<=addDays(end,1)?slot(X,i,addDays(d,365)):null).filter(Boolean),got=A.filter(a=>a.pays.length),at=k=>A.filter(a=>a.pays.length>=k).length/A.length,net=Y.map(y=>y.net);
return ecm[key]={A,Y,all:slot(X,0,'9999'),first:D[0][0],end,p1:at(1),p2:at(2),p3:at(3),days:qtl(got.map(a=>a.pays[0].days),.5),cal:qtl(got.map(a=>between(D[a.i][0],a.pays[0].d)+1),.5),avg:A.reduce((t,a)=>t+a.pays.reduce((u,p)=>u+p.got,0),0)/A.length,open:A.filter(a=>a.end=='open').length/A.length,mid:qtl(net,.5),lo:qtl(net,.1),hi:qtl(net,.9),lost:net.filter(v=>v<0).length/net.length,none:Y.filter(y=>!y.payouts).length/Y.length}}
