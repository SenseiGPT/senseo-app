import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { beltExamsApi } from '../../api/beltExams';
import { campsApi } from '../../api/camps';
import type { Camp, CampDetail } from '../../types/events';
import { formatDate } from '../../lib/format';
import { EventFeedback } from '../events/EventFeedback';
import { EventField } from '../events/EventField';
import { SearchSelect } from '../events/SearchSelect';
import { WidgetActions } from '../WidgetActions';
import { Modal } from '../Modal';
import type { localAthletes } from '../../api/localAthletes';

interface CampExamProps { camp: Camp; isAdmin: boolean; onOpenExam: (id: string) => void; local?: ReturnType<typeof localAthletes> }

export function CampExam({ camp, isAdmin, onOpenExam, local }: CampExamProps) {
  const source = local?.camps ?? campsApi;
  const exams = local?.exams ?? beltExamsApi;
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState('');
  const list = useQuery({queryKey: ['belt-exams'], queryFn: exams.list, enabled: !camp.examId && isAdmin});
  const camps = useQuery({queryKey: ['camps'], queryFn: source.list, enabled: !camp.examId && isAdmin});
  const exam = useQuery({queryKey: ['belt-exams', camp.examId], queryFn: () => exams.detail(camp.examId!), enabled: !!camp.examId});
  const linked = new Set(camps.data?.filter(row => row.id !== camp.id).map(row => row.examId));
  const eligible = list.data?.filter(row => row.clubId === camp.clubId && row.examDate >= camp.startDate && row.examDate <= camp.endDate && !linked.has(row.id)) ?? [];
  const save = useMutation({mutationFn: (operation: () => Promise<CampDetail>) => operation(), onSuccess: result => {
    client.setQueryData(['camps', camp.id], result);
    void client.invalidateQueries({queryKey: ['camps'], exact: true});
    void client.invalidateQueries({queryKey: ['belt-exams']});
    setCreating(false);
    setSelected('');
  }});
  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save.mutate(() => source.createExam(camp.id, camp.revision, {title: String(form.get('title')).trim(),
      examDate: String(form.get('examDate')), location: String(form.get('location')).trim()}));
  };
  const reload = () => { save.reset(); void client.invalidateQueries({queryKey: ['camps', camp.id]}); };
  return <section className="planning-section" aria-label="Изпит в лагера">
    {!creating && <EventFeedback error={save.error} retry={reload} />}
    {camp.examId ? <>
      <div className="section-heading"><h3>Изпит в лагера</h3>
        {isAdmin && <WidgetActions label="Изпит в лагера" removeLabel="Премахни връзката с изпита" description="Изпитът ще бъде отделен от лагера. Самият изпит и резултатите му ще се запазят." busy={save.isPending}
          onRemove={() => save.mutateAsync(() => source.exam(camp.id, camp.revision, null))} />}
      </div>
      <EventFeedback pending={exam.isLoading} error={exam.error} retry={() => void exam.refetch()} />
      {exam.data && <div className="camp-exam-link-card"><div><h4>{exam.data.exam.title}</h4>
        <p className="muted">{formatDate(exam.data.exam.examDate)} · {exam.data.exam.location}</p>
        <span className="soft-badge">{exam.data.exam.completedAt ? 'Приключен' : 'Планиран'}</span></div>
        <button type="button" className="primary-button" onClick={() => onOpenExam(exam.data.exam.id)}>Отвори изпита <span aria-hidden="true">↗</span></button>
      </div>}
    </> : <>
      <header className="section-heading"><div><h3>Стъпка към следващия колан</h3><p className="muted">Свържи съществуващ изпит или създай нов за дните на лагера.</p></div>
        {isAdmin && <button type="button" className="primary-button" aria-haspopup="dialog" onClick={() => {save.reset(); setCreating(true);}}>Създай изпит +</button>}
      </header>
      {isAdmin ? <>
        <EventFeedback pending={list.isLoading || camps.isLoading} error={list.error || camps.error}
          retry={() => {void list.refetch(); void camps.refetch();}} />
        <form className="form-grid wide event-form" onSubmit={event => {
          event.preventDefault(); if (selected) save.mutate(() => source.exam(camp.id, camp.revision, selected));
        }}>
          <SearchSelect label="Изпит по време на лагера" required value={selected} onChange={setSelected}
            options={eligible.map(row => ({value: row.id, label: row.title + ' · ' + formatDate(row.examDate)}))} />
          {!eligible.length && list.isSuccess && <p className="muted">Няма свободен изпит между {formatDate(camp.startDate)} и {formatDate(camp.endDate)}.</p>}
          <button type="submit" className="secondary-button" disabled={!selected || save.isPending} aria-disabled={!selected || save.isPending}>Свържи изпита</button>
        </form>
      </> : <p className="empty-card">Все още няма изпит към този лагер.</p>}
    </>}
    {creating && <Modal title="Създай изпит в лагера" busy={save.isPending} onClose={() => setCreating(false)}>
      <EventFeedback error={save.error} retry={reload} />
      <form className="form-grid wide event-form" onSubmit={create}>
        <EventField label="Име"><input className="input" name="title" required maxLength={255} defaultValue={'Изпит · ' + camp.title} /></EventField>
        <EventField label="Дата"><input className="input" name="examDate" type="date" required min={camp.startDate} max={camp.endDate} defaultValue={camp.endDate} /></EventField>
        <EventField label="Място"><input className="input" name="location" required maxLength={255} defaultValue={camp.location} /></EventField>
        <button type="submit" className="primary-button" disabled={save.isPending} aria-disabled={save.isPending}>{save.isPending ? 'Създаване…' : 'Създай и свържи изпита'}</button>
      </form>
    </Modal>}
  </section>;
}
