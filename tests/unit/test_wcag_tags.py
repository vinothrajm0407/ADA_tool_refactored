from scripts.run_ada_check_python import wcag_a_aa_tags


def test_tags_follow_installed_axe():
    tags = wcag_a_aa_tags()
    assert {"wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"} <= set(tags)
    assert not any(t.endswith("aaa") for t in tags)  # AAA stays out
