import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const root = '/var/lib/1122-applicant-followup/visibility-fix-20260922';
const browser = await chromium.launch({headless:true,args:['--no-sandbox'],env:{...process.env,LD_LIBRARY_PATH:'/root/1122-mautic-drafts/browser-libs/usr/lib/x86_64-linux-gnu'}});
const results=[];
for (const width of [375,800]) {
  const page=await browser.newPage({viewport:{width,height:900}});
  for (const id of [25,26,27]) {
    await page.goto(`file://${root}/email-${id}-after.html`);
    const state=await page.evaluate(()=>{
      const p=document.querySelector('td[style*="padding:28px"] p');
      const cs=getComputedStyle(p);const bg=getComputedStyle(document.body);
      return {textColor:cs.color,bodyBackground:bg.backgroundColor,scrollWidth:document.documentElement.scrollWidth,images:[...document.images].every(i=>i.complete&&i.naturalWidth>0)};
    });
    if(state.textColor!=='rgb(34, 34, 34)'||state.bodyBackground!=='rgb(255, 255, 255)'||state.scrollWidth>width||!state.images)throw new Error(`render failed ${id}/${width}`);
    await page.screenshot({path:`${root}/email-${id}-${width}.png`,fullPage:true});results.push({id,width,...state});
  }
  await page.close();
}
await browser.close();fs.writeFileSync(`${root}/render-validation.json`,JSON.stringify(results,null,2));
console.log('Six renders passed: dark text on white, images loaded, no horizontal overflow.');
