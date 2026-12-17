// xquest addition: read one product barcode for the meal sheet. The app build uses ML Kit's own
// scanner; the web (and F-Droid) opens CameraScan in a sheet, as the gym check-in does.
import { useUI } from '../store/useUI.js'
import { t } from './i18n.js'
import { scanCode, webScanner, MODULE_MISSING } from './scan.js'
import CameraScan from '../components/CameraScan.jsx'

const ui = () => useUI.getState()
const camera = () => new Promise(resolve => {
  ui().openSheet(close => <CameraScan importPhoto onImportError={msg => ui().toast(msg)}
    onCancel={() => { close(); resolve(null) }} onFound={code => { close(); resolve(code?.value || null) }} />)
})

/** → the digits under the bars, or null if the user backed out. Errors are toasted here. */
export async function scanBarcode() {
  if (await webScanner()) return camera()
  try { return (await scanCode())?.value || null }
  catch (e) {
    if (e?.message === MODULE_MISSING) return camera()
    const m = String(e?.message)
    ui().toast(m === 'permission-denied' ? t('Camera permission is needed to scan. Enable it in Settings.')
      : m === 'unsupported' ? t('Scanning is not available on this device.') : t('Could not start the scanner'))
    return null
  }
}
