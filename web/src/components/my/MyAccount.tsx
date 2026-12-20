'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { tabOf } from '@/lib/booking/status'
import { bookingsStore, couponsStore, knownAccountsStore, notifyStore, pointBalance, pointsStore, sessionStore, signOut, wishlistStore } from '@/lib/stores'
import { PROVIDERS, type Provider } from '@/mocks/member'
import { FAQ } from '@/mocks/content'
import { ProviderLogo } from '../auth/ProviderLogo'
import { useToday } from '../useToday'
import { BottomSheet } from '../ui/BottomSheet'
import { Icon } from '../ui/Icon'
import { PageBar } from '../ui/PageBar'
import { RequireAuth } from '../ui/RequireAuth'
import { toast } from '../ui/toast'
import ui from '../ui/ui.module.css'
import s from './my.module.css'

const MESSAGE_MIN = 10
const MESSAGE_MAX = 1000
const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '-')

function Shell({ title, purpose, children }: { title: string; purpose: string; children: ReactNode }) {
  return (
    <>
      <PageBar title={title} fallback="/my" />
      <div className={`${ui.page} ${ui.narrow}`}><RequireAuth purpose={purpose}>{children}</RequireAuth></div>
    </>
  )
}

/* ---------- Profile ---------- */
export function ProfilePage() {
  return <Shell title="회원정보" purpose="회원정보는 로그인 후 볼 수 있어요."><Profile /></Shell>
}
function Profile() {
  const session = sessionStore.use()
  if (!session) return null
  return (
    <div className={ui.stackLg} style={{ paddingTop: 8 }}>
      <dl className={ui.list}>
        <div className={ui.row}><dt className={ui.rowMain}><span className={ui.rowSub}>이름</span><span className={ui.rowTitle}>{session.name}</span></dt></div>
        <div className={ui.row}><dt className={ui.rowMain}><span className={ui.rowSub}>이메일 (소셜 계정에서 받은 정보)</span><span className={ui.rowTitle}>{session.email}</span></dt></div>
        <div className={ui.row}><dt className={ui.rowMain}><span className={ui.rowSub}>회원번호</span><span className={ui.rowTitle}>{session.memberId}</span></dt></div>
      </dl>
      <p className={ui.caption}>이름과 이메일은 로그인한 소셜 계정에서 가져와요. 예약자 정보는 예약할 때마다 따로 입력해요.</p>
      <Link href="/my/login-methods" className={`${ui.btn} ${ui.secondary} ${ui.lg}`}>로그인 계정 관리</Link>
    </div>
  )
}

/* ---------- Login methods ---------- */
export function LoginMethodsPage() {
  return <Shell title="로그인 계정" purpose="연결된 계정은 로그인 후 관리할 수 있어요."><LoginMethods /></Shell>
}
function LoginMethods() {
  const session = sessionStore.use()
  const [busy, setBusy] = useState<Provider | null>(null)
  if (!session) return null
  const linked = new Set(session.providers.map((p) => p.id))
  const link = (id: Provider) => {
    setBusy(id)
    // shortcut: stands in for an OIDC round trip that proves ownership of the new account before linking.
    window.setTimeout(() => {
      sessionStore.set((cur) => (cur ? { ...cur, providers: [...cur.providers, { id, linkedAt: new Date().toISOString() }] } : cur))
      setBusy(null)
      toast('계정을 연결했어요')
    }, 900)
  }
  const unlink = (id: Provider) => {
    if (linked.size <= 1) return
    sessionStore.set((cur) => (cur ? { ...cur, providers: cur.providers.filter((p) => p.id !== id) } : cur))
    toast('연결을 해제했어요')
  }
  return (
    <div className={ui.stackLg} style={{ paddingTop: 8 }}>
      <p className={ui.sub}>이메일이 같아도 계정을 자동으로 합치지 않아요. 연결하려면 그 계정으로 한 번 더 로그인해 주세요.</p>
      <ul className={ui.list}>
        {PROVIDERS.map((p) => {
          const on = linked.has(p.id)
          const since = session.providers.find((x) => x.id === p.id)?.linkedAt
          return (
            <li key={p.id} className={ui.row}>
              <span className={s.providerBadge} data-p={p.id}><ProviderLogo id={p.id} size={16} /></span>
              <span className={ui.rowMain}><span className={ui.rowTitle}>{p.label}</span><span className={ui.rowSub}>{on ? `${fmtDate(since ?? '')} 연결` : '연결 안 됨'}</span></span>
              {on ? (
                <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.sm}`} disabled={linked.size <= 1} onClick={() => unlink(p.id)}
                  aria-describedby={linked.size <= 1 ? 'last-provider' : undefined}>해제</button>
              ) : (
                <button type="button" className={`${ui.btn} ${ui.secondary} ${ui.sm}`} disabled={busy !== null} aria-busy={busy === p.id} onClick={() => link(p.id)}>
                  {busy === p.id ? <span className={ui.spinner} style={{ width: 16, height: 16, borderWidth: 2 }} aria-label="연결 중" /> : '연결'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {linked.size <= 1 && <p className={ui.caption} id="last-provider">로그인 수단이 하나뿐이면 해제할 수 없어요. 해제하면 다시 로그인할 수 없어요.</p>}
    </div>
  )
}

/* ---------- Notifications ---------- */
export function NotificationsPage() {
  return <Shell title="알림 설정" purpose="알림 설정은 로그인 후 바꿀 수 있어요."><Notifications /></Shell>
}
function Notifications() {
  const pref = notifyStore.use()
  const setMarketing = (on: boolean) => {
    const at = new Date().toISOString()
    notifyStore.set({ ...pref, marketing: on, changedAt: at })
    sessionStore.set((cur) => (cur ? { ...cur, marketingOptIn: on, marketingChangedAt: at } : cur))
    // The law requires telling the member the date and result of a consent change.
    toast(`${fmtDate(at)} 마케팅 수신에 ${on ? '동의' : '거부'}했어요`)
  }
  return (
    <div className={ui.stackLg} style={{ paddingTop: 8 }}>
      <ul className={ui.list}>
        <li className={ui.row}>
          <span className={ui.rowMain}><span className={ui.rowTitle}>예약·결제 알림</span><span className={ui.rowSub}>예약 확정, 일정 변경, 취소·환불 안내는 꼭 보내드려요.</span></span>
          <input type="checkbox" className={s.toggle} checked disabled aria-label="예약·결제 알림 (필수)" />
        </li>
        <li className={ui.row}>
          <label className={ui.rowMain} htmlFor="mk"><span className={ui.rowTitle}>혜택·이벤트 알림 (선택)</span>
            <span className={ui.rowSub}>{pref.changedAt ? `${fmtDate(pref.changedAt)} ${pref.marketing ? '동의' : '거부'}` : '할인 쿠폰과 특가 소식을 보내드려요.'}</span></label>
          <input id="mk" type="checkbox" role="switch" className={s.toggle} checked={pref.marketing} onChange={(e) => setMarketing(e.target.checked)} />
        </li>
      </ul>
      <p className={ui.caption}>야간(21시~8시) 광고성 알림은 따로 동의한 경우에만 보내요.</p>
    </div>
  )
}

/* ---------- Withdrawal ---------- */
export function WithdrawalPage() {
  return <Shell title="회원 탈퇴" purpose="탈퇴는 본인 확인 후 진행할 수 있어요."><Withdrawal /></Shell>
}
function Withdrawal() {
  const router = useRouter()
  const today = useToday()
  const session = sessionStore.use()
  const upcoming = bookingsStore.use().filter((b) => tabOf(b, today) === 'upcoming')
  const points = pointBalance(pointsStore.use())
  const coupons = couponsStore.use().filter((c) => !c.usedAt).length
  const [agreed, setAgreed] = useState(false)
  const [verified, setVerified] = useState(false)
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  if (!session) return null
  const blocked = upcoming.length > 0
  const reauth = () => window.setTimeout(() => { setVerified(true); toast('본인 확인을 마쳤어요') }, 700)
  const confirm = () => {
    // shortcut: the server deletes or anonymises member data per the retention policy; this demo just clears local data.
    bookingsStore.set([])
    couponsStore.set([])
    pointsStore.set([])
    wishlistStore.set([])
    const linked = new Set(session.providers.map((p) => `demo-${p.id}`))
    knownAccountsStore.set((l) => l.filter((x) => !linked.has(x)))
    signOut()
    router.replace('/')
    toast('탈퇴가 완료됐어요. 그동안 고마웠어요')
  }
  return (
    <div className={ui.stackLg} style={{ paddingTop: 8 }}>
      <h1 className={ui.title}>탈퇴하기 전에 확인해 주세요</h1>
      <ul className={ui.list}>
        <li className={ui.row}><span className={ui.rowMain}><span className={ui.rowTitle}>진행 중인 예약 {upcoming.length}건</span><span className={ui.rowSub}>{blocked ? '이용 완료 또는 취소 후 탈퇴할 수 있어요.' : '없어요'}</span></span></li>
        <li className={ui.row}><span className={ui.rowMain}><span className={ui.rowTitle}>적립금 {points.toLocaleString('ko-KR')}원 · 쿠폰 {coupons}장</span><span className={ui.rowSub}>탈퇴하면 모두 사라지고 되돌릴 수 없어요.</span></span></li>
        <li className={ui.row}><span className={ui.rowMain}><span className={ui.rowTitle}>예약·결제 기록</span><span className={ui.rowSub}>전자상거래법에 따라 5년간 분리 보관 후 삭제해요.</span></span></li>
      </ul>
      {blocked ? (
        <Link href="/my/bookings" className={`${ui.btn} ${ui.secondary} ${ui.lg}`}>예약 내역 보기</Link>
      ) : (
        <>
          <label className={ui.cluster} style={{ gap: 10 }}>
            <input type="checkbox" className={ui.check} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>위 내용을 모두 확인했어요</span>
          </label>
          {verified
            ? <p className={ui.cluster} style={{ color: 'var(--success)' }}><Icon name="check" size={18} /> 본인 확인 완료</p>
            : <button type="button" className={`${ui.btn} ${ui.secondary} ${ui.lg}`} onClick={reauth}>소셜 계정으로 본인 확인</button>}
          <button type="button" className={`${ui.btn} ${ui.danger} ${ui.lg}`} disabled={!agreed || !verified} onClick={() => setIsSheetOpen(true)}>탈퇴하기</button>
        </>
      )}
      <BottomSheet open={isSheetOpen} title="정말 탈퇴할까요?" onClose={() => setIsSheetOpen(false)}>
        <p className={ui.sub}>적립금과 쿠폰이 사라지고, 같은 계정으로 다시 가입해도 복구되지 않아요.</p>
        <button type="button" className={`${ui.btn} ${ui.danger} ${ui.lg} ${ui.block}`} onClick={confirm}>탈퇴할게요</button>
        <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.lg} ${ui.block}`} onClick={() => setIsSheetOpen(false)}>더 써볼게요</button>
      </BottomSheet>
    </div>
  )
}

/* ---------- Support ---------- */
const TOPICS = ['예약·결제', '취소·환불', '회원·계정', '기타'] as const

export function SupportPage() {
  return <Shell title="문의·도움" purpose="1:1 문의는 로그인 후 남길 수 있어요."><Support /></Shell>
}
function Support() {
  const sp = useSearchParams()
  const bookings = bookingsStore.use()
  const fromUrl = sp.get('booking') ?? ''
  const [bookingId, setBookingId] = useState(bookings.some((b) => b.id === fromUrl) ? fromUrl : '')
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>(fromUrl ? '취소·환불' : '예약·결제')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const text = message.trim()
    if (text.length < MESSAGE_MIN) { setError(`${MESSAGE_MIN}자 이상 적어 주세요.`); document.getElementById('msg')?.focus(); return }
    setError('')
    setSent(true)
    toast('문의를 접수했어요')
  }
  if (sent) {
    return (
      <div className={`${ui.empty} ${ui.reveal}`}>
        <span className={ui.checkCircle}><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
        <p className={ui.strong}>문의를 접수했어요</p>
        <p className={ui.sub}>평일 기준 하루 안에 알림과 이메일로 답변드려요.</p>
        <Link href="/my" className={`${ui.btn} ${ui.secondary}`}>마이로 돌아가기</Link>
      </div>
    )
  }
  return (
    <div className={ui.stackLg} style={{ paddingTop: 8 }}>
      <section className={ui.stack} aria-labelledby="sp-faq">
        <h2 className={ui.sectionTitle} id="sp-faq">먼저 확인해 보세요</h2>
        <ul className={ui.list}>
          {FAQ.slice(0, 3).map((f) => (
            <li key={f.q}><Link href="/help/faq" className={ui.row}><span className={ui.rowMain}><span className={ui.rowTitle}>{f.q}</span></span><Icon name="chevron" size={18} className={ui.rowChevron} /></Link></li>
          ))}
        </ul>
      </section>
      <form className={ui.stack} onSubmit={submit} noValidate aria-labelledby="sp-form">
        <h2 className={ui.sectionTitle} id="sp-form">1:1 문의하기</h2>
        <div className={ui.chipScroller} role="radiogroup" aria-label="문의 유형">
          {TOPICS.map((t) => <button key={t} type="button" role="radio" aria-checked={topic === t} className={ui.chip} onClick={() => setTopic(t)}>{t}</button>)}
        </div>
        <label className={ui.field}>
          <span className={ui.label}>관련 예약 (선택)</span>
          <select className={ui.input} value={bookingId} onChange={(e) => setBookingId(e.target.value)}>
            <option value="">선택 안 함</option>
            {bookings.map((b) => <option key={b.id} value={b.id}>{b.id} · {b.title}</option>)}
          </select>
        </label>
        <label className={ui.field}>
          <span className={ui.label}>내용</span>
          <textarea id="msg" className={ui.input} rows={6} maxLength={MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)}
            aria-invalid={error ? true : undefined} aria-describedby="msg-help" style={{ height: 'auto', paddingBlock: 12, resize: 'vertical' }}
            placeholder="어떤 점이 불편하셨는지 알려 주세요. 카드번호·여권번호는 적지 마세요." />
          <span id="msg-help" className={error ? ui.error : ui.caption} role={error ? 'alert' : undefined}>{error || `${message.length} / ${MESSAGE_MAX}`}</span>
        </label>
        <button type="submit" className={`${ui.btn} ${ui.primary} ${ui.lg}`}>문의 보내기</button>
      </form>
    </div>
  )
}
