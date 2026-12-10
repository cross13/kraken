import type { LucideIcon } from 'lucide-react';

export function FeatureCard({
  icon: Icon,
  title,
  body,
  tone = 'accent',
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  tone?: 'accent' | 'agent';
}) {
  const ink = tone === 'accent' ? 'bg-raised text-ink-100' : 'bg-agent-tint text-agent-text';
  return (
    <div className="card flex h-full flex-col gap-3 p-5">
      <div className="flex items-center gap-3">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md ${ink}`}>
          <Icon size={16} strokeWidth={1.75} />
        </span>
        <h3 className="text-[15px] font-semibold tracking-tight text-ink-50">{title}</h3>
      </div>
      <p className="text-sm leading-relaxed text-ink-400">{body}</p>
    </div>
  );
}
