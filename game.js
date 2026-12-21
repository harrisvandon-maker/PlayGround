(() => {
'use strict';

const $ = id => document.getElementById(id);
const canvas = $('spaceCanvas');
const ctx = canvas.getContext('2d');

const weaponTypes = {
  kinetic: { name:'Kinetic array', cost:2, damage:34, color:'#65dfe2', speed:1.15 },
  plasma: { name:'Plasma lance', cost:3, damage:48, color:'#b092ff', speed:.92 },
  gravity: { name:'Gravimetric coil', cost:4, damage:40, color:'#e2b26c', speed:.78 }
};

let scrap=5, shields=2, turn=1, phase='build', selectedWeapon='kinetic', selectedTarget='ares';
let activeWeapon=0, angleOffset=0, launchPower=18, busy=false, soundOn=true;
let weapons=[], projectiles=[], impacts=[], width=0, height=0, cx=0, cy=0, scale=1;
const shotsThisTurn = new Set();

function initialBodies(){
  return [
    {id:'vesper',kind:'player',name:'Vesper',radius:118,angle:-.15,speed:.38,r:24,health:100,kindLabel:'CLASS M',color:'#55bdc7'},
    {id:'ares',kind:'enemy',name:'Ares',radius:58,angle:.62,speed:.7,r:15,health:100,kindLabel:'BARREN',color:'#d47467'},
    {id:'cygnus',kind:'enemy',name:'Cygnus',radius:178,angle:2.18,speed:.42,r:18,health:100,kindLabel:'GAS GIANT',color:'#7e91d3'},
    {id:'nyx',kind:'enemy',name:'Nyx',radius:220,angle:4.42,speed:.34,r:13,health:100,kindLabel:'ICE WORLD',color:'#a6a9d5'}
  ];
}
let bodies=initialBodies();

function aliveEnemies(){return bodies.filter(b=>b.kind==='enemy'&&b.health>0)}
function player(){return bodies.find(b=>b.kind==='player')}
function getBody(id){return bodies.find(b=>b.id===id)}

function resize(){
  const rect=canvas.getBoundingClientRect();
  const dpr=window.devicePixelRatio||1;
  canvas.width=Math.round(rect.width*dpr); canvas.height=Math.round(rect.height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  width=rect.width; height=rect.height; cx=width*.5; cy=height*.52;
  scale=Math.min(width/520,height/430);
  updatePositions();
}

function updatePositions(){
  for(const b of bodies){
    const orbitX=b.radius*scale, orbitY=orbitX*.58;
    b.x=cx+Math.cos(b.angle)*orbitX;
    b.y=cy+Math.sin(b.angle)*orbitY;
  }
}

function screenBody(b){return b}
function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}

function setPhase(p){phase=p;renderUI()}
function setEvent(text){$('eventLog').innerHTML='<span class="log-signal">▸</span> '+text}
let toastTimer;
function showToast(text){const el=$('toast');el.textContent=text;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),1800)}

function selectTarget(id){if(getBody(id)?.health>0){selectedTarget=id;renderUI()}}

function simulatePath(target,type){
  const source=player(), w=weaponTypes[type];
  const dx=target.x-source.x, dy=target.y-source.y;
  const base=Math.atan2(dy,dx)+angleOffset*Math.PI/180;
  const dist=Math.hypot(dx,dy);
  const speed=launchPower*w.speed;
  let x=source.x+(source.kind==='player'?Math.cos(source.angle)*source.r:0);
  let y=source.y+(source.kind==='player'?Math.sin(source.angle)*source.r:0);
  let vx=Math.cos(base)*speed, vy=Math.sin(base)*speed;
  const path=[];
  let hit=false;
  for(let i=0;i<260;i++){
    const sx=cx-x, sy=cy-y;
    const d2=Math.max(600,sx*sx+sy*sy);
    const pull=(type==='gravity'?3600:700)/d2;
    vx+=sx*Math.sqrt(d2)*0.000012*pull; vy+=sy*Math.sqrt(d2)*0.000012*pull;
    x+=vx*.58; y+=vy*.58;
    if(i%2===0)path.push({x,y});
    if(Math.hypot(x-target.x,y-target.y)<target.r+5){hit=true;break}
    if(x<-30||x>width+30||y<-30||y>height+30)break;
  }
  if(!hit&&path.length)path.push({x:target.x,y:target.y,miss:true});
  return {path,hit};
}

function currentWeapon(){return weapons[activeWeapon]||null}

function renderUI(){
  $('turnLabel').textContent='CYCLE '+String(turn).padStart(2,'0');
  $('scrapCount').textContent=String(scrap).padStart(2,'0');
  $('healthText').textContent=player().health+'%';
  $('healthBar').style.width=player().health+'%';
  $('shieldText').textContent=shields;
  $('weaponCount').textContent=weapons.length+' / 3';
  $('hostileCount').textContent=String(aliveEnemies().length).padStart(2,'0');
  $('hardpointDots').innerHTML=Array.from({length:3},(_,i)=>'<i class="'+(i<weapons.length?'filled':'')+'"></i>').join('');

  const enemyList=$('enemyList'); enemyList.innerHTML='';
  for(const b of bodies.filter(x=>x.kind==='enemy')){
    const item=document.createElement('button');item.className='enemy-item'+(selectedTarget===b.id?' selected':'')+(b.health<=0?' destroyed':'');item.innerHTML=`<span class="enemy-orb" style="--enemy:${b.color}"></span><span class="enemy-meta"><b>${b.name}</b><small>${b.kindLabel}</small></span><span class="enemy-health">${b.health}%</span>`;
    item.onclick=()=>selectTarget(b.id);enemyList.appendChild(item);
  }

  const targetChoices=$('targetChoices'); targetChoices.innerHTML='';
  for(const b of aliveEnemies()){
    const btn=document.createElement('button');btn.className='target-choice'+(selectedTarget===b.id?' selected':'');btn.innerHTML=`<span class="target-dot" style="--enemy:${b.color}"></span><span><b>${b.name}</b><small>${b.health}% integrity</small></span>`;btn.onclick=()=>selectTarget(b.id);targetChoices.appendChild(btn);
  }

  document.querySelectorAll('.weapon-card').forEach(card=>card.classList.toggle('selected',card.dataset.weapon===selectedWeapon));
  $('selectedCost').textContent=weaponTypes[selectedWeapon].cost;
  $('deployBtn').disabled=phase!=='build'||busy||weapons.length>=3||scrap<weaponTypes[selectedWeapon].cost;

  const target=getBody(selectedTarget); if(target&&target.health>0){
    $('targetSummary').innerHTML=`<span class="target-dot" style="--enemy:${target.color}"></span><div><small>LOCKED TARGET</small><b>${target.name}</b></div><strong>${target.health}%</strong>`;
  }

  const fireChoices=$('weaponFireChoices'); fireChoices.innerHTML='';
  weapons.forEach((w,i)=>{const t=weaponTypes[w.type],b=document.createElement('button');b.className='fire-choice'+(activeWeapon===i?' selected':'')+(shotsThisTurn.has(i)?' spent':'');b.textContent=t.name;b.onclick=()=>{if(!shotsThisTurn.has(i)){activeWeapon=i;renderUI()}};fireChoices.appendChild(b)});
  const w=currentWeapon(); if(w)$('aimWeaponName').textContent=weaponTypes[w.type].name+' · '+(shotsThisTurn.has(activeWeapon)?'fired':'ready');

  $('buildControls').classList.toggle('hidden',phase!=='build');
  $('aimControls').classList.toggle('hidden',phase!=='aim');
  $('enemyControls').classList.toggle('hidden',phase!=='enemy');
  $('gameOverControls').classList.toggle('hidden',phase!=='over');
  $('fireBtn').disabled=busy||phase!=='aim'||!w||shotsThisTurn.has(activeWeapon);

  if(phase==='build'){ $('phaseEyebrow').textContent='PREPARE YOUR DEFENSES';$('phaseTitle').textContent='Build your arsenal';$('phasePill').textContent='BUILD PHASE';$('phaseStep').textContent='01 / 03'; }
  if(phase==='aim'){ $('phaseEyebrow').textContent='FIRING CONTROL';$('phaseTitle').textContent='Acquiring target';$('phasePill').textContent='AIM PHASE';$('phaseStep').textContent='02 / 03'; }
  if(phase==='enemy'){ $('phaseEyebrow').textContent='HOSTILE CONTACT';$('phaseTitle').textContent='Orbit shift in progress';$('phasePill').textContent='ENEMY TURN';$('phaseStep').textContent='03 / 03'; }
  if(phase==='over'){
    const won=!aliveEnemies().length;$('gameOverIcon').textContent=won?'✦':'×';$('gameOverTitle').textContent=won?'Sector secured':'Vesper lost';$('gameOverCopy').textContent=won?'All hostile worlds have been neutralized. The solar frontier is secure.':'Planetary integrity reached zero. Rebuild your defense and try another orbit.';
  }

  const targetBody=getBody(selectedTarget); $('rangeLabel').textContent=targetBody&&targetBody.health>0?Math.round(distance(player(),targetBody))+' AU':'—';
}

function drawOrbit(b){ctx.save();ctx.strokeStyle='#2a3850';ctx.lineWidth=1;ctx.setLineDash(b.kind==='player'?[]:[2,5]);ctx.beginPath();ctx.ellipse(cx,cy,b.radius*scale,b.radius*.58*scale,0,0,Math.PI*2);ctx.stroke();ctx.restore()}

function drawSun(){ctx.save();ctx.shadowColor='#e8b06a';ctx.shadowBlur=28;const g=ctx.createRadialGradient(cx,cy,2,cx,cy,28);g.addColorStop(0,'#fff1ad');g.addColorStop(.24,'#e9b66a');g.addColorStop(.7,'#9d6335');g.addColorStop(1,'#4b3022');ctx.fillStyle=g;ctx.beginPath();ctx.arc(cx,cy,20*scale,0,Math.PI*2);ctx.fill();ctx.restore()}

function drawBody(b){ctx.save();ctx.shadowColor=b.color;ctx.shadowBlur=b.health>0?15:3;const g=ctx.createRadialGradient(b.x-b.r*.3,b.y-b.r*.35,1,b.x,b.y,b.r);g.addColorStop(0,b.kind==='enemy'?'#f1d2b1': '#b3eff0');g.addColorStop(.35,b.color);g.addColorStop(1,'#15192a');ctx.globalAlpha=b.health>0?1:.22;ctx.fillStyle=g;ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle=b.kind==='player'?'#75dde0':'#d69a8f';ctx.lineWidth=1;ctx.stroke();ctx.restore();if(b.kind==='enemy'&&b.health>0){ctx.fillStyle='#f1f5ff';ctx.font='9px DM Mono, monospace';ctx.textAlign='center';ctx.fillText(b.name.toUpper(),b.x,b.y+b.r+14)}}

function draw(){
  ctx.clearRect(0,0,width,height);
  ctx.save();ctx.fillStyle='#8da0bc';for(let i=0;i<90;i++){const x=(i*137.51%width),y=(i*83.13%height);ctx.globalAlpha=.12+(i%5)*.07;ctx.fillRect(x,y,i%3===0?1.5:.7,.7)}ctx.restore();
  for(const b of bodies){if(b.kind!=='player')drawOrbit(b)}drawOrbit(player());drawSun();
  for(const b of bodies)drawBody(b);
  ctx.save();ctx.strokeStyle='#64d9dc';ctx.setLineDash([4,5]);ctx.lineWidth=1;ctx.globalAlpha=.7;
  for(const shot of projectiles){if(shot.path.length){ctx.beginPath();for(let i=0;i<shot.index&&i<shot.path.length;i++){const p=shot.path[i];i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)}ctx.stroke()}}
  ctx.restore();
  for(const shot of projectiles){const p=shot.path[Math.min(shot.index,shot.path.length-1)];if(p){ctx.save();ctx.fillStyle=shot.color;ctx.shadowColor=shot.color;ctx.shadowBlur=10;ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);ctx.fill();ctx.restore()}}
  for(const imp of impacts){ctx.save();ctx.strokeStyle=imp.color;ctx.globalAlpha=1-Math.min(1,imp.life/35);ctx.lineWidth=2;ctx.beginPath();ctx.arc(imp.x,imp.y,8+imp.life*.8,0,Math.PI*2);ctx.stroke();ctx.restore()}
}

function animate(){
  if(!busy){for(const b of bodies){if(b.kind==='player')b.angle+=.0015;else b.angle+=b.speed*.002*(b.id==='ares'?1:-1)}updatePositions()}
  for(const shot of projectiles){shot.acc++;if(shot.acc%2===0){shot.index++;if(shot.index>=shot.path.length){if(shot.onEnd)shot.onEnd();shot.done=true}}}
  for(let i=projectiles.length-1;i>=0;i--)if(projectiles[i].done)projectiles.splice(i,1);
  impacts.forEach(i=>i.life++);for(let i=impacts.length-1;i>=0;i--)if(impacts[i].life>35)impacts.splice(i,1);
  draw();requestAnimationFrame(animate);
}

function deployWeapon(){const w=weaponTypes[selectedWeapon];if(phase!=='build'||weapons.length>=3||scrap<w.cost||busy)return;scrap-=w.cost;weapons.push({type:selectedWeapon,id:Date.now()+Math.random()});setEvent(w.name.toUpperCase()+' deployed at hardpoint '+weapons.length+'.');showToast(w.name.toUpperCase()+' DEPLOYED');renderUI()}
function beginFiring(){if(!weapons.length){showToast('DEPLOY A WEAPON FIRST');return}if(!aliveEnemies().length){setPhase('over');return}activeWeapon=weapons.findIndex((w,i)=>!shotsThisTurn.has(i));if(activeWeapon<0)activeWeapon=0;if(!getBody(selectedTarget)||getBody(selectedTarget).health<=0)selectedTarget=aliveEnemies()[0].id;setPhase('aim');setEvent('Defense grid online. Select a firing solution.')}
function playShotTone(){if(!soundOn)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!window._astraAudio)window._astraAudio=new AC();const a=window._astraAudio,o=a.createOscillator(),g=a.createGain();o.type='sawtooth';o.frequency.setValueAtTime(370,a.currentTime);o.frequency.exponentialRampToValueAtTime(80,a.currentTime+.22);g.gain.setValueAtTime(.055,a.currentTime);g.gain.exponentialRampToValueAtTime(.001,a.currentTime+.25);o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+.26)}catch(e){}}

function fireWeapon(){if(busy||phase!=='aim'||!currentWeapon()||shotsThisTurn.has(activeWeapon))return;let target=getBody(selectedTarget);if(!target||target.health<=0){target=aliveEnemies()[0];if(!target)return;selectedTarget=target.id}const w=currentWeapon(),type=weaponTypes[w.type],result=simulatePath(target,w.type),targetId=target.id;shotsThisTurn.add(activeWeapon);busy=true;renderUI();playShotTone();setEvent(type.name.toUpperCase()+' fired at '+target.name.toUpperCase()+' · '+launchPower.toFixed(1)+' VELOCITY.');const shot={path:result.path,index:0,acc:0,color:type.color,onEnd:()=>{busy=false;const victim=getBody(targetId);if(victim&&victim.health>0&&result.hit){victim.health=Math.max(0,victim.health-type.damage);impacts.push({x:victim.x,y:victim.y,life:0,color:type.color});showToast(victim.name.toUpperCase()+' HIT · −'+type.damage+' INTEGRITY');setEvent('Direct hit. '+victim.name+' integrity at '+victim.health+'%.')}else{const last=result.path.at(-1)||{x:victim?.x||cx,y:victim?.y||cy};impacts.push({x:last.x,y:last.y,life:0,color:'#e8be77'});showToast('SHOT MISSED · ADJUST YOUR SOLUTION');setEvent('Shot missed. Adjust trajectory or launch velocity.')}if(!aliveEnemies().length)phase='over';else{const next=weapons.findIndex((x,i)=>!shotsThisTurn.has(i));if(next>=0)activeWeapon=next}renderUI()}};projectiles.push(shot)}

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function advanceTurn(){if(busy||phase==='enemy'||phase==='over')return;busy=true;setPhase('enemy');$('enemyTurnText').textContent='Advancing Keplerian orbits…';setEvent('Orbital paths shifting. Hostile fleets acquiring target.');for(const b of bodies){if(b.kind==='player')b.angle+=.38;else b.angle+=b.speed<0?-.44:.44}updatePositions();renderUI();await wait(850);const attackers=aliveEnemies().filter((_,i)=>(turn+i)%3!==2||turn===1);for(let i=0;i<attackers.length;i++){if(player().health<=0)break;const enemy=attackers[i];$('enemyTurnText').textContent=enemy.name+' is launching an attack…';await wait(650);if(shields>0){shields--;showToast('SHIELD ABSORBED '+enemy.name.toUpperCase()+' STRIKE');setEvent(enemy.name+' attacked. A planetary shield absorbed the strike.')}else{const damage=9+Math.floor(Math.random()*7);player().health=Math.max(0,player().health-damage);impacts.push({x:player().x,y:player().y,life:0,color:'#ef6b78'});showToast('VESPER HIT · −'+damage+'% INTEGRITY');setEvent(enemy.name+' struck Vesper. Integrity now '+player().health+'%.')}renderUI();await wait(420)}if(player().health<=0){busy=false;setPhase('over');setEvent('Vesper integrity critical. Campaign lost.');return}if(!aliveEnemies().length){busy=false;setPhase('over');return}turn++;scrap=Math.min(12,scrap+2);shields=Math.min(2,shields+1);shotsThisTurn.clear();busy=false;setPhase('build');setEvent('Cycle '+turn+' begins. +2 alloy recovered · shield recharged.');showToast('ORBIT SHIFT COMPLETE · +2 ALLOY')}

function resetGame(){bodies=initialBodies();weapons=[];scrap=5;shields=2;turn=1;phase='build';selectedWeapon='kinetic';selectedTarget='ares';activeWeapon=0;shotsThisTurn.clear();projectiles=[];impacts=[];angleOffset=0;launchPower=18;busy=false;$('angleSlider').value='0';$('powerSlider').value='18';$('angleValue').textContent='0°';$('powerValue').textContent='18.0';setEvent('Vesper is holding position. Build your first defense.');renderUI()}

document.querySelectorAll('.weapon-card').forEach(b=>b.addEventListener('click',()=>{selectedWeapon=b.dataset.weapon;renderUI()}));
$('deployBtn').addEventListener('click',deployWeapon);$('beginFiringBtn').addEventListener('click',beginFiring);$('skipTurnBtn').addEventListener('click',advanceTurn);$('endTurnBtn').addEventListener('click',advanceTurn);$('fireBtn').addEventListener('click',fireWeapon);
$('backBuildBtn').addEventListener('click',()=>{if(!busy)setPhase('build')});
$('angleSlider').addEventListener('input',e=>{angleOffset=Number(e.target.value);$('angleValue').textContent=(angleOffset>0?'+':'')+angleOffset+'°'});
$('powerSlider').addEventListener('input',e=>{launchPower=Number(e.target.value);$('powerValue').textContent=launchPower.toFixed(1)});
$('resetBtn').addEventListener('click',resetGame);$('playAgainBtn').addEventListener('click',resetGame);
$('helpBtn').addEventListener('click',()=>$('modal').classList.remove('hidden'));$('closeModal').addEventListener('click',()=>$('modal').classList.add('hidden'));$('gotItBtn').addEventListener('click',()=>$('modal').classList.add('hidden'));$('modal').addEventListener('click',e=>{if(e.target===$('modal'))$('modal').classList.add('hidden')});
$('soundBtn').addEventListener('click',()=>{soundOn=!soundOn;$('soundBtn').style.color=soundOn?'#55d5da':'';$('soundBtn').textContent=soundOn?'♫':'♩';showToast(soundOn?'SOUND ENABLED':'SOUND MUTED')});
canvas.addEventListener('click',e=>{const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;let nearest=null,dist=Infinity;for(const b of aliveEnemies()){const d=Math.hypot(x-b.x,y-b.y);if(d<b.r+11&&d<dist){nearest=b;dist=d}}if(nearest)selectTarget(nearest.id)});
window.addEventListener('resize',resize);resize();renderUI();requestAnimationFrame(animate);
})();
