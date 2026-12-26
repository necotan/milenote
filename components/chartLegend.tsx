import type { ReactElement } from "react"

export const renderGridLegend = (formatLabel: (value: string) => ReactElement) => {
  const GridLegend = ({ payload }: { payload?: readonly { value?: string | number; color?: string }[] }) => (
    <ul
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(70px, max-content))',
        justifyContent: 'center',
        gap: '8px 20px',
        listStyle: 'none',
        margin: 0,
        padding: '20px 16px 12px',
      }}
    >
      {payload?.map((entry, index) => (
        <li key={`legend-${index}`} className="flex items-center gap-1.5">
          <span
            className="inline-block shrink-0 rounded-full"
            style={{ width: 8, height: 8, backgroundColor: entry.color }}
          />
          {formatLabel(String(entry.value))}
        </li>
      ))}
    </ul>
  )
  return GridLegend
}
