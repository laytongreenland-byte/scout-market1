from datetime import date, datetime, timezone, timedelta
from unittest import TestCase
from unittest.mock import patch
from urllib.error import HTTPError
import trade_journal as us
import nzx_paper as nz
import apac_data as feed


class PaperCoverage(TestCase):
    def test_live_records_never_count_twice_or_disappear_behind_skips(self):
        rows=[dict(id=str(i),signal='WAIT FOR ENTRY',symbol='XYZ',
                   sealed_result={'status':s}) for i,s in enumerate(
                   ['OPEN','OPEN','CLOSED_GAIN','WAITING_TO_BUY','UNVERIFIED','NO_ENTRY'])]
        rows.extend(dict(id='s'+str(i),signal='ABOVE BASE CASE',decision_at='2026-11-26',
                         sealed_result={'status':'OBSERVING_SKIP'}) for i in range(150))
        board=us.public_results({'decisions':rows},datetime.now(timezone.utc))
        s=board['summary']
        self.assertEqual([s[k] for k in ('open','open_symbols','waiting','opened')],[2,1,1,3])
        self.assertEqual(sum(s[k] for k in ('open','waiting','closed','not_triggered','unverified')),s['purchase_scenarios'])
        self.assertTrue({'0','1','3'} <= {r['id'] for r in board['records']})

    def test_us_quote_before_decision_cannot_fill(self):
        d=dict(symbol='XYZ',signal='ENTRY CANDIDATE',quote_at='2026-11-20T21:00:00Z',
               decision_at='2026-11-23T22:00:00Z',reference_price=10,buy_ceiling=10,sell_review=15)
        prices={'daily':[dict(symbol=s,price=9,price_at='2026-11-23T21:00:00Z') for s in ('SPY','XYZ')]}
        now=us.time_of('2026-11-24T12:00:00Z')
        self.assertEqual(us.result_of(d,us.close_index(prices,now),now)['status'],'WAITING_TO_BUY')

    def test_nz_window_starts_at_decision_and_counts_unique_dates(self):
        call=dict(symbol='AIR',market='NZX',signal='PAPER ENTRY CANDIDATE',
                  decision_at='2026-11-24',original_date='2026-11-20',entry_ceiling=10)
        obs=[dict(symbol='AIR',price=8 if n<=24 else 11,date=f'2026-11-{n}') for n in (23,24,25,25,26,27)]
        for rows,state in [(obs[:-1],'UNVERIFIED'),(obs,'NO_ENTRY'),([],'UNVERIFIED')]:
            c=dict(call)
            nz.settle([c],rows,date(2026,12,10))
            self.assertEqual(c['result']['status'],state)
        c=dict(call,result={'status':'NO_ENTRY','reason':'legacy'})
        for _ in range(2):
            nz.settle([c],[],date(2026,12,10))
        self.assertEqual(c['prior_result']['reason'],'legacy')
        self.assertEqual(c['result']['status'],'UNVERIFIED')

    @patch.dict('os.environ',{'NZXPLORER_API_KEY':'dummy'},clear=True)
    def test_rate_limit_survives_idle_scan_and_active_symbol_has_priority(self):
        now=datetime(2026,12,21,5,tzinfo=timezone.utc)
        catalog={'items':[dict(market='NZX',symbol=s) for s in ('ABC','XYZ')]}
        journal={'paper_trades':[dict(symbol='XYZ',result={'status':'OPEN'})]}
        attempts=[]
        def limited(symbol,key):
            attempts.append(symbol)
            raise HTTPError('https://example.invalid',429,'rate limit',{},None)
        with patch.object(feed,'load',return_value=journal):
            first=feed.build(now,catalog,{},dict(NZX=limited))
            later=feed.build(now+timedelta(hours=1),catalog,first,dict(NZX=limited))
        self.assertEqual(attempts,['XYZ'])
        self.assertEqual(later['markets']['NZX']['status'],'RATE_LIMITED')
        self.assertEqual(first['retry_after'],later['retry_after'])
