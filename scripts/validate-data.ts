// 데이터 파일 검증 — 로캘 팩을 schema.json 으로, 그 밖의 데이터 파일은 JSON 문법만 본다.
// data-writer 서브에이전트가 작성 후 이걸 돌린다 (npm run validate:data)
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import Ajv from 'ajv'

const ROOT = join(import.meta.dirname, '..')
const LOCALE_DIR = join(ROOT, 'src', 'ocr', 'locale')
const DATA_DIR = join(ROOT, 'src', 'data')

export interface Pack {
  file: string
  json: unknown
}

/**
 * 스키마만으로는 못 보는 것을 본다.
 * ① 팩 id 가 파일명과 같아야 한다 — 파일명으로 팩을 찾는다
 * ② 한 나라를 두 팩이 claim 하면 여행 국가로 팩을 고를 수 없다
 */
export function crossCheck(packs: readonly Pack[]): string[] {
  const errors: string[] = []
  const owner = new Map<string, string>()
  for (const { file, json } of packs) {
    const pack = json as { id?: unknown; countries?: unknown }
    const stem = file.replace(/\.json$/, '')
    if (pack.id !== stem) errors.push(`${file}: id 가 "${String(pack.id)}" 인데 파일명은 "${stem}" 이다`)
    if (!Array.isArray(pack.countries)) continue
    for (const country of pack.countries as unknown[]) {
      const code = String(country)
      const taken = owner.get(code)
      if (taken !== undefined) errors.push(`${file}: 나라 ${code} 를 ${taken} 가 이미 맡고 있다`)
      else owner.set(code, file)
    }
  }
  return errors
}

function main(): void {
  const schema = JSON.parse(readFileSync(join(LOCALE_DIR, 'schema.json'), 'utf8')) as object
  const ajv = new Ajv({ allErrors: true, strict: false })
  const validate = ajv.compile(schema)

  const files = existsSync(LOCALE_DIR)
    ? readdirSync(LOCALE_DIR).filter((f) => f.endsWith('.json') && f !== 'schema.json')
    : []
  const packs: Pack[] = []
  const errors: string[] = []

  for (const file of files) {
    let json: unknown
    try {
      json = JSON.parse(readFileSync(join(LOCALE_DIR, file), 'utf8'))
    } catch (e) {
      errors.push(`${file}: JSON 문법 — ${e instanceof Error ? e.message : String(e)}`)
      continue
    }
    packs.push({ file, json })
    if (!validate(json)) {
      for (const err of validate.errors ?? []) {
        errors.push(`${file}: ${err.instancePath || '/'} ${err.message ?? ''}`)
      }
    }
  }
  errors.push(...crossCheck(packs))

  // 분류·가게명 사전은 아직 스키마가 없다. 문법만 본다 (단계 2·4 에서 스키마를 붙인다)
  const dataFiles = existsSync(DATA_DIR) ? readdirSync(DATA_DIR).filter((f) => f.endsWith('.json')) : []
  for (const file of dataFiles) {
    try {
      JSON.parse(readFileSync(join(DATA_DIR, file), 'utf8'))
    } catch (e) {
      errors.push(`src/data/${file}: JSON 문법 — ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  console.log(`로캘 팩 ${files.length}개, 데이터 파일 ${dataFiles.length}개 검사`)
  if (errors.length > 0) {
    for (const line of errors) console.error(`  ✗ ${line}`)
    console.error(`\n${errors.length}건 실패`)
    process.exitCode = 1
    return
  }
  console.log('문제 없음')
}

if (process.argv[1] !== undefined && import.meta.filename === process.argv[1]) main()
