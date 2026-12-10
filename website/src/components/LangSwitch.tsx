import { Link } from 'react-router-dom';
import { GUIDE_LANGS, type GuideLang } from '../../../guides/guides';

/** EN | ES — links, not state: each language has its own URL. */
export function LangSwitch({
  lang,
  hrefFor,
}: {
  lang: GuideLang;
  hrefFor: (l: GuideLang) => string;
}) {
  return (
    <span className="inline-flex overflow-hidden rounded-md border border-line bg-bg">
      {GUIDE_LANGS.map((l) => (
        <Link
          key={l}
          to={hrefFor(l)}
          aria-current={l === lang ? 'true' : undefined}
          className={`px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.14em] transition-colors ${
            l === lang ? 'bg-raised text-ink-50' : 'text-ink-500 hover:text-ink-200'
          }`}
        >
          {l}
        </Link>
      ))}
    </span>
  );
}
