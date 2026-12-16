import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn';

interface SelectProps {
  id?: string;
  name?: string;
  value?: string | number;
  defaultValue?: string | number;
  children?: ReactNode;
  options?: {value: string; label: string; disabled?: boolean}[];
  onChange?: (event: {target: {value: string}; currentTarget: {value: string}}) => void;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-disabled'?: boolean;
}
interface Choice { value: string; label: string; disabled?: boolean }
const plainText = (node: ReactNode): string => Children.toArray(node).map(child =>
  isValidElement<{children?: ReactNode}>(child) ? plainText(child.props.children) : String(child)).join('');
const readOptions = (nodes: ReactNode): Choice[] => Children.toArray(nodes).flatMap(node => {
  if (!isValidElement<{value?: string | number; children?: ReactNode; disabled?: boolean}>(node)) return [];
  if (node.type !== 'option') return readOptions(node.props.children);
  const label = plainText(node.props.children);
  return [{value: String(node.props.value ?? label), label, disabled: node.props.disabled}];
});

/** Searchable single-select. The top-layer popover remains a DOM descendant of its modal. */
export function Select(props: SelectProps) {
  const generatedId = useId();
  const id = props.id ?? generatedId;
  const listId = id + '-options';
  const input = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [internalValue, setInternalValue] = useState(String(props.defaultValue ?? ''));
  const value = String(props.value ?? internalValue);
  const options = props.options ?? readOptions(props.children);
  const selected = options.find(option => option.value === value);
  const terms = query.trim().toLocaleLowerCase('bg').split(/\s+/).filter(Boolean);
  const matches = options.filter(option => terms.every(term => option.label.toLocaleLowerCase('bg').includes(term)));
  const selectable = matches.flatMap((option, index) => option.disabled ? [] : [index]);
  const close = () => {setOpen(false); setQuery(''); setActive(-1);};
  const choose = (option: Choice) => {
    if (option.disabled) return;
    setInternalValue(option.value);
    props.onChange?.({target: {value: option.value}, currentTarget: {value: option.value}});
    close();
  };
  const reveal = () => {if (!props.disabled) {setQuery(''); setActive(-1); setOpen(true);}};

  useEffect(() => {
    input.current?.setCustomValidity(props.required && (!selected || !value || selected.disabled)
      ? 'Избери стойност от списъка.' : '');
  }, [props.required, selected?.value, selected?.disabled, value]);

  useLayoutEffect(() => {
    const popup = menu.current;
    if (!popup || !open || props.disabled) return;
    const position = () => {
      const bounds = input.current?.getBoundingClientRect();
      if (!bounds) return;
      const below = window.innerHeight - bounds.bottom - 12;
      const above = bounds.top - 12;
      const up = below < 220 && above > below;
      const height = Math.min(320, Math.max(80, up ? above : below));
      popup.style.width = bounds.width + 'px';
      popup.style.left = Math.max(8, Math.min(bounds.left, window.innerWidth - bounds.width - 8)) + 'px';
      popup.style.maxHeight = height + 'px';
      popup.style.top = (up ? bounds.top - Math.min(popup.scrollHeight, height) - 6 : bounds.bottom + 6) + 'px';
    };
    popup.showPopover();
    popup.scrollTop = 0;
    position();
    const outside = (event: PointerEvent) => {if (!root.current?.contains(event.target as Node)) close();};
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      popup.hidePopover();
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open, props.disabled, query, options.length]);

  useEffect(() => {
    if (open && active >= 0) menu.current?.querySelector('[data-active="true"]')?.scrollIntoView({block: 'nearest'});
  }, [active, open]);

  return <div ref={root} className="app-select" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    {props.name && <input type="hidden" name={props.name} value={value} disabled={props.disabled} />}
    <input ref={input} id={id} type="text" role="combobox" className={cn(props.className ?? 'input', 'app-select-input')}
      value={open ? query : selected?.label ?? ''} placeholder={open ? 'Търси…' : 'Избери'} autoComplete="off"
      autoFocus={props.autoFocus} disabled={props.disabled} required={props.required}
      aria-label={props['aria-label']} aria-describedby={props['aria-describedby']} aria-autocomplete="list"
      aria-expanded={open && !props.disabled} aria-controls={listId}
      aria-activedescendant={open && active >= 0 && matches[active] ? listId + '-' + active : undefined}
      onFocus={reveal} onClick={() => {if (!open) reveal();}}
      onChange={event => {setQuery(event.target.value); setActive(-1); setOpen(true);}}
      onInvalid={() => setOpen(true)}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {event.preventDefault(); event.stopPropagation(); close(); return;}
        if (event.key === 'Tab') {close(); return;}
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (!open) {reveal(); return;}
          const current = selectable.indexOf(active);
          const next = event.key === 'ArrowDown' ? (current + 1) % selectable.length : (current <= 0 ? selectable.length : current) - 1;
          setActive(selectable[next] ?? -1);
        } else if (open && event.key === 'Enter') {
          event.preventDefault();
          const option = matches[active] ?? matches[selectable[0]];
          if (option) choose(option);
        } else if (open && (event.key === 'Home' || event.key === 'End') && !query) {
          event.preventDefault(); setActive(selectable[event.key === 'Home' ? 0 : selectable.length - 1] ?? -1);
        }
      }} />
    <svg className="app-select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m6 9 6 6 6-6" />
    </svg>
    <div ref={menu} id={listId} className="app-select-menu" popover="manual" role="listbox" aria-label={props['aria-label'] ?? 'Възможности'}
      onMouseDown={event => event.preventDefault()}>
      {matches.length ? matches.map((option, index) => <div key={option.value} id={listId + '-' + index} role="option"
        aria-selected={value === option.value} aria-disabled={option.disabled || undefined}
        data-value={option.value}
        className="app-select-option" data-active={index === active} onPointerMove={() => setActive(index)} onClick={() => choose(option)}>
        <span>{option.label}</span>{value === option.value && <span aria-hidden="true">✓</span>}
      </div>) : <p className="app-select-empty" role="status">Няма съвпадения. Опитай друго име или изчисти търсенето.</p>}
    </div>
  </div>;
}
