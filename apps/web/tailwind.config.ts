import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'var(--bg)',
        surface: 'var(--surface)',
        elevated: 'var(--elevated)',
        border: 'var(--border)',
        foreground: 'var(--text)',
        muted: {
          DEFAULT: 'var(--elevated)',
          foreground: 'var(--text-muted)',
        },
        primary: {
          DEFAULT: 'var(--primary)',
          fill: 'var(--primary-fill)',
          foreground: 'var(--primary-foreground)',
        },
        cyan: {
          DEFAULT: 'var(--cyan)',
        },
        success: {
          DEFAULT: 'var(--success)',
        },
        warning: {
          DEFAULT: 'var(--warning)',
        },
        danger: {
          DEFAULT: 'var(--danger)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'var(--radius)',
        sm: 'calc(var(--radius) - 2px)',
      },
      transitionDuration: {
        fast: '150ms',
        normal: '200ms',
      },
      boxShadow: {
        focus: 'var(--focus-ring)',
        elevated: '0 12px 32px rgba(0, 0, 0, 0.55)',
      },
    },
  },
  plugins: [],
};

export default config;
