// 화면에서 쓰는 선 아이콘 몇 개. 장식이라 aria-hidden 이고 이름은 버튼의 aria-label 이 맡는다
type IconName = 'back' | 'settings' | 'edit' | 'plus' | 'map' | 'route' | 'calendar' | 'list' | 'chart' | 'up' | 'down' | 'trash' | 'close' | 'camera' | 'image' | 'pen' | 'sync' | 'send' | 'check' | 'move' | 'checklist'

const PATHS: Record<IconName, React.JSX.Element> = {
  back: <path d="M15 5l-7 7 7 7" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      {/* 톱니바퀴. 예전 빛살 모양은 해 아이콘으로 읽혀 설정인지 몰랐다 (D-41) */}
      <path d="M18.89 9.89 L21.33 10.19 L21.33 13.81 L18.89 14.11 L18.36 15.38 L19.88 17.31 L17.31 19.88 L15.38 18.36 L14.11 18.89 L13.81 21.33 L10.19 21.33 L9.89 18.89 L8.62 18.36 L6.69 19.88 L4.12 17.31 L5.64 15.38 L5.11 14.11 L2.67 13.81 L2.67 10.19 L5.11 9.89 L5.64 8.62 L4.12 6.69 L6.69 4.12 L8.62 5.64 L9.89 5.11 L10.19 2.67 L13.81 2.67 L14.11 5.11 L15.38 5.64 L17.31 4.12 L19.88 6.69 L18.36 8.62Z" strokeLinejoin="round" />
    </>
  ),
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  map: <path d="M12 21s-6-5.6-6-11a6 6 0 1 1 12 0c0 5.4-6 11-6 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  route: <path d="M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 17h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" />,
  calendar: <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  chart: <path d="M5 20V10M12 20V4M19 20v-7" />,
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  camera: <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" />,
  image: <path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01" />,
  pen: <path d="M5 19l1-4 10-10 3 3-10 10-4 1zM14 7l3 3" />,
  send: <path d="M20.5 3.5L3.5 10.5l7 3 3 7 7-17zM10.5 13.5l5-5" />,
  sync: <path d="M19.5 10A8 8 0 0 0 5.6 7.2L4 9M4 4.5V9h4.5M4.5 14a8 8 0 0 0 13.9 2.8L20 15M20 19.5V15h-4.5" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  move: <path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4" />,
  checklist: <path d="M11 6h9M11 12h9M11 18h9M3.5 6l1.5 1.5L8 4.5M3.5 12l1.5 1.5L8 10.5M3.5 18l1.5 1.5L8 16.5" />,
}

export function Icon({ name, size = 22 }: { name: IconName; size?: number }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  )
}
