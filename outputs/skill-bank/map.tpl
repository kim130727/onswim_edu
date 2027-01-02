body{width:min(1380px,95%)}main{grid-template-columns:minmax(0,1fr) 330px;gap:20px}.board{height:580px}h1{font-size:30px}.row{margin:20px 0}.row p{font-size:15px;margin-top:4px}.legend{gap:10px}.filter{border:1.5px solid;border-radius:8px;padding:0 15px;min-width:52px}.on{color:white;background:black;border-color:black}.skill{width:56px;height:56px;min-height:48px;font-size:22px;box-shadow:0 3px black}.skill b{font-size:15px;top:calc(100% + 6px);padding:1px 5px}.skill small{display:block;font:normal 13px/1.5 "Malgun Gothic",sans-serif;color:var(--grey)}.selected small{color:white}.skill.selected b{top:calc(100% + 11px);padding:3px 7px}.skill.selected:before{display:none}.skill.selected{outline-offset:4px}.skill.dim{background:white;border:2px dashed #bbb;color:#777;box-shadow:none}.track{bottom:14px;flex-direction:column;gap:0;font-size:16px;min-height:48px}.track:before{display:none}.track small{border-bottom:4px solid var(--color);padding:0 6px}.root{bottom:13%;font-size:14px;padding:5px 15px}.talk img{width:36%}.speech{font-size:15px}.tag{margin-bottom:4px}aside{gap:12px;padding:18px}.info h2{font-size:24px}#skills{flex:1}.sub{display:flex;justify-content:space-between;align-items:center;text-align:left;gap:8px;border-top:1px solid #ddd;font-size:15px;width:100%}.sub span{white-space:nowrap;font-size:14px;color:var(--grey)}#forward{display:flex;gap:12px;justify-content:space-between}#forward button{flex:1;border:1px solid;border-radius:8px;font-size:14px}.pager{display:none}footer{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px;color:var(--grey);margin:16px 0}footer button{text-decoration:underline}dialog{width:min(610px,94vw);max-height:85vh;overflow:auto}dialog input{width:100%;cursor:text;text-align:left;font-weight:400;padding:8px 10px;font-size:16px}article{padding:13px 0;border-bottom:1px solid #ddd}article small{display:block;color:var(--grey);overflow-wrap:anywhere}article em{color:#9a4900;font-size:13px}#items{max-height:52vh;overflow:auto}.empty{font-size:15px;color:#555}.board .skill:hover{z-index:3;opacity:1;outline:2px solid;outline-offset:4px}
@media(min-width:941px) and (max-width:1160px){main{grid-template-columns:minmax(0,1fr) 286px;gap:14px}.skill b,.track{font-size:13px}.skill{width:48px;height:48px;font-size:19px}.speech{font-size:14px}}
@media(max-width:940px){main{grid-template-columns:1fr}.talk{grid-row:auto}.legend{gap:6px}.filter{padding:0 8px}.row{flex-wrap:wrap}aside{grid-template-columns:1fr 1fr}#skills{grid-row:span 2}.track{font-size:14px}}
@media(max-width:700px){body{width:93%}.row{margin:10px 0;gap:5px}.row h1{font-size:23px}.row p{font-size:13px}.legend{width:100%;justify-content:space-between}.filter{flex:1;font-size:14px;padding:0 4px;min-width:0;min-height:44px}.pager{display:flex;background:white;border-bottom:1px solid #ddd}.pager button{flex:1;font-size:14px}.pager .current{box-shadow:inset 0 -3px black}.board{height:475px}.skill{width:45px;height:45px;min-height:45px;font-size:18px}.skill b{font-size:13px;top:calc(100% + 5px)}.skill small{font-size:12px}.track{font-size:14px;bottom:6px}.track small{font-size:12px;display:block}.root{bottom:13.5%;font-size:12px;padding:3px 10px}aside{display:flex;padding:14px;gap:9px}.talk{width:76px}.talk img{width:100%}.info p{margin-top:13px}.info h2{font-size:21px}.sub{font-size:15px}footer{display:block;font-size:13px}header{gap:6px}.skill.selected b{top:calc(100% + 9px);padding:1px 4px}}
@media(max-width:370px){.skill b,.track{font-size:12px}.track small{font-size:11px}.filter{font-size:13px}}
.link{font-size:14px;text-align:left;border-top:1px dashed var(--grey);width:100%;min-height:48px}.link span{color:var(--grey);margin-right:8px}
[hidden]{display:none!important}
body{width:min(1288px,95.4%);font-family:"Pretendard Variable",Pretendard,"Noto Sans KR","Malgun Gothic",sans-serif;color:var(--k);--sun:#ffda53}
header{height:71px;padding:0 16px;border-bottom:1px solid;position:relative;z-index:5}
header strong{font-size:26px;font-weight:950;letter-spacing:-.075em}
#menu{width:48px;display:grid;place-items:center;margin-right:-8px}
#drawer{position:absolute;top:62px;right:0;border:2px solid;box-shadow:3px 4px black;padding:8px;background:white;min-width:190px;height:auto;display:grid;gap:4px}
#drawer button{box-shadow:none;text-align:left;padding:0 14px}#drawer button:hover{background:#eee}
#drawer button[aria-current]{background:black;color:white}
#journey .hero{display:grid;grid-template-columns:47% 47%;column-gap:6%;grid-template-rows:1fr auto auto;gap:20px 6%;margin:48px 0 54px;align-items:center}
.hero h1{font-size:clamp(4rem,7vw,6rem);line-height:1.045;letter-spacing:-.085em;font-weight:1000;padding:.05em .11em;transform:skewX(-14deg);width:fit-content;-webkit-text-stroke:.024em}
.hero img{width:100%;aspect-ratio:5/4;object-fit:contain;object-position:center bottom;grid-column:2;grid-row:1/4;filter:none;align-self:end}
#daily{border-top:2px solid;padding:17px 0 4px}
#daily h2,.sectionTitle h2,.openHead h2{font-weight:850;font-size:23px;display:flex;align-items:center;justify-content:space-between}
#daily h2{padding-right:12px}
#daily h2 span{font-size:21px;letter-spacing:0}
#daily p,.openHead p{font-size:15px;margin:4px 0 14px}
#meter{height:16px;border:2px solid;background:white}
#meter div{height:100%;background:var(--k)}
#start{min-height:60px;border-radius:0;font-size:23px;font-weight:850;line-height:1.35}
#course{border-top:2px solid;padding:14px 0 30px}
.sectionTitle,.openHead{display:flex;align-items:center;justify-content:space-between;gap:10px}
.sectionTitle h2{gap:14px;font-size:25px}
.sectionTitle h2 small{font-size:15px;letter-spacing:-.04em;border-left:1px solid #aaa;line-height:1.1;padding-left:14px;font-weight:500;color:#505050}
.sectionTitle button,.openHead button{font-weight:700;font-size:16px;display:flex;gap:9px;align-items:center}
.sectionTitle button:hover,.openHead button:hover{text-decoration:underline}
#trail{position:relative;display:flex;justify-content:space-between;margin:8px 3% 0;padding-top:25px;isolation:isolate;--size:76px}
#roads{position:absolute;inset:0;z-index:-1;width:100%;height:100%;overflow:visible}
.stop{position:relative;display:flex;flex-direction:column;align-items:center;gap:12px;width:16%;background:transparent;min-width:0;justify-content:flex-start}
.stop:nth-of-type(even){margin-top:22px}
.stop .emblem{position:relative;width:var(--size);height:var(--size);border-radius:50%;display:grid;place-items:center;background:white;border:2px solid;box-shadow:0 4px var(--k)}
.emblem>svg{width:70%;height:70%;overflow:visible}
.emblem i{position:absolute;bottom:-2px;right:-6px;display:grid;place-items:center;background:black;color:white;border-radius:50%;height:26px;width:26px;border:2px solid white}
.emblem i svg{width:72%;height:72%}
.stop .label{display:flex;align-items:center;gap:8px;font-size:18px;letter-spacing:-.055em;font-weight:800;white-space:nowrap}
.stop .label small{font-size:14px;font-weight:600;color:#555;letter-spacing:0}
.stop.future{color:#64676c}.future .emblem{background:#f7f7f7;border-color:#909296;box-shadow:0 3px #aaa}.future i{background:#64676c}
.currentStop .emblem{background:var(--sun);outline:2px solid;outline-offset:4px;box-shadow:0 5px}
.currentStop .label{background:linear-gradient(transparent 60%,var(--sun) 60%);padding:0 4px}
.emblem b{position:absolute;bottom:calc(100% + 17px);background:black;color:white;font-size:14px;padding:4px 13px;border-radius:6px;white-space:nowrap}
.emblem b:after{content:"";position:absolute;top:99%;left:calc(50% - 6px);border:6px solid transparent;border-top:7px solid black}
.currentStop .emblem:after{content:'';position:absolute;right:-33px;top:-20px;width:34px;height:32px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 35 32' fill='none' stroke='black' stroke-linecap='round' stroke-width='3'%3E%3Cpath d='M3 14L7 2M11 20L24 7M17 28L32 25'/%3E%3C/svg%3E") no-repeat}
.openHead{border:1px solid #ccc;padding:21px 24px;margin:10px 0 0}.openHead p{margin:5px 0}
#library h3{margin:20px 0 12px}
#grades{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:28px}
#grades button{border:1px solid #ccc;padding:12px;font-size:18px;display:flex;justify-content:space-between;align-items:center;text-align:left}
#grades b{font-size:50px;font-weight:950;color:#ccc;line-height:1}
#grades button:hover{border-color:black}
#task{max-width:460px}#task input{width:110px;text-align:center;font-size:20px;margin-right:8px}#task p{font-size:18px;color:var(--k)}
#task .eg{font-size:14px;color:var(--grey);margin-top:0}
#task .feedback{font-size:16px}
#task .pile{display:inline-block;border:1px solid;border-radius:7px;padding:5px;margin:3px}
#task .bar{align-items:start}#task h2{font-size:24px}
.mini{display:none}
@media(max-width:980px){#trail{--size:64px;margin-inline:1%}.stop .label{font-size:16px;gap:4px}.stop .label small{font-size:12px}#journey .hero{margin:28px 0 36px;gap:15px 6%}.hero h1{font-size:7vw}#daily{padding-top:10px}#daily p{margin:2px 0 10px}#start{min-height:52px}#grades b{font-size:34px}}
@media(max-width:759px){
body{width:92%}header{height:56px;padding:0 4px}header strong{font-size:21px}#drawer{top:51px}
#journey .hero{grid-template-columns:38% 60%;gap:14px 2%;margin:24px 0 30px}.hero img{grid-row:1;grid-column:2}.hero h1{font-size:clamp(42px,12vw,72px);padding:0 .04em}
#daily,#start{grid-column:1/-1}#daily h2,.openHead h2,#daily h2 span{font-size:18px}#daily p,.openHead p{font-size:14px}#daily h2{padding:0}#meter{height:13px}#start{font-size:19px}
#course{padding:5px 0 18px}.sectionTitle h2{font-size:19px;gap:9px}.sectionTitle h2 small{font-size:13px;padding-left:9px}.sectionTitle button,.openHead button{font-size:14px;gap:5px}
#trail{--size:clamp(45px,13vw,60px);margin:0;padding-top:25px}
.stop{width:18%;gap:10px}.stop:nth-of-type(even){margin-top:31px}
.stop .label{font-size:14px;flex-direction:column;gap:0;line-height:1.4}.stop .label small{font-size:11px}.full{display:none}.mini{display:inline}
.emblem i{width:20px;height:20px;right:-5px;bottom:-4px}
.emblem b{font-size:12px;padding:3px 9px;bottom:calc(100% + 14px)}
.currentStop .emblem{outline-offset:2px}.currentStop .emblem:after{width:20px;height:21px;top:-10px;right:-14px}
.openHead{padding:14px;gap:4px}.openHead button{flex:none}.openHead p{font-size:13px}#grades{gap:6px}#grades button{justify-content:center;font-size:14px;padding:8px 0}#grades b{display:none}#library h3{font-size:16px}
}
@media(max-width:370px){.sectionTitle h2 small{display:none}.stop .label{font-size:12px}.hero h1{font-size:11.5vw}.openHead{padding:9px}.openHead p{font-size:12px}}
</style>
<header><strong>온쉼에듀</strong><button id=menu aria-label="메뉴" aria-expanded=false aria-controls=drawer onclick="menuToggle()"><svg viewBox="0 0 30 30" width=30 height=30 stroke="currentColor" stroke-width=2.8><path d="M3 6H28M3 15H28M3 24H28"/></svg></button>
<nav id=drawer hidden><button id=homeTab onclick="switchView(true)" aria-current=page>오늘의 수학</button><button id=mapTab onclick="switchView(false)">전체 스킬 트리</button><button onclick="menuToggle(false);allItems()">문항 찾기</button></nav></header>
<div id=journey>
<div class=hero><h1>오늘의<br>수학</h1><img src="GROUP_IMAGE" alt="">
<div id=daily><h2>오늘의 학습 목표 <span id=score></span></h2><p>서로 다른 5문제 맞히기</p><div id=meter role=progressbar aria-label="오늘의 학습 목표" aria-valuemin=0 aria-valuemax=5><div></div></div></div>
<button class=primary id=start></button></div>
<div id=course><div class=sectionTitle><h2>나의 스킬 트리 <small>나눗셈 모험</small></h2><button onclick="switchView(false)">전체 지도 <span aria-hidden=true>↗</span></button></div>
<div id=trail></div></div>
<div id=library><div class=openHead><div><h2>공개 문제</h2><p>클래스 가입 없이 바로 풀어요.</p></div><button onclick="grade='';allItems()">문항 찾기　→</button></div><h3>학년 고르기</h3><div id=grades></div></div>
</div>
<dialog id=task aria-labelledby=question></dialog><div id=catalog hidden>
<div class=row><div><h1>수학 스킬 트리</h1><p id=summary></p></div><div class=legend id=filters></div></div>
<main><section class=box><div class=pager id=pager></div><div class=board id=board></div></section>
<aside id=side class=box><div class=talk><img src="TUTOR" alt=""><div class=speech id=tip></div></div><div class=info id=info></div><div id=skills></div><button class=primary id=go></button><div id=forward></div></aside></main>
<footer><span id=caption></span><button id=review onclick="review()">분류 검토</button></footer></div>
<dialog id=dlg aria-labelledby=title></dialog>
<script>
const [stages,pending]=BANK_DATA;
const $=x=>document.getElementById(x),dlg=$('dlg'),esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const palette=['#87e4bf','#ffd65c','#bfa8fa','#91d2ff','#ffb38e','#f4a9ca'],mobile=matchMedia('(max-width:700px)');
const routes=[...new Set(stages.map(s=>s.route))],all=stages.flatMap(s=>s.items),flagged=all.filter(r=>r[4]);
let grade='',idx=6,page=0;
const filter=a=>a.filter(r=>!grade||r[1]===grade), stageItems=i=>filter(stages[i].items),route=i=>Math.floor(i/4);
const names=a=>[...new Set(a.map(r=>r[2]))];
const links=[[0,4],[1,5],[6,9],[12,16],[13,19],[17,21],[18,22]];
function resetMap(){grade='';pick(6)}
function setGrade(g){grade=g;if(!stageItems(idx).length){const i=stages.findIndex((s,i)=>stageItems(i).length);if(i>=0)idx=i}pick(idx)}
function changePage(p){let first=stages.findIndex((s,i)=>Math.floor(i/12)===p&&stageItems(i).length);pick(first<0?p*12:first)}
function pick(i){idx=i;page=Math.floor(i/12);draw()}
function draw(){
 const items=filter(all),g=route(idx),s=stages[idx],a=stageItems(idx);
 $('summary').textContent=routes.length+'개 경로 · '+stages.length+'개 단계 · '+names(items).length+'개 세부 스킬 · '+items.length+'문항';
 $('filters').innerHTML=['',...new Set(all.map(r=>r[1]).sort())].map(k=>'<button class="filter '+(grade===k?'on':'')+'" aria-pressed="'+(k===grade)+'" onclick="setGrade(&quot;'+esc(k)+'&quot;)">'+(k?esc(k)+'학년':'전체')+'</button>').join('');
 $('pager').innerHTML=['수와 연산','도형 · 측정 · 자료'].map((v,k)=>'<button class="'+(k===page?'current':'')+'" onclick="changePage('+k+')">'+v+'</button>').join('');
 const n=mobile.matches?3:6, start=mobile.matches?page*3:0;
 let lines='',buttons='';
 function line(d,c,on=true){return '<path d="'+d+'" fill="none" stroke="'+(on?c:'#ccd0d5')+'" stroke-width="'+(on?5:2)+'" stroke-dasharray="'+(on?'none':'4 5')+'" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>'}
 for(let k=0;k<n;k++){
  let j=start+k,x=100*(k+.5)/n,c=palette[j],count=filter(stages.slice(j*4,j*4+4).flatMap(s=>s.items)).length;
  let X=x*10;
  lines+=line('M500 840 H'+X+' V695',c,count);
  buttons+='<button class=track style="left:'+x+'%;--color:'+c+'" onclick="pick('+j*4+')">'+esc(routes[j])+'<small>'+count+'문항</small></button>';
  for(let l=0;l<4;l++){
   let i=j*4+l,y=69-l*20.5,b=stageItems(i),v=stages[i];
   if(l)lines+=line('M'+X+' '+(y*10+205)+'V'+y*10,c,b.length&&stageItems(i-1).length);
   buttons+='<button class="skill '+(i===idx?'selected ':'')+(b.length?'':'dim')+'" id="n'+i+'" style="top:'+y+'%;left:'+x+'%;--color:'+c+'" aria-pressed="'+(i===idx)+'" onclick="pick('+i+')">'+esc(v.icon)+'<b>'+esc(v.name)+'<small>'+(b.length?b.length+'문항':'해당 없음')+'</small></b></button>';
  }
 }
 for(const [a,b] of links){
  if(route(a)<start||route(b)>=start+n||!stageItems(a).length||!stageItems(b).length)continue;
  const x=1000*(route(a)-start+.5)/n,y=690-a%4*205,Y=690-b%4*205,w=1000/n;
  lines+='<path d="M'+x+' '+y+' C'+(x+w*.65)+' '+y+' '+(x+w*.35)+' '+Y+' '+(x+w)+' '+Y+'" fill="none" vector-effect="non-scaling-stroke" stroke="'+([a,b].includes(idx)?'#333':'#aab1ba')+'" stroke-width="2" stroke-dasharray="3 5"/>';
 }
 $('board').innerHTML='<svg class=routes viewBox="0 0 1000 1000" preserveAspectRatio="none">'+lines+'</svg>'+buttons+'<div class=root>수학 <span>★</span> 시작</div>';
 $('side').style.setProperty('--color',palette[g]);$('tip').textContent=!a.length?'다른 학년도 살펴볼까?':['수와 계산을 차근차근 익혀 볼까?','곱셈과 나눗셈을 연결해 볼까?','분수와 소수를 함께 살펴볼까?','도형의 특징을 찾아볼까?','어떤 단위로 재면 좋을까?','자료에서 어떤 규칙이 보이니?'][g];
 $('info').innerHTML='<div class=tag>'+esc(s.route)+' · '+(idx%4+1)+'단계</div><h2>'+esc(s.name)+'</h2><p>'+(a.length?names(a).length+'개 세부 스킬 · '+a.length+'문항':'선택한 학년에 등록된 문항이 없어요.')+'</p>';
 $('skills').innerHTML=names(a).map((v,k)=>'<button class=sub onclick="skill('+k+')">'+esc(v)+'<span>'+a.filter(r=>r[2]===v).length+'　›</span></button>').join('');
 for(const pair of links)if(pair.includes(idx)&&a.length){
  const target=pair.find(v=>v!==idx);
  if(stageItems(target).length)$('skills').innerHTML+='<button class=link onclick="pick('+target+')"><span>연결 스킬</span>'+esc(stages[target].name)+' ↗</button>'
 }
 $('go').innerHTML=(a.length?'문항 '+a.length+'개 보기':'전체 학년 보기')+'<span>→</span>';$('go').onclick=()=>a.length?listing(s.name,a):setGrade('');
 $('forward').innerHTML=[-1,1].map(d=>{let i=idx+d;while(route(i)===g&&!stageItems(i).length)i+=d;return route(i)===g?'<button onclick="pick('+i+')">'+(d<0?'← 이전 단계':'다음 단계 →')+'</button>':''}).join('');
 $('caption').textContent='아래에서 위로 읽는 추천 순서예요. 점선은 다른 경로의 연결 스킬을 가리켜요. '+(pending.length?'분류 대기 '+pending.length+'건':'');
 $('review').textContent='분류 검토 · '+(flagged.length+pending.length)+'건'
}
function skill(k){let a=stageItems(idx),v=names(a)[k];listing(v,a.filter(r=>r[2]===v))}
function allItems(){listing('문항 찾기',filter(all))}
function review(){listing('분류 검토',[...flagged,...pending.map(r=>[r.problem_id,r.grade,'검토 대기',r.title,r.note])])}
function listing(t,a){
 dlg.innerHTML='<div class=bar><h2 id=title>'+esc(t)+'</h2><button class=close aria-label="닫기" onclick="dlg.close()">×</button></div><input type=search id=q aria-label="문항 검색" placeholder="제목, 스킬 또는 문항 ID 검색"><p id=count></p><div id=items></div>';
 function render(){let word=$('q').value.trim().toLowerCase(),result=a.filter(r=>r.join(' ').toLowerCase().includes(word));$('count').textContent=result.length+'문항';$('items').innerHTML=result.map(([id,g,v,t,n])=>'<article><small>'+esc(g)+'학년 · '+esc(v)+'</small><b>'+esc(t)+'</b><small>'+esc(id)+'</small>'+(n?'<em>'+esc(n)+'</em>':'')+'</article>').join('')||'검색 결과가 없어요.';$('items').scrollTop=0}
 $('q').oninput=render;render();dlg.showModal()
}
mobile.addEventListener('change',draw);draw()
const pathSteps=[
 ['똑같이 나누기','사탕을 똑같이 나눠서 한 명이 몇 개씩 받는지 알아봐요.','사탕 12개를 4명에게 똑같이 나눠 주면 한 명이 몇 개씩 받나요?',3,'개','네 묶음에 사탕이 몇 개씩 있는지 세어 봐요.','12 ÷ 4 = 3이므로 한 명이 3개씩 받아요.'],
 ['곱셈과 연결하기','곱셈을 이용해 나눗셈을 풀어요.','5 × 3 = 15예요. 15 ÷ 5는 얼마일까요?',3,'','5를 몇 번 더하면 15가 될까요?','5 × 3 = 15이므로 15 ÷ 5 = 3이에요.'], [ '몫 구하기','한 묶음에 몇 개씩 들어가는지 식으로 구해 봐요.','24 ÷ 6의 몫은 얼마인가요?',4,'','6에 어떤 수를 곱하면 24가 될까요?','6 × 4 = 24이므로 몫은 4예요.'],
 ['나머지 찾기','똑같이 나눠 주고 남은 수를 찾아봐요.','사탕 17개를 5명에게 똑같이 최대한 많이 나눠 주면 몇 개가 남나요?',2,'개','한 명에게 3개씩 주면 총 15개를 나눠 줘요.','17개에서 15개를 나눠 주면 2개가 남아요.'],
 ['모두 탈 차의 수 구하기','남은 사람까지 모두 탈 수 있게 차를 준비해요.','한 대에 5명씩 탈 수 있어요. 17명이 모두 타려면 차가 적어도 몇 대 필요할까요?',4,'대','차 3대에는 15명이 탈 수 있어요. 남은 두 사람은 어떻게 할까요?','15명이 차 3대에 타고 남은 2명도 타려면 한 대가 더 필요해요.']
];
let step=3,helped=false;
const task=$('task');
function menuToggle(open=$('drawer').hidden){
 $('drawer').hidden=!open;$('menu').setAttribute('aria-expanded',String(open))
}
document.addEventListener('click',e=>{if(!e.target.closest('header'))menuToggle(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')menuToggle(false)});
function switchView(home){
 menuToggle(false);$('journey').hidden=!home;$('catalog').hidden=home;
 for(const [id,on] of [['homeTab',home],['mapTab',!home]]){if(on)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current')}
 if(home)connect();else draw();window.scrollTo(0,0)
}
const art=[
 '<rect x="5" y="11" width="23" height="36" rx="11"/><rect x="32" y="11" width="23" height="36" rx="11"/><g fill="currentColor"><circle cx="16" cy="22" r="3"/><circle cx="16" cy="35" r="3"/><circle cx="43" cy="22" r="3"/><circle cx="43" cy="35" r="3"/></g>',
 '<g stroke-width="4"><path d="M8 14L24 30M8 30L24 14M32 38H54"/><circle cx="43" cy="27" r="1.5" fill="black"/><circle cx="43" cy="49" r="1.5" fill="black"/></g><path d="M24 8Q43 4 50 16l-1-9m1 9-9-1M32 51Q12 54 8 39l-2 8m2-8 9 2"/>',
 '<path stroke-width="6" d="M11 30H49"/><g fill="black"><circle cx="30" cy="14" r="4"/><circle cx="30" cy="46" r="4"/></g>',
 '<path fill="white" stroke-width="3.5" d="M31 5L38 21 56 23 43 36 46 54 30 45 14 54 17 36 4 23 23 21Z"/><path d="M25 30v3m10-3v3m-7 4q3 3 6 0"/>',
 '<path d="M14 53V9Q23 4 33 10T52 10V35Q44 40 33 34T14 34"/><path fill="currentColor" d="M15 9Q23 5 26 8V20L15 21ZM26 20L39 24V36L26 32ZM39 12Q46 15 52 10V23L39 24Z"/><path d="M6 54q8-3 17 0"/>'
];
const shortNames=['나누기','곱셈 연결','몫','나머지','응용'],longNames=['똑같이 나누기','곱셈과 연결하기','몫 구하기','나머지 찾기','나머지 활용'];
function journey(){
 const done=step===5;
 $('score').textContent=step+' / 5';$('meter').setAttribute('aria-valuenow',step);$('meter').firstElementChild.style.width=step*20+'%';
 $('start').textContent=done?'오늘의 학습 완료 · 결과 보기':'이어 풀기';
 $('start').onclick=done?finish:question;
 $('trail').innerHTML='<svg id=roads aria-hidden=true></svg>'+pathSteps.map((r,i)=>{
 const past=i<step,live=i===step;
 const status=past?'완료':live?'지금 도전':'다음 도전';
 const stamp=live?'<b>지금 여기!</b>':'<i><svg viewBox="0 0 20 20" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none">'+(past?'<path d="M4 10l4 4 8-9"/>':'<rect x="4" y="9" width="12" height="9" rx="2"/><path d="M6 9V6a4 4 0 0 1 8 0v3"/>')+'</svg></i>';
 return '<button class="stop '+(past?'cleared':live?'currentStop':'future')+'" aria-label="'+(i+1)+'단계 '+longNames[i]+' '+status+'" onclick="visit('+i+')"><span class=emblem><svg aria-hidden=true viewBox="0 0 60 60" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linejoin="round" stroke-linecap="round">'+art[i]+'</svg>'+stamp+'</span><span class=label><small>0'+(i+1)+'</small><span class=full>'+longNames[i]+'</span><span class=mini>'+shortNames[i]+'</span></span></button>'
 }).join('');
 connect()
}
function connect(){
 const r=$('trail').getBoundingClientRect();if(!r.width)return;
 const dots=Array.from(document.querySelectorAll('.emblem'),el=>{let a=el.getBoundingClientRect();return [a.x+a.width/2-r.x,a.y+a.height/2-r.y]});
 $('roads').innerHTML=dots.slice(1).map(([x,y],i)=>{
 const [a,b]=dots[i],m=(x+a)/2;
 return '<path d="M'+a+' '+b+' C'+m+' '+b+' '+m+' '+y+' '+x+' '+y+'" fill="none" stroke="'+(i<step?'#111':'#919191')+'" stroke-width="3" stroke-linecap="round" '+(i<step?'':'stroke-dasharray="5 7"')+'/>'
 }).join('')
}
function visit(i){
 if(i===step)return question();
 const r=pathSteps[i],past=i<step;
 task.innerHTML='<div class=bar><h2 id=question>'+longNames[i]+'</h2><button class=close aria-label="닫기" onclick="task.close()">×</button></div><p class=eg>'+(i+1)+'단계 · '+(past?'완료한 예시 문제':'다음 도전')+'</p><p>'+(past?r[2]:r[1])+'</p><p>'+(past?r[6]:longNames[step]+' 단계를 마치면 열려요.')+'</p><button class=primary onclick="task.close()">'+(past?'돌아가기':'확인')+'</button>';task.showModal()
}
function finish(){
 task.innerHTML='<h2 id=question>나눗셈 모험을 마쳤어요!</h2><p>나머지를 구하고, 남은 사람까지 모두 타려면 차가 몇 대 필요한지 알아봤어요.</p><p class=eg>5개 예시 문항 · 실제 학습 기록에 반영되지 않아요.</p><button class=primary onclick="task.close();switchView(false)">전체 스킬 트리 보기</button><button class=outline onclick="step=0;helped=false;journey();task.close()">첫 단계부터 다시 해보기</button>';task.showModal()
}
$('grades').innerHTML=['',...new Set(all.map(r=>r[1]).sort())].map(g=>'<button onclick="setGrade(&quot;'+esc(g)+'&quot;);switchView(false)">'+(g?esc(g)+'학년':'전체')+'<b aria-hidden=true>'+(g?esc(g):'Σ')+'</b></button>').join('');
window.addEventListener('resize',connect);
document.fonts.ready.then(connect);
function question(){
 const s=pathSteps[step];task.innerHTML='<div class=bar><h2 id=question>'+s[0]+'</h2><button class=close aria-label="닫기" onclick="task.close()">×</button></div><p class=eg>나눗셈 모험 · '+(step+1)+'단계 · 예시 문제</p><p>'+s[2]+'</p><form><input type=number min=0 required inputmode=numeric aria-label="답" autofocus> '+s[4]+'<div id=assist></div><p class=feedback role=status id=feedback></p><button class=primary>확인하기</button></form><button class=outline onclick="hint()">힌트 보기</button>';
 task.querySelector('form').onsubmit=e=>{e.preventDefault();if(task.querySelector('input').valueAsNumber!==s[3]){if(step===4&&task.querySelector('input').valueAsNumber===3){$('feedback').textContent='3대에 몇 명까지 탈 수 있을까요?';helped=true}else hint();return}
 task.innerHTML='<h2 id=question>정답이에요!</h2><p>'+s[6]+'</p><p class=eg>'+(helped?'힌트와 함께 풀었어요.':'혼자 풀었어요.')+'</p><button class=primary id=advance onclick="task.close()">'+(step===4?'모험 마치기':'다음 단계로 →')+'</button>';
 step++;helped=false;journey()
 };if(helped)hint();task.showModal()
}
function hint(){helped=true;$('feedback').textContent=pathSteps[step][5];if(step===0)$('assist').innerHTML='<br>'+('<span class=pile>●●●</span>').repeat(4)}
task.onclose=()=>{if(journey.hidden)return;$('start').focus({preventScroll:true});window.scrollTo(0,0)};
journey();
</script></html>




