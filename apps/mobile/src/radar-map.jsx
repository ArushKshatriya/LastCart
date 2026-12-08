import Constants from 'expo-constants'
import { View } from 'react-native'
import { Button } from './ui'

const styleUrl = process.env.EXPO_PUBLIC_MAP_STYLE_URL
export const liveRadar = Boolean(styleUrl) && Constants.executionEnvironment !== 'storeClient'

export function RadarMap({ shops, locality, selected, select }) {
  if (!liveRadar || !shops.length) return null
  const { Map, Camera, Marker } = require('@maplibre/maplibre-react-native')
  return (
    <View style={{ height: 300 }}>
      <Map key={locality} style={{ flex: 1 }} mapStyle={styleUrl}>
        <Camera initialViewState={{ center: shops[0].coordinates, zoom: 12 }} />
        {shops.map(shop => (
          <Marker key={shop.id} lngLat={shop.coordinates}>
            <Button selected={selected === shop.id} onPress={() => select(shop.id)}>{shop.name}</Button>
          </Marker>
        ))}
      </Map>
    </View>
  )
}
