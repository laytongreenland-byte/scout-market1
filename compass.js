'use strict';
// Scout Compass: a plain-English, NZ small-investor lens over the existing data.
// Deliberately no third-party services, account login, trading or invented targets.
const ScoutCompass=(()=>{
  const el=id=>document.getElementById(id);
  let latest=null,quoteTerm='',quoteType='all',allQuotes=false;
  let researchTerm='',researchType='all',allResearch=false;
  const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const nzd=n=>Number(n||0).toLocaleString('en-NZ',{minimumFractionDigits:2,maximumFractionDigits:2});
  const reasonBySignal={
    'ENTRY CANDIDATE':'Its screen and hypothetical entry ceiling align. Check primary filings and current costs first.',
    'WAIT FOR ENTRY':'Interesting business, but Scout wants a better price before considering it.',
    'QUALITY GATE NOT MET':'The price may appear cheap, but company-quality requirements are not satisfied.',
    'ABOVE BASE CASE':'The price exceeds Scout’s illustrative base-case valuation.',
    'POSSIBLE VALUE TRAP':'It may be cheap because of an underlying business problem. Investigate before acting.',
    'NO RELIABLE PRICE RANGE':'The inputs or valuation method are not reliable enough to suggest a buy price.'
  };
  function explainCandidate(c){
    const p=c.price_plan||{};
    if(c.status==='INSUFFICIENT DATA')return 'Not enough reliable company information to decide.';
    return reasonBySignal[p.signal]||'Not enough evidence for a confident decision. Research further.';
  }
  function settings(){
    const amount=Math.max(0,Number(el('trade-amount')?.value)||0);
    const dealing=Math.max(0,Number(el('dealing-fee')?.value)||0);
    const fx=Math.max(0,Number(el('fx-fee')?.value)||0);
    const dragPct=(dealing+fx)*2;
    return {amount,dragPct,total:amount*dragPct/100};
  }
  function refreshCost(){
    const target=el('cost-glance');if(!target)return;
    const cfg=settings();
    target.innerHTML='<p><strong>NZ$'+nzd(cfg.total)+'</strong> estimated buy-and-sell fees on a <strong>NZ$'+nzd(cfg.amount)+'</strong> trade.</p>'+
      '<p>That is about <strong>'+nzd(cfg.dragPct)+'%</strong> of the trade before spreads, exchange-rate movements and tax. A good-looking share price can still be a bad small trade.</p>';
  }
  function renderSummary(data){
    const r=data.research||{},cov=data.coverage||{};
    const count=cov.configured_symbols??(data.tracked_symbols||[]).length;
    const priced=cov.quotes_fresh_this_scan??(data.quotes||[]).filter(q=>typeof q.price==='number'&&!q.stale).length;
    const screened=cov.financially_screened??r.screened_with_financials??0;
    el('coverage-grid').innerHTML=[[count,'Tracked assets'],[priced,'Recent quotes'],[screened,'Company screens']].map(v=>'<div><strong>'+safe(v[0])+'</strong><span>'+safe(v[1])+'</span></div>').join('');
    el('coverage-disclaimer').textContent='Curated, not the entire market. '+(cov.etf_symbols??0)+' ETFs and '+(cov.equity_symbols??0)+' shares. A quote is NOT a company analysis; many companies are screened on a rotating schedule.';
    const region=typeof ScoutNZX!=='undefined'?ScoutNZX.signalData?.():null;
    const html=signalBoard(data,region);
    for(const id of ['home-signals','all-signals'])el(id).innerHTML=html;
    refreshCost();
  }

  const fresh=(stamp,hours)=>ageHours(stamp)>=0&&ageHours(stamp)<=hours;
  const positive=x=>Number.isFinite(x)&&x>0;
  function signals(data){
    const r=data?.research||{};
    const buy=[],wait=[];
    if(!fresh(data?.generated_at,24)||!Array.isArray(r.entry_candidates))return {buy,wait,available:false};
    const seen=new Set();
    for(const c of [...r.entry_candidates,...(r.entry_watch||[]),...(r.candidates||[])]){
      const p=c?.price_plan;
      if(!p||!c.symbol||seen.has(c.symbol)||c.status!=='INVESTIGATE'||!Number.isFinite(c.score)||c.score<80||
        !fresh(c.as_of,75)||!positive(c.price)||!positive(p.entry_ceiling)||!positive(p.exit_review_low)||
        p.exit_review_low<=p.entry_ceiling||p.currency!=='USD')continue;
      if(p.signal==='ENTRY CANDIDATE'&&c.price<=p.entry_ceiling)buy.push(c);
      else if(p.signal==='WAIT FOR ENTRY'&&c.price>p.entry_ceiling)wait.push(c);
      else continue;
      seen.add(c.symbol);
    }
    buy.sort((a,b)=>b.score-a.score);
    wait.sort((a,b)=>a.price/a.price_plan.entry_ceiling-b.price/b.price_plan.entry_ceiling);
    const available=!r.entry_candidates.length||buy.length>0;
    return {buy,wait,available};
  }

  function signalBoard(data,region){
    const {buy,wait,available}=signals(data);
    const ledger=data.research?.scoreboard;
    const nz=region?.nzx;
    const nzReady=fresh(nz?.generated_at,36)&&nz?.coverage?.verified_eod>0&&nz.coverage.financially_scored>0;
    const nzBuy=nzReady?nz.candidates.filter(c=>c.price_plan?.signal==='PAPER ENTRY CANDIDATE'&&c.price_plan.currency==='NZD'&&
      c.status==='INVESTIGATE'&&c.score>=75&&c.filing_url&&
      positive(c.price)&&positive(c.price_plan.entry_ceiling)&&c.price<=c.price_plan.entry_ceiling&&
      fresh(c.price_date+'T00:00:00+12:00',120)):[];
    function row(c,waiting=false,local=false){
      const p=c.price_plan;
      const money=x=>local?'NZ$'+x.toLocaleString('en-NZ',{minimumFractionDigits:2,maximumFractionDigits:4}):'US$'+nzd(x);
      const journal=local?nz.paper:ledger;
      const records=(journal?.records||[]).filter(x=>x.symbol===c.symbol);
      const open=records.filter(x=>x.result?.status==='OPEN');
      const pending=records.filter(x=>x.result?.status==='WAITING_TO_BUY');
      const paper=open.length?open.length+' open paper '+(open.length===1?'trade':'trades')+
        (pending.length?' · '+pending.length+' pending':''):pending.length?pending.length+' awaiting entry':
        !journal?.records?'Journal unavailable':'No active trade shown';
      const gap=100*Math.abs(c.price-p.entry_ceiling)/(waiting?c.price:p.entry_ceiling);
      const label=waiting?'WAIT':'BUY';
      const metric=(title,value)=>'<div><span>'+title+'</span><strong>'+value+'</strong></div>';
      const date=local?c.price_date:nzTime(c.as_of);
      return '<details class="signal-row '+(waiting?'waiting':'')+'"><summary>'+
        '<div class="signal-top"><b>'+label+'</b><strong>'+safe(c.symbol)+'</strong><span>'+safe(c.name)+'</span></div>'+
        '<div class="signal-prices">'+metric('Last quote',money(c.price))+metric('Buy at or below',money(p.entry_ceiling))+
        metric('Review exit',local?'+12% from fill':money(p.exit_review_low))+'</div>'+
        '<div class="signal-line">'+(waiting?'Needs a '+gap.toFixed(1)+'% drop':gap===0?'At buy limit':gap.toFixed(1)+'% below limit')+
        ' · '+paper+'</div><div class="signal-foot"><span>'+safe(date)+'</span><b>Why &amp; trades</b></div></summary>'+
        '<div class="signal-body"><p><strong>Score '+safe(c.score)+'/100</strong> · '+safe(c.why||p.reason)+'</p>'+
        '<p>'+safe(c.risks?.[0]||'Prices can fall below the entry level.')+'</p>'+
        [...open,...pending].map(t=>{
          const a=t.result,fill=local?a.entry?.price:a.entry_price;
          const limit=local?t.entry_ceiling:t.buy_ceiling;
          const when=local?a.entry?.date||t.decision_at:nzTime(a.entry_at||t.decision_at);
          return '<p>'+safe(when)+' · '+(positive(fill)?'Paper buy '+money(fill):positive(limit)?'Waiting at '+money(limit):'Entry pending')+
            (positive(t.sell_review)?' · Review '+money(t.sell_review):'')+'</p>';
        }).join('')+'</div></details>';
    }
    const n=buy.length+nzBuy.length;
    return '<section class="signal-board"><div class="eyebrow">SCOUT · PAPER TRADING</div>'+
      '<h1>'+(n?n+' buy signal'+(n===1?'':'s'):available?'No buy signals':'Signals unavailable')+'</h1>'+
      '<p>Buy means the last quote passed Scout’s screen. A paper trade needs a later qualifying close. Prices are delayed and exit levels are estimates.</p>'+
      '<div class="signal-markets">'+(available?'US · '+buy.length+' buy':'US · Refresh needed')+
      ' &nbsp; '+(nzReady?'NZX · '+nzBuy.length+' buy':'NZX · Insufficient data')+' &nbsp; ASX · Research only</div>'+
      buy.map(c=>row(c)).join('')+nzBuy.map(c=>row(c,false,true)).join('')+
      (wait.length?'<details class="signal-watch"><summary>WAIT · '+wait.length+' above their buy price</summary>'+wait.map(c=>row(c,true)).join('')+'</details>':'')+
      '<p>Each ticker appears once. Repeated paper tests can overlap. Scores measure the screening rules, not the odds of a profit.</p></section>';
  }
  function quotes(){
    if(!latest)return;
    const list=latest.tracked_symbols||[];
    const etf=new Set(latest.etf_symbols||[]);
    const qmap=new Map((latest.quotes||[]).map(q=>[q.symbol,q]));
    const filtered=list.filter(sym=>sym.toLowerCase().includes(quoteTerm)&&
      (quoteType==='all'||(quoteType==='etfs'?etf.has(sym):!etf.has(sym))));
    const shown=allQuotes?filtered:filtered.slice(0,45);
    el('quotes').innerHTML=shown.length?shown.map(sym=>quoteHtml(qmap.get(sym)||{symbol:sym,source:'Finnhub',price:null})).join(''):'<div class="card small-notice">No matching ticker in Scout’s curated selection. This is not a search of the entire stock exchange.</div>';
    const button=el('quote-show-all');
    button.hidden=filtered.length<=45;
    button.textContent=allQuotes?'Show fewer prices':'Show all '+filtered.length+' matching prices';
    const c=latest.coverage||{};
    el('quote-coverage-note').textContent='Successfully fetched '+(c.quotes_fresh_this_scan??'—')+' of '+(c.configured_symbols??list.length)+' quotes. Only '+(c.financially_screened??'—')+' companies have sufficient financial metrics to rank. Missing/unavailable quotes are not silently counted as researched.';
  }
  function discover(){
    if(!latest)return;
    const r=latest.research||{},records=[...new Map([...(r.candidates||[]),...(r.entry_candidates||[])].map(c=>[c.symbol,c])).values()];
    const matches=records.filter(c=>{
      const signal=c.price_plan?.signal||'NO RELIABLE PRICE RANGE';
      if(researchType==='entry'&&signal!=='ENTRY CANDIDATE')return false;
      if(researchType==='watch'&&!['WAIT FOR ENTRY','NO RELIABLE PRICE RANGE'].includes(signal))return false;
      if(researchType==='risk'&&!['QUALITY GATE NOT MET','ABOVE BASE CASE','POSSIBLE VALUE TRAP'].includes(signal))return false;
      return (c.symbol||'').toLowerCase().includes(researchTerm)||(c.name||'').toLowerCase().includes(researchTerm);
    });
    el('discovery-status').textContent=(r.screened_with_financials||0)+' financially scored · '+records.length+' available to browse';
    const shown=allResearch?matches:matches.slice(0,10);
    el('discovery-list').innerHTML=shown.length?shown.map(c=>candidateHtml(c,true)).join(''):'<div class="card small-notice">Nothing meets these conditions. Try a broader filter or wait for more company financials.</div>';
    if(shown.length<matches.length){
      const b=document.createElement('button');b.type='button';b.className='show-more';
      b.textContent='Show '+(matches.length-shown.length)+' more screened companies';
      b.addEventListener('click',()=>{allResearch=true;discover()});
      el('discovery-list').appendChild(b);
    }
  }
  function setup(){
    el('quote-search').addEventListener('input',e=>{quoteTerm=e.target.value.trim().toLowerCase();allQuotes=false;quotes()});
    el('quote-filter').addEventListener('change',e=>{quoteType=e.target.value;allQuotes=false;quotes()});
    el('quote-show-all').addEventListener('click',()=>{allQuotes=!allQuotes;quotes()});
    el('discovery-search').addEventListener('input',e=>{researchTerm=e.target.value.trim().toLowerCase();allResearch=false;discover()});
    el('discovery-filter').addEventListener('change',e=>{researchType=e.target.value;allResearch=false;discover()});
    for(const id of ['trade-amount','dealing-fee','fx-fee'])el(id).addEventListener('input',refreshCost);
  }
  function render(data){
    latest=data;
    renderSummary(data);
    quotes();
    discover();
  }
  return {signals,setup,render,refreshCost,explainCandidate};
})();
