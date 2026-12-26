const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
const elements={};
for(const [,id] of read('index.html').matchAll(/id="([^"]+)"/g))
  elements[id]={value:'',appendChild(){},addEventListener(){}};
const ctx=vm.createContext({document:{getElementById:k=>elements[k],createElement:()=>({addEventListener(){}})},URL});
const run=s=>vm.runInContext(s,ctx);
run(read('compass.js')+'\n'+read('app.js').split("document.querySelectorAll('.bottom-nav button').forEach(b=>b.addEventListener")[0]);
ctx.data=JSON.parse(read('data/latest.json'));
run('Date.now=()=>Date.parse(data.generated_at);renderResearch(data);ScoutCompass.render(data)');
const board=elements['home-signals'].innerHTML;
assert.equal(board,elements['all-signals'].innerHTML);
console.log(board.replace(/<[^>]+>/g,' ').slice(0,420));
const quote={symbol:'TEST',name:'Example',as_of:ctx.data.generated_at,price:9,status:'INVESTIGATE',score:81,
  price_plan:{entry_ceiling:10,exit_review_low:13,signal:'ENTRY CANDIDATE',currency:'USD'}};
const waiting={...quote,symbol:'WAIT1',price:12,price_plan:{...quote.price_plan,signal:'WAIT FOR ENTRY'}};
const rows=Array.from({length:12},(_,i)=>({...quote,symbol:'SYM'+i}));
ctx.data.research={entry_candidates:[...rows,...rows,{...quote,score:79},{...quote,as_of:'2001-01-01'},{...quote,price:11}],entry_watch:[waiting]};
assert.equal(run('ScoutCompass.signals(data).buy.length'),12);
assert.equal(run('ScoutCompass.signals(data).wait.length'),1);
run('ScoutCompass.render(data)');
assert.equal((elements['home-signals'].innerHTML.match(/<b>BUY<\/b>/g)||[]).length,12);
run('Date.now=()=>Date.parse(data.generated_at)+25*3600000;ScoutCompass.render(data)');
assert.ok(!elements['home-signals'].innerHTML.includes('<b>BUY</b>'));

// More than eight eligible WAIT tickers must survive deduplication and
// show the journal information alongside the current price ceiling.
const waits=Array.from({length:13},(_,i)=>({...waiting,symbol:'W'+i}));
ctx.data.research.entry_watch=[...waits,...waits];
ctx.data.research.scoreboard={records:[
  {symbol:'W1',decision_at:'2026-11-01',buy_ceiling:10,result:{status:'WAITING_TO_BUY'}},
  {symbol:'SYM0',result:{status:'OPEN',entry_price:8,entry_at:'2026-11-02'}}]};
run('Date.now=()=>Date.parse(data.generated_at);ScoutCompass.render(data)');
const fullBoard=elements['home-signals'].innerHTML;
assert.equal(fullBoard,elements['all-signals'].innerHTML);
assert.equal((fullBoard.match(/<b>WAIT<\/b>/g)||[]).length,13);
assert.ok(fullBoard.includes('1 awaiting entry')&&fullBoard.includes('Paper buy US$8.00'));
assert.ok(fullBoard.includes('Waiting at US$10.00'));
