import pytest

from scripts.ada_pr_review import MARKER, baseline_urls, build_markdown, split_new, worst_hit


def _result(*impacts):
    return {"axeResult": {"violations": [
        {"id": f"rule-{i}", "impact": impact, "help": "Fix | it", "helpUrl": "https://x.test", "nodes": [{}, {}]}
        for i, impact in enumerate(impacts)]}}


@pytest.mark.unit
class TestWorstHit:
    def test_at_threshold_fails(self):
        assert worst_hit([("u", _result("minor", "serious"), None)], "serious")

    def test_below_threshold_passes(self):
        assert not worst_hit([("u", _result("minor", "moderate"), None)], "serious")

    def test_none_never_fails(self):
        assert not worst_hit([("u", _result("critical"), None)], "none")

    def test_failed_scan_has_no_violations(self):
        assert not worst_hit([("u", None, "timeout")], "minor")


@pytest.mark.unit
class TestBuildMarkdown:
    def test_lists_worst_first_with_marker(self):
        body = build_markdown([("https://a.test", _result("minor", "critical"), None)], "serious", True)
        assert body.startswith(MARKER)
        assert "2 rule violation(s) across 1 page(s)" in body
        assert body.index("| critical |") < body.index("| minor |")
        assert "Fix / it" in body  # a | in the rule text would break the table
        assert "Check fails" in body

    def test_clean_and_failed_pages(self):
        body = build_markdown([("https://a.test", _result(), None), ("https://b.test", None, "timeout")], "serious", False)
        assert "No accessibility violations found." in body
        assert "Could not scan: timeout" in body
        assert "Check fails" not in body


def _page(*violations):
    """violations: (rule_id, impact, [targets])."""
    return {"axeResult": {"violations": [
        {"id": rid, "impact": imp, "help": rid, "helpUrl": "", "nodes": [{"target": [t]} for t in targets]}
        for rid, imp, targets in violations]}}


@pytest.mark.unit
class TestStopNewProblems:
    LIVE = _page(("image-alt", "critical", ["#logo", "#hero"]), ("color-contrast", "serious", [".muted"]))

    def test_only_elements_the_pr_adds_are_new(self):
        pr = _page(("image-alt", "critical", ["#logo", "#hero", "#new-banner"]), ("color-contrast", "serious", [".muted"]))
        new, old = split_new(pr, self.LIVE)
        assert [(v["id"], [n["target"] for n in v["nodes"]]) for v in new["axeResult"]["violations"]] == \
            [("image-alt", [["#new-banner"]])]
        assert sum(len(v["nodes"]) for v in old["axeResult"]["violations"]) == 3

    def test_old_issues_alone_do_not_fail_the_check(self):
        new, old = split_new(self.LIVE, self.LIVE)          # PR changed nothing accessibility-wise
        assert not worst_hit([("u", new, None)], "serious")
        body = build_markdown([("u", self.LIVE, None)], "serious", False, {"u": (new, old)})
        assert "No new accessibility issues" in body and "2 issue(s) already on the live site" in body

    def test_a_new_serious_issue_fails_it(self):
        pr = _page(("button-name", "critical", ["#buy"]), *[(v["id"], v["impact"], [n["target"][0] for n in v["nodes"]])
                                                           for v in self.LIVE["axeResult"]["violations"]])
        new, old = split_new(pr, self.LIVE)
        assert worst_hit([("u", new, None)], "serious")
        body = build_markdown([("u", pr, None)], "serious", True, {"u": (new, old)})
        assert "1 new issue(s)" in body and "New in this PR" in body and "`button-name`" in body
        assert "Check fails: new violations" in body

    def test_baseline_urls_pairing(self):
        urls = ["https://pr-12.vercel.app/", "https://pr-12.vercel.app/login?next=/"]
        assert baseline_urls(urls, []) == [None, None]
        assert baseline_urls(urls, ["https://site.com"]) == ["https://site.com/", "https://site.com/login?next=/"]
        assert baseline_urls(urls, ["https://a/", "https://b/"]) == ["https://a/", "https://b/"]
        with pytest.raises(ValueError):
            baseline_urls(urls + ["https://pr-12.vercel.app/x"], ["https://a/", "https://b/"])


def test_unreachable_server_is_not_reported_as_clean():
    from scripts.ada_pr_review import build_markdown
    md = build_markdown([("https://x.test/", None, "Connection refused")], "serious", True)
    assert "Could not scan any page" in md and "No accessibility violations" not in md


def test_gitlab_ci_updates_its_earlier_note(monkeypatch):
    from scripts import ada_pr_review as r
    monkeypatch.setenv("CI_MERGE_REQUEST_IID", "4")
    monkeypatch.setenv("CI_API_V4_URL", "https://gitlab.com/api/v4")
    monkeypatch.setenv("CI_PROJECT_ID", "11")
    calls = []
    def fake(method, url, token, body=None, accept=None):
        calls.append((method, url))
        return [{"id": 1, "body": "hi"}, {"id": 2, "body": "## ADA Accessibility Review\nold"}] if method == "GET" else {}
    monkeypatch.setattr(r, "_request", fake)
    r.post_comment(build_markdown([("u", {}, None)], "serious", False))
    assert calls[-1] == ("PUT", "https://gitlab.com/api/v4/projects/11/merge_requests/4/notes/2")


def test_bitbucket_comment_has_no_raw_html():
    from scripts.ada_pr_review import for_bitbucket
    old = {"axeResult": {"violations": [{"id": "x", "impact": "serious", "nodes": [{}]}]}}
    body = for_bitbucket(build_markdown([("u", old, None)], "serious", False, {"u": ({}, old)}))
    assert "<" not in body and "**1 issue(s) already on the live site (not blocking)**" in body


def _azure_env(monkeypatch):
    for k, v in {"SYSTEM_PULLREQUEST_PULLREQUESTID": "12", "SYSTEM_COLLECTIONURI": "https://dev.azure.com/acme/",
                 "SYSTEM_TEAMPROJECT": "Web Site", "BUILD_REPOSITORY_ID": "repo-1", "SYSTEM_ACCESSTOKEN": "tok"}.items():
        monkeypatch.setenv(k, v)


def test_azure_pipeline_updates_its_earlier_thread(monkeypatch):
    from scripts import ada_pr_review as r
    _azure_env(monkeypatch)
    calls = []
    def fake(method, url, token, body=None, accept=None):
        calls.append((method, url, token, body))
        return {"value": [{"id": 5, "comments": [{"content": "## ADA Accessibility Review\nold"}]}]} if method == "GET" else {}
    monkeypatch.setattr(r, "_request", fake)
    r.post_comment(build_markdown([("u", {}, None)], "serious", False))
    method, url, token, body = calls[-1]
    assert (method, token) == ("PATCH", "tok")
    assert url == "https://dev.azure.com/acme/Web%20Site/_apis/git/repositories/repo-1/pullRequests/12/threads/5/comments/1?api-version=7.1"
    assert "## ADA Accessibility Review" in body["content"]


def test_azure_pipeline_opens_a_thread_the_first_time(monkeypatch):
    from scripts import ada_pr_review as r
    _azure_env(monkeypatch)
    calls = []
    monkeypatch.setattr(r, "_request", lambda m, u, t, b=None, accept=None: calls.append((m, u, b)) or ({"value": []} if m == "GET" else {}))
    r.post_comment(build_markdown([("u", {}, None)], "serious", False))
    method, url, body = calls[-1]
    assert method == "POST" and url.endswith("/pullRequests/12/threads?api-version=7.1")
    assert body["status"] == 1 and body["comments"][0]["commentType"] == 1
