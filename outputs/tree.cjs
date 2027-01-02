const fs=require('fs'),{chromium}=require(process.cwd()+'/apps/mobile/node_modules/playwright');
const [t,s]=fs.readFileSync('apps/mobile/src/assets/openPeepsPresets.ts','utf8').split('\n').filter(l=>l.startsWith('export const OPEN_PEEP')).map(l=>JSON.parse(l.split(' = ')[1].split('];')[0]+']'));
const face=p=>'data:image/svg+xml;base64,'+Buffer.from(p.faces.happy.replace(/fill="#(?!000|fff)[a-f0-9]{6}"/gi,'fill="#fff"')).toString('base64');
const dir='outputs/math-tree/';
fs.writeFileSync(dir+'index.html',fs.readFileSync('outputs/tree.tpl','utf8').replace('TUTOR',face(t[0])).replace('STUDENT',face(s[0])).replace('TOKENS',fs.readFileSync('packages/student-renderer/src/tokens.css','utf8').match(/--mm-color-(?:primary|text-primary|text-secondary): [^;]+;/g).slice(0,3).join(' ')));
(async()=>{let b=await chromium.launch();try{let p=await b.newPage();p.on('pageerror',console.error);
for(let width of [1368,390,320,768,1024,1440]){
await p.setViewportSize({width,height:844});await p.goto(require('url').pathToFileURL(process.cwd()+'/'+dir+'index.html').href);
console.log(width,await p.evaluate(()=>[document.body.scrollWidth,document.body.scrollHeight,document.querySelector('.primary').getBoundingClientRect().bottom]));
if([1368,390].includes(width))await p.screenshot({path:dir+width+'.png',fullPage:true});
if(await p.locator('.primary').evaluate(e=>getComputedStyle(e).backgroundColor)!=='rgb(0, 0, 0)')throw Error('primary');await p.click('#toggle');await p.click('[data-i="0"]');await p.click('#record');await p.keyboard.press('Escape');await p.click('[data-i="1"]');await p.click('.primary');await p.fill('input','3');await p.click('#check');await p.click('#help');await p.click('#back');await p.fill('input','3');await p.click('#check');await p.fill('input','15');await p.click('#check');await p.fill('input','4');await p.click('#check');await p.click('#done')
}}finally{await b.close()}})()

