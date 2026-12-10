// Turns an Assistive Testing issue into the axe-like violation object the
// page scan's ViolationRow renders and /api/auto-fix expects. `html` is the
// element's real outerHTML when the backend could tie the issue to one element;
// page-wide issues (e.g. "no H1") have none, and Auto-Fix then needs the AI.
function slug(str) {
  return (str || 'issue')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}

export function buildAssistiveViolation({
  testType, url, type, message, detail, severity, wcag, selector, html, ruleId, screenshot, screenshotType, nodeData,
}) {
  return {
    // Used inside a git branch name by Auto-Fix, so it must stay ':'-free.
    // `ruleId` is the real axe rule the check matches (qualifies for the free
    // built-in fixers); otherwise a stable per-issue-type id that
    // assistiveFixGuidance.js keys its "How to fix" content on.
    id: ruleId || `assistive-${testType}-${type || slug(message)}`,
    title: message,
    description: message,
    help: message,
    detail,
    impact: severity === 'error' ? 'serious' : 'moderate',
    wcag,
    tags: wcag ? [`wcag${String(wcag).replace(/\D/g, '')}`] : [],
    nodes: (selector || html) ? [{
      html: html || '',
      target: selector ? [selector] : [],
      failureSummary: detail,
      ...(nodeData ? { any: [{ data: nodeData }] } : {}),
    }] : [],
    screenshot,
    screenshotType,
    sourceUrl: url,
    sourceScanId: 'assistive',
  };
}
