import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  monospace?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      label,
      hint,
      error,
      leftIcon,
      rightElement,
      monospace = false,
      id,
      disabled,
      ...props
    },
    ref,
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const messageId = `${inputId}-message`;

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-xs font-medium tracking-wide text-foreground"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span
              className="pointer-events-none absolute left-3 inline-flex items-center text-muted-foreground"
              aria-hidden="true"
            >
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || hint ? messageId : undefined}
            className={cn(
              'h-10 w-full rounded-[10px] border bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors duration-150',
              'focus-visible:outline-none focus-visible:border-primary focus-visible:shadow-focus',
              'disabled:cursor-not-allowed disabled:opacity-50',
              error ? 'border-danger focus-visible:border-danger' : 'border-border',
              leftIcon && 'pl-9',
              rightElement && 'pr-10',
              monospace && 'font-mono tracking-tight',
              className,
            )}
            {...props}
          />
          {rightElement && (
            <span className="absolute right-2.5 inline-flex items-center">
              {rightElement}
            </span>
          )}
        </div>
        {(error || hint) && (
          <p
            id={messageId}
            className={cn(
              'text-xs',
              error ? 'text-danger' : 'text-muted-foreground',
            )}
            role={error ? 'alert' : undefined}
          >
            {error ?? hint}
          </p>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';
