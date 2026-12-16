import { Select } from '../Select';
import { EventField } from './EventField';

interface SearchSelectProps {
  label: string;
  options: {value: string; label: string}[];
  value: string;
  onChange: (value: string) => void;
  emptyLabel?: string;
  required?: boolean;
  disabled?: boolean;
}

export function SearchSelect({label, options, value, onChange, emptyLabel = 'Избери', required, disabled}: SearchSelectProps) {
  return <EventField label={label}><Select value={value} required={required} disabled={disabled}
    options={[{value: '', label: emptyLabel, disabled: required}, ...options]}
    onChange={event => onChange(event.target.value)} /></EventField>;
}
