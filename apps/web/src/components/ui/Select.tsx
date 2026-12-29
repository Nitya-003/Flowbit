import * as React from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  label?: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: readonly SelectOption[];
  disabled?: boolean;
  error?: string;
  id?: string;
  className?: string;
  'aria-label'?: string;
}

export function Select({
  label,
  placeholder = 'Select an option',
  value,
  defaultValue,
  onValueChange,
  options,
  disabled,
  error,
  id,
  className,
  'aria-label': ariaLabel,
}: SelectProps) {
  const generatedId = React.useId();
  const triggerId = id ?? generatedId;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label
          htmlFor={triggerId}
          className="text-xs font-medium tracking-wide text-foreground"
        >
          {label}
        </label>
      )}
      <SelectPrimitive.Root
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        disabled={disabled}
      >
        <SelectPrimitive.Trigger
          id={triggerId}
          aria-label={ariaLabel ?? label}
          aria-invalid={error ? true : undefined}
          className={cn(
            'inline-flex h-10 w-full items-center justify-between gap-2 rounded-[10px] border bg-surface px-3 text-sm text-foreground transition-colors duration-150',
            'data-[placeholder]:text-muted-foreground focus-visible:outline-none focus-visible:shadow-focus',
            'disabled:cursor-not-allowed disabled:opacity-50',
            error ? 'border-danger' : 'border-border hover:border-[#353541]',
          )}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={6}
            className="z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[10px] border border-border bg-elevated p-1 text-foreground shadow-elevated transition-opacity duration-150"
          >
            <SelectPrimitive.Viewport className="max-h-64">
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className={cn(
                    'relative flex cursor-pointer select-none items-center rounded-[7px] py-2 pl-8 pr-3 text-sm outline-none transition-colors duration-150',
                    'focus:bg-surface focus:text-foreground data-[highlighted]:bg-surface',
                    'data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
                  )}
                >
                  <span className="absolute left-2.5 flex h-4 w-4 items-center justify-center">
                    <SelectPrimitive.ItemIndicator>
                      <Check className="h-3.5 w-3.5 text-primary" />
                    </SelectPrimitive.ItemIndicator>
                  </span>
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
      {error && (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
