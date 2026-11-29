import {test,expect,type Page} from '@playwright/test';
import config from '../../demo/live/public-config.json' with {type:'json'};
const real=config.realExperiment;
async function mock(page:Page,manual=true) {
 if(manual)await page.addInitScript(()=>Object.defineProperty(navigator,'webdriver',{get:()=>false}));
 const events:any[]=[];const identities:any[]=[];
 await page.route('https://**/identities/**',route=>{
  const data=route.request().postDataJSON();identities.push(data);
  return route.fulfill({json:{identifier:data.identifier,traits:data.traits,flags:[{feature:{id:1,name:real.flag},enabled:true,feature_state_value:'treatment',variant:'treatment',metadata:{experiment:{id:real.id,name:'MOCK real visitor experiment',in_experiment:true}}},{feature:{name:config.flag},enabled:true,feature_state_value:'control'},{feature:{name:config.calmFlag},enabled:false,feature_state_value:'calm'}]}});
 });
 await page.route('https://events.api.flagsmith.com/**',route=>{events.push(route.request().postDataJSON());return route.fulfill({json:{}})});
 return {events,identities};
}
const all=(batches:any[])=>batches.flatMap(x=>x.events||[]);
test('no consent or automated browser means no real requests',async({page})=>{
 const seen=await mock(page,false);await page.goto('/demo/');expect(seen.identities).toHaveLength(0);
 await page.locator('#real-start').click();await expect(page.locator('#real-status')).toContainText('Not enrolled');expect(seen.events).toHaveLength(0);expect(seen.identities).toHaveLength(0);
});
test('mocked visitor: keyboard completion emits one native exposure and one conversion without form values',async({page})=>{
 const seen=await mock(page);await page.goto('/demo/');await page.locator('#real-start').click();await expect(page.locator('#real-status')).toContainText('exposure submitted');
 const shop=page.frameLocator('#shop');await expect(shop.locator('#email')).toHaveValue('demo@example.invalid');await expect(shop.locator('#email')).toHaveJSProperty('readOnly',true);
 await shop.locator('#terms').focus();await page.keyboard.press('Space');await page.keyboard.press('Tab');await page.keyboard.press('Enter');await expect(shop.locator('#confirmation')).toBeVisible();await expect(page.locator('#real-status')).toContainText('conversion submitted');
 expect(all(seen.events).map(x=>x.event)).toEqual(['$flag_exposure',real.event]);
 expect(seen.identities[0].identifier).toMatch(/^lift-real-/);expect(seen.identities[0].transient).toBe(true);
 expect(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).not.toMatch(/lift-real-[0-9a-f]{8}-/);
 await expect(page.locator('#flag-name')).toHaveText(real.flag);await expect(page.locator('#variant')).toHaveText('treatment');
 const wire=JSON.stringify(seen);for(const value of ['demo@example.invalid','4242 4242','card-number','screen_reader','low_vision'])expect(wire).not.toContain(value);
 await page.reload();await page.locator('#real-start').click();await expect(page.locator('#real-status')).toContainText('Not enrolled');expect(all(seen.events)).toHaveLength(2);
});
test('pointer completion never emits the keyboard conversion',async({page})=>{
 const seen=await mock(page);await page.goto('/demo/');await page.locator('#real-start').click();await expect(page.locator('#real-status')).toContainText('exposure submitted');
 const shop=page.frameLocator('#shop');await shop.locator('#terms').check();await shop.getByRole('button',{name:'Place order'}).click();await expect(shop.locator('#confirmation')).toBeVisible();expect(all(seen.events).map(x=>x.event)).toEqual(['$flag_exposure']);
});
test('comparison sessions cannot join and stopping aborts further attribution',async({page})=>{
 const seen=await mock(page);await page.goto('/demo/');await page.locator('#real-start').click();await expect(page.locator('#real-status')).toContainText('exposure submitted');await page.locator('#real-stop').click();
 const shop=page.frameLocator('#shop');await expect(shop.locator('#email')).toHaveJSProperty('readOnly',false);await expect(shop.locator('#email')).toHaveValue('');
 for(const id of ['email','card-name','card-number','card-exp','card-cvc'])await shop.locator('#'+id).fill('SIMULATED');
 await shop.locator('#terms').check();await shop.locator('#place-order').click();await expect(shop.locator('#confirmation')).toBeVisible();expect(all(seen.events)).toHaveLength(1);
});
test('event delivery failure is not presented as a counted exposure',async({page})=>{
 await mock(page);await page.route('https://events.api.flagsmith.com/**',route=>route.fulfill({status:503,json:{}}));
 await page.goto('/demo/');await page.locator('#real-start').click();await expect(page.locator('#real-status')).toContainText('delivery unconfirmed');await expect(page.frameLocator('#shop').locator('html')).toHaveAttribute('data-lift-applied-variant','control');
});
test('a forced comparison session cannot later join the real experiment',async({page})=>{
 const seen=await mock(page);await page.goto('/demo/');await page.locator('#start').click();await expect(page.locator('#on')).toBeEnabled();
 await page.locator('#real-start').click();await expect(page.locator('#real-status')).toContainText('Not enrolled');
 expect(all(seen.events).filter(x=>x.event==='$flag_exposure'||x.event===real.event)).toHaveLength(0);
});
