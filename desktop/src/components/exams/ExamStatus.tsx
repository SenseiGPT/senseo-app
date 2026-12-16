import type { ExamOutcome } from '../../types/events';
import { examOutcomeLabels } from './examLabels';

export function ExamStatusIcon({outcome}: {outcome?: ExamOutcome | null}) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    {outcome === 'PASSED' ? <path d="m8 12 3 3 5-6" /> : outcome === 'FAILED' ? <path d="m9 9 6 6m0-6-6 6" />
      : outcome === 'ABSENT' ? <path d="M8 12h8" /> : <circle cx="12" cy="12" r="2" />}
  </svg>;
}

export function ExamStatus({outcome}: {outcome?: ExamOutcome | null}) {
  return <span className="exam-status" data-outcome={outcome ?? 'PENDING'}><ExamStatusIcon outcome={outcome} />
    {outcome ? examOutcomeLabels[outcome] : 'Без резултат'}</span>;
}
