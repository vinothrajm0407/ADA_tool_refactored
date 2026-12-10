"""Accessibility score (0-100) for one page, from its axe violations.

Each failed rule costs a base amount by severity; every extra element on the
same rule adds a tenth of that, up to double the base. So one widespread
problem (17 low-contrast links) can't drag a page to 0 on its own, while many
different failures still do. Same formula as scoreViolations in
src/components/newscan/scanUtils.js — change both together.
"""

RULE_WEIGHTS = {"critical": 10, "serious": 6, "moderate": 3, "minor": 1}


def score_violations(violations) -> int:
    penalty = 0.0
    for v in violations or []:
        w = RULE_WEIGHTS.get((v.get("impact") or "minor").lower(), 1)
        extra = max(len(v.get("nodes") or []) - 1, 0)
        penalty += min(2 * w, w + extra * w / 10)
    return max(0, min(100, round(100 - penalty)))
