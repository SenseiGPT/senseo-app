import type { ExamOutcome } from '../../types/events';

export const examOutcomeLabels: Record<ExamOutcome, string> = {
  PASSED: 'Издържал', FAILED: 'Неиздържал', ABSENT: 'Не се явил',
};
