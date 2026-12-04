export type HeroKey = 'lead' | 'lens' | 'ink' | 'sigma' | 'gear'
export type Status = 'working' | 'needs' | 'done' | 'idle'

export type Agent = {
  id: string
  hero: HeroKey
  num: number
  name: string
  role: string
  type: string
  task: string
  status: Status
  tools: number
  actions: string[]
  startedAt: number
  endedAt?: number
  waitingOn?: string
}

export type FeedItem = { at: number; who: string; color: string; text: string }

export type HQ = {
  agents: Agent[]
  feed: FeedItem[]
  xp: number
  completed: number
  selected: string | null
  lead: { status: Status; tools: number; actions: string[]; waitingOn?: string }
}

declare module 'claude-code' {
  interface PluginState {
    'agent-hq': { hq: Shaped<HQ> }
  }
}
