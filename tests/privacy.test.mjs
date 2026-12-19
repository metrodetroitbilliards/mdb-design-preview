import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseHTML} from 'linkedom';
import {parseContent} from '../editor-lib/content.js';
import {renderPage} from '../editor-lib/site-renderer.js';
import {publicHistoryRoute} from '../singles/hosted/public-history.mjs';

const read = file => fs.readFileSync('launch-preview/' + file, 'utf8');
const selector = 'a[href="/privacy-policy"][referrerpolicy="no-referrer"]';

test('public pages link to one privacy notice without passing private paths or parameters', () => {
  const main = ['index','contact','about','shop','rules','top-shooters','standings','singles-scoring','watch-live','past-events'];
  const standalone = ['vegasshootout','vegas-menu','singles/index','singles/start','singles/join',
    'singles/players','singles/results','top-shooter-signup/index','team-studio/index','team-schedules/index',
    'rules-desk/index','standings/index','standings/week1'];
  for (const page of [...main,...standalone]) {
    const {document} = parseHTML(read(page + '.html'));
    assert.ok(document.querySelector((main.includes(page) ? 'footer ' : '') + selector), page);
    for (const link of document.querySelectorAll(selector)) {
      assert.match(link.textContent,/privacy/i);
      if (link.getAttribute('target') === '_blank') assert.match(link.getAttribute('rel'), /noopener/);
    }
  }
});

test('the editor preserves footer links, signup notice and usable in-page destinations', () => {
  const content = parseContent(read('content.js'));
  for (const page of ['index','about','standings','rules','shop','contact','privacy-policy']) {
    const {document} = parseHTML(renderPage(content,page,read(page+'.html')));
    assert.equal(document.querySelectorAll('footer '+selector).length,1,page);
    if (page === 'contact') {
      assert.ok(document.querySelector('#join '+selector));
      assert.ok(document.getElementById('contact-support'));
    }
    if (page === 'privacy-policy') {
      assert.equal(document.querySelectorAll('main h1').length,1);
      assert.ok(document.querySelector('main a[href="/contact#contact-support"]'));
      for (const a of document.querySelectorAll('main a[href^="#"]')) {
        assert.ok(document.getElementById(a.getAttribute('href').slice(1)));
      }
    }
  }
});

test('public match results expose player results and omit private access and contact data',async () => {
  const state={names:['Sample Player A','Sample Player B'],ratings:[400,425],scores:[2,1],
    status:'playing',games:[{points:[1,0],winner:0,comment:'PRIVATE'}],audit:[{actor:'PRIVATE'}],
    email:'PRIVATE@example.invalid',phone:'PRIVATE',joinCode:'PRIVATE',invite:'PRIVATE',
    assignment:{eventLabel:'PRIVATE',purpose:'Practice'}};
  const row={id:'example-match',state:JSON.stringify(state),match_label:'PRIVATE',created:1};
  const db={prepare:()=>({bind:()=>({all:async()=>({results:[row]})})})};
  const response=await publicHistoryRoute({request:new Request('https://example.invalid/api/singles-results'),
    env:{SINGLES_ENABLED:'1',SINGLES_DB:db}});
  assert.equal(response.status,200);
  const data=await response.json();
  for(const key of ['names','ratings','scores'])assert.deepEqual(data.matches[0][key],state[key]);
  assert.equal(JSON.stringify(data).includes('PRIVATE'),false);
});
