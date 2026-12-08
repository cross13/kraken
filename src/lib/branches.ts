// Branch names Ship reasons about.

/**
 * A branch a team shares and integrates into — work for one spec does not
 * belong directly on it. Ship asks for a branch of the spec's own before it
 * commits from one of these.
 */
export function isSharedBranch(name: string | null | undefined): boolean {
  if (!name) return false;
  return /^(main|master|develop|development|dev|trunk|staging|stage|production|prod|release([/-].+)?)$/i.test(name);
}

/** Why git would refuse this branch name, or null. The common cases, not the whole of `check-ref-format`. */
export function branchNameProblem(name: string): 'empty' | 'invalid' | null {
  const n = name.trim();
  if (!n) return 'empty';
  if (
    /[\s~^:?*[\\]/.test(n) ||
    n.includes('..') ||
    n.includes('@{') ||
    n.startsWith('-') ||
    n.startsWith('/') ||
    n.endsWith('/') ||
    n.endsWith('.') ||
    n.endsWith('.lock') ||
    n.includes('//')
  )
    return 'invalid';
  return null;
}
