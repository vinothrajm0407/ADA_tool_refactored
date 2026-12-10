from services.url_processor import attach_issue_screenshots


class FakePage:
    def __init__(self, timeout_after=None):
        self.shots = 0
        self.timeout_after = timeout_after

    def evaluate(self, js, arg=None):
        return arg is None or arg[0] != "<gone>"  # unmark call, or element found

    def screenshot(self, **_):
        if self.timeout_after is not None and self.shots >= self.timeout_after:
            raise type("TimeoutError", (Exception,), {})()
        self.shots += 1
        return b"jpg"


def test_errors_first_and_limit():
    warn = {"severity": "warning", "html": "<a>"}
    err = {"severity": "error", "html": "<b>"}
    gone = {"severity": "error", "html": "<gone>"}
    results = {"forms": {"issues": [warn, gone, err]}, "color-contrast": {"groupedTargets": [{"target": "#x"}]}}
    attach_issue_screenshots(FakePage(), results, limit=2)
    assert err.get("screenshot") and results["color-contrast"]["groupedTargets"][0].get("screenshot")
    assert "screenshot" not in warn and "screenshot" not in gone


def test_stops_after_timeout():
    issues = [{"severity": "error", "html": f"<i{n}>"} for n in range(5)]
    page = FakePage(timeout_after=1)
    attach_issue_screenshots(page, {"forms": {"issues": issues}})
    assert [bool(i.get("screenshot")) for i in issues] == [True, False, False, False, False]
