export function Brand({ size = 'lg' }: { size?: 'lg' | 'sm' }) {
  return (
    <div className={`brand brand--${size}`}>
      <span className="brand__name">RIVOLI</span>
      <span className="brand__sub">POS</span>
    </div>
  )
}
