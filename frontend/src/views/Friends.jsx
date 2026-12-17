// xquest addition: Friends. Everyone has a friend code; typing someone's code (or opening their
// link) asks them, they accept, and from then on each sees the other's lifts as far as the other
// shares them (key numbers and workouts to start with; plans, weight and measurements only when
// switched on). A friend's page is the trainer view (TrainerMember) in its read-only form: the
// same projection on the server, so a friend sees exactly what was shared and nothing more.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { fmtDaysAgo, todayISO } from '../lib/format.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from '../components/Icon.jsx'
import CardHead from '../components/CardHead.jsx'
import GlobalBoard from '../components/GlobalBoard.jsx'   // xquest: the global leaderboard
import TrainerMember, { Avatar } from '../components/TrainerMember.jsx'
import { Button, Switch, TextField } from '../components/ui.jsx'
import { confirmSheet } from '../sheets.jsx'
import { copyText } from '../lib/clipboard.js'
import { categoryLabel } from '../lib/sharing-api.js'
import {
  FRIEND_CATS, useFriends, readFriends, viewFriend, addFriend, answerFriend, removeFriend, shareWithFriend, newFriendCode, codeFrom, weekDone,
} from '../lib/friends.js'
import './friends.css'

const toast = m => useUI.getState().toast(m)
const openSheet = (render, o) => useUI.getState().openSheet(render, o)
const errText = e => e?.message || t('Something went wrong')

/** Two people, drawn like the app's glyphs. */
export const People = () => <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <circle cx="9" cy="8" r="3.2" /><path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5" /><path d="M15.5 4.9a3.2 3.2 0 0 1 0 6.2" /><path d="M17.5 14.7c1.8.6 3 2.3 3.5 4.8" />
</svg>

const CAT_HINT = {
  metrics: 'Last workout, streak, sessions a week',
  workouts: 'Every lift: exercises, sets, weights, PRs',
  plans: 'Your routines and weekly plan',
  bodyweight: 'Your weigh-ins',
  measurements: 'Your body measurements',
}

/** One line under a friend's name: when they last trained, this week, the streak. */
export function friendLine(s, today = todayISO()) {
  if (!s) return t('Shares nothing yet')
  if (s.lastWorkout === undefined) return t('Shares no key numbers')
  return [
    s.lastWorkout ? t('Trained {0}', fmtDaysAgo(s.lastWorkout, today).toLowerCase()) : t('No workouts yet'),
    weekDone(s) ? t('{0} this week', weekDone(s)) : null,
    s.streak ? t('{0} wk streak', s.streak) : null,
  ].filter(Boolean).join(' · ')
}
const prsOf = s => s?.flags?.find(f => f.kind === 'pr')?.n || 0

/* ------------------------------------------------------------------ sheets -- */

function AddSheet({ close, initial = '', reload }) {
  const [text, setText] = useState(initial)
  const [busy, setBusy] = useState(false)
  const code = codeFrom(text)
  const submit = async () => {
    if (!code || busy) return
    setBusy(true)
    try {
      const r = await addFriend(code)
      toast(r.status === 'accepted' ? t('You and {0} are friends now', r.user.name) : r.already ? t('Already asked {0}', r.user.name) : t('Asked {0}', r.user.name))
      reload(); close()
    } catch (e) { toast(errText(e)) } finally { setBusy(false) }
  }
  return <>
    <h3>{t('Add a friend')}</h3>
    <div className="muted small fr-sheet-sub">{t('Type their friend code or paste their link. They see your request and say yes or no.')}</div>
    <TextField autoFocus placeholder="FR-XXXX-XXXX" value={text} onChange={e => setText(e.target.value)} className="fr-code-in"
      autoCapitalize="characters" autoComplete="off" spellCheck={false} onKeyDown={e => e.key === 'Enter' && submit()} aria-label={t('Friend code')} />
    <div style={{ height: 14 }} />
    <Button variant="primary" onClick={submit} disabled={!code || busy}>{t('Send request')}</Button>
  </>
}

function ShareSheet({ close, friend, reload }) {
  const [lv, setLv] = useState(friend.mine || {})
  const flip = c => async on => {
    const next = { ...lv, [c]: on ? 'view' : 'off' }
    setLv(next)
    try { await shareWithFriend(friend.user.id, { [c]: next[c] }); reload() } catch (e) { setLv(lv); toast(errText(e)) }
  }
  return <>
    <h3>{t('What {0} sees', friend.user.name)}</h3>
    <div className="muted small fr-sheet-sub">{t('Only for {0}. Changes count at once; they are not told.', friend.user.name)}</div>
    <div className="fr-share">
      {FRIEND_CATS.map(c => <label key={c} className="fr-share-row">
        <span><b>{categoryLabel(c)}</b><span className="muted small">{t(CAT_HINT[c])}</span></span>
        <Switch checked={lv[c] === 'view'} onChange={flip(c)} aria-label={categoryLabel(c)} />
      </label>)}
    </div>
    <div style={{ height: 14 }} />
    <Button onClick={close}>{t('Done')}</Button>
  </>
}

/* ------------------------------------------------------------- one friend -- */

function FriendView({ uid, data, reload, back }) {
  const friend = data?.friends?.find(f => f.user.id === uid)
  const [view, setView] = useState(null)
  const [err, setErr] = useState(null)
  const [more, setMore] = useState(false)
  useEffect(() => { let live = true; setView(null); viewFriend(uid).then(v => live && setView(v), e => live && setErr(errText(e))); return () => { live = false } }, [uid, friend?.theirs?.join()])
  const older = async () => {
    setMore(true)
    try {
      const v = await viewFriend(uid, view.workouts.next)
      setView(o => ({ ...o, workouts: { list: [...o.workouts.list, ...v.workouts.list], next: v.workouts.next }, customEx: [...(o.customEx || []), ...(v.customEx || [])] }))
    } catch (e) { toast(errText(e)) } finally { setMore(false) }
  }
  const unfriend = () => confirmSheet({
    title: t('Remove {0}?', friend.user.name),
    message: t('You stop seeing each other\'s lifts. You can add each other again with a code.'),
    confirmText: t('Remove'), danger: true,
    onConfirm: async () => { try { await removeFriend(uid); await reload(); back() } catch (e) { toast(errText(e)) } },
  })
  if (err) return <div className="narrow fr"><div className="card fr-err"><span>{err}</span><Button size="sm" onClick={back}>{t('Back')}</Button></div></div>
  if (!view) return <div className="narrow fr"><div className="card nu-skel fr-skel" aria-busy="true" /></div>
  return <div className="narrow fr fr-one">
    <TrainerMember d={view} preview onBack={back} onMore={older} more={more}
      sub={friend?.since ? t('Friends since {0}', fmtDaysAgo(new Date(friend.since).toISOString().slice(0, 10)).toLowerCase()) : t('Friend')} />
    {friend && <div className="fr-actions">
      <Button variant="tinted" icon="shield" onClick={() => openSheet(close => <ShareSheet close={close} friend={friend} reload={reload} />)}>{t('What {0} sees of you', friend.user.name)}</Button>
      <Button variant="ghost" className="fr-danger" icon="trash" onClick={unfriend}>{t('Remove friend')}</Button>
    </div>}
  </div>
}

/* -------------------------------------------------------------------- page -- */

export default function Friends() {
  const user = useStore(s => s.user)
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data, error, reload } = useFriends()
  const uid = params.get('uid')
  const add = params.get('add')

  // Someone opened a friend's link: the add sheet, filled in.
  useEffect(() => {
    if (!add || !user) return
    openSheet(close => <AddSheet close={close} initial={add} reload={reload} />)
    setParams(p => { p.delete('add'); return p }, { replace: true })
  }, [add, user])

  const board = useMemo(() => {
    if (!data) return []
    const rows = [{ ...data.me, me: true }, ...data.friends.filter(f => f.theirs.includes('metrics'))]
    return rows.filter(r => r.summary).sort((a, b) => weekDone(b.summary) - weekDone(a.summary) || (b.summary.streak || 0) - (a.summary.streak || 0))
  }, [data])

  if (!user) return <div className="narrow"><div className="hdr"><div><h1>{t('Friends')}</h1></div></div>
    <div className="card muted">{t('Make a profile on this server to add friends.')}</div></div>
  if (uid) return <FriendView uid={uid} data={data} reload={reload} back={() => nav('/friends')} />

  const openAdd = () => openSheet(close => <AddSheet close={close} reload={reload} />)
  const share = async () => {
    const text = t('Add me on {0}: {1}', location.host, data.link)
    if (navigator.share) { try { await navigator.share({ title: t('My friend code'), text, url: data.link }); return } catch { return } }
    if (await copyText(data.link)) toast(t('Link copied'))
  }
  const reset = () => confirmSheet({
    title: t('New friend code?'), message: t('Your old code and link stop working. Friends you have stay friends.'), confirmText: t('New code'),
    onConfirm: async () => { try { await newFriendCode(); await reload(); toast(t('New code ready')) } catch (e) { toast(errText(e)) } },
  })
  const answer = (r, yes) => async () => {
    try { await answerFriend(r.id, yes); await reload(); toast(yes ? t('You and {0} are friends now', r.user.name) : t('Declined')) } catch (e) { toast(errText(e)) }
  }
  const cancel = r => async () => { try { await removeFriend(r.user.id); await reload() } catch (e) { toast(errText(e)) } }
  const top = board.length > 1 ? weekDone(board[0].summary) : 0

  return <div className="narrow fr">
    <div className="hdr">
      <div><h1>{t('Friends')}</h1><div className="sub">{data ? (data.friends.length === 1 ? t('1 friend') : data.friends.length ? t('{0} friends', data.friends.length) : t('See each other\'s lifts')) : ' '}</div></div>
      <div className="hdr-actions"><button className="iconbtn" onClick={openAdd} aria-label={t('Add a friend')}><Icon name="plus" /></button></div>
    </div>

    {error && !data && <div className="card fr-err"><span>{error}</span><Button size="sm" onClick={reload}>{t('Try again')}</Button></div>}
    {!data && !error && <div className="card nu-skel fr-skel" aria-busy="true" />}

    {data && <>
      {data.incoming.length > 0 && <div className="card fr-req">
        <CardHead icon="bell" tint="var(--orange)" eyebrow={t('Requests')} title={data.incoming.length === 1 ? t('{0} wants to be friends', data.incoming[0].user.name) : t('{0} want to be friends', data.incoming.length)} />
        {data.incoming.map(r => <div key={r.id} className="fr-row">
          <Avatar id={r.user.id} name={r.user.name} size={40} />
          <span className="fr-row-t"><b>{r.user.name}</b><span className="muted small">{t('Asked {0}', fmtDaysAgo(new Date(r.at).toISOString().slice(0, 10)).toLowerCase())}</span></span>
          <Button size="sm" variant="primary" onClick={answer(r, true)}>{t('Accept')}</Button>
          <button className="iconbtn" onClick={answer(r, false)} aria-label={t('Decline')}><Icon name="xmark" /></button>
        </div>)}
      </div>}

      {board.length > 1 && <div className="card">
        <CardHead icon="trophy" tint="var(--yellow)" eyebrow={t('This week')} /* xquest: "You lead", not "You leads" */ title={top ? (board[0].me ? t('You lead with {0}', top) : t('{0} leads with {1}', board[0].user.name, top)) : t('Nobody has trained yet')} />
        <div className="fr-board">
          {board.map((r, i) => <div key={r.user.id} className={'fr-brow' + (r.me ? ' me' : '')} style={{ '--i': i }}>
            <span className="fr-rank">{i + 1}</span>
            <Avatar id={r.user.id} name={r.user.name} size={28} />
            <span className="fr-bname">{r.me ? t('You') : r.user.name}</span>
            <span className="fr-bbar"><i style={{ '--p': top ? weekDone(r.summary) / top : 0 }} /></span>
            <span className="fr-bn nu-num">{weekDone(r.summary)}</span>
          </div>)}
        </div>
      </div>}

      <div className="card">
        <CardHead glyph={<span className="lrow-i" style={{ background: 'var(--blue)' }}><People /></span>} eyebrow={t('Friends')}
          title={data.friends.length === 1 ? t('1 person') : data.friends.length ? t('{0} people', data.friends.length) : t('No friends yet')}
          action={<Button size="sm" icon="plus" onClick={openAdd}>{t('Add')}</Button>} />
        {!data.friends.length && <p className="muted fr-empty">{t('Send your code to a training partner, or type theirs. Once they accept, you see each other\'s lifts.')}</p>}
        <div className="fr-list">
          {data.friends.map((f, i) => <button key={f.id} className="fr-row fr-friend" style={{ '--i': i }} onClick={() => nav('/friends?uid=' + encodeURIComponent(f.user.id))}>
            <Avatar id={f.user.id} name={f.user.name} size={44} />
            <span className="fr-row-t"><b>{f.user.name}</b><span className="muted small">{friendLine(f.theirs.includes('metrics') ? f.summary : (f.theirs.length ? { lastWorkout: undefined } : null), data.today)}</span></span>
            {prsOf(f.summary) > 0 && <span className="fr-pr"><Icon name="trophy" />{prsOf(f.summary)}</span>}
            <Icon name="chevronRight" className="chev" />
          </button>)}
        </div>
      </div>

      <GlobalBoard />

      <div className="card fr-code-card">
        <CardHead icon="qr" tint="var(--indigo)" eyebrow={t('Your friend code')} title={<span className="fr-code nu-num">{data.code}</span>}
          action={<button className="iconbtn" onClick={reset} aria-label={t('New friend code')}><Icon name="reset" /></button>} />
        <div className="fr-code-a">
          <Button variant="tinted" icon="share" onClick={share}>{t('Share link')}</Button>
          <Button variant="tinted" icon="copy" onClick={async () => { if (await copyText(data.code)) toast(t('Code copied')) }}>{t('Copy code')}</Button>
        </div>
      </div>

      {data.outgoing.length > 0 && <div className="card">
        <CardHead icon="clock" tint="var(--grey, #8e8e93)" eyebrow={t('Waiting')} title={data.outgoing.length === 1 ? t('{0} has not answered yet', data.outgoing[0].user.name) : t('{0} have not answered yet', data.outgoing.length)} />
        {data.outgoing.map(r => <div key={r.id} className="fr-row">
          <Avatar id={r.user.id} name={r.user.name} size={36} />
          <span className="fr-row-t"><b>{r.user.name}</b></span>
          <Button size="sm" variant="ghost" onClick={cancel(r)}>{t('Cancel')}</Button>
        </div>)}
      </div>}

      <p className="fr-foot"><Icon name="lock" /> {t('Each of you decides what the other sees. Notes, photos and your diet are never shared.')}</p>
    </>}
  </div>
}
