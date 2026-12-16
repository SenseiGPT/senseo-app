import type { ExamParticipant } from '../../types/events';
import { BeltBadge } from '../BeltBadge';

export function ExamPerson({person, onOpen}: {person: ExamParticipant; onOpen: (id: string) => void}) {
  const initials = person.name.split(' ').filter(Boolean).map(part => part[0]).filter((_, index, all) => index === 0 || index === all.length - 1).join('');
  return <button type="button" className="exam-person" aria-label={person.name} aria-haspopup="dialog" onClick={() => onOpen(person.athleteId)}>
    <span className="exam-person-avatar" aria-hidden="true">{initials}</span>
    <span className="exam-person-info"><strong>{person.name}</strong><BeltBadge rank={person.targetRank} compact /></span>
  </button>;
}
