// Token Radar dashboard (radar-7): evidence cover, board, detail, live view, 758 ledger. Reads window.RADAR; no network; recomputes every row.
(function(){
'use strict';
var DATA=window.RADAR;if(!DATA)return;
var app=document.getElementById('board');
var V=DATA.validation,F=DATA.fitted;
var state={q:'',category:'all',chain:'all',minTvl:0,verdict:'all',minOdds:0,tab:'pre-token',sort:'implied',dir:-1,selected:null,compare:[],ledgerDisp:'all',ledgerQ:''};
function money(n){if(n===null||n===undefined||!isFinite(n))return'n/a';var a=Math.abs(n);if(a>=1e9)return'$'+(n/1e9).toFixed(2)+'B';if(a>=1e6)return'$'+(n/1e6).toFixed(1)+'M';if(a>=1e3)return'$'+Math.round(n/1e3)+'K';return'$'+Math.round(n);}
function money2(n){if(n===null||n===undefined||!isFinite(n))return'n/a';return n<100?'$'+n.toFixed(2):money(n);}
function signedMoney(n){return n<0?'-'+money2(-n):money2(n);}
function pct(n){if(n===null||n===undefined||!isFinite(n))return'n/a';return(n>0?'+':'')+n.toFixed(2)+'%';}
function oddsPct(n){return Math.round(n*100)+'%';}
function age(days){if(days===null||days===undefined)return'n/a';if(days>=365)return(days/365).toFixed(1)+'y';return Math.max(0,Math.round(days))+'d';}
function num3(n){return n.toFixed(3);}
function esc(v){return String(v===null||v===undefined?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function clampNum(n,lo,hi){return n<lo?lo:n>hi?hi:n;}
/* the fitted model, recomputed */
var L2={};['Abstract','Arbitrum','Base','Blast','Ink','Linea','Mantle','MegaETH','Mode','Optimism','Polygon','Scroll','Soneium','Taiko','Unichain','Zora','zkSync Era'].forEach(function(c){L2[c]=true;});
var KNOTS=F.spline_knots||[-1.5,-0.5,0.5,1.5];
function pctBelow(sorted,v){var lo=0,hi=sorted.length;while(lo<hi){var mid=(lo+hi)>>1;if(sorted[mid]<=v)lo=mid+1;else hi=mid;}return sorted.length===0?0:lo/sorted.length;}
function nameFeats(name){var n=String(name||'').toLowerCase();var words=n.split(/[^a-z0-9]+/).filter(Boolean);function has(w){return words.indexOf(w)>=0?1:0;}return{words:words.length,length:n.length,hasSwap:has('swap'),hasFinance:has('finance'),hasProtocol:has('protocol'),hasDao:has('dao'),hasFi:words.some(function(w){return w.endsWith('fi');})?1:0,hasX:words.some(function(w){return w.endsWith('x');})?1:0,subSwap:n.indexOf('swap')>=0?1:0};}
function recompute(row){
var cat=row.category||'Other',chains=row.chains||[];
var ltc=Math.log10(Math.max(row.tvl_usd,1))-8;
var spline=[1,ltc];KNOTS.forEach(function(k){spline.push(Math.max(0,ltc-k));});
var pctCat=pctBelow((F.category_tvl_sorted||{})[cat]||[],row.tvl_usd);
function curvePart(beta){var s=0;for(var i=0;i<spline.length;i++)s+=spline[i]*beta[i];return s;}
var w=clampNum(F.blend_w+(F.blend_slope||0)*ltc,0,0.6);
var curveLog=(1-w)*curvePart(F.spline_beta)+w*(curvePart(F.spline_beta_off)+Math.log(Math.max(row.tvl_usd,1)));
var intercept=(1-w)*(F.pct_coef*pctCat+((F.category_intercepts||{})[cat]||0)+((F.category_slopes||{})[cat]||0)*ltc)+w*(F.pct_coef_off*pctCat+((F.category_intercepts_off||{})[cat]||0)+((F.category_slopes_off||{})[cat]||0)*ltc);
var valueIf=Math.exp(curveLog+intercept);
var ageDays=(row.age_days===null||row.age_days===undefined)?null:row.age_days;
var growth=clampNum(row.change_7d===null||row.change_7d===undefined?0:row.change_7d,-60,150)/100;
var leader=row.category?(F.category_max_tvl||{})[row.category]:undefined;
var dominance=leader?row.tvl_usd/leader:0;
var nf=nameFeats(row.name);
var rate=(F.odds_category_rates||{})[cat];if(rate===undefined)rate=F.odds_base_rate;
var r=clampNum(rate,0.001,0.999),cl=Math.log(r/(1-r));
var med=(F.category_median_ltc||{})[cat]||0;
var ageLog=Math.log1p((ageDays===null?365:ageDays)/365),chainsLog=Math.log1p(chains.length);
var x=[1,cl,ltc,ltc*ltc,ageLog,(ageDays===null?365:ageDays)/365,ageDays===null?1:0,ageDays!==null&&ageDays<180?1:0,chainsLog,chains.length>=3?1:0,chains.length,growth,row.change_7d===null||row.change_7d===undefined?1:0,dominance,pctCat,Math.log1p((F.category_counts||{})[cat]||0),pctBelow(F.tvl_sorted||[],row.tvl_usd),Math.sign(growth)*Math.sqrt(Math.abs(growth)),Math.abs(growth),chains.indexOf('Ethereum')>=0?1:0,chains.indexOf('Solana')>=0?1:0,chains.some(function(c){return L2[c];})?1:0,nf.words,nf.length/10,nf.hasSwap,nf.hasFinance,nf.hasProtocol,nf.hasDao,nf.hasFi,nf.hasX,nf.subSwap,ltc*ageLog,ltc*chainsLog,growth*(ageDays!==null&&ageDays<180?1:0),ltc-med,cl*ltc,cl*ageLog];
var sf=stemFeatures(row);x=x.concat(sf,F.stem_size_x?[sf[0]*ltc]:[],extraFeatures(row,ltc,dominance,pctCat));
var z=0;for(var j=0;j<x.length;j++)z+=x[j]*F.odds_numeric_beta[j];
z+=(F.odds_category_beta||{})[cat]||0;
var raw=1/(1+Math.exp(-z));
var odds=clampNum(applyIsotonic(F.odds_isotonic||[],raw),0.02,0.95);
return{valueIf:valueIf,odds:odds,ev:valueIf*odds,curveLog:curveLog,intercept:intercept,rate:rate};
}
var GENERIC={};['bridge','finance','sol','lending','staking','protocol','dex','staked','liquid','vaults','vault','network','perps','capital','amm','lend','cdp','restaking','yield','exchange','earn','chain','fi','stake','lst','pool','rwa','labs','basis','ether','btc','eth','usd','dao','swap','markets','market','dollar','x','pro','plus','defi','token','index','fund','money','credit','savings','v1','v2','v3','v4','2','3','stellar','hyperliquid','bitcoin','ethereum','solana','wrapped','restaked','perpetual','derivatives','options','futures','spot','orderbook','aggregator','curator','allocator'].forEach(function(t){GENERIC[t]=true;});
function nameTokens(name){return String(name||'').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);}
function shrunkLogit(s,n){var a=F.stem_shrink_alpha||2;var rr=clampNum((s+F.stem_base*a)/(n+a),0.001,0.999);return Math.log(rr/(1-rr));}
function stemCell(cells,key,tvl){var c=cells[key]||[0,0,0,0,0];return[c[0],c[1]-1,c[2],c[3],c[4]-tvl];}
function stemFeatures(row){
var toks=nameTokens(row.name);
var st=stemCell(F.stem_cells||{},toks[0]||row.slug,row.tvl_usd);
var sl=stemCell(F.slug_stem_cells||{},String(row.slug||'').split('-')[0],row.tvl_usd);
var tw=stemCell(F.two_stem_cells||{},toks.slice(0,2).join(' '),row.tvl_usd);
var rareMax=shrunkLogit(0,0),rareAny=0,rareN=0,seen={};
toks.forEach(function(t){if(seen[t])return;seen[t]=true;if(t.length<3||GENERIC[t]||/^\d+$/.test(t)||/^v\d/.test(t))return;var c=(F.rare_token_cells||{})[t];if(!c||c[1]-1<=0)return;rareN++;rareMax=Math.max(rareMax,shrunkLogit(c[0],c[1]-1));if(c[0]>0)rareAny=1;});
return[shrunkLogit(st[0],st[1]),st[0]>0?1:0,Math.log1p(Math.max(0,st[1])),st[4]>0?st[3]/st[4]:0,st[1]>0?Math.log10(Math.max(st[2],1))-8:0,st[1]>0?0:1,shrunkLogit(sl[0],sl[1]),shrunkLogit(tw[0],tw[1]),rareMax,rareAny,Math.log1p(rareN)];
}
function extraFeatures(row,ltc,dominance,pctCat){
var yr=row.listed_at?parseInt(String(row.listed_at).slice(0,4),10):2023;
var chains=row.chains||[];function has(c){return chains.indexOf(c)>=0?1:0;}
return[yr-2020,yr>=2025?1:0,yr<=2021?1:0,has('Binance'),has('Arbitrum'),has('Base'),has('Polygon'),has('Avalanche'),has('Tron'),has('Bitcoin'),has('Hyperliquid L1'),has('Sui'),has('Aptos'),chains.length>=5?1:0,ltc*dominance,pctCat*pctCat];
}
function applyIsotonic(blocks,p){
if(!blocks.length)return p;
if(p<=blocks[0][0])return clampNum(blocks[0][1],0.001,0.999);
for(var i=1;i<blocks.length;i++){if(p<=blocks[i][0]){var a=blocks[i-1],b=blocks[i];var t=b[0]===a[0]?0:(p-a[0])/(b[0]-a[0]);return clampNum(a[1]+t*(b[1]-a[1]),0.001,0.999);}}
return clampNum(blocks[blocks.length-1][1],0.001,0.999);
}
var refit=(function(){
var match=0,maxDrift=0;
DATA.rows.forEach(function(row){var rec=recompute(row);var drift=Math.abs(rec.ev-row.implied_value_usd)/Math.max(row.implied_value_usd,1);if(drift>maxDrift)maxDrift=drift;if(Math.abs(rec.ev-row.implied_value_usd)<=Math.max(1,row.implied_value_usd*0.001))match++;});
return{match:match,total:DATA.rows.length,maxDrift:maxDrift};
})();
var CHEAP={};'Abstract,Aptos,Arbitrum,Avalanche,Base,Berachain,Binance,Blast,Celo,Fantom,Gnosis,Hyperliquid L1,Ink,Linea,Mantle,MegaETH,Mode,Monad,NEAR,Optimism,Polygon,Scroll,Sei,Solana,Sonic,Starknet,Sui,Taiko,Tron,Unichain,World Chain,Zora,zkSync Era'.split(',').forEach(function(c){CHEAP[c]=true;});
function cheapestChain(p){var chains=p.chains||[];for(var i=0;i<chains.length;i++){if(CHEAP[chains[i]])return{chain:chains[i],gas:'around $1 in gas'};}if(chains.indexOf('Ethereum')>=0)return{chain:'Ethereum',gas:'around $12 in gas'};if(chains.length>0)return{chain:chains[0],gas:'around $3 in gas'};return{chain:'main chain',gas:'around $3 in gas'};}
var HOLD_TIERS=[[180,60],[365,45]];
function holdWindow(ageDays){if(ageDays===null||ageDays===undefined)return 30;for(var i=0;i<HOLD_TIERS.length;i++){if(ageDays<HOLD_TIERS[i][0])return HOLD_TIERS[i][1];}return 30;}
var ACTION_RULES=[
['lend|cdp|collateral','Lend ${c} USDC on {n} over {ch}; leave it working.'],['dex',"Add ${c} liquidity to {n}'s deepest pool on {ch}; leave it earning."],
['yield',"Put ${c} USDC into {n}'s largest vault on {ch}; hold the shares."],['bridge','Bridge ${c} USDC to {ch} via {n}, then use the funds in its app.'],
['liquid staking|staking pool|restak',"Stake ${c} of the chain asset via {n} on {ch}; hold the receipt."],['perpetual|derivative|basis trading','Post ${c} USDC margin on {n}; open one small hedged position.'],
['prediction','Take one ${c} position in a market on {n}.'],['curator|allocator','Place ${c} in a {n} vault on {ch}; keep the shares.'],
['stable','Mint or hold ${c} of stable asset via {n} on {ch}.'],['rwa',"Mint ${c} of its yield asset on {ch} and hold it."],
['insurance','Buy ${c} coverage from {n} on {ch}; keep it active.'],['=chain','Bridge ${c} USDC onto {n}; try its flagship app.'],
['payment',"Route ${c} through {n} on {ch}; save the receipt."],['governance',"Put ${c} in {n}'s governance vault on {ch}; cast a vote."],['cedefi',"Place ${c} in {n}'s CeDeFi vault on {ch}; keep the shares."]
];
var WEEKLY_RULES=[
['lend|cdp|collateral','Borrow a little against the supply weekly and repay it, keeping activity visible.'],['dex','Swap once weekly, either way; leave the liquidity in place.'],
['staking|restak','Claim or compound rewards weekly so the wallet stays active.'],['bridge','Bridge a small amount weekly, alternating direction.'],
['governance','Vote weekly, or delegate and confirm it landed.'],['perpetual|derivative|basis trading','Rebalance the hedge weekly; keep margin well above liquidation.']
];
var EXIT_RULES=[
['staking|restak','To unwind, unstake first: the cooldown must finish before funds return.'],['lend|cdp|collateral','To unwind, clear borrows first, then withdraw in two parts.'],
['dex|yield','To unwind, exit in two parts a week apart.']
];
function ruleMatch(words,category){if(words.charAt(0)==='=')return category===words.slice(1);var parts=words.split('|');for(var i=0;i<parts.length;i++)if(category.indexOf(parts[i])>=0)return true;return false;}
function ruleText(rules,category,fallback){for(var i=0;i<rules.length;i++){if(ruleMatch(rules[i][0],category))return rules[i][1];}return fallback;}
function actionText(p,capital,chain){var tpl=ruleText(ACTION_RULES,(p.category||'').toLowerCase(),'Deposit ${c} USDC into {n} on {ch}; leave it open.');return tpl.replace('{n}',p.name).replace('${c}','$'+capital).replace('{ch}',chain);}
function formatStep(step){var joined=step.text+' Cost: '+step.cost+'. Time: '+step.time+'.';if(joined.length>600)return joined.slice(0,596)+'...';if(joined.length<20)return joined+' Keep it open and check the protocol page.';return joined;}
function farmSteps(p){
var fc=cheapestChain(p),e=p.farm,capital=e.stake_usd,hold=holdWindow(p.age_days),category=(p.category||'').toLowerCase();
var breakeven=e.hurdle_breakeven_stake_usd===null?'no stake clears the T-bill hurdle':'hurdle breakeven stake '+money2(e.hurdle_breakeven_stake_usd);
var flipLine=e.verdict==='FARM'?'It clears the FARM line and the 4%/yr T-bill hurdle at the assumed 5% pool.':e.flip.pool_pct_needed===null?'No farmer-pool share flips this to FARM at this TVL.':'It flips to FARM if the farmer pool reaches '+e.flip.pool_pct_needed.toFixed(1)+'% (5% assumed), or token odds reach '+(e.flip.odds_needed===null||e.flip.odds_needed>1?'certainty':Math.round(e.flip.odds_needed*100)+'%')+'.';
return[
{text:'Open a separate wallet for this farm, fund only what you plan to put in, store the recovery phrase offline.',cost:'under $3 gas for the first transaction',time:'5 minutes'},
{text:actionText(p,capital,fc.chain),cost:'$'+capital+' capital + '+fc.gas,time:'roughly 15 minutes of setup'},
{text:ruleText(WEEKLY_RULES,category,'Do one qualifying action weekly — deposit, borrow, swap or vote.'),cost:'about $'+e.gas_per_tx_usd+'/week gas on '+fc.chain,time:'10 minutes each week'},
{text:'Keep the position open '+hold+'+ days so activity lands in more than one snapshot.',cost:'your $'+capital+' stays locked in the position',time:hold+' days'},
{text:'Verdict '+e.verdict+': waterfall '+money2(e.gas_setup_usd)+' setup + '+money2(e.gas_weekly_usd)+' weekly + '+money2(e.gas_exit_usd)+' exit gas + '+money2(e.time_cost_usd)+' time ('+e.time_hours.toFixed(1)+'h at $5/h) = '+money2(e.total_cost_usd)+' all-in; reward EV '+money2(e.reward_ev_usd)+' at $'+capital+' under a '+e.pool_pct+'% pool, net '+signedMoney(e.net_ev_usd)+' ('+signedMoney(e.net_per_hour_usd)+'/h, '+signedMoney(e.net_per_hour_at_1000_usd)+'/h at a $1,000 stake); '+breakeven+'. '+flipLine+' Activity allocations can beat this floor.',cost:money2(e.total_cost_usd)+' all-in, stake recoverable',time:hold+' days end to end'},
{text:"Before withdrawing, check the protocol's points page; claim only through its own link.",cost:'free to check; never pay to claim',time:'10 minutes'},
{text:'Keep a farm log — wallet, dates, transactions — to repeat or unwind cleanly. '+ruleText(EXIT_RULES,category,'To unwind, withdraw in two parts a week apart.'),cost:'just log-keeping time',time:'5 minutes'}
].map(formatStep);
}
function readHash(){
var hash=window.location.hash.replace(/^#/,'');if(!hash)return;
var split=hash.split('?'),path=split[0]||'/',params=new URLSearchParams(split[1]||'');
if(path==='/live')state.tab='live';
if(path==='/ledger')state.tab='ledger';
if(path.indexOf('/detail/')===0)state.selected=decodeURIComponent(path.slice(8));
['q','category','chain','verdict','tab'].forEach(function(k){if(params.get(k))state[k]=params.get(k);});
if(params.get('minTvl'))state.minTvl=parseInt(params.get('minTvl'),10)||0;
if(params.get('minOdds'))state.minOdds=parseFloat(params.get('minOdds'))||0;
}
function writeHash(){
var params=new URLSearchParams();
[['q',state.q,''],['category',state.category,'all'],['chain',state.chain,'all'],['verdict',state.verdict,'all']].forEach(function(f){if(f[1]!==f[2])params.set(f[0],f[1]);});
if(state.minTvl>0)params.set('minTvl',String(state.minTvl));
if(state.minOdds>0)params.set('minOdds',String(state.minOdds));
var query=params.toString(),next;
if(state.selected)next='#/detail/'+encodeURIComponent(state.selected);
else if(state.tab==='live')next='#/live'+(query?'?'+query:'');
else if(state.tab==='ledger')next='#/ledger';
else next='#/board'+(query?'?'+query:'');
window.history.replaceState(null,'',next);
}
function visibleRows(){
var q=state.q.trim().toLowerCase();
return DATA.rows.filter(function(r){
if(state.category!=='all'&&(r.category||'Other')!==state.category)return false;
if(state.chain!=='all'&&(r.chains||[]).indexOf(state.chain)<0)return false;
if(r.tvl_usd<state.minTvl||r.token_odds<state.minOdds)return false;
if(state.verdict!=='all'&&r.farm.verdict!==state.verdict)return false;
if(!q)return true;
return[r.name,r.slug,r.category,(r.chains||[]).join(' ')].join(' ').toLowerCase().indexOf(q)>=0;
});
}
var SORT_KEYS={
name:function(r){return r.name.toLowerCase();},
tvl:function(r){return r.tvl_usd;},
growth:function(r){return r.change_7d===null?-Infinity:r.change_7d;},
value:function(r){return r.value_if_launched_usd;},
odds:function(r){return r.token_odds;},
implied:function(r){return r.implied_value_usd;},
net:function(r){return r.farm.net_per_hour_at_1000_usd;}
};
function orderedRows(list){var key=SORT_KEYS[state.sort]||SORT_KEYS.implied;return list.slice().sort(function(a,b){var av=key(a),bv=key(b);if(av<bv)return-state.dir;if(av>bv)return state.dir;return a.slug<b.slug?-1:a.slug>b.slug?1:0;});}
function distinct(field){var seen={};DATA.rows.forEach(function(r){var values=field==='chains'?(r.chains||[]):[r.category||'Other'];values.forEach(function(v){seen[v]=true;});});return Object.keys(seen).sort();}
function verdictCounts(){var c={FARM:0,MARGINAL:0,SKIP:0};DATA.rows.forEach(function(r){c[r.farm.verdict]++;});return c;}
function rowBySlug(slug){for(var i=0;i<DATA.rows.length;i++)if(DATA.rows[i].slug===slug)return DATA.rows[i];return null;}
function headerHTML(){return'<header class="top">'+'<div class="brand"><span class="mark"></span><span class="kicker">Token Radar</span></div>'+'<div class="meta"><span>Snapshot '+esc(DATA.as_of)+'</span>'+'<span>DefiLlama index</span>'+'<span>'+esc(DATA.model_version)+' model</span></div>'+'</header>';}
function svgText(x,y,anchor,size,fill,content,extra){return'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-size="'+size+'" fill="'+fill+'"'+(extra||'')+'>'+content+'</text>';}
function svgLine(x1,y1,x2,y2,stroke){return'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+stroke+'"/>';}
function scatterHTML(){
var pts=V.scatter||[],W=520,H=300,padL=46,padB=34,padT=12,padR=10,x0=-3,x1=2.5;
var ys=pts.map(function(p){return p[1];});
var y0=Math.min.apply(null,ys)-0.5,y1=Math.max.apply(null,ys)+0.5;
function sx(v){return padL+((v-x0)/(x1-x0))*(W-padL-padR);}
function sy(v){return H-padB-((v-y0)/(y1-y0))*(H-padB-padT);}
var grid='';
[[-2,'$1M'],[-1,'$10M'],[0,'$100M'],[1,'$1B'],[2,'$10B']].forEach(function(t){grid+=svgLine(sx(t[0]).toFixed(1),padT,sx(t[0]).toFixed(1),H-padB,'#e3ddcf')+svgText(sx(t[0]).toFixed(1),H-padB+14,'middle',9,'#66727f',t[1]);});
[[11.51,'$100K'],[13.82,'$1M'],[16.12,'$10M'],[18.42,'$100M'],[20.72,'$1B'],[23.03,'$10B']].forEach(function(t){if(t[0]<y0||t[0]>y1)return;grid+=svgLine(padL,sy(t[0]).toFixed(1),W-padR,sy(t[0]).toFixed(1),'#e3ddcf')+svgText(padL-5,(sy(t[0])+3).toFixed(1),'end',9,'#66727f',t[1]);});
var dots=pts.map(function(p){return p[2]===1?'<circle cx="'+sx(p[0]).toFixed(1)+'" cy="'+sy(p[1]).toFixed(1)+'" r="3.4" fill="none" stroke="#b3261e" stroke-width="1.3"/>':'<circle cx="'+sx(p[0]).toFixed(1)+'" cy="'+sy(p[1]).toFixed(1)+'" r="2.6" fill="#b45309" fill-opacity="0.55"/>';}).join('');
var curve=(V.curve||[]).map(function(p,i){return(i===0?'M':'L')+sx(p[0]).toFixed(1)+','+sy(p[1]).toFixed(1);}).join('');
return'<div><h3>Training evidence: the size curve on '+V.value_train_n+' recorded market caps</h3>'+'<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="Scatter of market cap against TVL with the fitted size curve; quarantined ratios ringed">'+grid+dots+'<path d="'+curve+'" fill="none" stroke="#92400e" stroke-width="2.2"/>'+svgText(W/2,H-4,'middle',10,'#66727f','TVL (log scale)')+svgText(12,H/2,'middle',10,'#66727f','market cap',' transform="rotate(-90 12 '+(H/2)+')"')+'</svg>'+'<p class="sub">Each dot already trades; the curve is the blended size curve before category contribution. '+V.value_trimmed_n+' ringed dots (mcap/TVL outside '+F.trim_lo+'–'+F.trim_hi+') are quarantined. The spread is why values carry conformal ranges and ranks bootstrap bands.</p></div>';
}
function calibrationHTML(){
var bins=V.odds_calibration_bins||[],W=520,H=250,padL=40,padB=30,padT=12,padR=10;
function sx(v){return padL+v*(W-padL-padR);}
function sy(v){return H-padB-v*(H-padB-padT);}
var bw=(W-padL-padR)/10;
var bars=bins.map(function(b,i){var x=padL+i*bw,ph=(H-padB-padT)*b.predicted,oh=(H-padB-padT)*b.observed;return'<rect x="'+(x+3).toFixed(1)+'" y="'+(H-padB-ph).toFixed(1)+'" width="'+(bw/2-4).toFixed(1)+'" height="'+ph.toFixed(1)+'" fill="#fffdf8" stroke="#92400e"/>'+'<rect x="'+(x+bw/2).toFixed(1)+'" y="'+(H-padB-oh).toFixed(1)+'" width="'+(bw/2-4).toFixed(1)+'" height="'+oh.toFixed(1)+'" fill="#b45309"/>';}).join('');
var ticks='';
[0,0.25,0.5,0.75,1].forEach(function(t){ticks+=svgLine(padL,sy(t).toFixed(1),W-padR,sy(t).toFixed(1),'#e3ddcf')+svgText(padL-5,(sy(t)+3).toFixed(1),'end',9,'#66727f',Math.round(t*100)+'%')+svgText(sx(t).toFixed(1),H-padB+14,'middle',9,'#66727f',Math.round(t*100)+'%');});
return'<div><h3>Token-odds calibration, held-out</h3>'+'<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="Calibration chart: predicted against observed token rate by decile">'+ticks+bars+'<line x1="'+sx(0)+'" y1="'+sy(0)+'" x2="'+sx(1)+'" y2="'+sy(1)+'" stroke="#1d2733" stroke-dasharray="4 3"/>'+svgText(W/2,H-2,'middle',10,'#66727f','predicted probability (decile)')+'</svg>'+'<p class="sub">Outline = predicted, filled = observed, dashed = perfect. Slope '+num3(V.odds_shipped.cal_slope)+', intercept '+num3(V.odds_shipped.cal_intercept)+' (1 and 0 perfect). Isotonic fit on inner out-of-fold predictions only.</p></div>';
}
function miniTable(headers,rows){return'<table class="mini"><thead><tr>'+headers.map(function(h){return'<th>'+h+'</th>';}).join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';}
function numCells(values){return values.map(function(v){return'<td class="num">'+v+'</td>';}).join('');}
function valueTableHTML(){
function row(label,m,kept){return'<tr'+(kept?' class="kept"':'')+'><td>'+label+'</td>'+numCells([num3(m.mae_log),num3(m.r2_log),num3(m.auc_mcap),num3(m.auc_ratio),'×'+m.miss_mean.toFixed(2)])+'</tr>';}
return'<div><h3>Value model, held out twice</h3>'+miniTable(['Test','MAE','R²','AUC level','AUC ratio','Miss'],[
row('Shipped — 5-fold CV, seed 1',V.value_shipped,true),
row('Shipped — 5-fold CV, seed 2',V.value_seed2,true),
row('Shipped — walk-forward',V.value_walkforward,false),
row('Starter heuristic — walk-forward',V.value_walkforward_starter,false),
row('Naive median — walk-forward',V.value_walkforward_naive,false),
row('radar-3 (same folds)',V.value_radar3,false),
row('Starter heuristic (same folds)',V.value_starter,false)
])+'<p class="sub">Walk-forward: fit on '+V.value_walkforward_train_n+' listed before 2024, test on '+V.value_walkforward.n+' since. On those rows the shipped model misses ×'+V.value_walkforward.miss_mean.toFixed(2)+' against the kit starter\'s ×'+V.value_walkforward_starter.miss_mean.toFixed(2)+' (×'+V.value_walkforward_multiple.toFixed(2)+' tighter, MAE ×'+V.value_walkforward_mae_multiple.toFixed(2)+') and a naive train-median predictor\'s ×'+V.value_walkforward_naive.miss_mean.toFixed(2)+' (×'+V.value_walkforward_naive_multiple.toFixed(2)+' tighter, MAE ×'+V.value_walkforward_naive_mae_multiple.toFixed(2)+'). The starter still ranks levels slightly better walk-forward (AUC '+num3(V.value_walkforward_starter.auc_mcap)+' vs '+num3(V.value_walkforward.auc_mcap)+'); the shipped model wins miss, MAE and ratio ranking, and ranks levels far above the naive 0.500. Miss = typical error multiple; median ×'+V.value_shipped.miss_median.toFixed(2)+'. Value ranges are split-conformal: pooled two-seed residuals give an 80% interval ×'+Math.round(V.conformal_width_x)+' wide covering '+Math.round(V.conformal_coverage*100)+'% / '+Math.round(V.conformal_coverage_seed2*100)+'% of held-out rows ('+Math.round(V.conformal_wf_coverage*100)+'% walk-forward).</p></div>';
}
function oddsTableHTML(){
function row(label,m,kept){return'<tr'+(kept?' class="kept"':'')+'><td>'+label+'</td>'+numCells([num3(m.brier),num3(m.auc),num3(m.cal_slope)])+'</tr>';}
var r3=null;V.odds_ablation.forEach(function(a){if(a.variant==='radar-3 odds design')r3=a;});
var rows=[
row('Shipped — 5-fold CV, seed 1',V.odds_shipped,true),
row('Shipped — 5-fold CV, seed 2',V.odds_seed2,true),
row('Shipped — walk-forward',V.odds_walkforward,false)
];
if(r3)rows.push('<tr><td>radar-3 design</td>'+numCells([num3(r3.brier),num3(r3.auc),'—'])+'</tr>');
rows.push('<tr><td>Base rate alone</td>'+numCells([num3(V.odds_brier_base),'0.500','—'])+'</tr>');
return'<div><h3>Token odds, held out twice</h3>'+miniTable(['Test','Brier','AUC','Cal. slope'],rows)+'<p class="sub">The lift over radar-3 is name-stem peer terms: a protocol whose name family trades tokens is far likelier to record one. Stem aggregates are computed inside each fold; no held-out row reads its own peers. Walk-forward is harder and partly unfair for odds — a 2025 listing has had under a year to record a token — so the level shifts (intercept '+num3(V.odds_walkforward.cal_intercept)+') while ranking survives (AUC '+num3(V.odds_walkforward.auc)+').</p></div>';
}
function ablationHTML(){
var vrows=V.value_ablation.map(function(a){return'<tr'+(a.kept?' class="kept"':'')+'><td>'+esc(a.variant)+'</td>'+numCells([num3(a.mae_log),num3(a.mae_log_seed2),num3(a.auc_mcap),num3(a.auc_mcap_seed2),num3(a.auc_ratio),num3(a.auc_ratio_seed2)])+'<td>'+(a.kept?'shipped':'dropped')+'</td></tr>';});
var orows=V.odds_ablation.map(function(a){return'<tr'+(a.kept?' class="kept"':'')+'><td>'+esc(a.variant)+'</td>'+numCells([num3(a.brier),num3(a.brier_seed2),num3(a.auc),num3(a.auc_seed2)])+'<td>'+(a.kept?'shipped':'dropped')+'</td></tr>';});
return'<div><h3>Ablation: every term had to earn its place twice</h3>'+miniTable(['Value variant','MAE s1','MAE s2','AUC lev s1','AUC lev s2','AUC rat s1','AUC rat s2',''],vrows)+miniTable(['Odds variant','Brier s1','Brier s2','AUC s1','AUC s2',''],orows)+'<p class="sub">Selection rule (both seeds): a value term ships only if removing it raises MAE or lowers an AUC on either seed; the odds choices ship as a set that beats the radar-5 knob set on Brier and AUC on both seeds, and reverting any single knob costs Brier or AUC on at least one seed. The shipped set is ahead of radar-5 on 11 of 12 two-seed comparisons, tied on the twelfth (ratio AUC seed 2). Size weights ship on the ratio fit only — weighting both fits cost MAE on both seeds. Stem terms lift odds AUC 0.78 → 0.84 on both seeds; gradient boosting was dropped.</p></div>';
}
function evidenceHTML(){
var vs=V.value_shipped,acc=DATA.accounting;
var r3=null,noStem=null;
V.odds_ablation.forEach(function(a){if(a.variant==='radar-3 odds design')r3=a;if(a.variant==='rich design + isotonic, no stem features')noStem=a;});
var vc=verdictCounts();
var widths=DATA.rows.map(function(r){return r.rank_p90-r.rank_p10+1;}).sort(function(a,b){return a-b;});
var medBand=widths[Math.floor(widths.length/2)];
var tiles=[
['Token-odds AUC (held out ×2)',num3(V.odds_shipped.auc),'seed 2 '+num3(V.odds_seed2.auc)+'; no-stem '+num3(noStem?noStem.auc:0)+'; radar-3 '+num3(r3?r3.auc:0)],
['Token-odds Brier',num3(V.odds_shipped.brier),'seed 2 '+num3(V.odds_seed2.brier)+'; no-stem '+num3(noStem?noStem.brier:0)+'; cal. slope '+num3(V.odds_shipped.cal_slope)],
['Value MAE (log mcap)',num3(vs.mae_log),'seed 2 '+num3(V.value_seed2.mae_log)+'; typical miss ×'+vs.miss_mean.toFixed(2)+', median ×'+vs.miss_median.toFixed(2)],
['Walk-forward miss','×'+V.value_walkforward.miss_mean.toFixed(2),'×'+V.value_walkforward_multiple.toFixed(2)+' tighter than starter, ×'+V.value_walkforward_naive_multiple.toFixed(2)+' than naive median ('+V.value_walkforward.n+' rows)'],
['Conformal value interval',Math.round(V.conformal_coverage*100)+'% / '+Math.round(V.conformal_coverage_seed2*100)+'% covered','80% target both seeds; ×'+Math.round(V.conformal_width_x)+' wide; WF '+Math.round(V.conformal_wf_coverage*100)+'%'],
['Bootstrap rank ranges',V.bootstrap_draws+' refits','each rank: 10–90% band + median; median band '+medBand+' places'],
['Farm verdicts vs T-bill hurdle',vc.FARM+' FARM','hurdle breakeven ≤ $1,000 after a 4%/yr charge; '+vc.MARGINAL+' MARGINAL · '+vc.SKIP+' SKIP']
];
var tileHTML=tiles.map(function(t){return'<div class="tile"><span>'+t[0]+'</span><b>'+t[1]+'</b><small>'+t[2]+'</small></div>';}).join('');
return'<section class="evidence"><div class="evidence-head">'+'<h1>Evidence first: a radar trained and tested on the snapshot itself</h1>'+'<p>Value-if-launched is one joint fit — size spline in TVL, size rank inside the category, shrunk intercept and size slope per category, blended with a size-weighted offset-ratio fit — trained on the '+V.value_train_n+' protocols with a recorded market cap ('+V.value_fit_n+' after quarantining '+V.value_trimmed_n+' dead/moonshot ratios). Token odds are an isotonic-calibrated logistic model over all '+V.odds_n+' protocols; its strongest signal is name-stem peer structure: a protocol whose name family trades tokens records one far more often. Expected value = value x odds. Every choice below was tested held-out on two CV seeds under a stated rule; every number is out-of-fold.</p></div>'+'<div class="tiles">'+tileHTML+'</div>'+'<p class="strip">'+acc.total+' accounted: <b>'+acc.ranked+' ranked</b> · '+acc.token_trades+' token-trading · '+acc.exchange+' CEX · '+acc.versioned_pool+' versioned · '+acc.watchlist_rule+' watchlist-rule</p>'+'<p class="accounting">The floor selects the watchlist, not the board: every protocol passing every condition the watchlist rule states in the snapshot\'s own fields is ranked at any size ('+DATA.watchlist_size+' watchlist + '+DATA.early_size+' beyond). Twenty sit above the floor yet off the watchlist only on DefiLlama\'s parent-protocol record, which the snapshot does not carry; the ledger names each. Held out: wrapped/staked/bridged forms of traded tokens, staking products, exchanges.</p>'+'<p class="selfcheck">Browser refit: recomputes all '+refit.total+' rows from the fitted coefficients — '+refit.match+' match board.json (largest drift '+(refit.maxDrift*100).toFixed(2)+'%). Placebos collapse to chance: shuffled caps → MAE '+num3(V.value_placebo.mae_log)+', R² '+num3(V.value_placebo.r2_log)+'; shuffled labels → odds AUC '+num3(V.odds_placebo.auc)+' (five shuffles each).</p>'+'<div class="evidence-cols">'+scatterHTML()+calibrationHTML()+'</div>'+'<div class="evidence-cols">'+valueTableHTML()+oddsTableHTML()+'</div>'+'<div class="evidence-cols">'+ablationHTML()+'<div><h3>How to read this board</h3><ul class="readlist">'+
'<li><b>Value if launched</b> — what the token would be worth if the record stayed as is: size curve plus category contribution.</li>'+'<li><b>Token odds</b> — peer prevalence as a 12-month proxy, name-stem family included; detail views name the pushing terms.</li>'+'<li><b>Value range</b> — split-conformal 80% interval from held-out residuals ('+Math.round(V.conformal_coverage*100)+'% coverage). <b>Rank range</b> — 10th–90th percentile + median over '+V.bootstrap_draws+' bootstrap refits. Wide is honest: value error is large.</li>'+'<li><b>Verdict</b> — costed farm economics under a 5% pro-rata pool floor; FARM must clear a 4%/yr T-bill hurdle. Net/h shown at a $1,000 stake, with flip thresholds.</li>'+'<li><b>Compare</b> — tick up to three rows to set side by side.</li>'+'</ul></div></div></section>';
}
function optionHTML(value,label,selected){return'<option value="'+esc(value)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';}
function selectField(id,label,options,current){return'<div class="field"><label for="'+id+'">'+label+'</label>'+'<select id="'+id+'" aria-label="'+label+'">'+options.map(function(o){return optionHTML(String(o[0]),o[1],String(o[0])===String(current));}).join('')+'</select></div>';}
function controlsHTML(){
var vc=verdictCounts();
var count=state.tab==='pre-token'?visibleRows().length+' rows':state.tab==='live'?DATA.live.length+' live-token':DATA.ledger.length+' ledger rows';
var filters=state.tab==='pre-token'
?selectField('category','Category',[['all','All']].concat(distinct('category').map(function(c){return[c,c];})),state.category)+selectField('chain','Chain',[['all','All']].concat(distinct('chains').map(function(c){return[c,c];})),state.chain)+selectField('verdict','Farm verdict',[['all','All'],['FARM','FARM ('+vc.FARM+')'],['MARGINAL','MARGINAL ('+vc.MARGINAL+')'],['SKIP','SKIP ('+vc.SKIP+')']],state.verdict)+
selectField('minOdds','Min odds',[[0,'Any'],[0.3,'30%+'],[0.5,'50%+'],[0.7,'70%+']],state.minOdds)+selectField('minTvl','Min TVL',[[0,'Any'],[1e7,'$10M+'],[5e7,'$50M+'],[1e8,'$100M+'],[5e8,'$500M+'],[1e9,'$1B+']],state.minTvl)
:'';
var search=state.tab==='ledger'
?'<div class="field"><label for="lq">Search the ledger</label>'+'<input type="search" id="lq" placeholder="Name or category" value="'+esc(state.ledgerQ)+'" aria-label="Search"></div>'+selectField('ldisp','Disposition',[['all','All'],['ranked','Ranked'],['token-trades','Token trades'],['exchange','Exchange'],['versioned-pool','Versioned pool'],['watchlist-rule','Watchlist rule']],state.ledgerDisp)
:'<div class="field"><label for="q">Search</label>'+'<input type="search" id="q" placeholder="Search name or category" value="'+esc(state.q)+'" aria-label="Search"></div>';
return'<div class="controls">'+search+filters+'<div class="field"><span class="sub">View</span><div class="tabs">'+[['pre-token','Board'],['live','Live'],['ledger','758 ledger']].map(function(t){return'<button type="button" data-tab="'+t[0]+'" aria-pressed="'+(state.tab===t[0])+'">'+t[1]+'</button>';}).join('')+'</div></div>'+'<span class="count">'+esc(count)+'</span></div>';
}
function sortButton(key,label){var arrow=state.sort===key?'<span aria-hidden="true">'+(state.dir<0?' v':' ^')+'</span>':'';return'<th scope="col"><button type="button" data-sort="'+key+'">'+label+arrow+'</button></th>';}
function subLine(r){var chains=r.chains||[];var shown=chains.slice(0,2).join(', ');var rest=chains.length>2?' +'+(chains.length-2):'';return(r.category||'Other')+' on '+(shown||'unnamed chain')+rest;}
function verdictChip(v){return'<span class="verdict v-'+v.toLowerCase()+'">'+v+'</span>';}
function nameCell(r){return'<div class="name"><b>'+esc(r.name)+'</b><span class="sub">'+esc(subLine(r))+'</span></div>';}
function boardRowHTML(r,maxImplied){
var growthClass=r.change_7d===null?'':r.change_7d>=0?'pos':'neg';
var width=Math.max(3,Math.round((r.implied_value_usd/maxImplied)*100));
var inCompare=state.compare.indexOf(r.slug)>=0;
return'<tr data-slug="'+esc(r.slug)+'" data-selected="'+(state.selected===r.slug)+'" tabindex="0">'+'<td><span class="rank">'+r.rank+'</span><span class="range">'+r.rank_p10+'–'+r.rank_p90+'</span></td>'+'<td>'+nameCell(r)+'</td>'+'<td class="num">'+money(r.tvl_usd)+'</td>'+'<td class="num '+growthClass+'">'+pct(r.change_7d)+'</td>'+'<td class="num">'+money(r.value_if_launched_usd)+'</td>'+'<td class="num">'+oddsPct(r.token_odds)+'</td>'+
'<td><div class="implied"><div class="bar" aria-hidden="true"><i style="width:'+width+'%"></i></div>'+'<span class="num">'+money(r.implied_value_usd)+'</span></div></td>'+'<td class="num">'+signedMoney(r.farm.net_per_hour_at_1000_usd)+'/h</td>'+'<td>'+verdictChip(r.farm.verdict)+'</td>'+'<td><label class="cmp"><input type="checkbox" data-compare="'+esc(r.slug)+'"'+(inCompare?' checked':'')+' aria-label="Compare '+esc(r.name)+'"> compare</label></td></tr>';
}
function compareHTML(){
if(state.compare.length===0)return'';
var rows=state.compare.map(rowBySlug).filter(Boolean);
function cell(label,pick){return'<tr><td class="sub">'+label+'</td>'+rows.map(function(r){return'<td class="num">'+pick(r)+'</td>';}).join('')+'</tr>';}
return'<section class="panel compare"><div class="compare-head"><h2>Compare '+rows.length+' protocol'+(rows.length===1?'':'s')+'</h2>'+'<button class="button" type="button" data-action="clear-compare">Clear</button></div>'+'<div class="scroll-x"><table class="mini compare-table"><thead><tr><th></th>'+
rows.map(function(r){return'<th scope="col">#'+r.rank+' '+esc(r.name)+'</th>';}).join('')+'</tr></thead><tbody>'+cell('Expected value',function(r){return money(r.implied_value_usd);})+cell('EV range (conformal)',function(r){return money(r.ev_p10_usd)+' – '+money(r.ev_p90_usd);})+cell('Value if launched',function(r){return money(r.value_if_launched_usd);})+
cell('Value range (conformal)',function(r){return money(r.value_p10_usd)+' – '+money(r.value_p90_usd);})+cell('Token odds',function(r){return oddsPct(r.token_odds);})+cell('TVL',function(r){return money(r.tvl_usd);})+cell('7-day growth',function(r){return pct(r.change_7d);})+cell('Age with no token',function(r){return age(r.age_days);})+cell('Rank range (median)',function(r){return r.rank_p10+'–'+r.rank_p90+' ('+r.rank_p50+')';})+cell('Verdict',function(r){return r.farm.verdict;})+
cell('Hurdle breakeven stake',function(r){return r.farm.hurdle_breakeven_stake_usd===null?'none':money(r.farm.hurdle_breakeven_stake_usd);})+cell('Net/h @ $1,000 stake',function(r){return signedMoney(r.farm.net_per_hour_at_1000_usd)+'/h';})+cell('Clears T-bill hurdle',function(r){return r.farm.clears_hurdle?'yes':'no';})+cell('Pool % to flip to FARM',function(r){return r.farm.verdict==='FARM'?'already FARM':r.farm.flip.pool_pct_needed===null?'never':r.farm.flip.pool_pct_needed.toFixed(1)+'%';})+'</tbody></table></div></section>';
}
function boardHTML(){
var list=orderedRows(visibleRows());
if(list.length===0){return'<div class="panel"><div class="empty">'+'<h2>No matches</h2>'+'<p>Clear the search or filters.</p>'+'<button class="button primary" type="button" data-action="clear">Clear filters</button>'+'</div></div>';}
var maxImplied=DATA.rows[0].implied_value_usd||1;
var rows=list.map(function(r){return boardRowHTML(r,maxImplied);}).join('');
return compareHTML()+'<div class="panel"><div class="scroll-x"><table>'+'<caption class="sub">Pre-token protocols ranked by expected value (value if launched x token odds). Rank range is the bootstrap 10th–90th percentile; value ranges in the detail view are conformal. Net/h: farm net per hour at a $1,000 stake, after gas and time. Select a row for its breakdown and farm plan.</caption>'+
'<thead><tr>'+sortButton('implied','Rank')+sortButton('name','Protocol')+sortButton('tvl','TVL')+sortButton('growth','7d')+sortButton('value','Value if launched')+sortButton('odds','Token odds')+sortButton('implied','Expected value')+sortButton('net','Net/h @ $1k')+'<th scope="col">Verdict</th><th scope="col">Compare</th></tr></thead>'+'<tbody>'+rows+'</tbody></table></div></div>';
}
function liveHTML(){
var rows=DATA.live.map(function(r){var growthClass=r.change_7d!==null&&r.change_7d>=0?'pos':'neg';return'<tr><td><span class="status live">live</span></td>'+'<td>'+nameCell(r)+'</td>'+'<td class="num">'+money(r.tvl_usd)+'</td>'+'<td class="num '+growthClass+'">'+pct(r.change_7d)+'</td>'+'<td class="num">'+money(r.mcap_usd)+'</td>'+'<td><span class="status live">already trades</span></td></tr>';}).join('');
return'<div class="panel"><div class="scroll-x"><table>'+'<caption class="sub">These already trade: market cap is a fact, not a model. The '+V.value_train_n+' with caps trained the value model; all '+DATA.accounting.token_trades+' are in the ledger.</caption>'+'<thead><tr><th scope="col">Status</th><th scope="col">Protocol</th><th scope="col">TVL</th>'+'<th scope="col">7d</th><th scope="col">Market cap</th><th scope="col">Token</th></tr></thead>'+'<tbody>'+rows+'</tbody></table></div></div>';
}
function ledgerHTML(){
var q=state.ledgerQ.trim().toLowerCase();
var list=DATA.ledger.filter(function(r){
if(state.ledgerDisp!=='all'&&r.disposition!==state.ledgerDisp)return false;
if(!q)return true;
return[r.name,r.slug,r.category||'',r.reason].join(' ').toLowerCase().indexOf(q)>=0;
});
var rows=list.map(function(r){return'<tr'+(r.rank!==null?' data-slug="'+esc(r.slug)+'" tabindex="0"':'')+'>'+'<td><div class="name"><b>'+esc(r.name)+'</b><span class="sub">'+esc(r.category||'Other')+(r.on_watchlist?' · watchlist':'')+'</span></div></td>'+'<td class="num">'+money(r.tvl_usd)+'</td>'+'<td class="num">'+(r.mcap_usd===null?'—':money(r.mcap_usd))+'</td>'+'<td><span class="disp d-'+r.disposition+'">'+r.disposition.replace(/-/g,' ')+'</span></td>'+'<td class="sub">'+esc(r.reason)+'</td>'+'<td class="num">'+(r.rank===null?'—':'#'+r.rank)+'</td></tr>';}).join('');
return'<div class="panel"><div class="scroll-x"><table>'+'<caption class="sub">All '+DATA.accounting.total+' snapshot protocols: '+DATA.accounting.ranked+' ranked, '+DATA.accounting.token_trades+' token trades, '+DATA.accounting.exchange+' exchanges, '+DATA.accounting.versioned_pool+' versioned pools, '+DATA.accounting.watchlist_rule+' watchlist-rule. '+list.length+' shown; select a ranked row for detail.</caption>'+'<thead><tr><th scope="col">Protocol</th><th scope="col">TVL</th><th scope="col">Market cap</th>'+'<th scope="col">Disposition</th><th scope="col">Reason</th><th scope="col">Rank</th></tr></thead>'+'<tbody>'+rows+'</tbody></table></div></div>';
}
function integrityHTML(){
return'<section class="panel integrity"><h2>Method, limits, integrity</h2>'+'<div class="evidence-cols"><div><h3>Method</h3><ul class="readlist">'+'<li>Value: one joint Huber fit (delta 1.345) of log mcap on a size spline in log<sub>10</sub> TVL (hinges $3.2M/$32M/$320M/$3.2B, ridge 60), size rank inside the category, ridge-shrunk category intercept (lambda 8) and size slope (lambda 100); a second fit on log(mcap/TVL), size-weighted (TVL/$100M)<sup>0.25</sup> in [0.4, 2.5], blends in at 21%. Trained on '+V.value_fit_n+' of '+V.value_train_n+' non-CEX protocols (mcap &gt; 0); '+V.value_trimmed_n+' ratios outside [0.0075, 200] quarantined.</li>'+
'<li>Odds: penalized logistic regression on “records a token” over '+V.odds_n+' protocols — shrunk category rate and intercept, size, age, chains, growth, dominance, name-shape, listing-year and chain-presence terms, plus name-stem peer terms (rates among protocols sharing name stem, slug stem, two-word stem or a rare name word; aggregates inside each fold, leave-one-out for training rows) — isotonic-calibrated on inner out-of-fold predictions, clamped 2–95%.</li>'+'<li>Validation: stratified 5-fold CV on two seeds plus walk-forward by listing date, both models — walk-forward scored against the kit starter and a naive train-median baseline on the same rows; shuffled-outcome placebos; ablations under a stated two-seed rule.</li>'+'<li>Uncertainty: value ranges are split-conformal (pooled two-seed residual quantiles, '+Math.round(V.conformal_coverage*100)+'% / '+Math.round(V.conformal_coverage_seed2*100)+'% coverage at an 80% target); rank ranges from '+V.bootstrap_draws+' bootstrap refits re-ranking the board (10th–90th percentile + median), odds at full fit.</li>'+
'<li>Farm economics: gas by cheapest chain (setup/weekly/exit), time at $5/h, farmer pool 5% of value-if-launched split pro-rata (a floor), and the stake charged 4%/yr T-bill over the hold. FARM requires hurdle breakeven ≤ $1,000 (at 2%: 4 rows clear; at 6%: 2). Stake is recoverable capital, never a cost.</li>'+'</ul></div><div><h3>Limits</h3><ul class="readlist">'+'<li>“Records no token” is DefiLlama’s record, not proof: a protocol may have a token its record lacks.</li>'+'<li>Token odds are cross-sectional peer prevalence used as a 12-month proxy — no launch dates exist, so no dated forecast is claimed. Walk-forward: the level shifts for newer listings; ranking is the robust part.</li>'+
'<li>Value error is large: MAE '+num3(V.value_shipped.mae_log)+' log, typical ×'+V.value_shipped.miss_mean.toFixed(2)+' miss. Ranks are claims with ranges, not facts.</li>'+'<li>Market caps include dead and moonshot tokens; Huber fitting plus quarantine limit their pull, not remove it. Exchanges are excluded from training and ranking; wrapped, staked and bridged forms of traded tokens are held out at every size, and versioned pools (V2/V3) held out so one launch is never ranked twice.</li>'+'<li>Implied value is this entry’s own claim, never make.fun’s. Nothing here is financial advice.</li>'+'</ul></div></div>'+
'<p class="sub">Snapshot '+esc(DATA.as_of)+' · '+esc(DATA.source)+' · floor $'+Math.round(DATA.floor_usd/1e6)+'M · model '+esc(DATA.model_version)+'. Refit check: '+refit.match+' of '+refit.total+' rows match board.json.</p></section>';
}
var dialog=document.createElement('dialog');
dialog.className='detail';dialog.id='detail';dialog.setAttribute('aria-labelledby','detail-title');
document.body.appendChild(dialog);
function splitStep(s){var at=s.indexOf(' Cost: ');if(at<0)return{action:s,tail:''};return{action:s.slice(0,at),tail:s.slice(at+1)};}
function driversHTML(row){
var max=0;row.odds_drivers.forEach(function(d){max=Math.max(max,Math.abs(d.contribution));});
return row.odds_drivers.map(function(d){var w=max===0?0:Math.round((Math.abs(d.contribution)/max)*100);var cls=d.contribution>=0?'up':'down';return'<div class="driver"><span>'+esc(d.label)+'</span>'+'<span class="dbar" aria-hidden="true"><i class="'+cls+'" style="width:'+w+'%"></i></span>'+'<b class="num">'+(d.contribution>=0?'+':'')+d.contribution.toFixed(2)+'</b></div>';}).join('');
}
function whatIf(row,poolPct,stake){
var e=row.farm,tvl=Math.max(row.tvl_usd,1);
var reward=(poolPct/100)*row.implied_value_usd*(stake/tvl);
var perDollar=(poolPct/100)*row.implied_value_usd/tvl;
var h=(e.hurdle_rate_pct/100)*(e.hold_days/365);
var be=perDollar>h?e.total_cost_usd/(perDollar-h):null;
var verdict=be!==null&&be<=1000?'FARM':be!==null&&be<=5000?'MARGINAL':'SKIP';
return{reward:reward,net:reward-e.total_cost_usd-stake*h,be:be,verdict:verdict};
}
function kvRow(l){return'<div><span>'+l[0]+'</span><b class="num">'+l[1]+'</b></div>';}
function kvRows(pairs){return pairs.map(kvRow).join('');}
function detailHTML(row){
var steps=farmSteps(row),rec=recompute(row),e=row.farm;
var catMult=Math.exp(row.category_intercept_log);
var lines=[
['TVL',money(row.tvl_usd)],['Size curve value',money(Math.exp(rec.curveLog))],['Category contribution ('+(row.category||'Other')+', n='+row.category_train_n+')','×'+catMult.toFixed(2)],['Value if launched',money(row.value_if_launched_usd)],
['Value range (conformal 80%)',money(row.value_p10_usd)+' – '+money(row.value_p90_usd)],['Category token rate',oddsPct(row.odds_category_rate)],
['Age with no token',age(row.age_days)],['Seven-day growth',pct(row.change_7d)],['Token odds',oddsPct(row.token_odds)],
['EV range (conformal)',money(row.ev_p10_usd)+' – '+money(row.ev_p90_usd)],['Rank range p10–p90 (median)',row.rank_p10+' – '+row.rank_p90+' ('+row.rank_p50+') of '+DATA.board_size]
];
var breakdown=kvRows(lines)+'<div class="total"><span>Expected value</span><b class="num">'+money(row.implied_value_usd)+'</b></div>';
var rangeLeft=Math.round((row.rank_p10/DATA.board_size)*100);
var rangeWidth=Math.max(2,Math.round(((row.rank_p90-row.rank_p10)/DATA.board_size)*100));
var rangeMark=Math.round((row.rank/DATA.board_size)*100);
var rangeBar='<div class="rangebar" aria-hidden="true"><i class="band" style="left:'+rangeLeft+'%;width:'+rangeWidth+'%"></i><i class="mark" style="left:'+rangeMark+'%"></i></div>'+'<p class="sub">Rank '+row.rank+'; bootstrap band '+row.rank_p10+'–'+row.rank_p90+', median '+row.rank_p50+' ('+V.bootstrap_draws+' refits).</p>';
var sens=[2,5,10].map(function(pool){var w=whatIf(row,pool,e.stake_usd);return'<tr'+(pool===e.pool_pct?' class="kept"':'')+'><td>'+pool+'% pool</td><td class="num">'+money2(w.reward)+'</td><td class="num">'+(w.be===null?'n/a':money2(w.be))+'</td><td>'+w.verdict+'</td></tr>';}).join('');
var flip=e.verdict==='FARM'
?'<p class="sub">Already FARM: it clears the 4%/yr T-bill hurdle at the assumed 5% pool.</p>'
:'<p class="sub">To flip to FARM: farmer pool '+(e.flip.pool_pct_needed===null?'never reaches it':'at '+e.flip.pool_pct_needed.toFixed(1)+'% instead of 5%')+'; token odds '+(e.flip.odds_needed===null?'cannot reach it':'at '+oddsPct(Math.min(e.flip.odds_needed,1))+(e.flip.odds_needed>1?' (beyond certainty)':''))+'; value if launched ×'+(e.flip.value_multiplier_needed===null?'—':e.flip.value_multiplier_needed.toFixed(1))+'.</p>';
var econ='<div class="breakdown">'+[
['Stake (recoverable)',money(e.stake_usd)],['Gas setup (2 txs)',money2(e.gas_setup_usd)],['Gas weekly qualifying txs',money2(e.gas_weekly_usd)],
['Gas exit (2 txs)',money2(e.gas_exit_usd)],['Time: '+e.time_hours.toFixed(1)+'h at $5/h',money2(e.time_cost_usd)],['All-in cost',money2(e.total_cost_usd)],
['Reward EV at stake ('+e.pool_pct+'% pool)',money2(e.reward_ev_usd)],['Net EV at stake',signedMoney(e.net_ev_usd)],['Net EV per hour',signedMoney(e.net_per_hour_usd)+'/h'],
['T-bill hurdle ('+e.hurdle_rate_pct+'%/yr, '+e.hold_days+'d)',money2(e.hurdle_cost_usd)],['Net after hurdle',signedMoney(e.net_after_hurdle_usd)],['Net/h at $1,000 stake',signedMoney(e.net_per_hour_at_1000_usd)+'/h'],
['Breakeven (pre-hurdle)',e.breakeven_stake_usd===null?'none':money(e.breakeven_stake_usd)]
].map(kvRow).join('')+'<div class="total"><span>Hurdle breakeven stake</span><b class="num">'+(e.hurdle_breakeven_stake_usd===null?'none':money(e.hurdle_breakeven_stake_usd))+'</b></div></div>'+'<table class="mini"><thead><tr><th>Pool sensitivity</th><th>Reward EV</th><th>Hurdle breakeven</th><th>Verdict</th></tr></thead><tbody>'+sens+'</tbody></table>'+flip+'<div class="whatif"><h4>What-if</h4>'+
'<label>Pool <b id="wi-pool-v">5%</b><input type="range" id="wi-pool" min="1" max="15" step="0.5" value="5" aria-label="Pool percent"></label>'+'<label>Stake <b id="wi-stake-v">'+money(e.stake_usd)+'</b><input type="range" id="wi-stake" min="25" max="1000" step="25" value="'+e.stake_usd+'" aria-label="Stake"></label>'+'<p class="sub" id="wi-out"></p>'+'<p class="sub">Verdict '+e.verdict+': FARM when hurdle breakeven ≤ $1,000 (stake charged 4%/yr T-bill over the hold), MARGINAL ≤ $5,000, else SKIP. Pro-rata is the floor; activity allocations can beat it.</p></div>';
var plan=steps.map(function(s){var part=splitStep(s);return'<li><b>'+esc(part.action)+'</b><span class="cost">'+esc(part.tail)+'</span></li>';}).join('');
var drift=Math.abs(rec.ev-row.implied_value_usd)/Math.max(row.implied_value_usd,1);
var note='Model '+DATA.model_version+': one fitted pipeline scores every protocol; this page recomputes the row as '+money(rec.ev)+(drift<0.005?', matching board.json.':', differing from the board by '+(drift*100).toFixed(1)+'%.')+' Expected value is an estimate, not a price.';
return'<div class="detail-top"><div>'+'<span class="kicker">Rank '+row.rank+' of '+DATA.board_size+' · records no token</span>'+'<h2 id="detail-title">'+esc(row.name)+'</h2>'+'<p class="sub">'+esc((row.category||'Other')+' on '+((row.chains||[]).join(', ')||'unnamed chain'))+'</p>'+'</div>'+'<button class="close" type="button" aria-label="Close" data-action="close">Close</button></div>'+'<section class="detail-block"><h3>Expected value: value x odds</h3>'+'<div class="breakdown">'+breakdown+'</div>'+rangeBar+'<h4>What pushes the odds</h4><div class="drivers">'+driversHTML(row)+'</div>'+
'<p class="sub">Signed log-odds contributions. '+note+'</p></section>'+'<section class="detail-block"><h3>Farm economics</h3>'+econ+'</section>'+'<section class="detail-block"><h3>Farm plan</h3>'+'<ol class="steps">'+plan+'</ol></section>';
}
function updateWhatIf(row){
var poolEl=document.getElementById('wi-pool'),stakeEl=document.getElementById('wi-stake'),out=document.getElementById('wi-out');
if(!poolEl||!stakeEl||!out)return;
var pool=parseFloat(poolEl.value),stake=parseFloat(stakeEl.value);
document.getElementById('wi-pool-v').textContent=pool.toFixed(1)+'%';
document.getElementById('wi-stake-v').textContent=money(stake);
var w=whatIf(row,pool,stake);
out.textContent='At '+pool.toFixed(1)+'% pool, '+money(stake)+' staked: reward EV '+money2(w.reward)+', net after hurdle '+signedMoney(w.net)+' ('+signedMoney(w.net/row.farm.time_hours)+'/h), hurdle breakeven '+(w.be===null?'none':money(w.be))+' → '+w.verdict+'.';
}
function openDetail(slug){
var row=rowBySlug(slug);if(!row)return;
state.selected=slug;writeHash();
dialog.innerHTML=detailHTML(row);
if(typeof dialog.showModal==='function'){if(!dialog.open)dialog.showModal();}else{dialog.setAttribute('open','');}
updateWhatIf(row);
}
function render(){
var body=state.tab==='pre-token'?boardHTML():state.tab==='live'?liveHTML():ledgerHTML();
var shell='<div class="shell">'+headerHTML()+evidenceHTML()+controlsHTML()+body+(state.tab==='pre-token'?integrityHTML():'')+'</div>';
app.innerHTML=shell;app.setAttribute('aria-busy','false');
if(state.selected)openDetail(state.selected);
}
function clearFilters(){state.q='';state.category='all';state.chain='all';state.minTvl=0;state.verdict='all';state.minOdds=0;}
app.addEventListener('click',function(e){
var sortBtn=e.target.closest?e.target.closest('[data-sort]'):null;
if(sortBtn){var key=sortBtn.getAttribute('data-sort');if(state.sort===key)state.dir=-state.dir;else{state.sort=key;state.dir=-1;}render();return;}
var tabBtn=e.target.closest?e.target.closest('[data-tab]'):null;
if(tabBtn){state.tab=tabBtn.getAttribute('data-tab');writeHash();render();return;}
if(e.target.closest&&e.target.closest('[data-action="clear"]')){clearFilters();writeHash();render();return;}
if(e.target.closest&&e.target.closest('[data-action="clear-compare"]')){state.compare=[];render();return;}
if(e.target.closest&&e.target.closest('[data-compare]'))return;
var row=e.target.closest?e.target.closest('tr[data-slug]'):null;
if(row)openDetail(row.getAttribute('data-slug'));
});
app.addEventListener('change',function(e){
var cmp=e.target.closest?e.target.closest('[data-compare]'):null;
if(cmp){
var slug=cmp.getAttribute('data-compare'),at=state.compare.indexOf(slug);
if(cmp.checked&&at<0){if(state.compare.length>=3)state.compare.shift();state.compare.push(slug);}
else if(!cmp.checked&&at>=0){state.compare.splice(at,1);}
render();return;
}
if(e.target.id==='category')state.category=e.target.value;
else if(e.target.id==='chain')state.chain=e.target.value;
else if(e.target.id==='minTvl')state.minTvl=parseInt(e.target.value,10)||0;
else if(e.target.id==='verdict')state.verdict=e.target.value;
else if(e.target.id==='minOdds')state.minOdds=parseFloat(e.target.value)||0;
else if(e.target.id==='ldisp')state.ledgerDisp=e.target.value;
else return;
writeHash();render();
});
app.addEventListener('keydown',function(e){
if(e.key!=='Enter'&&e.key!==' ')return;
var row=e.target.closest?e.target.closest('tr[data-slug]'):null;
if(row){e.preventDefault();openDetail(row.getAttribute('data-slug'));}
});
app.addEventListener('input',function(e){
if(e.target.id==='q'){state.q=e.target.value;writeHash();render();var q=document.getElementById('q');if(q){q.focus();q.setSelectionRange(q.value.length,q.value.length);}}
else if(e.target.id==='lq'){state.ledgerQ=e.target.value;render();var lq=document.getElementById('lq');if(lq){lq.focus();lq.setSelectionRange(lq.value.length,lq.value.length);}}
});
dialog.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('[data-action="close"]'))dialog.close();});
dialog.addEventListener('input',function(e){if(e.target.id==='wi-pool'||e.target.id==='wi-stake'){var row=rowBySlug(state.selected);if(row)updateWhatIf(row);}});
dialog.addEventListener('close',function(){state.selected=null;writeHash();render();});
readHash();render();
window.addEventListener('hashchange',function(){
var was=state.selected;
clearFilters();state.tab='pre-token';state.selected=null;readHash();
if(was&&!state.selected&&dialog.open)dialog.close();
render();
});
window.addEventListener('keydown',function(e){if(e.key==='Escape'&&dialog.open)dialog.close();});
})();
