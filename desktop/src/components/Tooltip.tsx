import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react';

interface TooltipProps {
  content?: string;
  children: ReactElement<{'aria-describedby'?: string}>;
  active?: boolean;
  focusable?: boolean;
  label?: string;
}

export function Tooltip({content, children, active = true, focusable, label}: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const id = useId();
  const enabled = active && !!content;
  const reveal = () => {if (enabled) setVisible(true);};
  const hide = () => {
    if (tip.current?.matches(':popover-open')) tip.current.hidePopover();
    setVisible(false);
  };

  useEffect(() => {if (!enabled) hide();}, [enabled]);
  useLayoutEffect(() => {
    const popup = tip.current;
    if (!popup || !visible || !enabled) return;
    const position = () => {
      const bounds = root.current?.getBoundingClientRect(); if (!bounds) return;
      const width = Math.min(280, window.innerWidth - 24);
      popup.style.width = width + 'px';
      const ownerMenu = root.current?.closest('[role="menu"]')?.getBoundingClientRect();
      let left = bounds.left + bounds.width / 2 - width / 2;
      let top = bounds.top - popup.offsetHeight - 8;
      if (ownerMenu && ownerMenu.left >= width + 20) {
        left = ownerMenu.left - width - 8; top = bounds.top;
      } else if (ownerMenu && window.innerWidth - ownerMenu.right >= width + 20) {
        left = ownerMenu.right + 8; top = bounds.top;
      } else {
        const anchor = ownerMenu ?? bounds;
        top = anchor.top - popup.offsetHeight - 8;
        if (top < 8) top = anchor.bottom + 8;
      }
      popup.style.left = Math.max(12, Math.min(left, window.innerWidth - width - 12)) + 'px';
      popup.style.top = Math.max(8, Math.min(top, window.innerHeight - popup.offsetHeight - 8)) + 'px';
    };
    popup.showPopover(); position();
    const outside = (event: PointerEvent) => {if (!root.current?.contains(event.target as Node)) hide();};
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {event.preventDefault(); event.stopPropagation(); hide();}
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    window.addEventListener('resize', position); window.addEventListener('scroll', position, true);
    return () => {popup.hidePopover(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape, true);
      window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true);};
  }, [visible, enabled, content]);

  const description = [children.props['aria-describedby'], enabled ? id : undefined].filter(Boolean).join(' ') || undefined;
  return <span ref={root} className="tooltip-anchor" tabIndex={enabled && focusable ? 0 : undefined}
    role={enabled && focusable ? 'group' : undefined} aria-label={enabled && focusable ? label : undefined}
    aria-describedby={enabled && focusable ? id : undefined}
    onPointerEnter={event => {if (event.pointerType !== 'touch') reveal();}}
    onPointerLeave={hide}
    onBlur={event => {if (!event.currentTarget.contains(event.relatedTarget)) hide();}}
    onKeyDownCapture={event => {if (event.key === 'Escape' && visible) {event.preventDefault(); event.stopPropagation(); hide();}}}>
    {cloneElement(children, {'aria-describedby': description})}
    <span ref={tip} id={id} role="tooltip" popover="manual" className="app-tooltip">{content}</span>
  </span>;
}
