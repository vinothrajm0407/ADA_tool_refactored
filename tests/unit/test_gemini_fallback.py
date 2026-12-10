import io
import json
import urllib.error

from backend.services import auto_fix_service as afs
from config import Config


def test_switches_to_fallback_model_when_main_model_quota_runs_out(monkeypatch):
    monkeypatch.setattr(Config, "GEMINI_MODEL", "gemini-3.6-flash")
    monkeypatch.setattr(Config, "GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setattr(afs, "_PRIMARY_OUT_UNTIL", 0.0)
    seen = []

    def fake_urlopen(req, timeout):
        body = json.loads(req.data)
        seen.append((req.full_url.split("/models/")[1].split(":")[0], "thinkingConfig" in body["generationConfig"]))
        if "3.6" in req.full_url:
            raise urllib.error.HTTPError(req.full_url, 429, "quota", {}, io.BytesIO(b"{}"))
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}).encode())

    monkeypatch.setattr(afs.urllib.request, "urlopen", fake_urlopen)
    payload = json.dumps({"contents": [], "generationConfig": afs._generation_config(100)}).encode()

    assert afs._gemini_call(payload, timeout=5, label="test") == "ok"
    assert afs._gemini_call(payload, timeout=5, label="test") == "ok"  # stays on the fallback
    # main model tried once; the lite fallback gets no thinkingConfig (it would 400)
    assert seen == [("gemini-3.6-flash", True), ("gemini-3.5-flash-lite", False), ("gemini-3.5-flash-lite", False)]
