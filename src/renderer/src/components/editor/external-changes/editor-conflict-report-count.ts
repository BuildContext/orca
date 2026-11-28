import { normalizeRuntimePathForComparison } from '../../../../../shared/file-access/cross-platform-path'

// Reports for an unknown file count against every file, so they can only make a read more careful.
const ANY_FILE = '*'
const conflictReports = new Map<string, number>()

function bump(key: string): void {
  conflictReports.set(key, (conflictReports.get(key) ?? 0) + 1)
}

/** Counts every changed-on-disk / refused-save / external-change report for a file, repeats included. */
export function noteEditorConflictReport(filePath: string | undefined): void {
  bump(filePath ? normalizeRuntimePathForComparison(filePath) : ANY_FILE)
}

/** A slow disk read of `filePath` compares this before and after to tell whether a newer report overtook it. */
export function editorConflictReportCount(filePath: string): number {
  return (
    (conflictReports.get(normalizeRuntimePathForComparison(filePath)) ?? 0) +
    (conflictReports.get(ANY_FILE) ?? 0)
  )
}
