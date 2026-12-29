import {
  Code2,
  Cpu,
  Folder,
  Layers,
  Rocket,
  Shield,
  Sparkles,
  Target,
} from 'lucide-react';

interface ProjectIconProps {
  icon: string;
  className?: string;
}

export function ProjectIcon({ icon, className = 'h-4 w-4' }: ProjectIconProps) {
  switch (icon) {
    case 'rocket':
      return <Rocket className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'folder':
      return <Folder className={className} />;
    case 'target':
      return <Target className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    default:
      return <Layers className={className} />;
  }
}
