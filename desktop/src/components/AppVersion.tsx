import { useQuery } from '@tanstack/react-query';
import type { LocalUpdateControls } from './LocalUpdates';

export function AppVersion({ controls }: { controls: LocalUpdateControls }) {
  const { data } = useQuery({ queryKey: ['local-app-update'], queryFn: controls.updateStatus });
  if (!data?.currentVersion) return null;
  return <div className="app-version" aria-label={`Инсталирана версия ${data.currentVersion}`}>v{data.currentVersion}</div>;
}
