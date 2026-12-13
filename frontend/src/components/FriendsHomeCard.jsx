// xquest addition: the board on Home (Liftboard's namesake). This week's sessions, you and your
// friends ranked, the top three shown; requests waiting; one tap to the Friends page.
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import Icon from './Icon.jsx'
import CardHead from './CardHead.jsx'
import { Avatar } from './TrainerMember.jsx'
import { useFriends, weekDone } from '../lib/friends.js'
import '../views/friends.css'

export default function FriendsHomeCard() {
  const user = useStore(s => s.user)
  const nav = useNavigate()
  const { data } = useFriends()
  if (!user || !data) return null
  const asks = data.incoming.length
  const rows = [{ ...data.me, me: true }, ...data.friends.filter(f => f.theirs.includes('metrics'))]
    .filter(r => r.summary)
    .sort((a, b) => weekDone(b.summary) - weekDone(a.summary) || (b.summary.streak || 0) - (a.summary.streak || 0))
  const meAt = rows.findIndex(r => r.me)
  const top = Math.max(1, weekDone(rows[0]?.summary))
  const shown = rows.slice(0, 3)
  if (meAt > 2) shown.push(rows[meAt])
  const solo = !data.friends.length
  const title = solo ? t('Start your board')
    : meAt === 0 && weekDone(rows[0].summary) > 0 ? t('You lead this week')
      : t('You are #{0} this week', meAt + 1)
  return <div className="card tap-host fr-home">
    <CardHead icon="trophy" tint="var(--yellow)" eyebrow={t('The board')} title={title}
      sub={asks ? (asks === 1 ? t('{0} wants to be friends', data.incoming[0].user.name) : t('{0} friend requests', asks))
        : solo ? t('Add friends with a code and see who lifts the most each week.') : null}
      open={{ onClick: () => nav('/friends') }} action={<Icon name="chevronRight" className="chev" />} />
    {!solo && <div className="fr-board fr-home-board">
      {shown.map(r => { const i = rows.indexOf(r); return <div key={r.user.id} className={'fr-brow' + (r.me ? ' me' : '')} style={{ '--i': i }}>
        <span className="fr-rank">{i + 1}</span>
        <Avatar id={r.user.id} name={r.user.name} size={26} />
        <span className="fr-bname">{r.me ? t('You') : r.user.name}</span>
        <span className="fr-bbar"><i style={{ '--p': weekDone(r.summary) / top }} /></span>
        <span className="fr-bn nu-num">{weekDone(r.summary)}</span>
      </div> })}
    </div>}
  </div>
}
