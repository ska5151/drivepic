/**
 * 여러 파일을 zip 하나로 묶습니다(압축 없이 담기만: 사진 · 동영상은 이미 압축돼 있어 줄지 않고 빠름).
 * 받은 파일(Blob)은 그대로 두고 앞뒤 머리만 덧붙여 Blob 을 만들어, 큰 파일도 한 번 더 복사하지 않습니다.
 * zip64 는 쓰지 않으니 묶음 하나는 4GB · 65,535개 아래여야 합니다(ZIP_PART_BYTES 로 나눠 받음).
 */

/** 묶음 하나의 최대 크기. 넘으면 다음 zip 으로 나눕니다(브라우저 메모리 · zip 4GB 한계). */
export const ZIP_PART_BYTES = 1024 ** 3
export const ZIP_PART_FILES = 1000

let table: Uint32Array | null = null

/** CRC-32(zip · PNG 와 같은 다항식 0xEDB88320). */
export function crc32(data: Uint8Array, crc = 0): number {
  if (!table) {
    table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
  }
  let c = ~crc >>> 0
  for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}

/** 같은 이름이 여럿이면 "이름 (2).jpg" 처럼 겹치지 않게 바꿉니다. 폴더 구분자 · 쓸 수 없는 글자는 바꿉니다. */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((raw) => {
    const clean = (raw || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'file'
    const dot = clean.lastIndexOf('.')
    const [base, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, '']
    let name = clean
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i})${ext}`
    used.add(name.toLowerCase())
    return name
  })
}

/** 날짜 → MS-DOS 시각 · 날짜(zip 머리에 넣는 형식, 1980년 이전은 1980년으로). */
function dosTime(d: Date): [number, number] {
  const y = Math.max(1980, d.getFullYear())
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)
  const date = ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return [time, date]
}

export type ZipEntry = { name: string; data: Blob; crc: number; time: Date }

/** 파일 하나의 zip 항목(CRC 를 계산해 둠). */
export async function zipEntry(name: string, data: Blob, time = new Date()): Promise<ZipEntry> {
  return { name, data, crc: crc32(new Uint8Array(await data.arrayBuffer())), time }
}

/** 항목들을 zip Blob 으로(이름은 UTF-8 표시를 켜 한글 이름이 깨지지 않게). */
export function buildZip(entries: ZipEntry[]): Blob {
  const enc = new TextEncoder()
  const parts: BlobPart[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const e of entries) {
    const name = enc.encode(e.name)
    const size = e.data.size
    const [time, date] = dosTime(e.time)
    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true) // 로컬 파일 머리
    lv.setUint16(4, 20, true) // 풀 때 필요한 버전 2.0
    lv.setUint16(6, 0x0800, true) // 이름이 UTF-8
    lv.setUint16(8, 0, true) // 압축 없음(stored)
    lv.setUint16(10, time, true)
    lv.setUint16(12, date, true)
    lv.setUint32(14, e.crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, name.length, true)
    lv.setUint16(28, 0, true)
    local.set(name, 30)
    parts.push(local, e.data)

    const cd = new Uint8Array(46 + name.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true) // 중앙 디렉터리 항목
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, time, true)
    cv.setUint16(14, date, true)
    cv.setUint32(16, e.crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    cd.set(name, 46)
    central.push(cd)
    offset += local.length + size
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true) // 끝 머리
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, offset, true)
  return new Blob([...parts, ...central, end], { type: 'application/zip' })
}

/** 파일 크기로 묶음을 나눕니다(하나가 ZIP_PART_BYTES · ZIP_PART_FILES 를 넘지 않게, 순서 유지). */
export function splitParts<T>(items: T[], sizeOf: (x: T) => number, maxBytes = ZIP_PART_BYTES, maxFiles = ZIP_PART_FILES): T[][] {
  const out: T[][] = []
  let cur: T[] = []
  let bytes = 0
  for (const x of items) {
    const n = sizeOf(x)
    if (cur.length && (bytes + n > maxBytes || cur.length >= maxFiles)) { out.push(cur); cur = []; bytes = 0 }
    cur.push(x)
    bytes += n
  }
  if (cur.length) out.push(cur)
  return out
}
