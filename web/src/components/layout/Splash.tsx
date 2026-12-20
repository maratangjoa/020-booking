import { BrandMark } from './BrandMark'
import s from './splash.module.css'

// Decides before first paint, so returning visitors in the same tab never see a flash. Skipped under reduced motion.
const DECIDE = `try{if(!sessionStorage.getItem('o2o.splash')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){document.documentElement.dataset.splash='1';sessionStorage.setItem('o2o.splash','1');setTimeout(function(){delete document.documentElement.dataset.splash},1700)}}catch(e){}`

/** First-visit splash (Emil rule: rare moments may carry delight; frequent ones never do). */
export function Splash() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: DECIDE }} />
      <div className={s.splash} aria-hidden="true">
        <span className={s.mark}><BrandMark size={84} /></span>
        <span className={s.word}>O2O Travel</span>
        <span className={s.tag}>세금까지 포함한 가격으로, 한 번에</span>
      </div>
    </>
  )
}
