import Svg, { Path } from 'react-native-svg'

function icon(path) {
  return function Icon({ color = 'currentColor', size = 24, strokeWidth = 2 }) {
    return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Path d={path} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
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
