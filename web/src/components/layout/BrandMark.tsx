/** The product mark: a paper plane in a rounded square. Placeholder brand, not any real company's logo. */
export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--brand)" />
      <path d="M8 17.2 24.5 9.5l-4.2 13.6-3.6-4.8-4.5 2.2.9-4.6z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}
