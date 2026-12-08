import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { Search, X, Check, Copy, Wrench, ExternalLink, ChevronLeft } from 'lucide-react'
import { WCAG_CRITERIA, WCAG_PRINCIPLES, getWcagCriterion } from '../data/wcag'
import { useApp } from '../context/AppContext'

const PRINCIPLE_DOT = {
  Perceivable: '#2563eb',
  Operable: '#0f766e',
  Understandable: '#059669',
  Robust: '#D97757',
}

const ROW_GRID = 'grid grid-cols-[56px_minmax(0,1.3fr)_44px_minmax(0,1.5fr)] gap-3 px-3 items-center'
const understandingUrl = (id) => `https://www.w3.org/WAI/WCAG22/Understanding/${id.replace(/\./g, '')}.html`

function LevelBadge({ level }) {
  const tone = level === 'A' ? 'bg-teal/10 text-teal-800'
    : level === 'AA' ? 'bg-amber/10 text-amber-800'
    : 'bg-brand-blue/10 text-brand-blue-700'
  return (
    <span className={`inline-flex items-center justify-center min-w-[26px] px-1.5 h-[18px] whitespace-nowrap rounded text-[11px] font-bold ${tone}`}>
      <span className="sr-only">Level </span>{level}
    </span>
  )
}

function PrincipleBadge({ principle }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-body">
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: PRINCIPLE_DOT[principle] }} />
      {principle}
    </span>
  )
}

function AxeChip({ rule, onClick }) {
  const base = 'inline-flex items-center flex-shrink-0 whitespace-nowrap px-1.5 h-[18px] rounded text-[11px] font-mono bg-gray-100 text-body border border-gray-200/80'
  if (!onClick) return <span className={base}>{rule}</span>
  return (
    <button type="button" onClick={onClick} title={`Find every criterion triggered by ${rule}`}
      className={`${base} transition-colors hover:bg-teal/10 hover:text-teal-800 hover:border-teal/30`}>
      {rule}
    </button>
  )
}

function CodeBlock({ variant, code }) {
  const [copied, setCopied] = useState(false)
  const bad = variant === 'bad'
  function copy() {
    navigator.clipboard?.writeText(code.trim()).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    }, () => {})
  }
  return (
    <div className={`rounded-lg border overflow-hidden min-w-0 ${bad ? 'border-coral/25' : 'border-sage/30'}`}>
      <div className={`flex items-center gap-1.5 px-2.5 h-7 border-b text-[11px] font-semibold ${
        bad ? 'border-coral/25 text-coral-700 bg-coral/10' : 'border-sage/30 text-sage-700 bg-sage/10'}`}>
        {bad ? <X size={12} /> : <Check size={12} />}
        <span>{bad ? 'Avoid' : 'Do this'}</span>
        <button type="button" onClick={copy} aria-label={`Copy ${bad ? 'bad' : 'good'} example`}
          className="ml-auto inline-flex items-center gap-1 rounded px-1 py-0.5 font-medium opacity-90 hover:opacity-100 hover:bg-white/60 transition-[opacity,background-color]">
          {copied ? <><Check size={11} /> Copied</> : <><Copy size={11} /> Copy</>}
        </button>
      </div>
      <pre tabIndex={0} className="m-0 px-3 py-2.5 text-[11px] font-mono text-ink overflow-x-auto leading-relaxed bg-white">
        {code.trim()}
      </pre>
    </div>
  )
}

function CriterionDetail({ criterion, onClose, onSearchRule }) {
  const titleRef = useRef(null)
  useEffect(() => { titleRef.current?.focus() }, [criterion.id])

  return (
    <article className="flex flex-col h-full min-h-0 bg-white" aria-labelledby="wcag-detail-title">
      <header className="flex items-start gap-3 px-4 py-3 border-b border-gray-100 flex-shrink-0">
        <button type="button" onClick={onClose} className="lg:hidden btn-secondary !px-2 flex-shrink-0">
          <ChevronLeft size={13} /> List
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="font-mono text-sm font-bold text-teal">{criterion.id}</span>
            <LevelBadge level={criterion.level} />
            <PrincipleBadge principle={criterion.principle} />
          </div>
          <h2 id="wcag-detail-title" ref={titleRef} tabIndex={-1}
            className="text-xl font-heading font-semibold text-ink leading-snug m-0 focus:outline-none">
            {criterion.title}
          </h2>
          {criterion.axeRules?.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 mt-2">
              <span className="text-[11px] text-body mr-0.5">Flagged by</span>
              {criterion.axeRules.map(rule => <AxeChip key={rule} rule={rule} onClick={() => onSearchRule(rule)} />)}
            </div>
          )}
        </div>
        <div className="hidden lg:flex items-center gap-1.5 flex-shrink-0">
          <a href={understandingUrl(criterion.id)} target="_blank" rel="noopener noreferrer" className="btn-secondary">
            <ExternalLink size={12} /> W3C guidance
          </a>
          <button type="button" onClick={onClose} className="btn-ghost !px-2" aria-label="Close detail panel">
            <X size={14} />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        <section aria-labelledby="wcag-plain">
          <h3 id="wcag-plain" className="text-sm font-heading font-semibold text-ink mb-1">What it means</h3>
          <p className="text-sm text-ink leading-relaxed m-0 max-w-prose">{criterion.issue}</p>
        </section>

        {criterion.howToFix?.length > 0 && (
          <section aria-labelledby="wcag-fix">
            <h3 id="wcag-fix" className="flex items-center gap-1.5 text-sm font-heading font-semibold text-ink mb-2">
              <Wrench size={13} className="text-teal" /> How to fix it
            </h3>
            <ol className="m-0 p-0 list-none space-y-1.5 max-w-prose">
              {criterion.howToFix.map((tip, i) => (
                <li key={i} className="flex gap-2.5 text-sm text-ink leading-relaxed">
                  <span className="flex-shrink-0 mt-0.5 w-[18px] h-[18px] rounded-full bg-teal/10 text-teal-800 text-[11px] font-bold flex items-center justify-center">
                    {i + 1}
                  </span>
                  <span>{tip}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {criterion.codeExamples && (
          <section aria-labelledby="wcag-examples">
            <h3 id="wcag-examples" className="text-sm font-heading font-semibold text-ink mb-2">Before and after</h3>
            <div className="grid xl:grid-cols-2 gap-3">
              <CodeBlock variant="bad" code={criterion.codeExamples.bad} />
              <CodeBlock variant="good" code={criterion.codeExamples.good} />
            </div>
          </section>
        )}

        <a href={understandingUrl(criterion.id)} target="_blank" rel="noopener noreferrer" className="lg:hidden btn-secondary w-full">
          <ExternalLink size={12} /> W3C guidance
        </a>
      </div>
    </article>
  )
}

function FilterGroup({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label}
      className="inline-flex items-center gap-0.5 p-0.5 h-8 rounded-lg bg-white border border-solid border-gray-300 max-w-full overflow-x-auto">
      {options.map(opt => (
        <button key={opt} type="button" onClick={() => onChange(opt)} aria-pressed={value === opt}
          className={`px-2.5 h-[26px] rounded-md text-xs font-medium whitespace-nowrap flex-shrink-0 transition-[background-color,color,box-shadow] duration-150 ${
            value === opt ? 'bg-teal text-white shadow-sm font-semibold' : 'text-ink hover:bg-gray-100'}`}>
          {opt}
        </button>
      ))}
    </div>
  )
}

export default function WcagReferencePage() {
  const { wcagCriterionId, setWcagCriterionId } = useApp()

  const [search, setSearch] = useState('')
  const [filterPrinciple, setFilterPrinciple] = useState('All')
  const [filterLevel, setFilterLevel] = useState('All')
  const [selectedId, setSelectedId] = useState(wcagCriterionId ?? null)
  const searchRef = useRef(null)
  const listRef = useRef(null)

  // Sync incoming deep-link from ADAResultsView
  useEffect(() => {
    if (wcagCriterionId) setSelectedId(wcagCriterionId)
  }, [wcagCriterionId])

  // "/" focuses the search box, like the header hint shows
  useEffect(() => {
    function onKey(e) {
      const tag = (e.target?.tagName || '').toLowerCase()
      if (e.key === '/' && tag !== 'input' && tag !== 'textarea' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return WCAG_CRITERIA.filter(c => {
      if (filterPrinciple !== 'All' && c.principle !== filterPrinciple) return false
      if (filterLevel !== 'All' && c.level !== filterLevel) return false
      if (!q) return true
      return (
        c.id.includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.issue.toLowerCase().includes(q) ||
        c.axeRules.some(r => r.includes(q))
      )
    })
  }, [search, filterPrinciple, filterLevel])

  const grouped = useMemo(() => WCAG_PRINCIPLES
    .map(p => ({ principle: p, items: filtered.filter(c => c.principle === p) }))
    .filter(g => g.items.length > 0), [filtered])

  const selectedCriterion = selectedId ? getWcagCriterion(selectedId) : null
  const isFiltering = Boolean(search || filterPrinciple !== 'All' || filterLevel !== 'All')
  const detailOpen = Boolean(selectedCriterion)

  const select = useCallback((id) => {
    setSelectedId(id)
    setWcagCriterionId(id)
  }, [setWcagCriterionId])

  // Clicking the selected row again closes it
  const handleSelect = (id) => select(selectedId === id ? null : id)
  const handleClose = () => select(null)

  function clearFilters() {
    setSearch('')
    setFilterPrinciple('All')
    setFilterLevel('All')
  }

  function searchRule(rule) {
    setFilterPrinciple('All')
    setFilterLevel('All')
    setSearch(rule)
    searchRef.current?.focus()
  }

  useEffect(() => {
    if (selectedId) listRef.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [selectedId])

  // Up/Down arrows move between rows
  function onListKeyDown(e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const rows = [...listRef.current.querySelectorAll('[data-id]')]
    const i = rows.indexOf(document.activeElement)
    if (i < 0) return
    e.preventDefault()
    rows[Math.min(Math.max(i + (e.key === 'ArrowDown' ? 1 : -1), 0), rows.length - 1)]?.focus()
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-4 pt-5 pb-3 flex-shrink-0">
        <div className="flex items-baseline gap-2 mb-0.5">
          <h1 className="font-heading font-semibold text-2xl text-ink m-0">WCAG reference</h1>
          <span className="text-xs text-body">{WCAG_CRITERIA.length} success criteria · WCAG 2.2</span>
        </div>
        <p className="text-sm text-body mt-0 mb-3">
          Look up a violation, see why it fails and how to fix it. Paste an axe rule ID to find its criterion.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
            <input
              ref={searchRef}
              type="search"
              aria-label="Search criteria, titles or axe rule IDs"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search criteria or rule ID, e.g. image-alt"
              className="input-base !pl-8 !pr-8"
            />
            {!search && (
              <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-gray-500 border border-gray-200 rounded px-1 bg-white pointer-events-none">/</kbd>
            )}
          </div>
          <FilterGroup label="Filter by principle" options={['All', ...WCAG_PRINCIPLES]} value={filterPrinciple} onChange={setFilterPrinciple} />
          <FilterGroup label="Filter by level" options={['All', 'A', 'AA', 'AAA']} value={filterLevel} onChange={setFilterLevel} />
          {isFiltering && (
            <button type="button" onClick={clearFilters} className="text-xs text-teal font-medium hover:underline ml-1">
              Clear · {filtered.length} of {WCAG_CRITERIA.length}
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 px-4 pb-4">
        <div className="h-full min-h-0 flex rounded-xl border border-gray-200/80 bg-white overflow-hidden">
          <div
            ref={listRef}
            onKeyDown={onListKeyDown}
            className={`overflow-y-auto min-w-0 ${detailOpen ? 'hidden lg:block lg:w-[360px] flex-shrink-0 border-0 border-r border-solid border-gray-300' : 'flex-1'}`}
          >
            {filtered.length === 0 ? (
              <div className="py-10 text-center px-4">
                <p className="text-sm text-ink font-medium mb-1">No criteria match “{search || 'these filters'}”.</p>
                <p className="text-xs text-body mb-3">Try a rule ID like color-contrast, or a topic like “keyboard”.</p>
                <button type="button" onClick={clearFilters} className="btn-secondary">Clear filters</button>
              </div>
            ) : (
              <>
                {!detailOpen && (
                  <div className={`${ROW_GRID} h-8 sticky top-0 z-10 bg-gray-50/95 border-b border-gray-100 text-[11px] font-semibold uppercase tracking-wider text-body`} aria-hidden="true">
                    <span>ID</span>
                    <span>Criterion</span>
                    <span>Level</span>
                    <span className="hidden md:block">Flagged by</span>
                  </div>
                )}
                {grouped.map(({ principle, items }) => (
                  <section key={principle} aria-label={`${principle} criteria`}>
                    <h2 className={`m-0 px-3 h-7 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-body bg-gray-50/80 border-b border-gray-100 ${detailOpen ? 'sticky top-0 z-10' : ''}`}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: PRINCIPLE_DOT[principle] }} />
                      {principle}
                      <span className="text-gray-500 font-medium normal-case tracking-normal">{items.length}</span>
                    </h2>
                    {items.map(c => {
                      const active = selectedId === c.id
                      return detailOpen ? (
                        <button
                          key={c.id}
                          type="button"
                          data-id={c.id}
                          onClick={() => handleSelect(c.id)}
                          aria-current={active ? 'true' : undefined}
                          className={`w-full flex items-center gap-2.5 px-3 h-9 text-left border-b border-gray-100 transition-colors duration-100 focus-visible:outline-offset-[-2px] ${active ? 'bg-teal/10' : 'hover:bg-gray-50'}`}
                        >
                          <span className={`font-mono text-xs font-semibold w-11 flex-shrink-0 ${active ? 'text-teal-800' : 'text-teal'}`}>{c.id}</span>
                          <span className={`flex-1 min-w-0 truncate text-sm text-ink ${active ? 'font-semibold' : ''}`}>{c.title}</span>
                          <LevelBadge level={c.level} />
                        </button>
                      ) : (
                        <button
                          key={c.id}
                          type="button"
                          data-id={c.id}
                          onClick={() => handleSelect(c.id)}
                          className={`w-full ${ROW_GRID} h-10 text-left border-b border-gray-100 transition-colors duration-100 hover:bg-teal/[0.05] focus-visible:outline-offset-[-2px]`}
                        >
                          <span className="font-mono text-xs font-semibold text-teal">{c.id}</span>
                          <span className="min-w-0 truncate text-sm text-ink font-medium" title={c.issue}>{c.title}</span>
                          <LevelBadge level={c.level} />
                          <span className="hidden md:flex items-center gap-1 min-w-0 overflow-hidden">
                            {c.axeRules.slice(0, 2).map(rule => <AxeChip key={rule} rule={rule} />)}
                            {c.axeRules.length > 2 && <span className="text-[11px] text-body flex-shrink-0">+{c.axeRules.length - 2}</span>}
                          </span>
                        </button>
                      )
                    })}
                  </section>
                ))}
              </>
            )}
          </div>

          {detailOpen && (
            <div className="flex-1 min-w-0 min-h-0">
              <CriterionDetail criterion={selectedCriterion} onClose={handleClose} onSearchRule={searchRule} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
