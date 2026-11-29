// 우리봄 디자인 스펙(예전 안드로이드 앱 ui/theme/Color.kt 와 같은 값)

export const C = {
  CoralPink: '#FF8FA3',
  CoralPress: '#E97A90',
  CoralDeep: '#D45C75',
  CoralText: '#C44C66',
  CoralSoft: '#FFE3E8',
  CoralMist: '#FFE9ED',
  CoralWash: '#FFF4F6',
  CoralBorder: '#FFC7D1',
  DangerRose: '#D9486A',
  DangerText: '#C23F5E',
  DangerBar: '#FF6F8B',
  ButterYellow: '#FFE599',
  ButterSoft: '#FFF3C9',
  ButterText: '#86661A',
  ButterChip: '#FFF0C2',
  ButterChipText: '#9A7516',
  ButterBorder: '#F5E1A6',
  MilkTea: '#E6CCB2',
  MilkTeaSoft: '#F4E6D8',
  MilkTeaText: '#7A5C45',
  SkySoft: '#E6F0FA',
  SkyText: '#3D6C9E',
  FolderGold: '#D4A13A',
  FolderGoldDeep: '#C9992E',
  Cream: '#FFFDF9',
  Ivory: '#FAF6F0',
  Oat: '#F7EEE4',
  Biscuit: '#F2E7DB',
  Sand: '#F0E3D5',
  SandDeep: '#EEDDCB',
  Divider: '#F4ECE2',
  Cocoa: '#4A3A30',
  CocoaDark: '#5A463A',
  CocoaSoft: '#7A6556',
  CocoaMuted: '#8C7462',
  CocoaHint: '#A08877',
  Pebble: '#CDB8A6',
  ViewerBg: '#1E1B18',
  PillGlass: 'rgba(48,41,36,0.72)',
  PillGlassStrong: 'rgba(48,41,36,0.94)',
  ViewerText: '#FFF6EA',
  ViewerMuted: '#C9B6A6',
  Milk: '#FFF6EA',
  BlobPink: '#FFE3E8',
  BlobYellow: '#FFF0C2',
  BlobMilk: '#F1E2D2',
  WarnBg: '#FFF4E5',
  WarnBorder: '#F6D3A6',
  WarnText: '#7A4A12',
  WarnIcon: '#C7771C',
  WarnDeep: '#A2520C',
  ConnectedGreen: '#4E8A5B',
  ConnectedDot: '#6CC07E',
  HolidayRed: '#C6475F',
} as const

/** 일정 막대 · 멤버 색(배경 · 글자 · 띠). */
export type Tint = { bg: string; fg: string; accent: string }

/** 나(하늘). */
export const EventMine: Tint = { bg: '#E3EEFA', fg: '#2F5C8C', accent: '#6E9FD4' }
/** 그 밖(다른 사람이 만들었거나 알 수 없음). */
export const EventShared: Tint = { bg: '#FFE3E8', fg: '#A8364F', accent: '#FF8FA3' }

/** 나를 뺀 그룹 멤버 색(그룹에 넣은 순서대로: 버터 · 민트 · 라벤더 · 피치). */
export const MemberPalette: Tint[] = [
  { bg: '#FFF1C4', fg: '#7A5A0E', accent: '#E2B33C' },
  { bg: '#DDF3E6', fg: '#2E6B47', accent: '#5FB585' },
  { bg: '#ECE4FA', fg: '#5B3F8C', accent: '#9B7BD4' },
  { bg: '#FFE6D6', fg: '#8A4520', accent: '#EE9A64' },
]

/** 나를 뺀 [index] 번째 멤버의 색. */
export function memberTint(index: number): Tint {
  const n = MemberPalette.length
  return MemberPalette[((index % n) + n) % n]
}

/** 폴더 카드 일러스트 커버 색(배경 · 전경 · 진한 색). */
export const FolderTints = [
  { bg: '#FFE9ED', fg: '#FF8FA3', deep: '#FFC2CE' },
  { bg: '#FFF6D6', fg: '#F2C94C', deep: '#FFE599' },
  { bg: '#F7ECE1', fg: '#D4B08C', deep: '#E6CCB2' },
]

/** 사진 진하기 0(없음) ~ 4(많음). 일정 달력의 사진 표시 색. */
export function levelColor(level: number): string {
  switch (level) {
    case 0: return '#F3EAE0'
    case 1: return '#FFD9E0'
    case 2: return '#FFB3C2'
    case 3: return C.CoralPink
    default: return C.CoralDeep
  }
}

/** 사진 진하기 기준: 1~2장 · 3~5장 · 6~9장 · 10장 이상. */
export function levelOf(count: number): number {
  return [1, 3, 6, 10].filter((n) => count >= n).length
}

/** 글꼴 단축: 제목 · 버튼은 Jua, 본문은 Gowun Dodum(안드로이드 jua() · body() 와 같은 크기). */
export function jua(size: number, lineHeight?: number): React.CSSProperties {
  return { fontFamily: 'Jua, sans-serif', fontSize: size, lineHeight: lineHeight ?? 'normal', fontWeight: 400 }
}

export function body(size: number, lineHeight?: number, bold = false): React.CSSProperties {
  return { fontFamily: '"Gowun Dodum", sans-serif', fontSize: size, lineHeight: lineHeight ?? 'normal', fontWeight: bold ? 700 : 400 }
}

export function mono(size: number): React.CSSProperties {
  return { fontFamily: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace', fontSize: size }
}
