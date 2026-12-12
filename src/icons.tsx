import type { SVGProps } from 'react'

const paths = {
  logo: 'M12 2 21 6v6c0 4-4.4 7.7-9 10-4.6-2.3-9-6-9-10V6l9-4Zm1 4-5 6h4l-1 6 5-7h-4l1-5Z',
  train: 'M2 12h4l3-8 5 16 3-8h5',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  history: 'M3 12a9 9 0 1 0 2.6-6.4L3 8m0 0V3m0 5h5m4-1v5l3 2',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-2.5-5h5l.6 2.4 2 1.1 2.4-.7 2.5 4.3-1.8 1.8v2.2l1.8 1.8-2.5 4.3-2.4-.7-2 1.1-.6 2.4h-5l-.6-2.4-2-1.1-2.4.7-2.5-4.3 1.8-1.8v-2.2L2 10.1l2.5-4.3 2.4.7 2-1.1.6-2.4Z',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  back: 'M19 12H5m6-6-6 6 6 6',
  play: 'm8 5 12 7-12 7V5Z',
  layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  dumbbell: 'M6 8v8m-3-6v4m15-6v8m3-6v4M6 12h12',
  flame: 'M12 22c-4 0-7-3-7-7 0-2 1-4 3-6 0 3 2 3 2 3 2-2 2-6 2-10 4 3 7 8 7 13 0 4-3 7-7 7Z',
  bolt: 'm13 2-8 12h6l-1 8 9-12h-6l1-8Z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
  shield: 'm12 3 8 4v5c0 4-4 7-8 9-4-2-8-5-8-9V7l8-4Zm-3 9 2 2 4-4',
  more: 'm9 18 6-6-6-6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  check: 'm4 12 5 5L20 6',
  search: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 5 5',
  swap: 'M3 8h17l-4-4M21 16H4l4 4',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  upload: 'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4',
  phone: 'M7 2h10v20H7z m4 17h2',
  pause: 'M9 5v14m6-14v14',
  undo: 'M9 5 4 10l5 5m-5-5h11a5 5 0 0 1 0 10h-3',
  calendar: 'M4 6h16v14H4z m0 5h16M8 3v5m8-5v5',
} as const

export type IconName = keyof typeof paths

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d={paths[name]} />
  </svg>
}
