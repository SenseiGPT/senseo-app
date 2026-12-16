import { Select } from '../Select';
import { useState, type FormEvent } from 'react';
import { beltRankDisplayName } from '../../lib/format';
import type { BeltRank } from '../../types/api';
import type { ExamDetail } from '../../types/events';
import { Modal } from '../Modal';
import { EventFeedback } from '../events/EventFeedback';
import { EventField } from '../events/EventField';
import { ExamPriceFields } from './ExamPriceFields';

interface ExamPriceDialogProps {
  prices: ExamDetail['prices'];
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onReload: () => void;
  onSave: (rank: BeltRank, examFee: number, beltPrice: number) => void;
}

const ranks = (Object.keys(beltRankDisplayName) as BeltRank[]).filter(rank => rank !== 'WHITE');

export function ExamPriceDialog({ prices, busy, error, onClose, onReload, onSave }: ExamPriceDialogProps) {
  const [rank, setRank] = useState<BeltRank>('ORANGE_8');
  const price = prices[rank];
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    onSave(rank, Number(values.get('examFee')), Number(values.get('beltPrice')));
  };

  return <Modal title="Цени за степен" busy={busy} onClose={onClose}>
    <form className="form-grid wide event-form" onSubmit={save}>
      <EventField label="Степен">
        <Select className="input" value={rank} onChange={event => setRank(event.target.value as BeltRank)}>
          {ranks.map(option => <option key={option} value={option}>{beltRankDisplayName[option]}</option>)}
        </Select>
      </EventField>
      <ExamPriceFields rank={rank} price={price} />
      <button type="submit" className="primary-button" disabled={busy} aria-disabled={busy}>Запази цените</button>
      <EventFeedback error={error} retry={onReload} />
    </form>
  </Modal>;
}
