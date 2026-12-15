// xquest addition: photos of a meal (api/nutrition: day.meals[<meal>].photos). The picking is the
// app's own (useMediaPicker: re-encoded on the device, metadata gone, hashed, kept in the local
// media store); the meal names a photo only once the server has it, so it is sent straight up
// here instead of waiting for the state sync, which knows nothing of the diet log.
import { apiUpload } from './api.js'
import { mediaStore } from './media-store.js'

export const MEAL_PHOTOS_MAX = 6
const PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp']

/** Whether a picked MediaRef can go on a meal: a still photo (not a GIF or a video). */
export const isMealPhoto = m => !!m && m.kind === 'image' && PHOTO_MIMES.includes(m.mime)

/** A stored meal photo as a MediaRef the app's thumbnails and viewers show. */
export const photoRef = p => (p ? { kind: 'image', hash: p.hash, mime: p.mime, size: p.size, width: p.width, height: p.height, at: p.t || 0 } : null)

/** Sends a picked photo to the server (if it is not there yet) and answers what a meal keeps. */
export async function uploadMealPhoto(m, { account } = {}) {
  const rec = await mediaStore.get(m.hash)
  if (rec && rec.pending) {
    await apiUpload('/api/media/' + m.hash, rec.blob, rec.mime || m.mime, { headers: account ? { 'X-OpenGym-Account': String(account) } : null })
    await mediaStore.markSynced(m.hash)
  } else if (!rec) {
    throw Object.assign(new Error('the photo is no longer on this device'), { code: 'missing' })
  }
  return { hash: m.hash, mime: m.mime, size: m.size, width: m.width, height: m.height }
}

/** The meal that fits the time of day: breakfast until 10:30, lunch until 15:00, a snack until
 *  17:00, dinner until 21:30, a snack after. */
export function mealForTime(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60
  if (h >= 4 && h < 10.5) return 'breakfast'
  if (h >= 10.5 && h < 15) return 'lunch'
  if (h >= 17 && h < 21.5) return 'dinner'
  return 'snack'
}
