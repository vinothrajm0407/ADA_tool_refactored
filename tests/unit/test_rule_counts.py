from services.db import _rule_counts


def test_counts_elements_by_impact_rule_and_wcag_tag():
    result = {"axeResult": {"violations": [
        {"id": "image-alt", "impact": "critical", "tags": ["wcag2a", "wcag111", "cat.text"], "nodes": [{}, {}]},
        {"id": "color-contrast", "impact": "serious", "tags": ["wcag2aa"], "nodes": []},  # no nodes counts as 1
        {"id": "x", "impact": "weird", "tags": None, "nodes": [{}]},                      # unknown impact -> minor
        "not a dict",
    ]}}
    assert _rule_counts(result) == {
        "severity": {"critical": 2, "serious": 1, "moderate": 0, "minor": 1},
        "rules": {"image-alt": 2, "color-contrast": 1, "x": 1},
        "tags": {"wcag2a": 2, "wcag111": 2, "wcag2aa": 1},
    }


def test_empty_or_broken_payload():
    empty = {"severity": {"critical": 0, "serious": 0, "moderate": 0, "minor": 0}, "rules": {}, "tags": {}}
    assert _rule_counts({}) == empty
    assert _rule_counts({"axeResult": "oops"}) == empty
