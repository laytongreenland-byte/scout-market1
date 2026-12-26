from datetime import datetime, timezone
from unittest import TestCase
from trade_journal import public_results, MAX_PUBLIC


class JournalFilters(TestCase):
    def test_include_all_scenarios_beyond_recent_window(self):
        scenarios = []
        for status, count in [('NO_ENTRY', 105), ('CLOSED_LOSS', MAX_PUBLIC+1),
                              ('UNVERIFIED', 1), ('OPEN', 1), ('WAITING_TO_BUY', 1)]:
            scenarios.extend(dict(id=f'{status}-{i}', signal='WAIT FOR ENTRY',
                                  decision_at='2026-11-05', symbol='XYZ',
                                  sealed_result={'status':status}) for i in range(count))
        skips = [dict(id=f'skip-{i}', signal='ABOVE BASE CASE', decision_at='2026-11-30',
                      sealed_result={'status':'UNVERIFIED'}) for i in range(MAX_PUBLIC+5)]
        board = public_results({'decisions':scenarios+skips},datetime.now(timezone.utc))
        rows = board['records']
        self.assertEqual(len(rows),len(scenarios)+MAX_PUBLIC)
        self.assertEqual(len({r['id'] for r in rows}),len(rows))
        self.assertTrue({r['id'] for r in scenarios}.issubset({r['id'] for r in rows}))
        self.assertEqual(board['summary']['unverified'],1)
        self.assertEqual(board['summary']['not_triggered'],105)
