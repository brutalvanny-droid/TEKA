import {riffle,phone,slow} from '@lucasmarkes/hairline';
const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
for(const [id,fn] of Object.entries({riffle,phone,slow})){let el=document.getElementById(id);if(el)fn(el,{play:motion,intensity:.55})}
