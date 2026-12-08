import { apiFetch } from '../../utils/api';
import React, { useState, useEffect } from 'react'
import { ChevronDown, Shield, Users, Clock, Sparkles, BookOpen, Wand2, Loader2, CheckCircle2, XCircle, GitBranch, Info, ArrowLeft, Monitor, Upload, FileJson, AlertTriangle, Flame, Check, Copy } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import {
  getRuleFixTips, getRuleWhyMatters, splitFailureSummary,
  getRuleEffort, getRuleImpactedUsers, getRuleCodePair, getRuleValidationSteps, getRuleTitle, getRuleWho,
} from '../../config/axeFixGuidance'
import { formatDateTime } from '../../utils/format'
import { trackJob } from '../../utils/jobs'
import IncompleteList from '../newscan/IncompleteList'
import FixProof from '../ui/FixProof'
import ScoreRing from '../ui/ScoreRing'
import ScreenshotModal from '../newscan/ScreenshotModal'
import { useAutoFixSupport, autoFixUnavailableReason } from '../../utils/autoFixSupport'

const IMPACT_ORDER = ['critical', 'serious', 'moderate', 'minor']

const AUTO_FIX_STEP_NAMES = ['Locate source', 'Generate fix', 'Validate patch', 'Run tests', 'Build', 'Re-scan', 'Proof', 'Push branch', 'Open PR', 'Auto-merge']

const WCAG_AA_CRITERIA = new Set([
  '1.2.4','1.2.5','1.3.4','1.3.5','1.4.3','1.4.4','1.4.5',
  '1.4.10','1.4.11','1.4.12','1.4.13','2.4.5','2.4.6','2.4.7',
  '3.1.2','3.2.3','3.2.4','3.3.3','3.3.4','4.1.3',
])

const WCAG_CRITERION_NAMES = {
  '1.1.1':'Non-text Content','1.3.1':'Info and Relationships','1.3.2':'Meaningful Sequence',
  '1.3.5':'Identify Input Purpose','1.4.1':'Use of Color','1.4.3':'Contrast (Minimum)',
  '1.4.4':'Resize Text','1.4.10':'Reflow','1.4.11':'Non-text Contrast','1.4.12':'Text Spacing',
  '2.1.1':'Keyboard','2.1.2':'No Keyboard Trap','2.4.1':'Bypass Blocks','2.4.2':'Page Titled',
  '2.4.3':'Focus Order','2.4.4':'Link Purpose (In Context)','2.4.6':'Headings and Labels',
  '2.4.7':'Focus Visible','3.1.1':'Language of Page','3.2.2':'On Input',
  '3.3.1':'Error Identification','3.3.2':'Labels or Instructions',
  '4.1.1':'Parsing','4.1.2':'Name, Role, Value','4.1.3':'Status Messages',
}

function wcagTagToMeta(tags) {
  if (!Array.isArray(tags)) return null
  for (const tag of tags) {
    if (typeof tag !== 'string') continue
    const lower = tag.toLowerCase()
    if (/^wcag\d*a+$/.test(lower)) continue
    const m = lower.match(/^wcag(\d{3,})$/)
    if (!m) continue
    const digits = m[1]
    const criterion = `${digits[0]}.${digits[1]}.${digits.slice(2)}`
    const level = WCAG_AA_CRITERIA.has(criterion) ? 'AA' : 'A'
    const name = WCAG_CRITERION_NAMES[criterion] || null
    return { criterion, level, name }
  }
  return null
}

const SCORE_WEIGHTS = { critical: 10, serious: 5, moderate: 2, minor: 1 }

function computeScore(violations) {
  let penalty = 0
  for (const v of violations) {
    const w = SCORE_WEIGHTS[(v.impact || 'minor').toLowerCase()] ?? 1
    penalty += (v.nodes?.length ?? 1) * w
  }
  return Math.max(0, Math.min(100, Math.round(100 - penalty)))
}

function scoreGradeInfo(score) {
  if (score >= 90) return { grade: 'A', color: 'success' }
  if (score >= 75) return { grade: 'B', color: 'good' }
  if (score >= 60) return { grade: 'C', color: 'warning' }
  if (score >= 45) return { grade: 'D', color: 'serious' }
  return              { grade: 'F', color: 'critical' }
}

function scoreMessage(score) {
  if (score >= 90) return 'Excellent accessibility compliance. Minor or no issues found.'
  if (score >= 75) return 'Good accessibility baseline with some issues requiring attention.'
  if (score >= 60) return 'Moderate accessibility issues found. Prioritize critical and serious violations.'
  if (score >= 45) return 'Significant accessibility barriers detected. Remediation required.'
  return 'Critical accessibility failures present. Immediate remediation required.'
}

function buildSeverityBreakdown(violations) {
  const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 }
  for (const v of violations) {
    const impact = (v.impact || 'minor').toLowerCase()
    if (impact in counts) counts[impact] += (v.nodes?.length ?? 1)
  }
  return counts
}

function buildTopIssues(violations) {
  const map = {}
  for (const v of violations) {
    const id = v.id || 'unknown'
    if (!map[id]) map[id] = { id, title: formatRuleTitle(v), count: 0 }
    map[id].count += (v.nodes?.length ?? 1)
  }
  return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 8)
}

const SEVERITY_ROWS = [
  { key: 'critical', label: 'Critical', sublabel: 'High Risk'   },
  { key: 'serious',  label: 'Serious',  sublabel: 'Medium Risk' },
  { key: 'moderate', label: 'Moderate', sublabel: 'Low Risk'    },
  { key: 'minor',    label: 'Minor',    sublabel: 'Info'        },
]

const IMPACT_CLS = {
  critical: 'bg-coral/10 text-coral-700',
  serious:  'bg-terracotta/[0.15] text-terracotta',
  moderate: 'bg-amber/10 text-amber-800',
  minor:    'bg-sage/[0.12] text-sage-700',
}

const scoreColor = (v) => (v >= 70 ? '#16a34a' : v >= 50 ? '#d97706' : '#dc2626')

const SEV_DOT_CLS = {
  critical: 'bg-coral',
  serious:  'bg-terracotta',
  moderate: 'bg-amber',
  minor:    'bg-sage',
}

const SEV_COUNT_CLS = {
  critical: 'text-coral-700',
  serious:  'text-terracotta',
  moderate: 'text-amber-800',
  minor:    'text-sage-700',
}

function ImpactBadge({ impact }) {
  if (!impact) return null
  const c = impact.toLowerCase()
  const label = c.charAt(0).toUpperCase() + c.slice(1)
  const cls = IMPACT_CLS[c] ??'bg-gray-100 text-body'
  return (
    <span className={`inline-block px-1.5 rounded text-[11px] font-semibold tracking-wide uppercase flex-shrink-0 whitespace-nowrap ${cls}`}>
      {label}
    </span>
  )
}

function formatRuleTitle(rule) {
  if (rule?.id || rule?.help) return getRuleTitle(rule.id, typeof rule.help === 'string' ? rule.help : undefined)
  const rawId = (rule?.id || '').toString().trim()
  if (!rawId) return 'Accessibility issue'
  return rawId
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function simplifyFailureLine(line) {
  if (!line) return ''
  const text = line
    .replace(/^Fix all of the following:\s*/i, '')
    .replace(/^Fix any of the following:\s*/i, '')
    .replace(/^Fix one of the following:\s*/i, '')
    .trim()
  if (!text) return ''
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function getNodeSummary(node) {
  const lines = splitFailureSummary(node?.failureSummary)
  for (const line of lines) {
    const simplified = simplifyFailureLine(line)
    if (simplified) return simplified
  }
  return ''
}

const copyBtnBase = 'inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-solid text-xs font-semibold whitespace-nowrap flex-shrink-0 cursor-pointer transition-colors'
const copyBtnIdle = 'border-gray-300 bg-white text-ink hover:border-teal hover:text-teal'
const copyBtnDone = 'border-sage text-sage-700 bg-sage/10'

const EFFORT_META = {
  quick:       { label: 'Quick Fix',   desc: '< 30 min',  cls: 'text-sage-700 bg-sage/10' },
  moderate:    { label: 'Moderate',    desc: '1–4 hours', cls: 'text-amber-800 bg-amber/10' },
  significant: { label: 'Significant', desc: '1–2 days',  cls: 'text-coral-700 bg-coral/10' },
}

function RecommendedFixCard({ rule, wcagMeta, copied, copyText, violationKey, pageUrl }) {
  const [checkedSteps, setCheckedSteps] = useState(new Set())
  const [autoFixState, setAutoFixState] = useState('idle') // idle | running | done
  const [autoFixResult, setAutoFixResult] = useState(null)
  const { navigate, setWcagCriterionId } = useApp()
  const ruleId = rule.id || ''
  const tips = getRuleFixTips(ruleId)
  const codePair = getRuleCodePair(ruleId)
  const effort = getRuleEffort(ruleId)
  const impactedUsers = getRuleImpactedUsers(ruleId, rule.impact)
  const validationSteps = getRuleValidationSteps(ruleId)
  const whyMatters = getRuleWhyMatters(ruleId, rule.impact)
  const effortInfo = EFFORT_META[effort] || EFFORT_META.quick
  const canAutoFix = Boolean(pageUrl)
  const unavailable = autoFixUnavailableReason(useAutoFixSupport(), ruleId, Boolean(rule.nodes?.[0]?.html))

  const toggleStep = (i) =>
    setCheckedSteps(prev => { const n = new Set(prev); n.has(i) ? n.delete(i) : n.add(i); return n })

  async function handleAutoFix() {
    setAutoFixState('running')
    setAutoFixResult(null)
    try {
      const data = await trackJob(`Fix: ${getRuleTitle(rule.id, rule.help)}`, apiFetch('/api/auto-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page_url: pageUrl, rule, node: rule.nodes?.[0] || {} }),
      }).then(r => r.json()))
      setAutoFixResult(data.ok ? data : { status: 'failed', error: data.error || 'Auto-Fix failed', steps: [] })
    } catch {
      setAutoFixResult({ status: 'failed', error: 'Could not reach the server', steps: [] })
    } finally {
      setAutoFixState('done')
    }
  }

  return (
    <div className="rounded-lg border border-solid border-gray-200 bg-white overflow-hidden">

      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-0 border-b border-solid border-gray-100 bg-teal/[0.03]">
        <div className="flex items-center gap-1.5">
          <Sparkles size={13} className="text-teal flex-shrink-0" />
          <span className="text-sm font-semibold text-ink">Recommended Fix</span>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap justify-end">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${effortInfo.cls}`}>
            <Clock size={9} />
            {effortInfo.label} · {effortInfo.desc}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sage whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-sage inline-block flex-shrink-0" />
            High confidence
          </span>
        </div>
      </div>

      {/* ── Compliance + Impact row ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 border-0 border-b border-solid border-gray-100">
        <div className="flex items-center gap-2 px-4 py-2">
          <Shield size={12} className="text-teal flex-shrink-0" />
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            {wcagMeta ? (
              <>
                <span className="text-xs font-semibold text-teal whitespace-nowrap">WCAG {wcagMeta.criterion}</span>
                {wcagMeta.name && <span className="text-[11px] text-body truncate">· {wcagMeta.name}</span>}
                <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap ${wcagMeta.level === 'AA' ? 'bg-teal/10 text-teal' : 'bg-sage/10 text-sage'}`}>
                  Level {wcagMeta.level}
                </span>
              </>
            ) : (
              <span className="text-[11px] text-body">WCAG 2.2 AA</span>
            )}
          </div>
        </div>
        <div className="flex items-start gap-2 px-4 py-2">
          <Users size={12} className="text-body flex-shrink-0 mt-0.5"/>
          <div className="flex flex-wrap gap-1">
            {impactedUsers.map(u => (
              <span key={u} className="text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-gray-100 text-body whitespace-nowrap">
                {u}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Root cause ── */}
      <div className="px-4 py-3 border-0 border-b border-solid border-gray-100">
        <p className="text-sm text-body leading-relaxed m-0">{whyMatters}</p>
      </div>

      {/* ── Before / After code ── */}
      {codePair ? (
        <div className="px-4 py-3 border-0 border-b border-solid border-gray-100">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-coral/70 flex-shrink-0" />
                <span className="text-[11px] font-bold uppercase tracking-widest text-coral-700">Before</span>
              </div>
              <pre className="m-0 text-[11px] px-3 py-2.5 bg-coral/[0.05] border border-coral/15 rounded-lg text-ink overflow-x-auto whitespace-pre leading-relaxed font-mono">
                {codePair.before}
              </pre>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal flex-shrink-0" />
                  <span className="text-[11px] font-bold uppercase tracking-widest text-teal">After</span>
                </div>
                <button type="button"
                  onClick={() => copyText(`code-${violationKey}`, codePair.after)}
                  className={`${copyBtnBase} ${copied[`code-${violationKey}`] ? copyBtnDone : copyBtnIdle}`}>
                  {copied[`code-${violationKey}`] ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                </button>
              </div>
              <pre className="m-0 text-[11px] px-3 py-2.5 bg-teal/[0.05] border border-teal/15 rounded-lg text-ink overflow-x-auto whitespace-pre leading-relaxed font-mono">
                {codePair.after}
              </pre>
            </div>
          </div>
          {tips.length > 0 && (
            <ul className="mt-2.5 mb-0 pl-3.5 space-y-1 text-xs text-body leading-snug">
              {tips.map(tip => <li key={tip}>{tip}</li>)}
            </ul>
          )}
        </div>
      ) : tips.length > 0 && (
        <div className="px-4 py-3 border-0 border-b border-solid border-gray-100">
          <ul className="m-0 pl-3.5 space-y-1.5 text-sm text-body leading-snug">
            {tips.map(tip => <li key={tip}>{tip}</li>)}
          </ul>
        </div>
      )}

      {/* ── Validation checklist ── */}
      {validationSteps.length > 0 && (
        <div className="px-4 py-3 border-0 border-b border-solid border-gray-100">
          <p className="text-[11px] font-bold uppercase tracking-widest text-gray-500 mb-2 mt-0">
            Validation Checklist
          </p>
          <div className="flex flex-col gap-2">
            {validationSteps.map((step, i) => (
              <button key={i} type="button" onClick={() => toggleStep(i)}
                className="flex items-center gap-2.5 text-left cursor-pointer bg-transparent border-0 p-0 font-[inherit] group">
                <span className={`w-4 h-4 rounded flex-shrink-0 border-2 border-solid flex items-center justify-center transition-colors ${
                  checkedSteps.has(i)
                    ? 'bg-teal border-teal'
                    :'border-gray-300 group-hover:border-teal/60'
                }`}>
                  {checkedSteps.has(i) && (
                    <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 10" fill="none">
                      <path d="M1.5 5l2.5 2.5L8.5 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                <span className={`text-[12px] leading-snug transition-colors ${
                  checkedSteps.has(i) ?'line-through text-gray-500':'text-body'
                }`}>
                  {step}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Auto Fix ── */}
      {canAutoFix && (
        <div className="px-4 py-3 border-0 border-b border-solid border-gray-100">
          {autoFixState === 'idle' && unavailable && (
            <p className="m-0 inline-flex items-start gap-1.5 text-xs text-body bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5">
              <Info size={13} className="text-gray-500 flex-shrink-0 mt-0.5" aria-hidden="true" /> {unavailable}
            </p>
          )}
          {autoFixState === 'idle' && !unavailable && (
            <button type="button" onClick={handleAutoFix}
              className="btn-primary !h-7 text-xs">
              <Wand2 size={13} /> Auto Fix
            </button>
          )}
          {autoFixState === 'running' && (
            <div className="flex flex-col gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-teal">
                <Loader2 size={13} className="animate-spin" /> Running Auto Fix…
              </span>
              <div className="flex flex-wrap gap-1.5">
                {AUTO_FIX_STEP_NAMES.map(name => (
                  <span key={name} className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                    {name}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-body m-0">This can take a minute — cloning, building, and re-scanning the fix.</p>
            </div>
          )}
          {autoFixState === 'done' && autoFixResult && (
            <div className="flex flex-col gap-2">
              {autoFixResult.status === 'verified' ? (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-sage-700">
                  <CheckCircle2 size={14} /> {autoFixResult.merged ? 'Fix Verified & Merged' : 'Fix Verified'}
                </span>
              ) : autoFixResult.status === 'already_fixed' ? (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-sage-700">
                  <CheckCircle2 size={14} /> Already Fixed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-coral-700">
                  <XCircle size={14} /> Auto Fix Failed
                </span>
              )}
              {(autoFixResult.steps || []).length > 0 && (
                <div className="flex flex-col gap-1">
                  {autoFixResult.steps.map((s, i) => (
                    <div key={i} className="flex items-center gap-1.5 text-xs">
                      {s.ok ? <CheckCircle2 size={11} className="text-sage flex-shrink-0" /> : <XCircle size={11} className="text-coral-700 flex-shrink-0" />}
                      <span className="text-body">{s.name}</span>
                      {s.detail && <span className="text-gray-500 truncate">— {s.detail}</span>}
                    </div>
                  ))}
                </div>
              )}
              {autoFixResult.status === 'verified' && autoFixResult.pr_url && (
                <a href={autoFixResult.pr_url} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-teal hover:underline w-fit">
                  <GitBranch size={12} /> {autoFixResult.merged ? 'View merged Pull Request' : 'View Pull Request'}
                </a>
              )}
              {autoFixResult.status === 'verified' && !autoFixResult.pr_url && autoFixResult.branch_url && (
                <a href={autoFixResult.branch_url} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-teal hover:underline w-fit">
                  <GitBranch size={12} /> View branch
                </a>
              )}
              {autoFixResult.status === 'verified' && <FixProof proof={autoFixResult.proof} />}
              {autoFixResult.status !== 'verified' && autoFixResult.error && (
                <p className="text-xs text-coral-700 m-0">{autoFixResult.error}</p>
              )}
              <button type="button" onClick={handleAutoFix}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal hover:underline w-fit">
                <Wand2 size={11} /> Run again
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Action row ── */}
      <div className="flex items-center gap-3 px-4 py-2 bg-gray-50/70">
        {tips.length > 0 && (
          <button type="button"
            onClick={() => copyText(`fix-${violationKey}`, tips.join('\n'))}
            className={`${copyBtnBase} ${copied[`fix-${violationKey}`] ? copyBtnDone : copyBtnIdle}`}>
            {copied[`fix-${violationKey}`] ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy steps</>}
          </button>
        )}
        {wcagMeta?.criterion && (
          <button
            type="button"
            onClick={() => { setWcagCriterionId(wcagMeta.criterion); navigate('wcag-reference') }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-teal hover:underline whitespace-nowrap border-0 bg-transparent p-0 cursor-pointer"
          >
            <BookOpen size={10} />
            Learn More
          </button>
        )}
      </div>

    </div>
  )
}

export default function ADAResultsView({ initialResult = null, processResult = null, scanIdToLoad = null, onClearResult }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [filterImpact, setFilterImpact] = useState([])
  const [search, setSearch] = useState('')
  const [showPasses, setShowPasses] = useState(false)
  const [showIncomplete, setShowIncomplete] = useState(false)
  const [expandedRule, setExpandedRule] = useState(null)
  const [screenshotError, setScreenshotError] = useState(false)
  const [screenshotModal, setScreenshotModal] = useState(null)
  const [copied, setCopied] = useState({})
  const [loadedScanResult, setLoadedScanResult] = useState(null)
  const [loadingScan, setLoadingScan] = useState(false)
  const [loadScanError, setLoadScanError] = useState(null)

  const copyText = (key, text) => {
    if (!navigator.clipboard) return
    navigator.clipboard.writeText(text).then(() => {
      setCopied((prev) => ({ ...prev, [key]: true }))
      setTimeout(() => setCopied((prev) => { const n = { ...prev }; delete n[key]; return n }), 2000)
    })
  }

  useEffect(() => {
    if (scanIdToLoad == null || scanIdToLoad === '') {
      setLoadedScanResult(null)
      setLoadScanError(null)
      return
    }
    let cancelled = false
    setLoadingScan(true)
    setLoadScanError(null)
    apiFetch(`/api/history/${scanIdToLoad}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        if (data.ok && data.result) {
          setLoadedScanResult(data.result)
          setError('')
        } else {
          setLoadedScanResult(null)
          setLoadScanError(data.error || 'Failed to load scan result')
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadedScanResult(null)
          setLoadScanError(err.message || 'Network error')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingScan(false)
      })
    return () => { cancelled = true }
  }, [scanIdToLoad])

  const effectiveProcessResult = loadedScanResult ?? processResult
  const displayResult = loadedScanResult?.axeResult ?? result ?? initialResult
  const scanProfile = effectiveProcessResult?.includeBestPractices
    ? 'WCAG 2.2 AA + Best Practices'
    : 'WCAG 2.2 AA'
  const screenshotData = displayResult?.screenshot && typeof displayResult.screenshot === 'string'
    ? displayResult.screenshot.trim()
    : ''
  const screenshotType = displayResult?.screenshotType && typeof displayResult.screenshotType === 'string'
    ? displayResult.screenshotType.trim()
    : 'image/jpeg'
  const hasScreenshot = screenshotData.length > 0

  useEffect(() => {
    setScreenshotError(false)
  }, [displayResult])

  const handleFile = (e) => {
    const file = e.target?.files?.[0]
    if (!file) return
    setError('')
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target?.result || '{}')
        if (!data.passes && !data.violations && !data.url) {
          setError('Not a valid axe-core result (expected url, passes, violations)')
          setResult(null)
          return
        }
        setResult(data)
        setExpandedRule(null)
        setScreenshotError(false)
      } catch (err) {
        setError('Invalid JSON: ' + (err.message || 'parse error'))
        setResult(null)
      }
    }
    reader.readAsText(file)
  }

  const violations = displayResult?.violations ?? []
  const passes = displayResult?.passes ?? []
  const incomplete = displayResult?.incomplete ?? []
  const impactCounts = violations.reduce((acc, v) => {
    const i = (v.impact || 'other').toLowerCase()
    acc[i] = (acc[i] || 0) + 1
    return acc
  }, {})

  const filteredViolations = violations.filter((v) => {
    const matchImpact = filterImpact.length === 0 || filterImpact.includes((v.impact || '').toLowerCase())
    const matchSearch =
      !search ||
      (v.id && v.id.toLowerCase().includes(search.toLowerCase())) ||
      getRuleTitle(v.id).toLowerCase().includes(search.toLowerCase()) ||
      (v.description && v.description.toLowerCase().includes(search.toLowerCase())) ||
      (v.help && v.help.toLowerCase().includes(search.toLowerCase()))
    return matchImpact && matchSearch
  })

  const findRuleByKey = (key) => {
    const idx = filteredViolations.findIndex((r, i) => `${r.id || JSON.stringify(r)}-${i}` === key)
    return idx >= 0 ? filteredViolations[idx] : null
  }

  const modalContent =
    screenshotModal?.kind === 'full' && hasScreenshot
      ? { src: `data:${screenshotType};base64,${screenshotData}`, title: 'Page as tested' }
      : screenshotModal?.kind === 'rule'
        ? (() => {
            const rule = findRuleByKey(screenshotModal.ruleKey)
            const shot = rule?.screenshot && typeof rule.screenshot === 'string' ? rule.screenshot.trim() : ''
            const type = rule?.screenshotType && typeof rule.screenshotType === 'string' ? rule.screenshotType.trim() : 'image/jpeg'
            return shot ? { src: `data:${type};base64,${shot}`, title: `${rule?.id || 'Violation'} – screenshot` } : null
          })()
        : null

  const totalRules = (displayResult?.passes?.length ?? 0) + (displayResult?.violations?.length ?? 0)
  const passRate = totalRules > 0 ? Math.round((displayResult?.passes?.length / totalRules) * 100) : 0

  const score = displayResult ? computeScore(violations) : null
  const gradeInfo = score !== null ? scoreGradeInfo(score) : null
  const severityBreakdown = displayResult ? buildSeverityBreakdown(violations) : null
  const topIssues = displayResult ? buildTopIssues(violations) : []
  const maxTopCount = topIssues.length > 0 ? topIssues[0].count : 1

  const scrollToViolation = (ruleId) => {
    setFilterImpact([])
    setSearch('')
    setTimeout(() => {
      document.getElementById(`vi-${ruleId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }

  const handleClearResult = () => {
    setResult(null)
    setError('')
    onClearResult?.()
  }

  const fromHistory = scanIdToLoad != null
  const metaLine = displayResult
    ? [displayResult.url, displayResult.timestamp && formatDateTime(displayResult.timestamp)].filter(Boolean).join('  ·  ')
    : 'Upload an axe-core (or compatible) JSON result to view summary, violations, and passed rules.'

  return (
    <div className="flex-1 overflow-auto bg-ivory px-5 pb-5 min-h-0">
      <div className="max-w-[1600px] mx-auto">
        <div className="sticky top-0 z-20 -mx-5 mb-3 px-5 pt-5 pb-3 bg-ivory/95 backdrop-blur">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex items-center gap-3">
              {onClearResult && (
                <button type="button" onClick={handleClearResult}
                  aria-label={fromHistory ? 'Back to Audit History' : 'Back'} title={fromHistory ? 'Back to Audit History' : 'Back'}
                  className="btn-secondary !h-8 !w-8 !px-0 flex-shrink-0">
                  <ArrowLeft size={15} />
                </button>
              )}
              <div className="min-w-0">
                <h1 className="font-heading font-bold text-2xl text-ink m-0">{displayResult ? 'Audit results' : 'Upload audit results'}</h1>
                <p className="text-sm text-body mt-1 mb-0 break-all">{metaLine}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {displayResult && (
                <button type="button" disabled={!hasScreenshot} onClick={() => setScreenshotModal({ kind: 'full' })}
                  title={hasScreenshot ? 'See the page as it was tested' : 'No screenshot was captured for this result. Screenshots are included when you run an audit from the app; they are not in sample or uploaded results from older runs.'}
                  className="btn-secondary">
                  <Monitor size={14} /> View page screenshot
                </button>
              )}
              <label className="inline-flex items-center cursor-pointer">
                <span className={`${displayResult ? 'btn-secondary' : 'btn-primary'} select-none`}>
                  <Upload size={14} /> {displayResult ? 'Upload another file' : 'Choose result file'}
                </span>
                <input type="file" accept=".json,application/json" onChange={handleFile} className="sr-only" />
              </label>
              {displayResult && (
                <button type="button" onClick={handleClearResult} className="btn-secondary">
                  Clear result / Load another
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {displayResult && effectiveProcessResult?.usedFallback && (
            <div className="px-3 py-2 bg-coral/10 text-coral-700 text-sm rounded-lg" role="alert">
              This result came from the fallback sample, not a live accessibility scan.
              {effectiveProcessResult.fallbackError ? ` Scan error: ${effectiveProcessResult.fallbackError}` : ''}
            </div>
          )}

          {error && (
            <div className="px-3 py-2 bg-coral/10 text-coral-700 text-sm rounded-lg" role="alert">{error}</div>
          )}

          {scanIdToLoad != null && loadingScan && (
            <p className="m-0 p-5 bg-white border border-dashed border-gray-200 rounded-xl text-sm text-body text-center" role="status">
              Loading scan result…
            </p>
          )}
          {scanIdToLoad != null && loadScanError && !loadingScan && (
            <div className="px-3 py-2 bg-coral/10 text-coral-700 text-sm rounded-lg flex flex-wrap items-center gap-3" role="alert">
              <span>{loadScanError}</span>
              {onClearResult && (
                <button type="button" onClick={onClearResult} className="btn-secondary">Close</button>
              )}
            </div>
          )}

          {displayResult && loadedScanResult && (
            <p className="m-0 px-3 py-2 bg-teal/10 rounded-lg text-xs text-teal-800">
              Viewing stored scan from history (URL: {displayResult.url || '—'}).
            </p>
          )}
          {displayResult && initialResult && !result && !loadedScanResult && (
            <p className="m-0 px-3 py-2 bg-teal/10 rounded-lg text-xs text-teal-800">
              Showing result from your last audit (URL: {displayResult.url || '—'}).
            </p>
          )}

          {!displayResult && !error && !(scanIdToLoad != null && (loadingScan || loadScanError)) && (
            <div className="card px-6 py-8 text-center">
              <div className="w-12 h-12 rounded-xl bg-teal/10 flex items-center justify-center mx-auto mb-3">
                <FileJson className="w-6 h-6 text-teal" aria-hidden="true" />
              </div>
              <p className="font-heading font-semibold text-base text-ink m-0 mb-1">No result loaded</p>
              <p className="text-sm text-body m-0">Use <strong className="text-ink">Choose result file</strong> above to upload a JSON file (e.g. CollectionPageADACheck*.json).</p>
            </div>
          )}

          {displayResult && !hasScreenshot && effectiveProcessResult?.usedFallback && (
            <div className="px-3 py-2 bg-black/[0.04] rounded-lg text-xs text-body space-y-2">
              <p className="m-0"><strong className="text-ink">Screenshots are not available</strong> because the accessibility check could not run; a fallback result was used instead.</p>
              {effectiveProcessResult.fallbackError && (
                <p className="m-0 font-mono text-[12px] text-coral-700">{effectiveProcessResult.fallbackError}</p>
              )}
              {(effectiveProcessResult.fallbackError || '').toLowerCase().includes('greenlet') || (effectiveProcessResult.fallbackError || '').toLowerCase().includes('dll') ? (
                <>
                  <p className="m-0"><strong className="text-ink">Fix (Windows):</strong> Install the <strong className="text-ink">Microsoft Visual C++ Redistributable</strong>, then re-run.</p>
                  <ol className="pl-5 my-1 list-decimal">
                    <li>Download and install: <a href="https://aka.ms/vs/17/release/vc_redist.x64.exe" target="_blank" rel="noopener noreferrer" className="text-teal hover:underline">VC++ Redistributable x64</a> (one-time).</li>
                    <li>Restart your terminal, then from the project folder run:</li>
                  </ol>
                  <pre className="m-0 px-3 py-2 bg-black/[0.06] rounded-lg text-xs overflow-x-auto font-mono">python -m playwright install chromium</pre>
                  <p className="m-0">Then run <code className="font-mono bg-black/[0.06] px-1 rounded">python app.py</code> and try <strong className="text-ink">Process</strong> again. See <code className="font-mono bg-black/[0.06] px-1 rounded">TROUBLESHOOTING.md</code> in the project for more.</p>
                </>
              ) : (
                <>
                  <p className="m-0">To get screenshots, install Playwright&apos;s Chromium from the project folder:</p>
                  <pre className="m-0 px-3 py-2 bg-black/[0.06] rounded-lg text-xs overflow-x-auto font-mono">python -m playwright install chromium</pre>
                  <p className="m-0">Then run the app with <code className="font-mono bg-black/[0.06] px-1 rounded">python app.py</code> and try <strong className="text-ink">Process</strong> again.</p>
                </>
              )}
            </div>
          )}

          {displayResult && (
            <>
              {/* Summary: score, severity, engine and counts */}
              <section aria-label="Run summary"
                className="card accent-top px-4 py-3.5 shadow-pop border-teal/25 bg-gradient-to-br from-white via-white to-teal/[0.07]"
                style={{ '--accent': scoreColor(score) }}>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                  <ScoreRing light value={score} color={scoreColor(score)} className="w-20 h-20" />
                  <div className="min-w-0 flex-1 basis-[260px]">
                    <p className="font-heading font-semibold text-lg text-ink m-0 leading-tight">
                      Grade {gradeInfo.grade} <span className="font-normal text-body text-sm">· {scoreMessage(score)}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5" aria-label="Severity breakdown">
                      {SEVERITY_ROWS.map(({ key, label, sublabel }) => (
                        <span key={key} className="inline-flex items-center gap-1.5 text-xs text-body" title={sublabel}>
                          <span className={`w-2 h-2 rounded-full ${SEV_DOT_CLS[key]}`} aria-hidden="true" />
                          {label} <strong className={`font-semibold tabular-nums ${SEV_COUNT_CLS[key]}`}>{severityBreakdown[key]}</strong>
                        </span>
                      ))}
                    </div>
                    <p className="text-xs text-body mt-1.5 mb-0">
                      {[
                        `${displayResult.testEngine?.name ?? 'axe-core'} ${displayResult.testEngine?.version ?? ''}`.trim(),
                        displayResult.testEnvironment?.windowWidth && `${displayResult.testEnvironment.windowWidth} × ${displayResult.testEnvironment.windowHeight}`,
                        scanProfile,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {[
                      { v: violations.length, l: 'Violations', t: 'text-coral-700' },
                      { v: passes.length, l: 'Passed', t: 'text-sage-700' },
                      { v: incomplete.length, l: 'Incomplete', t: 'text-amber-800' },
                      { v: `${passRate}%`, l: 'Pass rate', t: 'text-ink' },
                    ].map(({ v, l, t }) => (
                      <div key={l} className="min-w-[78px] rounded-lg border border-solid border-gray-200 bg-white px-3 py-1.5">
                        <p className={`font-heading font-bold text-xl leading-none m-0 tabular-nums ${t}`}>{v}</p>
                        <p className="text-xs text-body mt-1 mb-0">{l}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <div className="grid lg:grid-cols-[minmax(0,1fr)_280px] gap-3 items-start">
                <div className="min-w-0 space-y-3">
                  <section className="card p-3" aria-label="Violations">
                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      <h2 className="font-heading font-semibold text-base text-ink m-0 mr-auto">
                        Violations <span className="text-sm font-normal text-body">({filteredViolations.length}{filteredViolations.length !== violations.length ? ` of ${violations.length}` : ''})</span>
                      </h2>
                      <label className="sr-only" htmlFor="ada-search">Search violations</label>
                      <input id="ada-search" type="search" placeholder="Search problems, e.g. button has no name"
                        value={search} onChange={(e) => setSearch(e.target.value)} className="field-sm !w-64" />
                    </div>
                    {Object.keys(impactCounts).length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mb-3" role="group" aria-label="Filter by impact">
                        {IMPACT_ORDER.filter((i) => impactCounts[i]).map((i) => {
                          const on = filterImpact.includes(i)
                          return (
                            <button key={i} type="button" aria-pressed={on}
                              onClick={() => setFilterImpact((prev) => (on ? prev.filter((x) => x !== i) : [...prev, i]))}
                              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border border-solid text-xs font-semibold cursor-pointer transition-colors ${on ? 'bg-ink text-white border-ink' : 'bg-white text-ink border-gray-300 hover:border-gray-400'}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${SEV_DOT_CLS[i]}`} aria-hidden="true" />
                              {i.charAt(0).toUpperCase() + i.slice(1)} · {impactCounts[i]}
                            </button>
                          )
                        })}
                        {(filterImpact.length > 0 || search) && (
                          <button type="button" onClick={() => { setFilterImpact([]); setSearch('') }}
                            className="ml-1 text-xs font-semibold text-teal hover:underline">Clear filters</button>
                        )}
                      </div>
                    )}
                    {filteredViolations.length === 0 ? (
                      <p className="text-sm text-body m-0 py-4 text-center">
                        {violations.length === 0 ? 'No violations found in this result.' : 'No violations match the current filters.'}
                      </p>
                    ) : (
                      <ul className="list-none m-0 p-0 flex flex-col gap-1.5">
                        {filteredViolations.map((rule, violationIndex) => {
                          const key = `${rule.id || JSON.stringify(rule)}-${violationIndex}`
                          const isExpanded = expandedRule === key
                          const wcagMeta = wcagTagToMeta(rule.tags)
                          const impact = (rule.impact || 'minor').toLowerCase()
                          return (
                            <li key={key} id={`vi-${rule.id || violationIndex}`}
                              className="border border-solid border-gray-200 rounded-xl overflow-hidden bg-white hover:border-teal/40 hover:shadow-soft transition-all">
                              <button type="button" aria-expanded={isExpanded}
                                onClick={() => setExpandedRule(isExpanded ? null : key)}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-left bg-white hover:bg-gray-50/80 transition-colors">
                                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${SEV_DOT_CLS[impact] || 'bg-gray-400'}`} aria-hidden="true" />
                                <span className="min-w-0 flex flex-col gap-0.5 flex-1">
                                  <span className="font-semibold text-sm text-ink truncate">{formatRuleTitle(rule)}</span>
                                  {getRuleWho(rule.id) && <span className="text-xs text-body">{getRuleWho(rule.id)}</span>}
                                  {rule.id && <span className="font-mono text-[11px] text-body">Rule: {rule.id}</span>}
                                </span>
                                <span className="text-xs text-body whitespace-nowrap" title="Affected elements">
                                  {rule.nodes?.length ?? 0} element{(rule.nodes?.length ?? 0) !== 1 ? 's' : ''}
                                </span>
                                <ImpactBadge impact={rule.impact} />
                                {wcagMeta && (
                                  <span className="text-[11px] font-semibold px-1.5 rounded bg-teal/10 text-teal-800 whitespace-nowrap flex-shrink-0">
                                    WCAG {wcagMeta.criterion} {wcagMeta.level}
                                  </span>
                                )}
                                <ChevronDown size={14} aria-hidden="true" className={`text-gray-500 flex-shrink-0 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                              </button>

                              {isExpanded && (
                                <div className="px-3 py-3 border-0 border-t border-solid border-gray-200 bg-gray-50 text-sm space-y-2.5 reveal-down">
                                  {rule.screenshot && typeof rule.screenshot === 'string' && rule.screenshot.trim() && (
                                    <button type="button" onClick={() => setScreenshotModal({ kind: 'rule', ruleKey: key })} className="btn-secondary !h-7 text-xs">
                                      <Monitor size={13} /> View screenshot
                                    </button>
                                  )}
                                  <div>
                                    <p className="m-0 text-ink">{rule.description}</p>
                                    <p className="m-0 mt-0.5 text-body">{rule.help}</p>
                                  </div>

                                  <RecommendedFixCard
                                    rule={rule}
                                    wcagMeta={wcagMeta}
                                    copied={copied}
                                    copyText={copyText}
                                    violationKey={key}
                                    pageUrl={displayResult.url}
                                  />

                                  <div>
                                    <p className="text-[11px] font-bold uppercase tracking-widest text-body m-0 mb-1.5">
                                      Affected elements ({rule.nodes?.length ?? 0})
                                    </p>
                                    <div className="space-y-2">
                                      {(rule.nodes || []).slice(0, 20).map((node, idx) => (
                                        <div key={idx} className="rounded-lg bg-white border border-solid border-gray-200 p-3">
                                          <div className="flex items-start justify-between gap-2 mb-1">
                                            <code className="block text-xs break-all text-body">
                                              {(node.target && (Array.isArray(node.target) ? node.target.flat().join(' ') : node.target)) || '—'}
                                            </code>
                                            <button type="button" onClick={() => copyText(`node-${key}-${idx}`, node.html || '')}
                                              className={`${copyBtnBase} ${copied[`node-${key}-${idx}`] ? copyBtnDone : copyBtnIdle}`}>
                                              {copied[`node-${key}-${idx}`] ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                                            </button>
                                          </div>
                                          {getNodeSummary(node) && (
                                            <p className="text-xs text-amber-800 bg-amber/10 rounded-md px-2 py-1 mt-0 mb-2 leading-snug">{getNodeSummary(node)}</p>
                                          )}
                                          <pre className="m-0 text-xs bg-gray-900 text-emerald-300 rounded-lg px-3 py-2 whitespace-pre-wrap break-all max-h-[120px] overflow-auto font-mono">
                                            {node.html || '—'}
                                          </pre>
                                        </div>
                                      ))}
                                    </div>
                                    {(rule.nodes?.length ?? 0) > 20 && (
                                      <p className="mt-2 mb-0 text-xs text-body">… and {(rule.nodes?.length ?? 0) - 20} more</p>
                                    )}
                                  </div>
                                </div>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </section>

                  {/* Needs review (collapsible) — axe's "incomplete" results: not a
                      confirmed violation, but axe couldn't automatically tell pass
                      from fail (e.g. a contrast check it can't resolve), so a human
                      needs to look. */}
                  {incomplete.length > 0 && (
                    <section className="card" aria-label="Needs manual review">
                      <button type="button" onClick={() => setShowIncomplete((p) => !p)} aria-expanded={showIncomplete}
                        className="w-full flex items-center gap-2 px-3 h-9 text-left cursor-pointer hover:bg-gray-50 rounded-xl">
                        <AlertTriangle size={14} className="text-amber-800 flex-shrink-0" aria-hidden="true" />
                        <span className="font-heading font-semibold text-sm text-ink flex-1">Needs manual review ({incomplete.length})</span>
                        <ChevronDown size={14} aria-hidden="true" className={`text-gray-500 transition-transform duration-200 ${showIncomplete ? 'rotate-180' : ''}`} />
                      </button>
                      {showIncomplete && <div className="px-3 pb-3"><IncompleteList incomplete={incomplete} /></div>}
                    </section>
                  )}

                  {/* Passes (collapsible) */}
                  <section className="card" aria-label="Passed rules">
                    <button type="button" onClick={() => setShowPasses((p) => !p)} aria-expanded={showPasses}
                      className="w-full flex items-center gap-2 px-3 h-9 text-left cursor-pointer hover:bg-gray-50 rounded-xl">
                      <CheckCircle2 size={14} className="text-sage-700 flex-shrink-0" aria-hidden="true" />
                      <span className="font-heading font-semibold text-sm text-ink flex-1">Passed rules ({passes.length})</span>
                      <ChevronDown size={14} aria-hidden="true" className={`text-gray-500 transition-transform duration-200 ${showPasses ? 'rotate-180' : ''}`} />
                    </button>
                    {showPasses && (
                      <ul className="list-none m-0 px-3 pb-3 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-1.5">
                        {passes.map((rule) => (
                          <li key={rule.id || JSON.stringify(rule)}
                            className="flex justify-between px-2.5 py-1.5 bg-gray-50 rounded-lg text-xs">
                            <span className="font-mono text-ink">{rule.id}</span>
                            <span className="text-body">{rule.nodes?.length ?? 0} nodes</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>

                {topIssues.length > 0 && (
                  <div role="group" aria-label="Top issues summary" className="lg:sticky lg:top-24 min-w-0">
                    <section className="card">
                      <h2 className="font-heading font-semibold text-sm text-ink m-0 px-3 h-9 flex items-center gap-2">
                        <Flame size={14} className="text-teal" aria-hidden="true" /> Fix these first
                      </h2>
                      <ul className="list-none m-0 px-3 pb-3 space-y-0.5">
                        {topIssues.map((issue) => (
                          <li key={issue.id}>
                            <button type="button" onClick={() => scrollToViolation(issue.id)} title={issue.title}
                              className="w-full flex items-center gap-2 px-1.5 h-8 rounded-md text-left cursor-pointer hover:bg-teal/5 transition-colors">
                              <span className="flex-1 min-w-0 text-xs font-medium text-ink truncate">{issue.title}</span>
                              <span className="w-10 h-1 bg-gray-100 rounded-full overflow-hidden flex-shrink-0">
                                <span className="block h-full bg-teal rounded-full" style={{ width: `${Math.round((issue.count / maxTopCount) * 100)}%` }} />
                              </span>
                              <span className="text-xs font-bold text-coral-700 tabular-nums w-5 text-right flex-shrink-0">{issue.count}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {modalContent && (
          <ScreenshotModal src={modalContent.src} title={modalContent.title} onClose={() => setScreenshotModal(null)} />
        )}
      </div>
    </div>
  )
}
