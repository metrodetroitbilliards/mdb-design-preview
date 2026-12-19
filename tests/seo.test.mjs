import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const pages=['index','about','standings','rules','shop','contact','vegasshootout','top-shooters','watch-live','past-events','singles-scoring','privacy-policy'];
test('public canonical targets exactly match the sitemap and permit indexing',()=>{
for(const prefix of ['','launch-preview/']){
 const sitemap=fs.readFileSync(prefix+'sitemap.xml','utf8');const urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);assert.equal(urls.length,pages.length);assert.equal(new Set(urls).size,pages.length);
 for(const p of pages){const html=fs.readFileSync(prefix+p+'.html','utf8');assert.match(html,/<meta name="robots" content="index,follow">/);assert(!/noindex/i.test(html));const url='https://metrodetroitbilliards.com/'+(p==='index'?'':p);assert(html.includes('<link rel="canonical" href="'+url+'">'));assert(urls.includes(url));}
 const robots=fs.readFileSync(prefix+'robots.txt','utf8');assert(!/^Disallow: \/\s*$/m.test(robots));assert(robots.includes('Sitemap: https://metrodetroitbilliards.com/sitemap.xml'));
}});
test('transactional, utility and admin pages retain noindex; preview hosts excluded',()=>{
for(const p of ['top-shooter-signup/index.html','admin/index.html','admin/top-shooters.html','rules-desk/index.html','team-studio/index.html','standings/index.html','standings/week1.html','team-schedules/index.html','404.html'])assert.match(fs.readFileSync('launch-preview/'+p,'utf8'),/noindex/i,p);
assert.match(fs.readFileSync('registration-lab/index.html','utf8'),/noindex/i);
assert.match(fs.readFileSync('editor-lib/security.js','utf8'),/'X-Robots-Tag':'noindex, nofollow'/);
const h=fs.readFileSync('launch-preview/_headers','utf8');assert(h.includes('https://:project.pages.dev/*'));assert(h.includes('https://:version.:project.pages.dev/*'));
});

