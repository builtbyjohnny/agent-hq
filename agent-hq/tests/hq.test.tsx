import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'agent-hq',
  component: 'Pane',
  requestId: 'agent-hq',
  props: { title: 'Agent HQ', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('an agent takes a desk, finishes, and earns XP', async ($, on) => {
  on('command.register', () => ({ value: { command: 'hq' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ model: 'x', agentId: 'a1' }))
  on('agent.report', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1_800_000_000_000 }))
  on('clock.every', () => ({ value: undefined }) as never)
  on('agent.list', () => ({ value: [] }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.agent.spawn({ prompt: 'Research three facts about owls', description: 'Research owls', subagentType: 'general-purpose' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Button', key: 'pick-a1' }))?.text).toBe('Inspect Lens')
  await ui.unmount()

  await $.agent.report({ agentId: 'a1', subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' }, status: 'completed', text: 'done' } as never)
  const tui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const row = await tui.find({ type: 'Text', text: /Quest complete/ })
  expect(row).toBeTruthy()
  await tui.unmount()
})
