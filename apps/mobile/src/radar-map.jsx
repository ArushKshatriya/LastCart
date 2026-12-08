import Constants from 'expo-constants'
import { View } from 'react-native'
import { Button } from './ui'

const styleUrl = process.env.EXPO_PUBLIC_MAP_STYLE_URL
export const liveRadar = Boolean(styleUrl) && Constants.executionEnvironment !== 'storeClient'

export function RadarMap({ shops, locality, selected, select, position }) {
  if (!liveRadar || !shops.length) return null
  const { Map, Camera, Marker } = require('@maplibre/maplibre-react-native')
  return (
    <View style={{ height: 300 }}>
      <Map key={position?.join(',') ?? locality} style={{ flex: 1 }} mapStyle={styleUrl}>
        <Camera initialViewState={{ center: position ?? shops[0].coordinates, zoom: 12 }} />
        {position && <Marker lngLat={position}><View style={{ width: 14, height: 14, backgroundColor: '#2875FF', borderRadius: 7, borderWidth: 2, borderColor: '#FFFFFF' }} /></Marker>}
        {shops.map(shop => (
          <Marker key={shop.id} lngLat={shop.coordinates}>
            <Button selected={selected === shop.id} onPress={() => select(shop.id)}>{shop.name}</Button>
          </Marker>
        ))}
      </Map>
    </View>
  )
}
