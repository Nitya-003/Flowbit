import { cn } from '@/lib/utils';

export interface AvatarItem {
  id: string;
  name: string;
  avatarUrl?: string | null;
}

interface AvatarStackProps {
  users: readonly AvatarItem[];
  max?: number;
  size?: 'sm' | 'md';
  className?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function AvatarStack({
  users,
  max = 4,
  size = 'md',
  className,
}: AvatarStackProps) {
  const visible = users.slice(0, max);
  const overflow = Math.max(0, users.length - max);
  const dim = size === 'sm' ? 'h-6 w-6 text-[10px]' : 'h-8 w-8 text-xs';

  return (
    <div
      className={cn('flex items-center -space-x-2', className)}
      aria-label={`${users.length} members`}
    >
      {visible.map((user) => (
        <div
          key={user.id}
          title={user.name}
          className={cn(
            'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-surface bg-elevated font-medium text-foreground',
            dim,
          )}
        >
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <span aria-label={user.name}>{getInitials(user.name)}</span>
          )}
        </div>
      ))}
      {overflow > 0 && (
        <div
          title={`${overflow} more`}
          className={cn(
            'relative inline-flex shrink-0 items-center justify-center rounded-full border-2 border-surface bg-elevated font-mono font-medium text-muted-foreground',
            dim,
          )}
        >
          +{overflow}
        </div>
      )}
    </div>
  );
}
