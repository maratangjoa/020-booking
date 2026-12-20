'use client'

import { useId, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { messages } from '@/i18n/ko'
import { addDays, daysBetween } from '@/lib/dates'
import { formatShortDate } from '@/lib/format'
import { placesFor, resolvePlace } from '@/mocks/places'
import { CABIN_CLASSES, LIMITS, needsEndDate, needsOrigin, TRIP_TYPES, type CabinClass, type FieldName, type SearchDraft } from '@/lib/search/types'
import { useToday } from '../useToday'
import { GuestsField } from './GuestsField'
import { recentStore, useRecentSearches } from './recentStore'
import { Icon } from '../ui/Icon'
import { useSearchForm, type SearchForm } from './useSearchForm'

const t = messages.search

type Props = {
  styles: Readonly<Record<string, string>>
  /** Direction-specific preview above the submit button. */
  summary?: 'route' | 'sentence'
  submitLabel?: ReactNode
  initial?: SearchDraft
}

function recentLabel(d: SearchDraft): string {
  const where = d.type === 'stay' ? d.destination : `${d.origin} → ${d.destination}`
  const when = `${formatShortDate(d.startDate)}${d.endDate ? ` – ${formatShortDate(d.endDate)}` : ''}`
  return `${t.tabs[d.type]} · ${where} · ${when}`
}

function nightsLabel(d: SearchDraft): string | null {
  if (d.type === 'flight' || !d.startDate || !d.endDate) return null
  const n = daysBetween(d.startDate, d.endDate)
  return n > 0 ? t.nights(n) : null
}

export function SearchCard({ styles, summary, submitLabel, initial }: Props) {
  const form = useSearchForm(undefined, initial)
  const recent = useRecentSearches()
  const today = useToday()
  const uid = useId()
  const cx = (key: string) => styles[key] ?? ''
  const { draft } = form

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!delta) return
    const next = TRIP_TYPES[(index + delta + TRIP_TYPES.length) % TRIP_TYPES.length]
    form.setType(next)
    document.getElementById(`${uid}-tab-${next}`)?.focus()
  }

  return (
    <form className={cx('card')} data-type={draft.type} noValidate onSubmit={form.submit} aria-label="여행 검색">
      <div className={cx('tabs')} role="tablist" aria-label={t.tabsLabel}
        style={{ '--idx': TRIP_TYPES.indexOf(draft.type), '--count': TRIP_TYPES.length } as CSSProperties}>
        <span className={cx('tabBar')} aria-hidden="true" />
        {TRIP_TYPES.map((type, i) => (
          <button key={type} type="button" role="tab" id={`${uid}-tab-${type}`} className={cx('tab')}
            aria-selected={draft.type === type} aria-controls={`${uid}-panel`} tabIndex={draft.type === type ? 0 : -1}
            onClick={() => form.setType(type)} onKeyDown={(e) => onTabKey(e, i)}>
            <Icon name={type} size={20} />{t.tabs[type]}
          </button>
        ))}
      </div>

      <div className={cx('panel')} role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${draft.type}`} data-type={draft.type}>
        {draft.type === 'flight' && <TripMode form={form} cx={cx} />}
        <Fields form={form} cx={cx} uid={uid} today={today} />
        {summary && <Summary kind={summary} draft={draft} cx={cx} />}
        <button type="submit" className={cx('submit')}>{submitLabel ?? t.submit}</button>
      </div>

      <p className={cx('srOnly')} role="status" aria-live="polite">{form.errorCount ? t.errorSummary(form.errorCount) : ''}</p>

      {recent.length > 0 && (
        <section className={cx('recent')} aria-labelledby={`${uid}-recent`}>
          <h2 className={cx('recentTitle')} id={`${uid}-recent`}>{t.recent}</h2>
          <ul className={cx('recentList')}>
            {recent.map((r) => {
              const label = recentLabel(r)
              return (
                <li className={cx('chip')} key={JSON.stringify(r)}>
                  <button type="button" className={cx('chipRun')} onClick={() => form.runRecent(r)}>{label}</button>
                  <button type="button" className={cx('chipRemove')} aria-label={t.recentRemove(label)} onClick={() => recentStore.remove(r)}>×</button>
                </li>
              )
            })}
          </ul>
          <button type="button" className={cx('recentClear')} onClick={recentStore.clear}>{t.recentClear}</button>
        </section>
      )}
    </form>
  )
}

function Summary({ kind, draft, cx }: { kind: 'route' | 'sentence'; draft: SearchDraft; cx: (key: string) => string }) {
  const nights = nightsLabel(draft)
  const g = draft.guests
  if (kind === 'route') {
    const code = (name: string) => resolvePlace(draft.type, name)?.iata ?? (name || '···')
    if (!draft.destination && !draft.origin) return null
    const route = draft.type === 'stay' ? draft.destination : `${code(draft.origin)} → ${code(draft.destination)}`
    return (
      <p className={cx('summary')} aria-hidden="true">
        <span className={cx('summaryRoute')}>{route}</span>
        {nights && <span className={cx('summaryMeta')}>{nights}</span>}
      </p>
    )
  }
  if (!draft.destination || !draft.startDate) return null
  const from = draft.type === 'stay' ? '' : `${draft.origin || '출발지'}에서 `
  return (
    <p className={cx('summary')} aria-live="polite">
      {`${from}${draft.destination}, ${formatShortDate(draft.startDate)}부터${nights ? ` ${nights}` : ''} · ${t.adults} ${g.adults}명${g.children ? ` · ${t.children} ${g.children}명` : ''}`}
    </p>
  )
}

type PartProps = { form: SearchForm; cx: (key: string) => string }

function TripMode({ form, cx }: PartProps) {
  const name = useId()
  const set = (roundTrip: boolean) => form.update('roundTrip', roundTrip)
  return (
    <fieldset className={cx('tripMode')}>
      <legend className={cx('srOnly')}>{t.tripMode}</legend>
      {[true, false].map((rt) => (
        <label key={String(rt)} className={cx('tripOption')}>
          <input type="radio" name={name} checked={form.draft.roundTrip === rt} onChange={() => set(rt)} />
          <span>{rt ? t.roundTrip : t.oneWay}</span>
        </label>
      ))}
    </fieldset>
  )
}

type FieldsProps = PartProps & { uid: string; today: string }

function Fields({ form, cx, uid, today }: FieldsProps) {
  const { draft, errors } = form
  const listId = `${uid}-places-${draft.type}`
  const lastDay = today ? addDays(today, LIMITS.maxDaysAhead) : undefined
  const minEnd = draft.startDate ? addDays(draft.startDate, draft.type === 'stay' || draft.type === 'package' ? 1 : 0) : today || undefined

  const text = (name: 'origin' | 'destination', label: string, placeholder: string) => (
    <Field name={name} label={label} error={errors[name]} uid={uid} cx={cx}>
      {(props) => (
        <input {...props} ref={form.register(name)} type="text" list={listId} autoComplete="off" enterKeyHint="next"
          placeholder={placeholder} value={draft[name]} onChange={(e) => form.update(name, e.target.value)} />
      )}
    </Field>
  )

  const date = (name: 'startDate' | 'endDate', label: string, min: string | undefined) => (
    <Field name={name} label={label} error={errors[name]} uid={uid} cx={cx}>
      {(props) => (
        <input {...props} ref={form.register(name)} type="date" min={min} max={lastDay}
          value={draft[name]} onChange={(e) => form.update(name, e.target.value)} />
      )}
    </Field>
  )

  return (
    <div className={cx('fields')}>
      <datalist id={listId}>
        {placesFor(draft.type).map((p) => (
          <option key={p.id} value={p.name}>{`${p.country}${p.iata ? ` · ${p.iata}` : ''}`}</option>
        ))}
      </datalist>
      {needsOrigin(draft.type) && text('origin', t.origin[draft.type], t.originPlaceholder[draft.type])}
      {needsOrigin(draft.type) && (
        <button type="button" className={cx('swap')} data-field="swap" aria-label={t.swap} onClick={form.swap}>⇄</button>
      )}
      {text('destination', t.destination[draft.type], t.destinationPlaceholder[draft.type])}
      {date('startDate', t.startDate[draft.type], today || undefined)}
      {needsEndDate(draft) && date('endDate', t.endDate[draft.type], minEnd)}
      <GuestsField type={draft.type} guests={draft.guests} error={errors.guests} errorId={`${uid}-guests-error`}
        cx={cx} buttonRef={form.register('guests')} onChange={form.setGuests} />
      {draft.type === 'flight' && (
        <div className={cx('field')} data-field="cabin">
          <label className={cx('label')} htmlFor={`${uid}-cabin`}>{t.cabin}</label>
          <select id={`${uid}-cabin`} className={cx('select')} value={draft.cabin}
            onChange={(e) => form.update('cabin', e.target.value as CabinClass)}>
            {CABIN_CLASSES.map((c) => <option key={c} value={c}>{t.cabins[c]}</option>)}
          </select>
        </div>
      )}
    </div>
  )
}

type InputProps = { id: string; className: string; 'aria-invalid': boolean; 'aria-describedby'?: string }
type FieldProps = {
  name: FieldName
  label: string
  error?: string
  uid: string
  cx: (key: string) => string
  children: (props: InputProps) => ReactNode
}

function Field({ name, label, error, uid, cx, children }: FieldProps) {
  const id = `${uid}-${name}`
  return (
    <div className={cx('field')} data-field={name} data-invalid={Boolean(error)}>
      <label className={cx('label')} htmlFor={id}>{label}</label>
      {children({ id, className: cx('input'), 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined })}
      {error && <p className={cx('error')} id={`${id}-error`}>{error}</p>}
    </div>
  )
}
