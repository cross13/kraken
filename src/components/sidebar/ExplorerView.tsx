import { ChevronRight, ChevronDown, File, Folder, FolderOpen, RefreshCw, Palette } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useWorkspace } from '../../stores/workspace';
import { useUi, tabId, SIDE_LABEL } from '../../stores/ui';
import { useGit, statusLetter } from '../../stores/git';
import { cn } from '../../lib/cn';
import { useT } from '../../lib/i18n';
import { SidebarHeader, SidebarButton, SidebarEmpty } from '../SidebarShell';
import { MarkdownOutline } from '../shell/MarkdownOutline';
import type { DirEntry } from '../../../electron/shared/types';

/**
 * The file tree. Files only: the specs have their own side view (`Specs`), and
 * listing them here as well put the same list on screen twice.
 */
export function ExplorerView() {
  const root = useWorkspace((s) => s.root);
  const tree = useWorkspace((s) => s.tree);
  const refreshAll = useWorkspace((s) => s.refreshAll);
  const pickWorkspace = useWorkspace((s) => s.pickWorkspace);
  const openLibrary = useUi((s) => s.openLibrary);
  const t = useT();

  return (
    <>
      <SidebarHeader
        title={t(...SIDE_LABEL.explorer)}
        actions={
          <>
            <SidebarButton
              onClick={() => openLibrary('appearance')}
              title={t(
                'Appearance — syntax themes & languages',
                'Apariencia — temas de sintaxis y lenguajes'
              )}
            >
              <Palette size={13} />
            </SidebarButton>
            <SidebarButton onClick={refreshAll} title={t('Refresh', 'Actualizar')}>
              <RefreshCw size={13} />
            </SidebarButton>
          </>
        }
      />
      <div className="flex-1 overflow-y-auto py-1">
        {!root ? (
          <SidebarEmpty
            title={t('No folder open', 'No hay carpeta abierta')}
            description={t('Open a folder to begin.', 'Abrí una carpeta para empezar.')}
            action={
              <button
                onClick={pickWorkspace}
                className="text-xs px-3 py-1.5 rounded-md bg-accent text-accent-fg hover:opacity-90"
              >
                {t('Open folder', 'Abrir carpeta')}
              </button>
            }
          />
        ) : (
          <div className="px-1">
            {tree.map((entry) => (
              <TreeNode key={entry.path} entry={entry} depth={0} />
            ))}
          </div>
        )}
      </div>
      <MarkdownOutline />
    </>
  );
}

function TreeNode({ entry, depth }: { entry: DirEntry; depth: number }) {
  const [open, setOpen] = useState(depth < 1 && entry.name === '.octo');
  const openFile = useUi((s) => s.openFile);
  const t = useT();
  const active = useUi((s) => s.activeTabId === tabId('file', entry.path));
  const root = useWorkspace((s) => s.root);
  const changed = useGit((s) => s.files);
  const rel = root && entry.path.startsWith(`${root}/`) ? entry.path.slice(root.length + 1) : null;
  // A folder is marked when anything under it changed; a file with its letter.
  const mark = useMemo(() => {
    if (!rel) return null;
    if (entry.type === 'dir') return changed.some((f) => f.path.startsWith(`${rel}/`)) ? 'dir' : null;
    const f = changed.find((c) => c.path === rel);
    return f ? statusLetter(f) : null;
  }, [changed, rel, entry.type]);

  if (entry.type === 'dir') {
    return (
      <div>
        <button
          onClick={() => setOpen((o) => !o)}
          className="w-full flex items-center gap-1 text-xs text-ink-200 hover:bg-ink-800/60 rounded-md px-1.5 py-1"
          style={{ paddingLeft: 6 + depth * 12 }}
        >
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          {open ? <FolderOpen size={13} className="text-accent" /> : <Folder size={13} className="text-ink-300" />}
          <span className="flex-1 truncate text-left">{entry.name}</span>
          {mark && <span title={t('Contains changes', 'Tiene cambios')} className="w-1.5 h-1.5 rounded-full bg-ink-400 shrink-0" />}
        </button>
        {open && entry.children?.map((c) => <TreeNode key={c.path} entry={c} depth={depth + 1} />)}
      </div>
    );
  }
  return (
    <button
      onClick={() => openFile(entry.path)}
      className={cn(
        'w-full flex items-center gap-1 text-xs rounded-md px-1.5 py-1',
        active ? 'bg-ink-50/[0.07] text-ink-50 font-medium' : 'text-ink-300 hover:bg-ink-800/60',
        mark && !active && 'text-ink-50'
      )}
      style={{ paddingLeft: 18 + depth * 12 }}
    >
      <File size={13} className="text-ink-400 shrink-0" />
      <span className="flex-1 truncate text-left">{entry.name}</span>
      {mark && (
        <span
          title={
            mark === 'A'
              ? t('Added', 'Agregado')
              : mark === 'D'
                ? t('Deleted', 'Borrado')
                : t('Modified', 'Modificado')
          }
          className="font-mono text-[11px] font-semibold shrink-0"
          style={mark === 'A' ? { color: 'var(--diff-add-text)' } : undefined}
        >
          {mark}
        </span>
      )}
    </button>
  );
}
