from services.scoring import score_violations


def v(impact, n):
    return {"impact": impact, "nodes": [{}] * n}


def test_clean_page_scores_100():
    assert score_violations([]) == 100


def test_extra_elements_capped_at_double():
    assert score_violations([v("serious", 1)]) == 94
    assert score_violations([v("serious", 3)]) == 93  # 6 + 2*0.6 = 7.2
    assert score_violations([v("serious", 17)]) == 88  # capped at 12


def test_tommyjohn_like_page_is_not_zero():
    # 1 critical, 19 serious (17 on contrast), 1 moderate: was 0 under the per-element formula
    page = [v("critical", 1), v("serious", 17), v("serious", 1), v("serious", 1), v("moderate", 1)]
    assert score_violations(page) == 63


def test_many_failed_rules_still_reach_zero():
    assert score_violations([v("critical", 5)] * 8) == 0
