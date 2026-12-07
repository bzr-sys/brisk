/** True when a key belongs to a field or a focused control, not to the shortcuts */
export function typing(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true
  const t = e.target as HTMLElement | null
  if (t?.closest('input, textarea, select, [contenteditable]')) return true
  return (e.key === 'Enter' || e.key === ' ') && !!t?.closest('button, a')
}
