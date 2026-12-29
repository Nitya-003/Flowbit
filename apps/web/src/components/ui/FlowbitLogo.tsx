import { cn } from '@/lib/utils';

interface FlowbitLogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function FlowbitLogo({
  className,
  showWordmark = true,
  size = 'md',
}: FlowbitLogoProps) {
  const markSizes = {
    sm: 'h-6 w-6 rounded-[7px]',
    md: 'h-8 w-8 rounded-[10px]',
    lg: 'h-10 w-10 rounded-[10px]',
  };

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'flowbit-brand-gradient inline-flex shrink-0 items-center justify-center shadow-sm',
          markSizes[size],
        )}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4 text-white"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 7h14" />
          <path d="M5 12h9" />
          <path d="M5 17h5" />
          <circle cx="17.5" cy="14.5" r="2.5" fill="currentColor" stroke="none" />
        </svg>
      </span>
      {showWordmark && (
        <span className="text-[15px] font-semibold tracking-tight text-foreground">
          Flowbit
        </span>
      )}
    </div>
  );
}
