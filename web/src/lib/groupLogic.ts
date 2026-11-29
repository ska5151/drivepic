/** 그룹 저장 때 앨범 · 캘린더를 바꿨는지(순수 계산, 단위 테스트로 확인). */

export type Choice = { kind: 'New' } | { kind: 'Existing'; id: string }

/**
 * 앨범 · 캘린더가 바뀌었는지. "새로 만들기"는 늘 바뀐 것입니다(새로 만들어 멤버 모두에게 공유해야 함).
 * 바뀌었으면 멤버 모두에게, 그대로면 새로 넣은 멤버에게만 권한을 줍니다.
 */
export function resourceChanged(choice: Choice, currentId: string | undefined): boolean {
  return choice.kind === 'New' || choice.id !== currentId
}

/** 권한을 줄 이메일: 바뀌었으면 멤버 모두, 그대로면 새로 넣은 멤버만. */
export function grantTargets(changed: boolean, allMembers: string[], added: string[]): string[] {
  return changed ? allMembers : added
}
