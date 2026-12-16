import type { ExamParticipant } from '../../types/events';
import { BeltBadge } from '../BeltBadge';

export function ExamStartingRank({person, completed}: {person: ExamParticipant; completed: boolean}) {
  const rank = completed ? person.rankBeforeExam : person.currentRank;
  return rank ? <BeltBadge rank={rank} compact /> : <span className="muted">Не е записана</span>;
}
