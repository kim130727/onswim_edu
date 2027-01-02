const {chromium}=require(process.cwd()+'/apps/mobile/node_modules/playwright'),assert=require('node:assert/strict');
(async()=>{let b=await chromium.launch();try{let p=await b.newPage();p.on('pageerror',e=>{throw e});p.setDefaultTimeout(2500);
for(let width of [390,1368,320,768,1024,1440]){
await p.setViewportSize({width,height:width===390?940:1000});await p.goto(require('url').pathToFileURL(__dirname+'/index.html').href);
console.log(width,await p.locator('#summary').textContent())
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
if([1368,390].includes(width))await p.screenshot({path:__dirname+'/'+width+'.png',fullPage:false});
assert((await p.locator('#start').boundingBox()).y<700);
assert.equal(await p.locator('#score').textContent(),'3 / 5');
await p.click('.future');await p.click('#task .close');
for(let i=3;i<5;i++){
await p.click(i===3?'#start':'.currentStop');
await p.fill('#task input',i===3?'2':'4');await p.click('#task form button');await p.click('#advance');
if(i===3&&width===390)await p.screenshot({path:__dirname+'/next.png'})
}
assert.equal(await p.locator('#score').textContent(),'5 / 5');
await p.click('#start');await p.click('#task .outline');
for(let i=0;i<5;i++){
await p.click('#start');
if(i===0){await p.fill('#task input','1');await p.click('#task form button');assert.equal(await p.locator('.pile').count(),4)}
await p.fill('#task input',['3','3','4','2','4'][i]);await p.click('#task form button');await p.click('#advance');
}
await p.click('.sectionTitle button');if([1368,390].includes(width))await p.screenshot({path:__dirname+'/map-'+width+'.png'});
await p.click('.link');assert.equal(await p.locator('#n9').getAttribute('aria-pressed'),'true');await p.click('#n7');await p.click('#go');assert.equal(await p.locator('article').count(),+await p.locator('#n7 small').textContent().then(s=>parseInt(s)));await p.click('.close');
if(width<700)await p.click('.pager button:last-child');await p.click('#n23');await p.click('.sub');await p.click('.close');
for(let k=0;k<5;k++){await p.locator('.filter').nth(k).click();await p.click('#menu');await p.click('nav button:last-child');assert.equal(await p.locator('article').count(),[466,248,94,7,117][k]);await p.fill('#q','no-such-id');assert.equal(await p.locator('article').count(),0);await p.click('.close')}
}}finally{await b.close()}})()




