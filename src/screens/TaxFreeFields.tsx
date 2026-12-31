// 면세 표시 칸 — 영수증 확인(S7)과 지출 입력(S6)이 같이 쓴다. 켜면 여권 주인과 환급 등록 여부를 고른다 (F-31, D-154)
import type { Traveler } from '../db/schema.ts'
import type { TaxFreeForm } from '../expense/taxFree.ts'

export function TaxFreeFields({
  value,
  travelers,
  defaultPassport,
  suggested = false,
  onChange,
}: {
  value: TaxFreeForm | null
  travelers: readonly Traveler[]
  /** 켤 때 처음 고르는 여권 주인. 보통 낸 사람 */
  defaultPassport: string
  /** 영수증 글에서 면세 문구를 읽었다. 켜는 것은 사용자가 한다 */
  suggested?: boolean
  onChange: (value: TaxFreeForm | null) => void
}): React.JSX.Element {
  return (
    <div className="tax-free-fields">
      <label className="check-row">
        <input type="checkbox" checked={value !== null} onChange={(e) => onChange(e.target.checked ? { passport: defaultPassport, registered: false } : null)} />
        <span>
          면세로 샀어요 <span className="sub">{suggested && value === null ? '영수증에 면세라는 글이 있어요' : '출국 날 확인 목록에 모여요'}</span>
        </span>
      </label>
      {value !== null && (
        <div className="tax-free-detail">
          {travelers.length > 1 && (
            <div className="choice-chips" role="radiogroup" aria-label="여권 주인">
              {travelers.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={value.passport === t.id} className="choice-chip" onClick={() => onChange({ ...value, passport: t.id })}>
                  {t.name} 여권
                </button>
              ))}
            </div>
          )}
          <label className="check-row">
            <input type="checkbox" checked={value.registered} onChange={(e) => onChange({ ...value, registered: e.target.checked })} />
            <span>
              환급 등록했어요 <span className="sub">받을 방법을 정했으면</span>
            </span>
          </label>
        </div>
      )}
    </div>
  )
}
