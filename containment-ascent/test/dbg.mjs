import { Sim } from '../src/sim.js';
const s=new Sim(+process.argv[2]); const T=+process.argv[3]; const logs=[]; s.ai.log=m=>logs.push(s.runTime.toFixed(0)+m);
while(s.run<+(process.argv[4]||1)||s.runTime<T){s.step(1/60);s.events.length=0}
const p=s.player,n=s.nav;console.log(logs.slice(-3),p.x,p.z,p.state,s.ai.goal&&{k:s.ai.goal.key,x:s.ai.goal.x,z:s.ai.goal.z,room:s.ai.goal.room},JSON.stringify(s.ai.path),[...s.ai.black]);
for(let z=p.z-2.4;z<p.z+2.4;z+=.3){let r='';for(let x=p.x-3;x<p.x+3;x+=.3){const i=n.idx(x,z);r+=Math.hypot(x-p.x,z-p.z)<.16?'@':n.blk[i]?'#':n.hazard(x,z)?'h':n.sees(p.x,p.z,x,z)?'.':','}console.log(r)}
console.log(n.solids.filter(o=>o.c?Math.hypot(o.x-p.x,o.z-p.z)<2.2:(p.x>o.x0-1.5&&p.x<o.x1+1.5&&p.z>o.z0-1.5&&p.z<o.z1+1.5)));
console.log(s.enemies.filter(e=>Math.hypot(e.x-p.x,e.z-p.z)<6).map(e=>[e.kind,e.x,e.z,e.state]));console.log(s.level.doors.filter(d=>Math.hypot(d.x-p.x,d.z-p.z)<4),s.level.hazards.filter(h=>h.kind=='saw'));
for(let k=0;k<90;k++){s.step(1/60);if(k%10==0)console.log(p.x.toFixed(3),p.z.toFixed(3),s.ai.mx.toFixed(2),s.ai.mz.toFixed(2),s.ai.goal?.label)}
