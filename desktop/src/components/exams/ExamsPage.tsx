import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { beltExamsApi } from '../../api/beltExams';
import { formatDate } from '../../lib/format';
import { Modal } from '../Modal';
import { EventDirectory } from '../events/EventDirectory';
import { EventFeedback } from '../events/EventFeedback';
import { ExamForm } from './ExamForm';
import { ExamPlanner } from './ExamPlanner';
import type { localAthletes } from '../../api/localAthletes';

interface ExamsPageProps { isAdmin: boolean; onOpenAthlete: (id: string) => void; selected: string | null; onSelect: (id: string | null) => void; local?: ReturnType<typeof localAthletes> }

export function ExamsPage({ isAdmin, onOpenAthlete, selected, onSelect: setSelected, local }: ExamsPageProps) {
  const source = local?.exams ?? beltExamsApi;
  const client = useQueryClient();
  const [creating, setCreating] = useState(false);
  const list = useQuery({queryKey: ['belt-exams'], queryFn: source.list});
  const detail = useQuery({
    queryKey: ['belt-exams', selected],
    queryFn: () => source.detail(selected!),
    enabled: selected !== null,
  });
  const create = useMutation({
    mutationFn: source.create,
    onSuccess: result => {
      client.setQueryData(['belt-exams', result.exam.id], result);
      void client.invalidateQueries({queryKey: ['belt-exams'], exact: true});
      setSelected(result.exam.id);
      setCreating(false);
    },
  });

  if (selected) return <section className="page-stack event-workspace">
    <button type="button" className="secondary-button back-button" onClick={() => setSelected(null)}>← Всички изпити</button>
    <EventFeedback pending={detail.isLoading} error={detail.error} retry={() => void detail.refetch()} />
    {detail.data && <ExamPlanner key={detail.data.exam.id} data={detail.data} isAdmin={isAdmin} onOpenAthlete={onOpenAthlete} local={local} />}
  </section>;

  return <section className="page-stack event-workspace">
    <header className="page-header">
      <h2>Изпити за колан</h2>
      {isAdmin && <button type="button" className="primary-button" aria-haspopup="dialog"
        onClick={() => {create.reset(); setCreating(true);}}>Създай изпит +</button>}
    </header>
    {creating && <Modal title="Създай изпит" busy={create.isPending} onClose={() => setCreating(false)}>
      <ExamForm busy={create.isPending} onSave={request => create.mutate(request)} />
      <EventFeedback error={create.error} />
    </Modal>}
    <EventFeedback pending={list.isLoading} error={list.error} retry={() => void list.refetch()} />
    {list.data && <EventDirectory items={list.data} label="Изпити"
      emptyMessage="Все още няма изпити." onOpen={setSelected}
      getStartDate={event => event.examDate}
      renderMetadata={event => <><span>{formatDate(event.examDate)}</span><span>{event.completedAt ? "Приключен" : "Планиран"}</span></>} />}
  </section>;
}
