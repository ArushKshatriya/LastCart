import Svg, { Path } from 'react-native-svg'

function icon(path) {
  return function Icon({ color = 'currentColor', size = 24, strokeWidth = 2, fill = 'none' }) {
    return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Path d={path} fill={fill} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  }
}

export const ArrowUpRight = icon('M7 17 17 7M7 7h10v10')
export const ChevronDown = icon('m6 9 6 6 6-6')
export const Search = icon('M21 21l-4.4-4.4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z')
export const SlidersHorizontal = icon('M3 6h7m4 0h7M3 12h12m4 0h2M3 18h2m4 0h12M10 4v4m5 2v4m-10 2v4')
export const Heart = icon('M20.8 8.6c0 3.9-8.8 9.4-8.8 9.4s-8.8-5.5-8.8-9.4c0-4.5 5.2-6.1 8.8-2.4 3.6-3.7 8.8-2.1 8.8 2.4Z')
export const Plus = icon('M12 5v14M5 12h14')
export const X = icon('m6 6 12 12M18 6 6 18')
export const Compass = icon('M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM15.5 8.5l-2 5-5 2 2-5 5-2Z')
export const Map = icon('m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15')
export const ShoppingBag = icon('M4 8h16l1 13H3L4 8Zm4 0V6a4 4 0 0 1 8 0v2')
export const User = icon('M19 21v-2a5 5 0 0 0-5-5h-4a5 5 0 0 0-5 5v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z')

export const Clock = icon('M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2')
export const Bell = icon('M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0')
export const Key = icon('M14 9a5 5 0 1 0-9 3l-3 3v5h4v-3h3l2-2a5 5 0 0 0 3-6Zm-3-1h.01')
export const LogOut = icon('M10 17l5-5-5-5m5 5H3m10-8h7v16h-7')

export const Trash = icon('M3 6h18m-2 0-1 14H6L5 6m4 0V3h6v3m-5 4v6m4-6v6')

export const ChevronRight = icon('m9 6 6 6-6 6')

export const List = icon('M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01')
