// xquest: Liftboard's own videos on YouTube (youtube.com/@Liftboard), linked where people set up.
// Plain links that open YouTube; nothing is embedded or loaded until tapped. The offline build
// (lib/build-caps.js) has no network, so it shows none.
import { offlineBuild } from './build-caps.js'

export const LIFTBOARD_CHANNEL = 'https://www.youtube.com/@Liftboard'
/** "How to set up Liftboard: from first visit to logging with Claude" */
export const SETUP_VIDEO = 'https://youtu.be/5tJCYzPQV5g'

export const videosShown = () => !offlineBuild()
export const openVideo = url => window.open(url, '_blank', 'noopener')
