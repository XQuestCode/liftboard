import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { todayISO } from '../lib/format.ts'
import { defaultHabitOptions, setDefaultHabits, starterHabits } from '../lib/habits.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { Button, Row, Section, Switch } from './ui.jsx'
import Icon from './Icon.jsx'

export function DefaultHabitsButton() {
  const open = () => useUI.getState().openSheet(close => <DefaultHabits close={close} />)
  return <button className="row habit-defaults" aria-haspopup="dialog" onClick={open}>
    <Icon name="list" /><span className="grow">{t('Default habits')}</span><Icon name="chevronRight" />
  </button>
}

export default function DefaultHabits({ close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [changes, setChanges] = useState({})
  const today = todayISO()
  const starters = starterHabits(t)
  const options = defaultHabitOptions(S, today, starters)
  const changed = options.some(o => !o.duplicate && changes[o.id] != null && changes[o.id] !== o.enabled)

  function save() {
    update(s => setDefaultHabits(s, today, starters, changes))
    close()
  }

  return <>
    <h3>{t('Default habits')}</h3>
    <Section className="habit-options" footer={t('Changes apply from today. Past check-ins stay saved.')}>
      {options.map(({ id, name, enabled, duplicate }) =>
        <Row key={id} title={name} subtitle={duplicate ? t('Custom') : undefined}>
          <Switch aria-label={name} checked={duplicate || (changes[id] ?? enabled)} disabled={duplicate}
            onChange={on => setChanges(prev => ({ ...prev, [id]: on }))} />
        </Row>)}
    </Section>
    <div className="row habit-default-actions">
      <Button variant="ghost" onClick={close}>{t('Cancel')}</Button>
      <Button variant="primary" disabled={!changed} onClick={save}>{t('Save')}</Button>
    </div>
  </>
}
