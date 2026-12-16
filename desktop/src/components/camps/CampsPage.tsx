import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { campsApi } from '../../api/camps';
import { formatDate } from '../../lib/format';
import { Modal } from '../Modal';
import { EventDirectory } from '../events/EventDirectory';
import { EventFeedback } from '../events/EventFeedback';
import { CampForm } from './CampForm';
import { CampPlanner } from './CampPlanner';
import type { Camp } from '../../types/events';
import type { localAthletes } from '../../api/localAthletes';

function formatCampDates(camp: Camp) {
  const start = formatDate(camp.startDate);
  return camp.startDate === camp.endDate ? start : start + ' – ' + formatDate(camp.endDate);
}

interface CampsPageProps { isAdmin: boolean; onOpenAthlete: (id: string) => void; onOpenExam: (id: string) => void; local?: ReturnType<typeof localAthletes> }

export function CampsPage({ isAdmin, onOpenAthlete, onOpenExam, local }: CampsPageProps) {
  const source = local?.camps ?? campsApi;
  const client = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useQuery({queryKey: ['camps'], queryFn: source.list});
  const detail = useQuery({
    queryKey: ['camps', selected],
    queryFn: () => source.detail(selected!),
    enabled: selected !== null,
  });
  const create = useMutation({
    mutationFn: source.create,
    onSuccess: result => {
      client.setQueryData(['camps', result.camp.id], result);
      void client.invalidateQueries({queryKey: ['camps'], exact: true});
      setSelected(result.camp.id);
      setCreating(false);
    },
  });

  if (selected) return <section className="page-stack event-workspace">
    <button type="button" className="secondary-button back-button" onClick={() => setSelected(null)}>← Всички лагери</button>
    <EventFeedback pending={detail.isLoading} error={detail.error} retry={() => void detail.refetch()} />
    {detail.data && <CampPlanner key={detail.data.camp.id} data={detail.data} isAdmin={isAdmin} onOpenAthlete={onOpenAthlete} onOpenExam={onOpenExam} local={local} />}
  </section>;

  return <section className="page-stack event-workspace">
    <header className="page-header">
      <h2>Лагери</h2>
      {isAdmin && <button type="button" className="primary-button" aria-haspopup="dialog"
        onClick={() => {create.reset(); setCreating(true);}}>Създай лагер +</button>}
    </header>
    {creating && <Modal title="Създай лагер" busy={create.isPending} onClose={() => setCreating(false)}>
      <CampForm busy={create.isPending} onSave={request => create.mutate(request)} />
      <EventFeedback error={create.error} />
    </Modal>}
    <EventFeedback pending={list.isLoading} error={list.error} retry={() => void list.refetch()} />
    {list.data && <EventDirectory items={list.data} label="Лагери"
      emptyMessage="Все още няма лагери." onOpen={setSelected}
      getStartDate={event => event.startDate} getEndDate={event => event.endDate}
      renderMetadata={event => formatCampDates(event)} />}
  </section>;
}
