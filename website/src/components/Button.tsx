import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

type Variant = 'primary' | 'ghost';

const base =
  'group inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2';

const variants: Record<Variant, string> = {
  // Ink is the filled button — exactly one per screen, as in the app.
  primary: 'bg-accent text-accent-fg hover:bg-accent-hi',
  ghost: 'border border-line bg-bg text-ink-100 hover:border-ink-600',
};

interface Props {
  children: ReactNode;
  variant?: Variant;
  to?: string;
  href?: string;
  className?: string;
}

export function Button({ children, variant = 'primary', to, href, className = '' }: Props) {
  const cls = `${base} ${variants[variant]} ${className}`;
  if (to) {
    return (
      <Link to={to} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {children}
    </a>
  );
}
