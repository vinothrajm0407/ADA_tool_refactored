import { useEffect } from 'react';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import AssistiveResultView, { MODULE_LABELS } from '../components/assistive/AssistiveResultView';

export default function AssistiveResultsPage() {
  const { assistiveResult, setAssistiveResult, navigate } = useApp();

  useEffect(() => {
    if (!assistiveResult) navigate('assistive-test');
  }, [assistiveResult, navigate]);

  if (!assistiveResult) return null;

  const moduleLabel = MODULE_LABELS[assistiveResult.testType] ?? assistiveResult.testType;

  function handleRunAnother() {
    setAssistiveResult(null);
    navigate('assistive-test');
  }

  function handleRerun() {
    // Pre-fill the same URL + module and navigate back to run again
    navigate('assistive-test');
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-ivory px-5 pb-5 page-enter">
      <div className="max-w-[1600px] mx-auto">
        <div className="sticky top-0 z-20 -mx-5 mb-3 px-5 pt-5 pb-3 bg-ivory/95" style={{ WebkitBackdropFilter: 'blur(8px)', backdropFilter: 'blur(8px)' }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-3">
              <button
                type="button"
                onClick={handleRunAnother}
                aria-label="Back to Assistive testing"
                title="Back"
                className="btn-secondary !h-8 !w-8 !px-0 flex-shrink-0"
              >
                <ArrowLeft size={15} />
              </button>
              <div className="min-w-0">
                <h1 className="font-heading font-bold text-2xl text-ink m-0">{moduleLabel}</h1>
                <p className="text-sm text-body mt-0.5 mb-0 truncate" title={assistiveResult.url}>{assistiveResult.url}</p>
              </div>
            </div>
            <button type="button" onClick={handleRerun} className="btn-secondary">
              <RotateCcw size={14} /> Run another test
            </button>
          </div>
        </div>

        <AssistiveResultView result={assistiveResult} />
      </div>
    </div>
  );
}
