import { createContext } from 'react'

/** The workbench speaks once for this environment; its panes must not report a second outage. */
export const WorkspacePowerNoticeContext = createContext<string | null>(null)
