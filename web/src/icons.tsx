import type { CSSProperties } from 'react'
import { ICONS } from './icons.gen'

export type IconName = keyof typeof ICONS

/** 24×24 라인 아이콘(예전 안드로이드 PmIcons 와 같은 경로). */
export function Icon({
  name,
  size = 20,
  color = 'currentColor',
  style,
  label,
}: {
  name: IconName
  size?: number
  color?: string
  style?: CSSProperties
  /** 화면 읽기용 이름. 없으면 장식으로 숨깁니다. */
  label?: string
}) {
  const def: { w?: number; p?: string[]; f?: string[] } = ICONS[name]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{ flex: 'none', display: 'block', ...style }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {def.f?.map((d, i) => <path key={'f' + i} d={d} fill={color} />)}
      {def.p?.map((d, i) => (
        <path key={'p' + i} d={d} fill="none" stroke={color} strokeWidth={def.w} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  )
}
