// Monte Carlo for the evaluation. New histories are built from blocks of 10 consecutive trading days taken at random from the log,
// so runs of good and bad days stay together. Needs daysOf() and run() from app.js.
var MC={n:2000,big:40000,block:10,cap:2500,logs:400,inner:400},mcm={},rgm={},mkey=s=>JSON.stringify([s.per,s.sz,s.slip,s.stop]);
var lehmer=z=>()=>(z=(z*48271)%2147483647)/2147483647;
function mc(s){const k=mkey(s);if(mcm[k])return mcm[k];const D=daysOf(s),N=D.length,rnd=lehmer(20261223);let p=0;const at=j=>{const o=j%MC.block;if(!o)p=Math.floor(rnd()*N);return D[(p+o)%N]};
const A=Array.from({length:MC.n},()=>run(null,0,MC.cap,at)),c=e=>A.filter(a=>a.end==e).length,L=A.filter(a=>a.end=='pass').map(a=>a.path.length-1).sort((a,b)=>a-b),gap=(between(D[0][0],D[N-1][0])+1)/N,q=f=>L.length?L[Math.min(L.length-1,Math.floor(f*L.length))]:0,m=L.length,md=m?(L[m>>1]+L[m-1>>1])/2:0;
// The lines and days come from the 2,000 drawn histories; the chance itself from 40,000, so it doesn't jump by a point or two.
const F=flat(D),id=Int32Array.from({length:N},(_,i)=>i),r2=lehmer(4242);let w=0;for(let i=0;i<MC.big;i++)w+=quick(F,id,r2);const pass=w/MC.big*MC.n,open=c('open');
return mcm[k]={mc:1,A,n:MC.n,pass,open,fail:Math.max(0,MC.n-open-pass),late:A.filter(a=>a.late).length,days:md,cal:md*gap,p90:q(.9)}}
// How sure is that chance? Rebuild the whole log 400 times, as if the same strategy had met other days, and measure the pass chance of each.
// The same rules as run(), on flat arrays because this runs up to 160,000 evaluations. Works in short slices so the page stays usable.
function flat(D){const off=new Int32Array(D.length+1),P=[],M=[];D.forEach(([,xs],i)=>{for(const x of xs){P.push(x.p);M.push(x.m)}off[i+1]=P.length});return{N:D.length,off,P:Float64Array.from(P),M:Float64Array.from(M)}}
function quick(F,seq,rnd){const{off,P,M}=F,N=seq.length,cap=MC.cap,block=MC.block,{max,min,floor}=Math;const{goal,loss,trail,cons}=PLAN,e=VEST?-1e-6:1e-6;let b=0,fl=-loss,best=0,p=0;for(let j=0;j<cap;j++){const o=j%block;if(!o)p=floor(rnd()*N);const d=seq[(p+o)%N];let day=0;for(let x=off[d];x<off[d+1];x++){if(b+M[x]<=fl+e||b+P[x]<=fl+e)return 0;b+=P[x];day+=P[x]}if(day>best)best=day;if(trail)fl=min(0,max(fl,b-loss));if((j||!trail)&&b>=(cons?max(goal,best/cons):goal))return 1}return 0}
async function range(s,alive=()=>true){const k=mkey(s);if(rgm[k])return rgm[k];const F=flat(daysOf(s)),N=F.N,rnd=lehmer(777),out=[],seq=new Int32Array(N);let t=Date.now();
for(let g=0;g<MC.logs;g++){for(let i=0,p=0;i<N;i++){const o=i%MC.block;if(!o)p=Math.floor(rnd()*N);seq[i]=(p+o)%N}let w=0;for(let i=0;i<MC.inner;i++)w+=quick(F,seq,rnd);out.push(w/MC.inner);if(Date.now()-t>25){await new Promise(r=>setTimeout(r));t=Date.now();if(!alive())return null}}
out.sort((a,b)=>a-b);return rgm[k]={lo:out[Math.round(.025*(MC.logs-1))],hi:out[Math.round(.975*(MC.logs-1))],out}}
