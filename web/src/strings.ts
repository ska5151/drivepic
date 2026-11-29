import { S as GEN } from './strings.gen'
import { W } from './strings.web'

const S = { ...GEN, ...W }

export type StrKey = keyof typeof S

/**
 * 화면 문구(예전 안드로이드 앱 strings.xml 과 같은 키 · 같은 문구).
 * `%1$s` · `%2$d` · `%s` · `%d` · `%,d`(천 단위 쉼표) 자리에 [args] 를 차례로 넣습니다.
 */
export function t(key: StrKey, ...args: (string | number)[]): string {
  const template: string = S[key]
  let auto = 0
  return template
    .replace(/%(?:(\d+)\$)?(,?)(\.\d+)?([sdf])/g, (_m, idx: string | undefined, comma: string, prec: string | undefined, type: string) => {
      const i = idx ? Number(idx) - 1 : auto++
      const v = args[i]
      if (v === undefined) return ''
      if (typeof v === 'number') {
        if (type === 'f') return v.toFixed(prec ? Number(prec.slice(1)) : 1)
        if (type === 'd') return comma ? v.toLocaleString('ko-KR') : String(Math.trunc(v))
      }
      return String(v)
    })
    .replace(/%%/g, '%')
}
