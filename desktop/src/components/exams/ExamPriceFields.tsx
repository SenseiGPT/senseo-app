import type { BeltRank } from '../../types/api';
import type { ExamDetail } from '../../types/events';
import { EventField } from '../events/EventField';

interface ExamPriceFieldsProps {
  rank: BeltRank;
  price?: ExamDetail['prices'][BeltRank];
}

export function ExamPriceFields({ rank, price }: ExamPriceFieldsProps) {
  return <>
    <EventField label="Такса за изпит (EUR)">
      <input key={rank + String(price?.examFee)} className="input" type="number" name="examFee"
        min="0" max="9999999999.99" step="0.01" defaultValue={price?.examFee} required />
    </EventField>
    <EventField label="Цена на колан (EUR)">
      <input key={rank + String(price?.beltPrice)} className="input" type="number" name="beltPrice"
        min="0" max="9999999999.99" step="0.01" defaultValue={price?.beltPrice} required />
    </EventField>
  </>;
}
