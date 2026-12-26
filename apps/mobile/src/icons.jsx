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
export const ChevronLeft = icon('m15 18-6-6 6-6')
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
export const PlusSquare = icon('M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 5v8m-4-4h8')
export const ScanLine = icon('M4 7V4h3M17 4h3v3M4 17v3h3M17 20h3v-3M7 12h10')
export const Package = icon('M16.5 9.4 7.55 4.24M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16ZM3.29 7 12 12l8.71-5M12 22V12')
export const BarChart = icon('M18 20V10M12 20V4M6 20v-6')
export const CreditCard = icon('M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Zm0 3h20M6 15h4')
export const MapPin = icon('M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0ZM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z')
export const Edit = icon('M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z')
export const Flag = icon('M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1ZM4 22v-7')
export const Share2 = icon('M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98')
export const Phone = icon('M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92Z')
export const Navigation = icon('m3 11 19-9-9 19-2-8-8-2Z')
export const MessageSquare = icon('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z')
export const ShieldCheck = icon('M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1Zm-11-1 2 2 4-4')
export const Store = icon('m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4M2 7h20')
export const Mic = icon('M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3ZM19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8')
export const Zap = icon('M13 2 3 14h9l-1 8 10-12h-9l1-8Z')
export const Download = icon('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3')
export const Check = icon('M20 6 9 17l-5-5')
