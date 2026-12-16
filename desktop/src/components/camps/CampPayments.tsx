import { WidgetActions } from '../WidgetActions';
import { useState } from 'react';
import { formatCurrency } from '../../lib/format';
import type { CampParticipant } from '../../types/events';
import { EventField } from '../events/EventField';
import { PAGE_SIZE, Pagination, pageItems } from '../Pagination';

interface CampPaymentsProps {
  participants: CampParticipant[];
  isAdmin: boolean;
  busy: boolean;
  onToggle: (person: CampParticipant, paid: boolean) => void;
  onOpen: (id: string) => void;
  onEdit: (person: CampParticipant) => void;
  onAdd: () => void;
}

export function CampPayments({participants, isAdmin, busy, onToggle, onOpen, onEdit, onAdd}: CampPaymentsProps) {
  const [search, setSearch] = useState('');
  const [unpaidPage, setUnpaidPage] = useState(1);
  const [paidPage, setPaidPage] = useState(1);
  const paidCount = participants.filter(person => person.feePaid).length;
  const percent = participants.length ? Math.round(paidCount / participants.length * 100) : 0;
  const visible = participants.filter(person => person.name.toLocaleLowerCase('bg').includes(search.trim().toLocaleLowerCase('bg')));
  const groups = [
    {paid: false, title: 'Неплатено', people: visible.filter(person => !person.feePaid), page: unpaidPage, onPageChange: setUnpaidPage},
    {paid: true, title: 'Платено', people: visible.filter(person => person.feePaid), page: paidPage, onPageChange: setPaidPage},
  ];

  return <section className="camp-payments" aria-label="Плащания">
    <header className="camp-payment-toolbar">
      <div><h3>Плащания за лагера</h3><p className="muted">Отбележи получените плащания за всеки участник.</p></div>
      {participants.length > 0 && <EventField label="Търси участник"><input className="input" type="search" value={search} placeholder="Име на участник"
        onChange={event => {setSearch(event.target.value); setUnpaidPage(1); setPaidPage(1);}} /></EventField>}
    </header>
    <div className="camp-payment-progress">
      <div><span>Напредък на плащанията</span><strong>{paidCount} от {participants.length} платили <span className="muted">· {percent}%</span></strong></div>
      <progress max={Math.max(1, participants.length)} value={paidCount} aria-label="Напредък на плащанията" />
    </div>
    {!participants.length ? <div className="empty-card"><p>Все още няма участници. Добави първия член, за да следиш плащанията.</p>
      {isAdmin && <button type="button" className="primary-button" onClick={onAdd}>Добави участник +</button>}</div>
      : <div className="camp-payment-groups">{groups.map(group => <section key={String(group.paid)} className="camp-payment-group" aria-label={group.title}>
        <header className="camp-payment-group-header"><div><h4>{group.title} <span className="camp-payment-count">{group.people.length}</span></h4>
          <p className="muted">{group.paid ? 'Получени' : 'За събиране'} · {formatCurrency(group.people.reduce((sum, person) => sum + person.feeAmount, 0))}</p></div>
          <span className="camp-payment-status" data-paid={group.paid}>{group.paid ? '✓ Получено' : '◷ Очаква плащане'}</span>
        </header>
        {group.people.length === 0 ? <div className="camp-payment-empty"><p>{search.trim() ? 'Няма съвпадения в този списък.' : group.paid ? 'Все още няма получени плащания.' : 'Всички участници са платили.'}</p>
          {search.trim() && <button type="button" className="text-button-inline" onClick={() => setSearch('')}>Изчисти търсенето</button>}</div>
          : <ul className="camp-payment-list">{pageItems(group.people, group.page).map(person => <li key={person.athleteId} className="widget-action-host">
            <div className="camp-payment-person"><button type="button" className="text-button-inline" aria-haspopup="dialog" onClick={() => onOpen(person.athleteId)}>{person.name}</button>
              <span className="camp-payment-amount">{formatCurrency(person.feeAmount)}</span>
              {isAdmin && !person.feePaid && <WidgetActions label={person.name} busy={busy} editLabel="Редактирай сумата" onEdit={() => onEdit(person)} />}
            </div>
            {isAdmin && <button type="button" className="secondary-button camp-payment-action" disabled={busy} aria-disabled={busy}
              onClick={() => onToggle(person, !group.paid)}>{group.paid ? 'Отмени плащането' : 'Отбележи като платено'}</button>}
          </li>)}</ul>}
        <Pagination total={group.people.length} page={group.page} pageSize={PAGE_SIZE} onPageChange={group.onPageChange} label={group.title} />
      </section>)}</div>}
  </section>;
}
