// xquest: the bell on Home's header. A badge counts friend requests waiting and what is new since
// the bell was last opened; the sheet lists them (lib/notifications.js) and answers a request in
// place. The overview is kept fresh by useFriendsPoll in the tab bar.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { fmtDaysAgo } from '../lib/format.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import { Avatar } from './TrainerMember.jsx'
import { Button } from './ui.jsx'
import { answerFriend, readFriends, useFriendsData } from '../lib/friends.js'
import { feed, markSeen, unseenCount, useSeenVersion } from '../lib/notifications.js'
import '../views/friends.css'

const toast = m => useUI.getState().toast(m)
const ago = at => fmtDaysAgo(new Date(at).toISOString().slice(0, 10)).toLowerCase()

function line(i) {
  const name = i.user?.name || ''
  if (i.kind === 'request') return t('{0} wants to be friends', name)
  if (i.kind === 'friend') return t('You and {0} are friends now', name)
  if (i.kind === 'pr') return i.n === 1 ? t('{0} set a new record this week', name) : t('{0} set {1} new records this week', name, i.n)
  if (i.kind === 'trained') return t('{0} trained today', name)
  if (i.kind === 'ahead') return t('{0} is ahead of you this week: {1} to {2}', name, i.theirs, i.mine)
  return name
}
const GLYPH = { pr: 'trophy', ahead: 'trophy', trained: 'dumbbell', friend: 'people', request: 'bell' }

function NotificationsSheet({ close, uid }) {
  const nav = useNavigate()
  const data = useFriendsData()
  const items = feed(data)
  // What was new when the sheet opened stays marked new while it is open.
  const fresh = useRef(null)
  if (fresh.current === null && data) fresh.current = new Set(items.filter(i => unseenCount(uid, [i]) > 0).map(i => i.id))
  const ids = items.map(i => i.id).join(' ')
  useEffect(() => { if (data) markSeen(uid, items) }, [ids])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { readFriends().catch(() => {}) }, [])
  const [busy, setBusy] = useState(null)
  const answer = (i, yes) => async () => {
    setBusy(i.id)
    try { await answerFriend(i.req.id, yes); await readFriends(); toast(yes ? t('You and {0} are friends now', i.user.name) : t('Declined')) }
    catch (e) { toast(e?.message || t('Something went wrong')) }
    finally { setBusy(null) }
  }
  const open = path => () => { close(); nav(path) }
  return <>
    <h3>{t('Notifications')}</h3>
    {!data && <div className="card nu-skel fr-skel" aria-busy="true" />}
    {data && !items.length && <p className="muted nt-empty">{t('Nothing new. Friend requests and what your friends do show up here.')}</p>}
    {data && items.length > 0 && <div className="nt-list">
      {items.map(i => <div key={i.id} className={'nt-row' + (fresh.current?.has(i.id) ? ' new' : '')}>
        <button type="button" className="nt-main" onClick={open(i.kind === 'request' ? '/friends' : '/friends?uid=' + encodeURIComponent(i.user.id))}>
          <span className="nt-av"><Avatar id={i.user.id} name={i.user.name} size={40} /><span className="nt-k"><Icon name={GLYPH[i.kind]} /></span></span>
          <span className="nt-t"><span>{line(i)}</span>
            {i.kind === 'pr' && i.ex.length > 0 && <span className="muted small nt-ex">{i.ex.join(', ')}</span>}
            {i.at > 0 && <span className="muted small">{ago(i.at)}</span>}</span>
        </button>
        {i.kind === 'request' && <span className="nt-a">
          <Button size="sm" variant="primary" disabled={busy === i.id} onClick={answer(i, true)}>{t('Accept')}</Button>
          <button className="iconbtn" disabled={busy === i.id} onClick={answer(i, false)} aria-label={t('Decline')}><Icon name="xmark" /></button>
        </span>}
      </div>)}
    </div>}
    <div style={{ height: 14 }} />
    <Button onClick={open('/friends')}>{t('Open Friends')}</Button>
  </>
}

export default function NotificationsBell() {
  const user = useStore(s => s.user)
  const data = useFriendsData()
  useSeenVersion()
  if (!user) return null
  const n = data ? unseenCount(user.id, feed(data)) : 0
  const openBell = () => useUI.getState().openSheet(close => <NotificationsSheet close={close} uid={user.id} />)
  return <button className="iconbtn nt-bell" onClick={openBell} data-tour="bell"
    aria-label={n ? t('Notifications, {0} new', n) : t('Notifications')}>
    <Icon name="bell" />{n > 0 && <span className="nt-badge" aria-hidden="true">{n > 9 ? '9+' : n}</span>}
  </button>
}
