export const LIVE_ATLAS_COPY = {
  en: {
    title: "Record in Atlas",
    hint: "Preview the eligible songs in Atlas, adjust your favorites, then confirm your experience.",
    incomplete: "Choose all six songs first.",
    unavailable: "Atlas is not configured for this site yet.",
    unmapped:
      "Choose a confirmed performance with at least one eligible song from your picks.",
    preview: "Preview your Live picks",
    failed:
      "This link is invalid or its source has changed. Return to MyPick and create a new link. Nothing was saved.",
    choose: "Choose the performance you experienced",
    changed: "The source changed. Reopen the preview before saving.",
  },
  "zh-CN": {
    title: "记录到 Atlas",
    hint: "在 Atlas 预览符合本场歌单的歌曲，调整精选歌曲，再确认你的经历。",
    incomplete: "请先选满六首歌曲。",
    unavailable: "此站点尚未配置 Atlas 目标地址。",
    unmapped: "请选择已确认的单场演出，且当前选择中至少有一首属于本场歌单。",
    preview: "预览你的 Live 选择",
    failed:
      "链接无效或来源已变更。请返回 MyPick 重新生成链接。没有保存任何内容。",
    choose: "选择你经历的演出",
    changed: "来源已变更，请重新打开预览后保存。",
  },
  ja: {
    title: "Atlas に記録",
    hint: "Atlas で対象曲を確認し、お気に入りの選曲を調整して体験を保存します。",
    incomplete: "まず6曲すべてを選んでください。",
    unavailable: "このサイトの Atlas リンクはまだ設定されていません。",
    unmapped: "選曲に少なくとも1曲が含まれる確認済みの公演を選んでください。",
    preview: "Live の選曲を確認",
    failed:
      "リンクが無効か、公開データが更新されています。MyPick でリンクを作り直してください。保存は行われていません。",
    choose: "体験した公演を選択",
    changed: "公開データが変わりました。プレビューを開き直してください。",
  },
  ko: {
    title: "Atlas에 기록",
    hint: "Atlas에서 해당 공연의 곡을 확인하고 선택을 조정한 뒤 경험을 저장하세요.",
    incomplete: "먼저 여섯 곡을 모두 선택하세요.",
    unavailable: "이 사이트에는 아직 Atlas 주소가 설정되지 않았습니다.",
    unmapped: "현재 선택한 곡이 한 곡 이상 포함된 확인된 공연을 선택하세요.",
    preview: "Live 선택 미리 보기",
    failed:
      "링크가 잘못되었거나 공개 자료가 변경되었습니다. MyPick에서 새 링크를 만드세요. 아무것도 저장되지 않았습니다.",
    choose: "경험한 공연 선택",
    changed: "공개 자료가 변경되었습니다. 미리 보기를 다시 여세요.",
  },
} as const;
