import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const flag='lift_s14_simulated_demo',calmFlag='lift_s14_simulated_calm';
async function mockCloud(page:Page, override?:string) {
 const identities:any[]=[];
 await page.route('https://**/identities/**',async(route)=>{
  const data=route.request().postDataJSON();identities.push(data);
  const traits=Object.fromEntries((data.traits||[]).map((t:any)=>[t.trait_key,t.trait_value]));
  const variant=override || (traits.lift_s14_mode==='on'?'treatment':'control');
  await route.fulfill({json:{identifier:data.identifier,traits:data.traits,flags:[{feature:{name:flag},enabled:true,feature_state_value:variant},{feature:{name:calmFlag},enabled:traits.lift_s14_calm===true,feature_state_value:'calm'}]}});
 });
 await page.route('https://events.api.flagsmith.com/**',r=>r.fulfill({json:{}}));return identities;
}
test('consent, actual flag response, sticky identity, reversible runtime and calm consent',async({page})=>{
 const ids=await mockCloud(page);await page.goto('/demo/');const shop=page.frameLocator('#shop');
 await expect(shop.locator('#email')).not.toHaveAttribute('aria-label');expect(ids).toHaveLength(0);
 await page.getByRole('button',{name:'Start live demo',exact:true}).click();await expect(page.locator('#returned')).toContainText('control');
 await page.getByRole('button',{name:'Lift on',exact:true}).click();await expect(page.locator('#variant')).toHaveText('treatment');
 await expect(shop.getByRole('button',{name:'Place order'})).toBeVisible();await shop.getByRole('button',{name:'Shop',exact:true}).focus();await page.keyboard.press('Enter');await expect(shop.getByRole('button',{name:'Shop',exact:true})).toHaveAttribute('aria-expanded','true');await expect(shop.getByLabel('Email',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Try L3 calm mode'}).click();await expect(shop.locator('html')).not.toHaveAttribute('data-lift-l3-overload');
 await page.getByRole('button',{name:'Allow calm mode'}).click();await expect(shop.locator('html')).toHaveAttribute('data-lift-l3-overload','');
 await page.getByRole('button',{name:'Undo all changes'}).click();await expect(page.locator('#variant')).toHaveText('control');await expect(shop.locator('#place-order')).toHaveJSProperty('tagName','DIV');
 await page.reload();await expect(page.locator('#returned')).toContainText('control');expect(new Set(ids.map(i=>i.identifier)).size).toBe(1);
 expect(ids.every(i=>!JSON.stringify(i).includes('card-number'))).toBe(true);
 await page.getByRole('button',{name:'Stop demo & clear local consent'}).click();await expect(page.locator('#consent')).toBeVisible();
});
test('a requested Lift on cannot override a control response',async({page})=>{
 await mockCloud(page,'control');await page.goto('/demo/');await page.getByRole('button',{name:'Start live demo'}).click();await expect(page.locator('#returned')).toContainText('control');await page.getByRole('button',{name:'Lift on',exact:true}).click();await expect(page.locator('#status')).toContainText('returned control');await expect(page.locator('#variant')).toHaveText('control');
});
test('unreachable Flagsmith leaves mouse checkout working',async({page})=>{
 await page.route('https://**/identities/**',r=>r.abort());await page.goto('/demo/');await page.getByRole('button',{name:'Start live demo'}).click();await expect(page.locator('#status')).toContainText('fail-open',{timeout:15000});
 const shop=page.frameLocator('#shop');for(const id of ['email','card-name','card-number','card-exp','card-cvc'])await shop.locator('#'+id).fill('SIMULATED');await shop.locator('#terms').check();await shop.locator('#place-order').click();await expect(shop.locator('#confirmation')).toBeVisible();
});
test('judge panel axe clean, keyboard drawer and audio assets',async({page,request})=>{
 await page.goto('/demo/');expect((await new AxeBuilder({page}).include('#judge-panel').analyze()).violations).toEqual([]);
 await page.getByRole('button',{name:'Close Judge mode'}).focus();await page.keyboard.press('Escape');await expect(page.locator('#judge-panel')).toBeHidden();await expect(page.getByRole('button',{name:'Judge mode',exact:true})).toBeFocused();await page.keyboard.press('Enter');await expect(page.locator('#judge-panel')).toBeVisible();
 for(const file of ['before.wav','after.wav']){const r=await request.get('/demo/audio/'+file);expect(r.ok()).toBe(true);expect((await r.body()).subarray(0,4).toString()).toBe('RIFF');}
 await page.setViewportSize({width:390,height:844});expect((await new AxeBuilder({page}).include('#judge-panel').analyze()).violations).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('treatment completes the checkout with keyboard activation',async({page})=>{
 await mockCloud(page);await page.goto('/demo/');await page.getByRole('button',{name:'Start live demo'}).click();await expect(page.locator('#returned')).toContainText('control');await page.getByRole('button',{name:'Lift on',exact:true}).click();await expect(page.locator('#variant')).toHaveText('treatment');
 const shop=page.frameLocator('#shop');await shop.getByLabel('Email',{exact:true}).focus();for(const text of ['demo','Demo','4242','12/30','123']){await page.keyboard.type(text);await page.keyboard.press('Tab');}await page.keyboard.press('Space');await page.keyboard.press('Tab');await page.keyboard.press('Enter');await expect(shop.locator('#confirmation')).toBeVisible();
});
test('X-ray is visible, counts actual targets and leaves the accessibility tree unchanged',async({page})=>{
 await mockCloud(page);await page.setViewportSize({width:1440,height:900});await page.goto('/demo/');
 await page.getByRole('button',{name:'Start live demo'}).click();await expect(page.locator('#returned')).toContainText('control');await page.getByRole('button',{name:'Lift on',exact:true}).click();await expect(page.locator('#variant')).toHaveText('treatment');
 const shop=page.frameLocator('#shop');await expect(page.locator('#xray')).toBeChecked();await expect(shop.locator('[data-lift-demo-repair]')).toHaveCount(10);await expect(page.locator('#repair-count')).toHaveText('10 repairs live · served by Flagsmith');
 await expect(shop.locator('#lift-demo-xray')).toHaveAttribute('aria-hidden','true');await expect(shop.locator('.repair-tag').filter({hasText:'Email, edit text'})).toBeVisible();
 const tree=await shop.locator('body').ariaSnapshot();expect(tree).not.toContain('was:');expect(tree).not.toContain('edit text');
 await page.locator('#xray').uncheck();expect(await shop.locator('body').ariaSnapshot()).toBe(tree);await expect(shop.locator('#lift-demo-xray')).toHaveCount(0);
 await page.locator('#xray').check();expect(await shop.locator('body').ariaSnapshot()).toBe(tree);
 expect((await new AxeBuilder({page}).include('#judge-panel').analyze()).violations).toEqual([]);
 const readout=await page.locator('#live-readout').boundingBox();expect(readout!.y).toBeGreaterThanOrEqual(0);expect(readout!.y+readout!.height).toBeLessThan(900);expect(await page.locator('#judge-panel').evaluate(el=>el.scrollTop)).toBe(0);
 await expect(page.locator('#visitor')).toHaveText(/^visitor-[a-f0-9]{8}$/);await expect(page.locator('#evaluated')).toContainText('Cloud');await expect(page.locator('#exposure')).toContainText('sent');
 for(const audio of await page.locator('audio').all())await expect.poll(()=>audio.evaluate(el=>Number.isFinite((el as HTMLAudioElement).duration)&&(el as HTMLAudioElement).duration>0)).toBe(true);
});
test('session cache reuses visitor evaluations without extra flag or exposure requests',async({page})=>{
 const ids=await mockCloud(page);let exposures=0;page.on('request',r=>{if(r.url().startsWith('https://events.api.flagsmith.com/'))exposures++;});
 await page.goto('/demo/');await page.getByRole('button',{name:'Start live demo'}).click();await expect(page.locator('#on')).toBeEnabled();await page.getByRole('button',{name:'Lift on',exact:true}).click();await expect(page.locator('#on')).toBeEnabled();
 const calls=ids.length,events=exposures;await page.getByRole('button',{name:'Use my assigned variant'}).click();await expect(page.locator('#status')).toContainText('session cache');await page.getByRole('button',{name:'Lift on',exact:true}).click();await expect(page.locator('#evaluated')).toContainText('session cache');expect(ids).toHaveLength(calls);expect(exposures).toBe(events);
 await page.reload();await expect(page.locator('#evaluated')).toContainText('session cache');expect(ids).toHaveLength(calls);expect(exposures).toBe(events);
});
test('HTTP 429 removes prior treatment and caches the fail-open cooldown across reload',async({page})=>{
 await mockCloud(page);await page.goto('/demo/');await page.getByRole('button',{name:'Start live demo'}).click();await expect(page.locator('#on')).toBeEnabled();await page.getByRole('button',{name:'Lift on',exact:true}).click();await expect(page.locator('#variant')).toHaveText('treatment');await expect(page.locator('#on')).toBeEnabled();
 let throttled=0;await page.route('https://**/identities/**',r=>{throttled++;return r.fulfill({status:429,json:{detail:'Rate limit exceeded'}});});
 await page.getByRole('button',{name:'Try L3 calm mode'}).click();await page.getByRole('button',{name:'Allow calm mode'}).click();await expect(page.locator('#returned')).toContainText('HTTP 429');await expect(page.locator('#status')).toContainText('fail-open');await expect(page.locator('#variant')).toHaveText('control');await expect(page.frameLocator('#shop').locator('[data-lift-demo-repair]')).toHaveCount(0);
 await page.getByRole('button',{name:'Lift on',exact:true}).click();await expect(page.locator('#returned')).toContainText('HTTP 429');expect(throttled).toBe(1);await page.reload();await expect(page.locator('#returned')).toContainText('HTTP 429');expect(throttled).toBe(1);
});
