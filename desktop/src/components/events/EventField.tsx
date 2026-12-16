import { cloneElement, isValidElement, useId, type ReactNode, type ReactElement } from 'react';
import { Select } from '../Select';

export function EventField({ label, children }: {label: string; children: ReactNode}) {
  const generatedId = useId();
  if (isValidElement(children) && (children.type === Select || typeof children.type === 'string'
    && ['input', 'textarea'].includes(children.type))) {
    const control = children as ReactElement<{id?: string}>;
    const id = control.props.id ?? generatedId;
    return <div className="field"><label className="field-label" htmlFor={id}>{label}</label>{cloneElement(control, {id})}</div>;
  }
  return <label className="field"><span className="field-label">{label}</span>{children}</label>;
}
