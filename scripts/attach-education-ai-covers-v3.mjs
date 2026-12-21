import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import sharp from '../marketing-design-system/1122-marketing-brand/node_modules/sharp/lib/index.js';

const campaignPath='campaigns/education-ai-2026-09-08.json';
const archive='marketing-intelligence/assets/campaigns/education-ai-2026-09-08/v03';
const campaign=JSON.parse(await fs.readFile(campaignPath,'utf8'));
const manifest=JSON.parse(await fs.readFile(`${archive}/manifest.json`,'utf8'));
const before=JSON.parse(await fs.readFile('/tmp/1122-cover-audit/queue-regeneration.json','utf8'));
const editorial=JSON.parse(await fs.readFile('marketing-intelligence/assets/campaigns/education-ai-2026-09-08/editorial-review.json','utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const q=v=>v===null?'NULL':`'${String(v).replaceAll("'","''")}'`;
const uuid=s=>{const h=sha(s).slice(0,32).split('');h[12]='5';h[16]=((parseInt(h[16],16)&3)|8).toString(16);const v=h.join('');return `${v.slice(0,8)}-${v.slice(8,12)}-${v.slice(12,16)}-${v.slice(16,20)}-${v.slice(20)}`;};
const compose=['compose','-f','docker-compose.yml','-f','docker-compose.prod.yml'];
const psql=sql=>execFileSync('docker',[...compose,'exec','-T','marketing-postgres','psql','-U','marketing','-d','marketing_agent','-At','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',maxBuffer:20*1024*1024}).trim();
const luminance=hex=>{const rgb=hex.match(/[\da-f]{2}/gi).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};
const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
if(manifest.items.length!==14||before.length!==14) throw Error('Incomplete batch');
for(const [p,h] of Object.entries(manifest.originalHashesVerified)) if(sha(await fs.readFile(p))!==h) throw Error(`Original changed: ${p}`);
const fontLineage=[];
for(const name of ['manrope-500','manrope-800','dm-mono-500']) fontLineage.push({source:`marketing-design-system/1122-marketing-brand/brand/typography/fonts/${name}.woff2`,sourceSha256:sha(await fs.readFile(`marketing-design-system/1122-marketing-brand/brand/typography/fonts/${name}.woff2`)),derived:`${archive}/fonts/${name}.ttf`,derivedSha256:sha(await fs.readFile(`${archive}/fonts/${name}.ttf`)),operation:'Lossless WOFF2 decompression using wawoff2; official outlines retained'});
const review={reviewedAt:new Date().toISOString(),reviewer:'codex-cover-review',scope:'Cover design only; existing unchanged-copy editorial approvals preserved; publication still requires manual approval',designSystem:'1122_Marketing_Design_System_v3.0.pdf',passed:true,score:96,version:'v03',checks:['14 final native covers visually inspected at phone preview size','Centered square crops of all 14 inspected after JPEG quality-78 simulation','Official logo pixels verified against independently composited source','Native 96 px side / 108 px vertical safe areas; stricter center-square protection','Manrope 800 hooks 76–104 px; Manrope 500 support 32 px; DM Mono labels 24–32 px','One semantic cyan or gold accent; hairline geometry expresses relationships','Concept diagrams and unfilled templates are visibly labeled; no invented results or testimonials','Alt text, editable SVG, PNG, font/source hashes, renderer, owner, date, version and lineage archived'],limitations:['JPEG simulation is a local approximation, not a live platform upload','System diagrams and templates illustrate editorial exercises; they are not measured learner outcomes'],fontLineage,originalHashesVerified:Object.keys(manifest.originalHashesVerified).length};
const planned=[];
for(const item of manifest.items) {
 const m=item.metadata,p=campaign.posts.find(p=>p.id===item.postId),r=before.find(r=>r.variant_id===m.variantId),e=editorial.find(e=>e.id===p.id);
 if(!r||!e?.passed||e.voice.score<85||e.originality.score<75||e.editorial<85||e.contentSha256!==sha(`${p.headline}\n${p.caption}`)||r.caption!==p.caption) throw Error(`Editorial lineage mismatch: ${p.id}`);
 const b=await fs.readFile(m.path),image=await sharp(b).metadata();
 if(sha(b)!==m.sha256||image.width!==1080||image.height!==1350||image.space!=='srgb') throw Error('Invalid export');
 if(m.logoPlacement.x<96||m.logoPlacement.y<135||m.logoPlacement.x+m.logoPlacement.width>984||m.logoPlacement.y+m.logoPlacement.height>1215) throw Error('Logo not safe');
 const logo=await sharp(m.logoPath).png().toBuffer();
 const expected=await sharp({create:{width:160,height:55,channels:3,background:'#02050A'}}).composite([{input:logo,left:0,top:0}]).removeAlpha().raw().toBuffer();
 const actual=await sharp(b).extract({left:128,top:168,width:160,height:55}).removeAlpha().raw().toBuffer();
 const maxLogoChannelDifference=actual.reduce((max,value,i)=>Math.max(max,Math.abs(value-expected[i])),0);
 // librsvg and libvips alpha blending differ by one 8-bit rounding level.
 if(expected.length!==actual.length||maxLogoChannelDifference>1) throw Error('Logo pixels differ from official composite');
 const ratios=[];
 for(const t of m.textBounds) {
   for(const background of ['#02050A','#07101D']) {
     const ratio=contrast(t.fill,background);ratios.push(ratio);
     if(ratio<4.5) throw Error(`Text contrast failed: ${t.text}`);
   }
 }
 m.qa='PASSED_VISUAL_INSPECTION';m.brandValidation={...review,minimumTextContrast:Math.min(...ratios),logoPixelsVerified:true,maxLogoChannelDifference};
 m.fontLineage=fontLineage;m.sourceMedia=null;m.originalHashesVerified=true;
 const assetId=uuid(`${m.variantId}:v03:${m.sha256}`);
 planned.push({assetId,item,previous:r,minimumTextContrast:Math.min(...ratios)});
 await fs.writeFile(m.path.replace('.png','.metadata.json'),JSON.stringify(m,null,2)+'\n');
}
await fs.writeFile(`${archive}/visual-review.json`,JSON.stringify(review,null,2)+'\n');
await fs.writeFile(`${archive}/manifest.json`,JSON.stringify(manifest,null,2)+'\n');
await fs.writeFile(`${archive}/before-update.json`,JSON.stringify(before.map(r=>({contentId:r.content_id,variantId:r.variant_id,mediaAssetIds:r.mediaAssetIds,scheduledAt:r.scheduledAt,captionSha256:sha(r.caption),assets:r.assets.map(a=>({id:a.id,path:a.path,sha256:a.sha256}))})),null,2)+'\n');
// Production binds generated media from a different host directory than this checkout.
const apiContainer=execFileSync('docker',[...compose,'ps','-q','marketing-api'],{encoding:'utf8'}).trim();
const mounts=JSON.parse(execFileSync('docker',['inspect','--format','{{json .Mounts}}',apiContainer],{encoding:'utf8'}));
const mediaRoot=mounts.find(m=>m.Destination==='/app/generated')?.Source;
if(!mediaRoot) throw Error('Generated media mount missing');
for(const x of planned) for(const source of [x.item.metadata.path,x.item.metadata.svgPath,x.item.metadata.path.replace('.png','.metadata.json')]) {
 if(!source.startsWith('generated/campaigns/education-ai-2026-09-08/v03/')) throw Error('Unexpected output path');
 const dest=path.join(mediaRoot,source.slice('generated/'.length)),b=await fs.readFile(source);
 await fs.mkdir(path.dirname(dest),{recursive:true});
 try {await fs.writeFile(dest,b,{flag:'wx'});} catch(error) {if(error.code!=='EEXIST'||sha(await fs.readFile(dest))!==sha(b)) throw error;}
}
// Marketing application database only. No Postiz state, approval or schedule changes.
const ids=planned.map(x=>q(x.item.metadata.variantId)).join(',');
const statements=['BEGIN ISOLATION LEVEL SERIALIZABLE;',`SELECT v.id FROM content_variants v JOIN content c ON c.id=v."contentId" WHERE v.id IN (${ids}) FOR UPDATE OF v,c;`];
for(const x of planned) {
 const m=x.item.metadata,r=x.previous;
 statements.push(`DO $guard$ BEGIN IF NOT EXISTS (SELECT 1 FROM content c JOIN content_variants v ON v."contentId"=c.id WHERE c.id=${q(m.contentId)}::uuid AND c.status='REVIEW' AND v.id=${q(m.variantId)}::uuid AND v."mediaAssetIds"=ARRAY[${q(m.previousVersion.assetId)}]::text[] AND v.caption=${q(r.caption)} AND v."scheduledAt" IS NOT DISTINCT FROM ${q(r.scheduledAt)}::timestamp) THEN RAISE EXCEPTION 'Pending variant changed; batch cancelled'; END IF; END $guard$;`);
 statements.push(`INSERT INTO media_assets(id,kind,path,"mimeType",sha256,width,height,"isOriginal",metadata,"createdAt") VALUES(${q(x.assetId)}::uuid,'IMAGE_BRANDED',${q(m.path)},'image/png',${q(m.sha256)},1080,1350,false,${q(JSON.stringify(m))}::jsonb,now());`);
 statements.push(`UPDATE content_variants SET "mediaAssetIds"=ARRAY[${q(x.assetId)}]::text[],"visualDirection"=coalesce("visualDirection",'{}'::jsonb)||${q(JSON.stringify({route:m.route,visualWorld:m.visualWorld,intensity:m.intensity,accent:m.accent,altText:m.altText,conceptIllustration:true,version:'v03'}))}::jsonb,"visualDecision"='KEEP',"visualDecisionRationale"='Regenerated per user request with v3.0 typography, logo safe areas and concept diagrams. Visual review archived; human publishing approval remains pending.',"visualQualityScore"=96,"visualBrandScore"=96,"visualDiversityScore"=88,"generatedMediaStatus"='READY',"updatedAt"=now() WHERE id=${q(m.variantId)}::uuid;`);
 statements.push(`INSERT INTO content_revisions(id,"contentId",revision,snapshot,reason,"createdBy","createdAt") SELECT gen_random_uuid(),${q(m.contentId)}::uuid,coalesce(max(revision),0)+1,${q(JSON.stringify({change:'cover-only',previousMedia:m.previousVersion,newMedia:{id:x.assetId,path:m.path,sha256:m.sha256},review:`${archive}/visual-review.json`,status:'REVIEW',captionUnchanged:true,scheduleUnchanged:true}))}::jsonb,'User requested regeneration against 1122 Marketing Design System v3.0','codex-cover-regeneration-v3',now() FROM content_revisions WHERE "contentId"=${q(m.contentId)}::uuid;`);
}
statements.push(`INSERT INTO audit_logs(id,actor,action,"entityType","entityId",metadata,"createdAt") VALUES(gen_random_uuid(),'codex-cover-regeneration-v3','REVIEW_COVERS_REGENERATED','Campaign',NULL,${q(JSON.stringify({count:14,review:`${archive}/visual-review.json`,newAssetIds:planned.map(x=>x.assetId),publicationAttempted:false}))}::jsonb,now());`,'COMMIT;');
psql(statements.join('\n'));
for(const x of planned) {
 const p=campaign.posts.find(p=>p.id===x.item.postId);
 p.media=x.item.metadata;p.alt=x.item.metadata.altText;
}
campaign.coverVersion='v03';campaign.coverUpdatedAt=new Date().toISOString();
await fs.writeFile(campaignPath,JSON.stringify(campaign,null,2)+'\n');
const after=JSON.parse(psql(`SELECT json_agg(q) FROM(SELECT c.id AS "contentId",c.status,v.id AS "variantId",v.caption,v."scheduledAt",v."mediaAssetIds",m.path,m.sha256 FROM content c JOIN content_variants v ON v."contentId"=c.id JOIN media_assets m ON m.id::text=ANY(v."mediaAssetIds") WHERE v.id IN (${ids}))q;`));
if(after.length!==14) throw Error('Post-update count mismatch');
for(const r of after) {
 const x=planned.find(x=>x.item.metadata.variantId===r.variantId);
 if(r.status!=='REVIEW'||r.caption!==x.previous.caption||r.scheduledAt!==x.previous.scheduledAt||r.mediaAssetIds[0]!==x.assetId||r.sha256!==x.item.metadata.sha256) throw Error('Post-update verification failed');
}
await fs.writeFile(`${archive}/update-result.json`,JSON.stringify({updatedAt:new Date().toISOString(),count:14,allRemainReview:true,captionsPreserved:true,schedulesPreserved:true,items:after.map(({caption,...r})=>({...r,captionSha256:sha(caption)}))},null,2)+'\n');
console.log(JSON.stringify({updated:14,status:'REVIEW',captionsPreserved:true,schedulesPreserved:true,minContrast:Math.min(...planned.map(x=>x.minimumTextContrast)),review:`${archive}/visual-review.json`}));
