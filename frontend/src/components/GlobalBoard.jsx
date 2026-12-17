// xquest addition: the global leaderboard on the Friends page (lib/board.js). Opt-in: until you
// join, you see the board and where you would stand, and nobody sees you.
import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { useUI } from '../store/useUI.js'
import CardHead from './CardHead.jsx'
import { Avatar } from './TrainerMember.jsx'
import { Button, Segmented, Switch } from './ui.jsx'
import { BOARD_KINDS, boardValue, joinBoard, useBoard } from '../lib/board.js'

const SHOWN = 10
const LABEL = { week: 'This week', streak: 'Streak', strength: 'Strength' }
const HINT = {
  week: 'Workouts this week. Ties go to the longer streak.',
  streak: 'Weeks in a row you hit your plan.',
  strength: 'Best squat + bench + deadlift in the last 120 days, divided by your bodyweight.',
}
const NEEDS = {
  week: 'Log a workout this week to get on this board.',
  streak: 'Finish a week to start a streak.',
  strength: 'Log a squat, a bench press, a deadlift and a weigh-in to get a strength score.',
}

export default function GlobalBoard() {
  const { data, error, reload } = useBoard()
  const [kind, setKind] = useState('week')
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  if (error && !data) return <div className="card fr-err"><span>{error}</span><Button size="sm" onClick={reload}>{t('Try again')}</Button></div>
  if (!data) return <div className="card nu-skel fr-skel" aria-busy="true" />

  const board = data.boards[kind] || { total: 0, rows: [] }
  const mine = data.mine[kind]
  const rows = all ? board.rows : board.rows.slice(0, SHOWN)
  const shownMe = rows.some(r => r.me)
  const top = board.rows[0]?.value || 0
  const unit = v => (kind === 'streak' ? t('{0} wk', v) : boardValue(kind, v))
  const flip = async on => {
    setBusy(true)
    try { await joinBoard(on); await reload(); useUI.getState().toast(on ? t('You are on the board') : t('You left the board')) }
    catch (e) { useUI.getState().toast(e?.message || t('Something went wrong')) }
    finally { setBusy(false) }
  }
  const title = mine
    ? (data.joined ? t('You are #{0} of {1}', mine.rank, board.total) : t('You would be #{0} of {1}', mine.rank, board.total + 1))
    : t('See where you stand')

  return <div className="card fr-global" data-testid="global-board">
    <CardHead icon="globe" tint="var(--indigo)" eyebrow={t('Everyone on Liftboard')} title={title} />
    <Segmented className="fr-gseg" value={kind} onChange={k => { setKind(k); setAll(false) }}
      options={BOARD_KINDS.map(k => ({ value: k, label: t(LABEL[k]) }))} />
    <p className="muted small fr-ghint">{t(HINT[kind])}</p>
    {!board.rows.length && <p className="muted fr-empty">{t('Nobody is on this board yet.')}</p>}
    <div className="fr-board">
      {rows.map((r, i) => <div key={kind + i} className={'fr-brow fr-grow' + (r.me ? ' me' : '')} style={{ '--i': i }}>
        <span className="fr-rank">{r.rank}</span>
        <Avatar id={r.name} name={r.name} size={28} />
        <span className="fr-bname">{r.me ? t('You') : r.name}</span>
        <span className="fr-bbar"><i style={{ '--p': top ? r.value / top : 0 }} /></span>
        <span className="fr-bn nu-num">{unit(r.value)}</span>
      </div>)}
      {mine && !shownMe && <div className={'fr-brow fr-grow me' + (data.joined ? '' : ' ghost')} data-testid="board-me">
        <span className="fr-rank">{mine.rank}</span>
        <Avatar id={data.name} name={data.name} size={28} />
        <span className="fr-bname">{data.joined ? t('You') : t('You (hidden)')}</span>
        <span className="fr-bbar"><i style={{ '--p': top ? Math.min(1, mine.value / top) : 1 }} /></span>
        <span className="fr-bn nu-num">{unit(mine.value)}</span>
      </div>}
    </div>
    {!mine && <p className="muted small fr-ghint">{t(NEEDS[kind])}</p>}
    {board.rows.length > SHOWN && <Button size="sm" variant="ghost" className="fr-gmore" onClick={() => setAll(a => !a)}>{all ? t('Show less') : t('Show top {0}', board.rows.length)}</Button>}
    <label className="fr-share-row fr-gjoin">
      <span><b>{t('Show me on the board')}</b><span className="muted small">{t('Only your name and these three numbers. Never your weights, bodyweight or workouts.')}</span></span>
      <Switch checked={data.joined} disabled={busy} onChange={flip} aria-label={t('Show me on the board')} />
    </label>
  </div>
}
