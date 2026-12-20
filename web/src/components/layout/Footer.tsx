import Link from 'next/link'
import { Icon } from '../ui/Icon'
import { BrandMark } from './BrandMark'
import s from './layout.module.css'

const COLUMNS = [
  { title: '고객 지원', links: [['/help/faq', '자주 묻는 질문'], ['/help/notices', '공지사항'], ['/my/support', '1:1 문의']] },
  { title: '혜택', links: [['/events', '이벤트'], ['/my/coupons', '쿠폰'], ['/my/membership', '멤버십']] },
  { title: '정책', links: [['/help/faq#terms', '이용약관'], ['/help/faq#privacy', '개인정보 처리방침'], ['/help/faq#a11y', '접근성']] },
] as const

export function Footer() {
  return (
    <footer className={s.footer}>
      <div className={s.footerInner}>
        <div className={s.footerTop}>
          <div className={s.cs}>
            <span className={s.csLabel}>고객센터</span>
            <span className={s.csTel}>1588-0000</span>
            <span>평일 09:00–18:00 · 점심 12:00–13:00 (예시 번호)</span>
          </div>
          <nav className={s.cols} aria-label="사이트 안내">
            {COLUMNS.map((c) => (
              <div key={c.title} className={s.col}>
                <span className={s.colTitle}>{c.title}</span>
                {c.links.map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}
              </div>
            ))}
          </nav>
        </div>
        <details className={s.bizToggle}>
          <summary>사업자 정보<Icon name="chevron" size={14} /></summary>
          <p className={s.biz}>
            상호 O2O Travel(가칭) · 포트폴리오용 데모 서비스로 실제 예약·결제가 이뤄지지 않아요.<br />
            사업자등록번호, 통신판매업 신고번호, 관광사업 등록번호는 실제 서비스 출시 때 표시해요.<br />
            O2O Travel은 통신판매중개자로서 숙소·항공·기차 상품의 거래 당사자가 아니에요. 상품 정보와 거래 책임은 각 판매자에게 있어요.
          </p>
        </details>
        <div className={s.legal}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><BrandMark size={18} /><strong>O2O Travel</strong></span>
          <span>© 2026 O2O Travel (가칭). Portfolio demo.</span>
        </div>
      </div>
    </footer>
  )
}
