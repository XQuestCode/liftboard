// xquest addition: Friends on Home. Who trained lately, open requests, and the way in.
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.js'
import { useStore } from '../store/useStore.js'
import Icon from './Icon.jsx'
import CardHead from './CardHead.jsx'
import { Avatar } from './TrainerMember.jsx'
import { useFriends } from '../lib/friends.js'
import '../views/friends.css'

export default function FriendsHomeCard() {
  const user = useStore(s => s.user)
  const nav = useNavigate()
  const { data } = useFriends()
  if (!user || !data) return null
  const asks = data.incoming.length
  // Most recent trainers first: the ones worth a look.
  const recent = data.friends.filter(f => f.summary?.lastWorkout).sort((a, b) => (a.summary.lastWorkout < b.summary.lastWorkout ? 1 : -1))
  const title = asks ? (asks === 1 ? t('{0} wants to be friends', data.incoming[0].user.name) : t('{0} friend requests', asks))
    : recent.length ? t('{0} trained {1}', recent[0].user.name, recent[0].summary.lastWorkout === data.today ? t('today') : t('lately'))
      : data.friends.length ? (data.friends.length === 1 ? t('1 friend') : t('{0} friends', data.friends.length)) : t('Train with friends')
  return <div className="card tap-host fr-home">
    <CardHead icon={asks ? 'bell' : 'personCircle'} tint={asks ? 'var(--orange)' : 'var(--blue)'} eyebrow={t('Friends')} title={title}
      sub={!data.friends.length && !asks ? t('Add each other with a code and see each other\'s lifts.') : null}
      open={{ onClick: () => nav('/friends') }} action={<Icon name="chevronRight" className="chev" />} />
    {data.friends.length > 0 && <div className="fr-home-faces">
      {data.friends.slice(0, 6).map(f => <span key={f.id} className={'fr-face' + (f.summary?.lastWorkout === data.today ? ' live' : '')}>
        <Avatar id={f.user.id} name={f.user.name} size={34} /></span>)}
      {data.friends.length > 6 && <span className="fr-more">+{data.friends.length - 6}</span>}
    </div>}
  </div>
}
