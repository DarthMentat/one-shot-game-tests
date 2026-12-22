// Which --use-angle flags give Chrome the real GPU on this machine?
import {chromium} from 'playwright-core';
for (const args of [['--use-angle=gl','--enable-gpu','--ignore-gpu-blocklist'],['--use-angle=vulkan','--enable-features=Vulkan','--enable-gpu','--ignore-gpu-blocklist'],['--use-gl=egl','--ignore-gpu-blocklist']]) {
 try{ const b=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{channel:'chrome'}),headless:true,args});
 const p=await b.newPage(); console.log(args[0], await p.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl2');if(!g)return 'none';const e=g.getExtension('WEBGL_debug_renderer_info');return g.getParameter(e.UNMASKED_RENDERER_WEBGL)}));await b.close();}catch(e){console.log(args[0],'ERR',e.message.slice(0,200))}}
