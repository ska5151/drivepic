// 웹에서만 쓰는 문구(예전 안드로이드 strings.xml 에 없는 것)
export const W = {
  web_auth_not_configured: 'Google 로그인 설정이 아직 없어요.\n.env.local 에 VITE_GOOGLE_CLIENT_ID 를 넣어 주세요.',
  web_downloads: '다운로드',
  web_saved_downloads: '%1$s개를 다운로드 폴더에 저장했어요',
  web_this_device: '이 기기',
  web_add_selected: '고른 파일',
  web_add_pick_desc: '기기에서 사진·동영상을 골라 주세요. 여러 개를 한 번에 고를 수 있어요.',
  web_share_anyone: '링크가 있는 모든 사용자',
  web_pick_date: '날짜 선택',
  web_version: '%1$s 웹 %2$s',
  web_video_failed: '이 동영상을 재생하지 못했어요',
  web_video_failed_desc: '이 브라우저가 지원하지 않는 형식(예: iPhone HEVC)일 수 있어요. ⋯ 메뉴의 저장으로 받아서 볼 수 있어요.',
  web_upload_skipped: '사진·동영상이 아닌 파일 %1$s개는 빼고 올려요',
  // 웹에는 앱 잠금이 없어 "보기 · 보안" 대신
  settings_section_view: '보기',
} as const
