import { describe, it, expect, afterEach } from 'vitest'
import { t, _setBrand } from './i18n-core'

afterEach(() => _setBrand('Liftboard'))
describe('the beta says Liftboard Beta wherever the name is written', () => {
  it('swaps openGym and Liftboard for the beta name, once', () => {
    _setBrand('Liftboard Beta')
    expect(t('Welcome to openGym')).toBe('Welcome to Liftboard Beta')
    expect(t('Add Liftboard to Claude')).toBe('Add Liftboard Beta to Claude')
    expect(t('Liftboard Beta is here')).toBe('Liftboard Beta is here')
  })
  it('leaves the live name alone', () => {
    _setBrand('Liftboard')
    expect(t('Add Liftboard to Claude')).toBe('Add Liftboard to Claude')
    expect(t('Welcome to openGym')).toBe('Welcome to Liftboard')
  })
})
