import fs from 'node:fs';
import { chromium } from '/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';
const root=process.argv[2];
const canonical=fs.readFileSync('brand/templates/email-be-or-be-refined-preview.html','utf8');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],env:{...process.env,LD_LIBRARY_PATH:'/root/1122-mautic-drafts/browser-libs/usr/lib/x86_64-linux-gnu'}});
const results=[];
try {
 for(let id=1;id<=27;id++) {
  const page=await browser.newPage();
  await page.setContent(fs.readFileSync(`${root}/before-${id}.html`,'utf8'));
  const output=await page.evaluate(canonical=>{
   const norm=s=>s.replace(/\s+/g,' ').trim();
   const main=document.querySelector('td.content');
   const originalText=norm(main.textContent);
   const originalLinks=[...main.querySelectorAll('a')].map(a=>a.getAttribute('href'));
   const title=document.title,lang=document.documentElement.lang,pre=document.querySelector('body>div').innerHTML;
   const paras=[...main.querySelectorAll('p')];
   paras.forEach((p,i)=>p.setAttribute('style',i===0&&p.textContent.includes('contactfield=firstname')?'margin:0 0 20px;font-size:15px;line-height:24px;color:#555555;':'margin:0 0 20px;font-size:16px;line-height:26px;color:#333333;'));
   main.querySelectorAll('h1').forEach(h=>{h.classList.add('headline');h.setAttribute('style','margin:0 0 24px;font-size:30px;line-height:36px;letter-spacing:-0.5px;font-weight:700;color:#111111;')});
   // Consolidate existing sign-off paragraphs without changing their wording.
   let signoff=null;
   for(const p of [...main.children].filter(e=>e.tagName==='P')) {
    if(/^(Best[,.]?|À bientôt,|The 1122 team)/i.test(norm(p.textContent))) {
     signoff=p;
     const next=p.nextElementSibling;
     if(next?.tagName==='P' && /^(1122 Team|L’équipe 1122)$/i.test(norm(next.textContent))) {p.append(document.createElement('br'));while(next.firstChild)p.append(next.firstChild);next.remove()}
     p.classList.add('signoff');p.setAttribute('style','margin:28px 0 0;font-size:16px;line-height:26px;color:#333333;');
     const prev=p.previousElementSibling;if(prev?.tagName==='P')prev.style.marginBottom='0px';
    }
   }
   for(const a of main.querySelectorAll('a.cta')) {
    a.setAttribute('style','display:inline-block;padding:16px 28px;font-size:13px;line-height:18px;font-weight:700;letter-spacing:1px;color:#ffffff;text-decoration:none;');
    const button=a.closest('table');button.className='cta-table';button.style.margin='0';
    const cell=a.closest('td');cell.setAttribute('bgcolor','#111111');cell.setAttribute('style','background:#111111;mso-padding-alt:16px 28px;');
    const previous=button.previousElementSibling;if(previous?.tagName==='P')previous.style.marginBottom='0px';
    const wrapper=document.createElement('table');wrapper.setAttribute('role','presentation');wrapper.setAttribute('width','100%');wrapper.setAttribute('cellspacing','0');wrapper.setAttribute('cellpadding','0');wrapper.setAttribute('border','0');wrapper.innerHTML='<tbody><tr><td style="padding-top:28px;"></td></tr></tbody>';
    button.replaceWith(wrapper);wrapper.querySelector('td').append(button);
   }
   main.querySelectorAll('a:not(.cta)').forEach(a=>a.setAttribute('style','color:#333333;text-decoration:underline;overflow-wrap:anywhere;word-break:break-word;'));
   if(norm(main.textContent)!==originalText)throw Error('Message text changed');
   if(JSON.stringify([...main.querySelectorAll('a')].map(a=>a.getAttribute('href')))!==JSON.stringify(originalLinks))throw Error('Links changed');
   const doc=new DOMParser().parseFromString(canonical,'text/html');
   doc.title=title;doc.documentElement.lang=lang;doc.querySelector('body>div').innerHTML=pre;
   doc.querySelector('td.content').innerHTML=main.innerHTML;
   return '<!doctype html>\n'+doc.documentElement.outerHTML;
  },canonical);
  fs.writeFileSync(`${root}/after-${id}.html`,output);
  for(const width of [375,800]) {
   await page.setViewportSize({width,height:1000});
   await page.setContent(output.replace(/\{contactfield=firstname\|[^}]+\}/g,'there'));
   await page.waitForFunction(()=>[...document.images].every(i=>i.complete&&i.naturalWidth>0));
   const checks=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,logo:document.images[0].getBoundingClientRect().width,buttons:[...document.querySelectorAll('.cta')].map(a=>{const r=a.getBoundingClientRect();const outer=a.closest('.cta-table').parentElement.closest('table');const prev=outer.previousElementSibling;return {height:r.height,gap:prev?r.top-prev.getBoundingClientRect().bottom:null}}),signoffs:[...document.querySelectorAll('.signoff')].map(p=>{const prev=p.previousElementSibling;return prev?p.getBoundingClientRect().top-prev.getBoundingClientRect().bottom:null})}));
   if(checks.scroll>width||checks.logo!==116||checks.buttons.some(b=>b.height<48||Math.abs(b.gap-28)>1)||checks.signoffs.some(g=>g!==null&&Math.abs(g-28)>1))throw Error(`Layout ${id}: ${JSON.stringify(checks)}`);
   results.push({id,...checks});
   if([1,12,25].includes(id))await page.screenshot({path:`${root}/preview-${id}-${width}.png`,fullPage:true});
  }
  await page.close();
 }
 fs.writeFileSync(`${root}/validation.json`,JSON.stringify(results,null,2));
 console.log(JSON.stringify({assets:27,renderChecks:results.length,passed:true}));
}finally{await browser.close()}
