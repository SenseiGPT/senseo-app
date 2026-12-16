import { useState } from 'react';
import type { ExamDetail, ExamParticipant } from '../../types/events';
import { formatCurrency } from '../../lib/format';
import { EventField } from '../events/EventField';
import { PAGE_SIZE, Pagination, pageItems } from '../Pagination';
import { ExamPerson } from './ExamPerson';
import { ExamStatusIcon } from './ExamStatus';

interface Props {
  data: ExamDetail; isAdmin: boolean; busy: boolean;
  onOpen: (id: string) => void;
  onPayment: (person: ExamParticipant, payment: 'examPaid' | 'beltPaid') => void;
}

export function ExamPayments({data, isAdmin, busy, onOpen, onPayment}: Props) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const visible = data.participants.filter(person => person.name.toLocaleLowerCase('bg').includes(search.trim().toLocaleLowerCase('bg'))
    && (filter === 'all' || (filter === 'paid' ? person.examPaid && person.beltPaid : !person.examPaid || !person.beltPaid)));
  const collected = data.participants.reduce((sum, person) => {
    const price = data.prices[person.targetRank];
    return sum + (person.examPaid ? price?.examFee ?? 0 : 0) + (person.beltPaid ? price?.beltPrice ?? 0 : 0);
  }, 0);
  const outstanding = data.participants.reduce((sum, person) => {
    const price = data.prices[person.targetRank];
    return sum + (person.examPaid ? 0 : price?.examFee ?? 0) + (person.beltPaid ? 0 : price?.beltPrice ?? 0);
  }, 0);
  const paidCount = data.participants.filter(person => person.examPaid && person.beltPaid).length;
  const filters = [{key: 'all', label: 'Всички', count: data.participants.length},
    {key: 'unpaid', label: 'Неплатени', count: data.participants.length - paidCount}, {key: 'paid', label: 'Платени', count: paidCount}] as const;
  return <section className="exam-payments exam-workspace" aria-label="Плащания за изпита">
    <header className="exam-section-heading"><div><h3>Плащания за изпита</h3><p className="muted">Отбележи получената сума за изпит и колан.</p></div></header>
    <div className="exam-collection">
      <div className="exam-collection-main"><span className="exam-caption">Събрани средства</span><strong>{formatCurrency(collected)}</strong>
        <progress value={collected} max={collected + outstanding || 1} aria-label="Събрани средства за изпита" />
      </div>
      <dl><div><dt>За събиране</dt><dd>{formatCurrency(outstanding)}</dd></div><div><dt>Изцяло платили</dt><dd>{paidCount}<span> / {data.participants.length}</span></dd></div></dl>
    </div>
    <div className="exam-list-toolbar"><div className="exam-filters" role="group" aria-label="Статус на плащане">{filters.map(item =>
      <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => {setFilter(item.key); setPage(1);}}>{item.label}<span>{item.count}</span></button>)}</div>
      <EventField label="Търси участник"><input className="input" type="search" placeholder="Име на участник" value={search} onChange={event => {setSearch(event.target.value); setPage(1);}} /></EventField>
    </div>
    {data.participants.some(person => !data.prices[person.targetRank]) && <p className="error-banner" role="alert">Липсват цени за някои участници. Провери раздел „Цени“.</p>}
    {!data.participants.length && <p className="empty-card">Добави участници от раздел „Участници“, за да следиш плащанията им.</p>}
    {data.participants.length > 0 && <div className="exam-ledger">
      <div className="exam-ledger-head" aria-hidden="true"><span>Участник</span><span>Изпит</span><span>Колан</span><span>Остава</span></div>
      {!visible.length && <div className="exam-list-empty"><p>{filter === 'unpaid' && !search ? 'Всички участници са платили.' : 'Няма участници за избраните филтри.'}</p>
        <button type="button" className="text-button-inline" onClick={() => {setSearch(''); setFilter('all'); setPage(1);}}>Покажи всички</button></div>}
      <ul className="exam-ledger-list">{pageItems(visible, page).map(person => {
        const price = data.prices[person.targetRank];
        const remaining = price ? (person.examPaid ? 0 : price.examFee) + (person.beltPaid ? 0 : price.beltPrice) : undefined;
        return <li key={person.athleteId} className="exam-ledger-row">
          <ExamPerson person={person} onOpen={onOpen} />
          {(['examPaid','beltPaid'] as const).map(payment => {
            const label = payment === 'examPaid' ? 'Изпит' : 'Колан';
            const amount = price ? payment === 'examPaid' ? price.examFee : price.beltPrice : undefined;
            const content = <><ExamStatusIcon outcome={person[payment] ? 'PASSED' : undefined} /><span><span className="exam-fee-label">{label}</span>
              <strong>{amount === undefined ? 'Няма цена' : formatCurrency(amount)}</strong><small>{person[payment] ? 'Платено' : 'Неплатено'}</small></span></>;
            return isAdmin ? <button key={payment} type="button" className="exam-fee-control" data-paid={person[payment]}
              aria-pressed={person[payment]} disabled={busy || !price} aria-disabled={busy || !price}
              aria-label={label + ' за ' + person.name + (person[payment] ? ' · платено' : ' · неплатено')}
              onClick={() => onPayment(person, payment)}>{content}</button>
              : <div key={payment} className="exam-fee-control" data-paid={person[payment]}>{content}</div>;
          })}
          <div className="exam-balance" data-settled={remaining === 0}><span className="exam-fee-label">Остава</span><strong>{remaining === undefined ? 'Няма цена' : formatCurrency(remaining)}</strong></div>
        </li>;
      })}</ul>
      <Pagination total={visible.length} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} label="Плащания за изпита" />
    </div>}
  </section>;
}
