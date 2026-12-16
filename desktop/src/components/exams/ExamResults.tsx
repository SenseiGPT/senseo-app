import { useState } from 'react';
import type { ExamDetail, ExamOutcome } from '../../types/events';
import { EventField } from '../events/EventField';
import { PAGE_SIZE, Pagination, pageItems } from '../Pagination';
import { ExamPerson } from './ExamPerson';
import { ExamStatus, ExamStatusIcon } from './ExamStatus';
import { examOutcomeLabels } from './examLabels';

interface Props {
  data: ExamDetail; draft: Partial<Record<string, ExamOutcome>>; editable: boolean; busy: boolean;
  onDraftChange: (draft: Partial<Record<string, ExamOutcome>>) => void;
  onOpen: (id: string) => void; onAdd: () => void;
}

export function ExamResults({data, draft, editable, busy, onDraftChange, onOpen, onAdd}: Props) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState<'all' | ExamOutcome>('all');
  const [notice, setNotice] = useState('');
  const outcomeFor = (id: string, outcome: ExamOutcome | null) => data.exam.completedAt ? outcome : draft[id];
  const outcomes = Object.entries(examOutcomeLabels) as [ExamOutcome, string][];
  const visible = data.participants.filter(person => person.name.toLocaleLowerCase('bg').includes(search.trim().toLocaleLowerCase('bg'))
    && (filter === 'all' || outcomeFor(person.athleteId, person.outcome) === filter));
  const chosen = new Set(selected.filter(id => data.participants.some(person => person.athleteId === id)));
  const allSelected = visible.length > 0 && visible.every(person => chosen.has(person.athleteId));
  const partiallySelected = !allSelected && visible.some(person => chosen.has(person.athleteId));
  const recordedCount = data.participants.filter(person => outcomeFor(person.athleteId, person.outcome)).length;
  const apply = (outcome: ExamOutcome) => {
    const updated = {...draft}; chosen.forEach(id => {updated[id] = outcome;});
    onDraftChange(updated); setSelected([]);
    setNotice('„' + examOutcomeLabels[outcome] + '“ е приложен за ' + chosen.size + ' участници.');
  };
  return <section className="exam-results exam-workspace" aria-label="Резултати от изпита">
    <header className="exam-section-heading"><div><h3>Резултати от изпита</h3>
      <p className="muted">{data.exam.completedAt ? 'Изпитът е приключен. Резултатите са записани.' : 'Резултатите се запазват и коланите се обновяват при „Приключи изпита“.'}</p>
    </div><span className="exam-review-count"><ExamStatusIcon outcome={recordedCount === data.participants.length && recordedCount > 0 ? 'PASSED' : undefined} />
      {recordedCount} / {data.participants.length} с резултат</span></header>
    <div className="exam-outcome-overview" role="group" aria-label="Филтрирай резултатите">
      <button type="button" aria-pressed={filter === 'all'} onClick={() => {setFilter('all'); setSelected([]); setPage(1);}}><span>Всички</span><strong>{data.participants.length}</strong></button>
      {outcomes.map(([outcome, label]) => <button key={outcome} type="button" data-outcome={outcome} aria-pressed={filter === outcome}
        onClick={() => {setFilter(outcome); setSelected([]); setPage(1);}}><span><ExamStatusIcon outcome={outcome} />{label}</span>
        <strong>{data.participants.filter(person => outcomeFor(person.athleteId, person.outcome) === outcome).length}</strong></button>)}
    </div>
    <div className="exam-list-toolbar"><span className="exam-caption">{editable ? 'Избери резултат до името на участника' : 'Резултати по участници'}</span>
      <EventField label="Търси участник"><input className="input" type="search" placeholder="Име на участник" value={search}
        onChange={event => {setSearch(event.target.value); setSelected([]); setPage(1); setNotice('');}} /></EventField></div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    {!data.exam.completedAt && !editable && data.participants.length > 0 && <p className="planning-note">Резултати могат да се въвеждат от датата на изпита от администратор.</p>}
    {!data.participants.length && <div className="empty-card"><p>Все още няма участници в изпита.</p><button type="button" className="secondary-button" onClick={onAdd}>Отвори участниците</button></div>}
    <div className="exam-results-register">
      {editable && data.participants.length > 0 && <div className="exam-bulk-toolbar" data-selected={chosen.size > 0}>
        <label className="planning-checkbox"><input type="checkbox" checked={allSelected} aria-label={'Избери всички намерени (' + visible.length + ')'} aria-checked={partiallySelected ? 'mixed' : allSelected}
          ref={element => {if (element) element.indeterminate = partiallySelected;}} disabled={busy || !visible.length}
          aria-disabled={busy || !visible.length} onChange={event => setSelected(event.target.checked ? visible.map(person => person.athleteId) : [])} />
          {chosen.size ? chosen.size + ' избрани' : 'Избери всички'}</label>
        {chosen.size > 0 ? <div className="exam-bulk-controls" role="group" aria-label="Общ резултат">{outcomes.map(([outcome, label]) =>
          <button key={outcome} type="button" className="exam-outcome-action" data-outcome={outcome} disabled={busy} aria-disabled={busy}
            aria-label={label + ' за избраните (' + chosen.size + ')'} onClick={() => apply(outcome)}><ExamStatusIcon outcome={outcome} />{label}</button>)}</div>
          : <span className="exam-caption">Избери няколко участници за общ резултат</span>}
      </div>}
      {data.participants.length > 0 && !visible.length && <div className="exam-list-empty">Няма съвпадения. <button type="button" className="text-button-inline" onClick={() => {setSearch(''); setFilter('all'); setPage(1);}}>Покажи всички</button></div>}
      <ul className="exam-result-list">{pageItems(visible, page).map(person => <li key={person.athleteId} className="exam-result-row" data-selected={chosen.has(person.athleteId)}>
        <div className="exam-result-person">{editable && <label className="exam-row-check"><input type="checkbox" aria-label={'Избери ' + person.name} checked={chosen.has(person.athleteId)}
          disabled={busy} aria-disabled={busy} onChange={event => setSelected(current => event.target.checked ? [...current, person.athleteId] : current.filter(id => id !== person.athleteId))} /></label>}
          <ExamPerson person={person} onOpen={onOpen} /></div>
        {editable ? <div className="exam-outcome-picker" role="group" aria-label={'Резултат за ' + person.name}>{outcomes.map(([outcome, label]) =>
          <button key={outcome} type="button" data-outcome={outcome} aria-pressed={draft[person.athleteId] === outcome} aria-label={label + ' за ' + person.name}
            disabled={busy} aria-disabled={busy} onClick={() => {onDraftChange({...draft, [person.athleteId]: draft[person.athleteId] === outcome ? undefined : outcome}); setNotice('');}}>
            <ExamStatusIcon outcome={outcome} /><span>{label}</span></button>)}</div> : <ExamStatus outcome={person.outcome} />}
      </li>)}</ul>
    </div>
    <Pagination total={visible.length} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} label="Резултати" />
  </section>;
}
