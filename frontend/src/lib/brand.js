// xquest: this fork's name and address. Upstream says "openGym" in its copy; i18n-core's t()
// swaps the word for BRAND at run time (main.jsx calls _setBrand), so every screen and language
// says Liftboard without touching hundreds of strings, and upstream merges stay clean.
export const BRAND = 'Liftboard'
// The beta (dev.liftboard.xquest.dev) says so wherever the name is written: the copy says
// "Liftboard Beta" (BRAND_SHOWN, what t() swaps in) and the logo carries a Beta pill.
export const IS_BETA = typeof location !== 'undefined' && /^dev\./.test(location.hostname || '')
export const BRAND_SHOWN = IS_BETA ? BRAND + ' Beta' : BRAND
if (IS_BETA && typeof document !== 'undefined' && !/Beta/.test(document.title)) document.title = document.title.replace(/^Liftboard/, BRAND_SHOWN)
export const BRAND_SITE = 'liftboard.xquest.dev'
// The source of exactly what runs at BRAND_SITE (AGPL v3 §13: users of a modified version served
// over a network are offered its source). Linked from Settings → About and the landing page.
export const SOURCE_URL = 'https://github.com/XQuestCode/liftboard'
export const UPSTREAM_URL = 'https://github.com/DuarteSantos8/openGym'

// The Liftboard community on Discord (a permanent invite to #welcome). Landing footer, Settings → About.
export const DISCORD_URL = 'https://discord.gg/5zGUgKpjDf'
export const PRIVACY_URL = '/legal/privacy.html'
export const TERMS_URL = '/legal/terms.html'
