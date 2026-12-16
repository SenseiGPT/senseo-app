import type { ExamDetail, ExamParticipant } from '../../types/events';
import { formatCurrency } from '../../lib/format';
import { Modal } from '../Modal';
import { BeltBadge } from '../BeltBadge';
import { ExamStatus } from './ExamStatus';
import { ExamStartingRank } from './ExamStartingRank';

interface Props {
  data: ExamDetail; person: ExamParticipant; busy: boolean;
  onClose: () => void; onOpenAthlete: (id: string) => void;
}

export function ExamParticipantDetails({data, person, busy, onClose, onOpenAthlete}: Props) {
  const price = data.prices[person.targetRank];
  const remaining = price ? (person.examPaid ? 0 : price.examFee) + (person.beltPaid ? 0 : price.beltPrice) : undefined;
  return <Modal title="Участник в изпита" busy={busy} onClose={onClose}>
    <div className="exam-person-detail">
      <button type="button" className="text-button-inline camp-profile-link" onClick={() => onOpenAthlete(person.athleteId)}>{person.name}</button>
      <div className="exam-rank-journey"><div><span>Преди изпита</span><ExamStartingRank person={person} completed={!!data.exam.completedAt} /></div>
        <span aria-hidden="true">→</span><div><span>За защита</span><BeltBadge rank={person.targetRank} compact /></div></div>
      <dl className="camp-details exam-person-details">
        <div><dt>Изпит</dt><dd>{person.examPaid ? 'Платено' : 'Неплатено'} · {price ? formatCurrency(price.examFee) : 'Няма цена'}</dd></div>
        <div><dt>Колан</dt><dd>{person.beltPaid ? 'Платено' : 'Неплатено'} · {price ? formatCurrency(price.beltPrice) : 'Няма цена'}</dd></div>
        <div><dt>Остава за плащане</dt><dd>{remaining === undefined ? 'Няма зададени цени' : formatCurrency(remaining)}</dd></div>
        <div><dt>Резултат</dt><dd><ExamStatus outcome={person.outcome} /></dd></div>
      </dl>
    </div>
  </Modal>;
}
