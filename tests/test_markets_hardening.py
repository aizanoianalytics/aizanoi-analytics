import argparse
import importlib.util
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).parents[1] / "scripts" / "markets" / "update_markets.py"
spec = importlib.util.spec_from_file_location("update_markets_hardening", SCRIPT)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def iso(ts: int) -> str:
    import datetime as dt
    return dt.datetime.fromtimestamp(ts, dt.timezone.utc).isoformat().replace("+00:00", "Z")


class MarketsHardeningTests(unittest.TestCase):
    def instrument(self, market: str, ticker: str, symbol: str | None = None):
        return {
            "market": market, "ticker": ticker, "name": f"{ticker} Verified", "exchange": "NASDAQ" if market == "us" else "Crypto · USD",
            "slug": ticker.lower(), "provider": "fintable" if market == "us" else "binance",
            "providerSymbol": symbol or ticker,
            "memberships": ["test"],
        }

    def write_shard(self, root: Path, instrument: dict, observation: int | None = None):
        observation = observation or int(time.time())
        daily = [{"t": observation - 86400, "c": 10.0}, {"t": observation, "c": 11.0}]
        shard = {**instrument, "schemaVersion": 3, "priceBasis": "adjusted-close" if instrument["market"] == "us" else "exchange-close",
                 "publishedAt": iso(observation), "lastSuccessfulFetchAt": iso(observation), "lastObservationAt": iso(observation),
                 "requestedCoverageStart": "2019-01-01", "actualCoverageStart": "2020-01-01", "daily": daily, "fourHour": []}
        mod.write_json_atomic(root / "history" / instrument["market"] / f"{instrument['slug']}.json", shard)
        mod.write_json_atomic(root / "summary-items" / instrument["market"] / f"{instrument['slug']}.json", mod.summary_row(instrument, daily, iso(observation)))
        return shard

    def test_markets_source_scope_has_no_retired_provider_terms(self):
        scope = [Path("scripts/markets"), Path("frontend/analytics/markets"), Path("frontend/js/v3/apps/markets"), Path("tests/markets_pipeline_test.py"), Path("tests/markets_product_test.py"), Path("tests/test_provider_contracts.py"), Path("tests/test_markets_hardening.py"), Path("tests/markets-product-core.test.mjs"), Path("tests/markets-product-ui.test.mjs"), Path("tests/browser/aizanoi-markets.test.mjs"), Path("tests/browser/aizanoi-os-markets.test.mjs"), Path("docs/HERMES_OPERATIONS.md")]
        forbidden = ("y" + "a" + "h" + "o" + "o", "y" + "a" + "h" + "o" + "o" + "S" + "y" + "m" + "b" + "o" + "l", "query1" + "." + "finance", "query2" + "." + "finance", "finance" + "." + "y" + "a" + "h" + "o" + "o")
        for base in scope:
            files = [base] if base.is_file() else [p for p in base.rglob("*") if p.is_file()]
            for path in files:
                text = path.read_text(errors="ignore")
                for term in forbidden:
                    self.assertNotIn(term, text, f"retired term in {path}")


    def test_active_universe_and_v3_output_are_provider_neutral(self):
        rows = mod.build_universe(SCRIPT.parent / "crypto-universe.json")
        self.assertTrue(rows)
        for row in rows:
            self.assertEqual(set(("provider", "providerSymbol")) - set(row), set())
            self.assertNotIn("legacyField", row)

    def test_failure_record_uses_market_not_symbol_suffix(self):
        us = self.instrument("us", "AAPL")
        btc = self.instrument("crypto", "BTC", "BTCUSDT")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.write_shard(root, us)
            self.write_shard(root, btc)
            mod._publish_derived(root, {"us": [mod.read_json(root / "summary-items/us/aapl.json", {})], "crypto": [mod.read_json(root / "summary-items/crypto/btc.json", {})]}, iso(int(time.time())), [
                {"market": "crypto", "ticker": "BTC", "provider": "binance", "providerSymbol": "BTCUSDT", "error": "boom"}
            ])
            health = mod.read_json(root / "health.json", {})
            self.assertEqual(health["crypto"]["expected"], 1)
            self.assertEqual(health["crypto"]["published"], 1)
            self.assertEqual(health["crypto"]["failedCurrentRefresh"], ["BTC"])
            self.assertEqual(health["us"]["failedCurrentRefresh"], [])

    def test_health_check_propagates_unhealthy_exit_code(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            item = self.instrument("us", "AAPL")
            mod.write_json_atomic(root / "instruments.json", [item])
            self.write_shard(root, item, int(time.time()) - 9 * 86400)
            args = mod.parser().parse_args(["--mode", "health-check", "--data-root", str(root)])
            self.assertNotEqual(mod.run(args), 0)

    def test_health_check_requires_recent_crypto_four_hour_observation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            item = self.instrument("crypto", "BTC", "BTCUSDT")
            mod.write_json_atomic(root / "instruments.json", [item])
            shard = self.write_shard(root, item)
            shard["fourHour"] = [{"t": int(time.time()) - 9 * 3600, "c": 11.0}]
            mod.write_json_atomic(root / "history/crypto/btc.json", shard)
            self.assertNotEqual(mod.health_check(root, iso(int(time.time()))), 0)

    def test_rebuild_preserves_v3_provenance_and_fetch_time(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            item = self.instrument("us", "AAPL")
            original = self.write_shard(root, item, 1_700_000_000)
            rebuilt = mod.rebuild_derived(root, [item], completed_at="2026-09-11T00:00:00Z")
            self.assertEqual(rebuilt, 1)
            shard = mod.read_json(root / "history/us/aapl.json", {})
            for field in ("schemaVersion", "provider", "providerSymbol", "priceBasis", "publishedAt", "lastSuccessfulFetchAt", "lastObservationAt", "actualCoverageStart", "requestedCoverageStart"):
                self.assertEqual(shard[field], original[field])

    def test_orphan_archive_is_private_provider_aware_and_verified_before_unlink(self):
        with tempfile.TemporaryDirectory() as tmp:
            public = Path(tmp) / "public"
            (public / "history/us").mkdir(parents=True)
            orphan = public / "history/us/orphan.json"
            orphan.write_text('{"provider":"fintable"}', encoding="utf-8")
            removed = mod.prune_orphans(public, {"us": set()}, archive=True)
            archived = Path(tmp) / "archive" / "fintable" / "us" / "orphan.json"
            self.assertEqual(removed, 1)
            self.assertTrue(archived.exists())
            self.assertEqual(archived.read_bytes(), b'{"provider":"fintable"}')
            self.assertFalse(orphan.exists())

    def test_bootstrap_retargets_public_root_to_private_staging(self):
        with tempfile.TemporaryDirectory() as tmp:
            public = Path(tmp) / "public"
            self.assertEqual(mod._bootstrap_root(public), Path(tmp) / "staging" / "bootstrap")
            self.assertNotEqual(mod._bootstrap_root(public), public)

    def test_crypto_pair_preflight_returns_typed_failure(self):
        btc = self.instrument("crypto", "BTC", "BTCUSDT")
        with patch.object(mod, "BinanceProvider") as provider_cls:
            provider_cls.return_value.validate_pair.return_value = False
            failures = mod.validate_crypto_pairs([btc])
        self.assertEqual(failures, [{"market":"crypto", "ticker":"BTC", "provider":"binance", "providerSymbol":"BTCUSDT", "error":"Binance pair missing or not TRADING"}])

    def test_unsupported_cutover_leaves_both_directories_intact(self):
        with tempfile.TemporaryDirectory() as tmp:
            public = Path(tmp) / 'public'
            stage = Path(tmp) / 'staging' / 'bootstrap'
            public.mkdir()
            stage.mkdir(parents=True)
            mod.write_json_atomic(public / 'marker.json', {'old': True})
            mod.write_json_atomic(stage / 'marker.json', {'new': True})
            with patch.object(mod, 'validate_staged_cutover', return_value=([], 'checked')):
                with patch.object(mod.sys, 'platform', 'win32'):
                    with self.assertRaisesRegex(OSError, 'renameat2'):
                        mod.atomic_cutover(public)
            self.assertEqual(json.loads((public / 'marker.json').read_text()), {'old': True})
            self.assertEqual(json.loads((stage / 'marker.json').read_text()), {'new': True})

    @unittest.skipUnless(mod.sys.platform == 'linux', 'real directory exchange requires Linux renameat2')
    def test_atomic_cutover_exchanges_only_validated_complete_staging(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp); public = base / "public"; stage = base / "staging" / "bootstrap"
            public.mkdir(parents=True); stage.mkdir(parents=True)
            old = {"schemaVersion": 3, "provider": "fintable", "providerSymbol": "OLD", "daily": []}
            new = {"schemaVersion": 3, "provider": "fintable", "providerSymbol": "AAPL", "daily": [{"t": 1, "c": 1}]}
            mod.write_json_atomic(public / "marker.json", {"old": True})
            instrument = self.instrument("us", "AAPL")
            mod.write_json_atomic(stage / "instruments.json", [instrument])
            mod.write_json_atomic(stage / "manifest.json", {"schemaVersion": 3, "status": "complete", "counts": {"us": 1, "crypto": 0}})
            mod.write_json_atomic(stage / "history" / "us" / "aapl.json", new)
            result = mod.atomic_cutover(public)
            self.assertIn("cutover instruments=1", result)
            self.assertTrue((public / "history" / "us" / "aapl.json").exists())
            archive = Path(result.split("rollbackArchive=", 1)[1])
            self.assertTrue((archive / "marker.json").exists())

    def test_cutover_rejects_invalid_provider_metadata_and_leaves_public_untouched(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp); public = base / "public"; stage = base / "staging" / "bootstrap"
            public.mkdir(parents=True); stage.mkdir(parents=True)
            mod.write_json_atomic(public / "marker.json", {"old": True})
            instrument = self.instrument("us", "AAPL"); instrument.pop("providerSymbol")
            mod.write_json_atomic(stage / "instruments.json", [instrument])
            mod.write_json_atomic(stage / "manifest.json", {"schemaVersion": 3, "status": "complete", "counts": {"us": 1, "crypto": 0}})
            mod.write_json_atomic(stage / "history" / "us" / "aapl.json", {"schemaVersion": 3, "provider": "fintable", "providerSymbol": "AAPL"})
            with self.assertRaises(ValueError): mod.atomic_cutover(public)
            self.assertTrue((public / "marker.json").exists())

    def test_calendar_returns_do_not_accept_long_crypto_gap(self):
        latest = 2_000_000_000
        candles = [{"t": latest - 365 * 86400 - 10 * 86400, "c": 100.0}, {"t": latest, "c": 110.0}]
        self.assertIsNone(mod._returns_by_timestamp(candles, 365, annualization=365))

    def test_composites_are_unavailable_when_required_metrics_missing(self):
        row = {"ticker": "A", "slug": "a", "return1d": 0.01, "return30d": None, "return90d": None,
               "rangePosition52w": None, "trendRegime": None, "aboveSma200": None, "trendAge50": None,
               "volatilityPercentile": None, "rsi14": None, "percentile7d": None}
        mod.enrich_market_rows([row], market="us")
        self.assertIsNone(row["momentumQuality"])
        self.assertIsNone(row["meanReversionScore"])

    # ---- refresh of a stored series

    DAY = 86400
    NOW = 1_781_496_000  # 2026-06-15T04:00:00Z, New York midnight in summer

    def run_us_refresh(self, stored, window, full=None, instrument=None):
        """One us-daily refresh; returns (failed, shard, start_ts of every daily request)."""
        item = instrument or self.instrument("us", "AAPL")
        requests = []

        def fake(instrument, *, bootstrap, interval, start_ts=None):
            if interval != "1d":
                raise NotImplementedError
            requests.append(start_ts)
            answer = window if start_ts is None else full
            if isinstance(answer, Exception):
                raise answer
            return mod.FetchResult(status="SUCCESS_COMPLETE", bars=answer, provider="fintable", provider_symbol="AAPL", price_basis="adjusted-close")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / "history/us/aapl.json"
            if stored:
                mod.write_json_atomic(path, {**item, "daily": stored})
            with patch.object(mod, "download_history", side_effect=fake):
                _, failed, _ = mod.update_rows(root, [item], bootstrap=False, delay=0, skip_four_hour=True)
            return failed, mod.read_json(path, {}), requests

    def series(self, count, close, end=None):
        end = end or self.NOW
        return [{"t": end - (count - 1 - i) * self.DAY, "c": close} for i in range(count)]

    def test_split_replaces_the_whole_series_instead_of_showing_a_crash(self):
        stored = self.series(100, 200.0, self.NOW - self.DAY)
        failed, shard, requests = self.run_us_refresh(stored, self.series(10, 20.0), self.series(101, 20.0))
        self.assertEqual(failed, [])
        self.assertEqual(requests, [None, mod.SINCE_TS])
        self.assertEqual({row["c"] for row in shard["daily"]}, {20.0})
        self.assertEqual(len(shard["daily"]), 101)

    def test_unchanged_history_needs_one_request_even_when_the_last_close_was_corrected(self):
        stored = self.series(100, 200.0, self.NOW - self.DAY)
        stored[-1]["c"] = 190.0
        failed, shard, requests = self.run_us_refresh(stored, self.series(10, 200.0))
        self.assertEqual((failed, requests), ([], [None]))
        self.assertEqual(shard["daily"][-2:], self.series(2, 200.0))

    def test_new_listing_and_long_outage_fetch_the_missing_days(self):
        full = self.series(300, 50.0)
        for stored in ([], self.series(100, 50.0, self.NOW - 60 * self.DAY)):
            failed, shard, requests = self.run_us_refresh(stored, self.series(10, 50.0), full)
            self.assertEqual((failed, requests), ([], [None, mod.SINCE_TS]))
            self.assertEqual(len(shard["daily"]), 300)

    def test_failed_or_truncated_full_history_keeps_the_stored_series(self):
        stored = self.series(100, 200.0, self.NOW - self.DAY)
        for full in (ConnectionError("down"), self.series(20, 20.0)):
            failed, shard, _ = self.run_us_refresh(stored, self.series(10, 20.0), full)
            self.assertEqual([record["ticker"] for record in failed], ["AAPL"])
            self.assertIn("restated adjusted closes", failed[0]["error"])
            self.assertEqual(shard["daily"], stored)

    def test_horizons_take_the_same_weekday_across_a_clock_change(self):
        # New York midnight is 05:00Z until 8 March 2026 and 04:00Z after it.
        import datetime as dt
        start = int(dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc).timestamp())
        daily = []
        for i in range(75):
            day = start + i * self.DAY
            if dt.datetime.fromtimestamp(day, dt.timezone.utc).weekday() < 5:
                daily.append({"t": day + (5 if day < start + 66 * self.DAY else 4) * 3600, "c": 100.0 + i})
        daily = [row for row in daily if row["t"] < start + 71 * self.DAY]  # last: Thursday 12 March (day 70)
        row = mod.summary_row(self.instrument("us", "AAPL"), daily, "2026-03-12T21:00:00Z")
        self.assertEqual((row["latestPrice"], row["price1w"]), (170.0, 163.0), "one week before is Thursday 5 March")
        self.assertAlmostEqual(row["return1w"], 170 / 163 - 1)
        self.assertAlmostEqual(row["return7d"], 170 / 163 - 1)

    def test_table_rows_hold_every_field_the_page_reads_and_nothing_else(self):
        import re
        page = "".join((SCRIPT.parents[2] / "frontend/analytics/markets" / name).read_text() for name in ("core.js", "dashboard.js"))
        used = set(re.findall(r"\brow\??\.(\w+)", page)) | set(re.findall(r"key:'((?:price|return|latestPrice|previousPrice)\w*)'", page))
        used -= {"t", "c", "scrollIntoView", "price"}  # bars, a table element, a filter chip
        self.assertEqual(used - set(mod.TABLE_FIELDS), set())
        daily = [{"t": 1_700_000_000 + i * self.DAY, "c": 104_234.56 + i} for i in range(400)]
        row = mod.summary_row(self.instrument("crypto", "BTC", "BTCUSDT"), daily, "2026-01-01T00:00:00Z")
        table = mod.table_row(row)
        self.assertEqual(table["latestPrice"], 104_633.56)
        self.assertAlmostEqual(table["return1y"], row["return1y"], places=6)
        self.assertNotIn("spark30", table)
        self.assertEqual(mod.table_row({"latestPrice": 0.000001234567891})["latestPrice"], 0.00000123456789)

    def test_crypto_run_does_not_hide_us_failures(self):
        us, btc = self.instrument("us", "AAPL"), self.instrument("crypto", "BTC", "BTCUSDT")
        broken = {"market": "us", "ticker": "AAPL", "provider": "fintable", "providerSymbol": "AAPL", "error": "boom"}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "public"
            for item in (us, btc):
                self.write_shard(root, item)
            now = iso(int(time.time()))
            mod.aggregate(root, [us, btc], now, [broken], refreshed={"us"})
            mod.aggregate(root, [us, btc], now, [], refreshed={"crypto"})
            health = mod.read_json(root / "health.json", {})
            self.assertEqual((health["us"]["status"], health["crypto"]["status"]), ("partial", "complete"))
            self.assertEqual(mod.read_json(root / "manifest.json", {})["failedSymbols"], [broken])
            mod.aggregate(root, [us, btc], now, [], refreshed={"us"})
            self.assertEqual(mod.read_json(root / "health.json", {})["status"], "complete")

    def test_health_check_writes_nothing_and_does_not_pass_while_locked(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "public"
            root.mkdir()
            args = mod.parser().parse_args(["--mode", "health-check", "--data-root", str(root)])
            self.assertEqual(mod.run(args), 2)
            self.assertEqual([p for p in Path(tmp).rglob("*") if p != root], [])


if __name__ == "__main__":
    unittest.main()
