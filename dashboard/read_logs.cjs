// Reads every strategy with the project's own log reader (design/log.js) and writes one JSON file per strategy.
// usage: node read_logs.cjs <design folder> <output folder>
const fs=require('fs'),vm=require('vm'),D=process.argv[2]+'/',O=process.argv[3]+'/',R=f=>fs.readFileSync(D+f,'utf8'),l={};
vm.runInNewContext(R('strategies/list.js'),l);const all=[];
const flat=R('funded.js').match(/flat:'(\d\d:\d\d)'/)[1],FIRMS=vm.runInNewContext(R('funded.js').match(/var FIRMS=\[[\s\S]*?\];/)[0].replace('var FIRMS=','')),pre=l.STRATS.map(s=>s[0]);
for(const[id,name]of l.STRATS){const x=vm.createContext({console});const info=R(`strategies/${id}/info.js`);
for(const f of['info.js','trades.js',...(/stops:true/.test(info)?['stops.js']:[])])vm.runInContext(R(`strategies/${id}/${f}`),x);vm.runInContext(R('log.js'),x);
const q=vm.runInContext(`(()=>{const m=t=>mins(t);return{
 meta:{inst:IN,cost:{fee:FEE,micro:FEEM,ticks:TKS,limit:INFO.cost?.limit??null},periods:PERS,start:PER0,size:String(INFO.size??SZ[PER0][2]),sizes:SZ,unseen:INFO.unseen??null,tried:INFO.tried??0,locked:INFO.locked??[],example:!!INFO.example,end:END_,first:FIRST,last:LAST,notes:INFO.notes??[],unit:{pt:PT,tick:TICK,up:UP,cost:COST,slip:SLIP,mx:MXF},
 facts:{trades:TR.length,hasStop:HASSTOP,trails:TRAILS,hasMae:HASMAE,hasMfe:HASMFE,held:HELD,nights:NIGHTS,atNight:ATNIGHT,over:OVER,hedged:HEDGED,unreadable:BADROWS.length,joint:JOINT,est:TR.filter(t=>t.est).length,prop:PROPS('${flat}'),noClock:PROPS('')}},
 cols:['n','d','xd','et','xt','s','ep','xp','p','low','al','mfe','w','sp','why','tp','cx','est','loss'],
 rows:TR.map(t=>{const st=stopOf(t);return[t.n,t.d,t.xd,t.et,t.xt,t.s,t.ep,t.xp,t.p,t.low,t.al,t.mfe,t.w,t.sp,t.why,t.tp,t.cx,t.est?1:0,st?Math.max(0,(t.ep-st[0])*t.s):null]})}})()`,x);
fs.writeFileSync(O+id+'.json',JSON.stringify({cols:q.cols,rows:q.rows}));all.push({id,name,group:l.GROUPS.find(g=>g[1].includes(id))?.[0]??'Other',noprop:l.NOPROP.includes(id),pair:l.PAIRS?.[id]??null,...q.meta})}
{const m={};vm.runInNewContext(R('markets/nq.js'),m);fs.writeFileSync(O+'days.json',JSON.stringify(m.MARKET.map(r=>r[0])))}
fs.writeFileSync(O+'catalog.json',JSON.stringify({strategies:all,firms:FIRMS,groups:l.GROUPS.map(g=>g[0])}));
