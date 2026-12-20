import { useEffect, useState } from 'react';
import { suppressOthers } from 'aria-hidden';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface ResizeOption {
  value: string;
  label: string;
  detail?: string;
}

/** Short selected labels; full, wrapping choices live outside the inspector. */
export function ResizeSelect({ id, label, accessibleLabel, value, options, onValueChange, disabled, placeholder, active = true }: {
  id: string;
  label: string;
  accessibleLabel?: string;
  value: string;
  options: readonly ResizeOption[];
  onValueChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  useEffect(() => { if (!active) setOpen(false); }, [active]);
  useEffect(() => {
    if (!content) return;
    // Select already traps focus; also make its aria-hidden background inert.
    // Keep inert ownership separate from Radix Select's aria-hidden locks.
    return suppressOthers([content], content.ownerDocument.body);
  }, [content]);
  const selected = options.find(option => option.value === value);
  return <div className="min-w-0 space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onValueChange} disabled={disabled || !active} open={active && open} onOpenChange={setOpen}>
      <SelectTrigger id={id} aria-label={accessibleLabel} className="resize-select" title={selected && [selected.label, selected.detail].filter(Boolean).join(' — ')}>
        <SelectValue placeholder={placeholder}>{selected?.label}</SelectValue>
      </SelectTrigger>
      <SelectContent ref={setContent} className="resize-select-menu" collisionPadding={12} onCloseAutoFocus={event => {
        if (!active) event.preventDefault();
      }}>
        {options.map(option => <SelectItem key={option.value} value={option.value} textValue={option.label}>
          <span className="resize-select-option">
            <span>{option.label}</span>
            {option.detail && <>{' '}<span className="resize-select-detail">{option.detail}</span></>}
          </span>
        </SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}
