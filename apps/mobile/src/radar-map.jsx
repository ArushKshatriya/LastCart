import { useMemo, useState } from 'react'
import { Linking, Platform, View } from 'react-native'
import { Label, Button } from './ui'
import { useTheme } from './theme'

const baseUrl = process.env.EXPO_PUBLIC_API_URL || 'https://lastcart.arush-kshatriya.workers.dev'
const mapOrigin = new URL(baseUrl).origin

function mapDocument(center, radius, shops, showPosition) {
  const pins = shops.map(({ id, name, latitude, longitude }) => [id, name, longitude, latitude])
  const data = JSON.stringify({ center, radius, pins, showPosition }).replace(/</g, '\\u003c')
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https://unpkg.com; script-src 'unsafe-inline' https://unpkg.com; worker-src blob:; img-src data: blob: https://tiles.openfreemap.org; connect-src https://tiles.openfreemap.org;">
  <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.css" integrity="sha384-Nq6PQ+9vJPvw7U/VfDELyrWoGQMsy0gi6QShhaSrGzkpF5KkM40csg2leky+YMTd" crossorigin="anonymous">
  <style>
    html,body,#map{height:100%;margin:0}
    body{background:#eff0ea}
    .shop-pin,.position-pin{padding:0;background:#c8e337;border:2px solid #202515;border-radius:50%;width:24px;height:24px}
    .position-pin{width:13px;height:13px;background:#2868ca;border-color:white}
  </style></head>
  <body><div id="map" aria-label="Nearby shops with discounts"></div>
  <script src="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.js" integrity="sha384-/L1njH4bbgNt9Uk3HwJ272N9fxJzRBQCxhtwGkZiqgl+Nxpq2ETUNZhNMNV1RgyW" crossorigin="anonymous"></script>
  <script>
  const send = value => window.ReactNativeWebView?.postMessage(JSON.stringify(value));
  try {
    const {center,radius,pins,showPosition} = ${data};
    const map = new maplibregl.Map({
      container:'map', style:'https://tiles.openfreemap.org/styles/positron', center,
      zoom:radius <= 3 ? 15 : radius <= 10 ? 12.5 : 11, maxZoom:19,
      dragRotate:false, touchPitch:false, pitchWithRotate:false
    });
    map.touchZoomRotate.disableRotation();
    map.on('error', () => send({type:'tiles'}));
    map.once('load', () => {
      for (const layer of map.getStyle().layers) {
        if (/poi|transit|aeroway|housenumber/i.test(layer.id)) map.setLayoutProperty(layer.id,'visibility','none');
      }
      send({type:'ready'});
    });
    const bounds = new maplibregl.LngLatBounds(center, center);
    pins.forEach(([id,name,lng,lat]) => {
      bounds.extend([lng,lat]);
      const element = document.createElement('button');
      element.className = 'shop-pin';
      element.setAttribute('aria-label',name);
      element.addEventListener('click', () => send({type:'shop',id}));
      new maplibregl.Marker({element}).setLngLat([lng,lat]).addTo(map);
    });
    if (showPosition) {
      const element = document.createElement('div');
      element.className = 'position-pin';
      new maplibregl.Marker({element}).setLngLat(center).addTo(map);
    }
    if (pins.length) map.fitBounds(bounds,{padding:36,maxZoom:16,duration:0});
  } catch { send({type:'map-error'}); }
  </script></body></html>`
}

export function RadarMap({ center, radius, shops, showPosition, select }) {
  const color = useTheme()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const source = useMemo(() => ({
    baseUrl: mapOrigin + '/radar/',
    html: mapDocument(center, radius, shops, showPosition),
  }), [center, radius, shops, showPosition])
  if (Platform.OS === 'web') {
    return <Button onPress={() => Linking.openURL(`https://www.openstreetmap.org/#map=15/${center[1]}/${center[0]}`).catch(() => setError('Could not open the map.'))}>
      {error || 'Open street map'}
    </Button>
  }
  const { WebView } = require('react-native-webview')
  return <View style={{ gap: 6, marginTop: 12 }}>
    <View style={{ height: 310, overflow: 'hidden', borderRadius: 12, backgroundColor: color.panel }}>
      <WebView key={revision} source={source} originWhitelist={['*']} style={{ backgroundColor: color.panel }}
        applicationNameForUserAgent="LastCart/1.0 (lastcart.arush-kshatriya.workers.dev)"
        scrollEnabled={false} setSupportMultipleWindows={false} sharedCookiesEnabled={false}
        onShouldStartLoadWithRequest={({ url }) => {
          if (/^https:\/\/(www\.)?(openstreetmap\.org|openfreemap\.org|openmaptiles\.org)(\/|$)/.test(url)) {
            void Linking.openURL(url).catch(() => {})
            return false
          }
          return url === 'about:blank' || url === source.baseUrl
        }}
        onError={() => setError('Street map could not load.')}
        onMessage={({ nativeEvent }) => {
          let message
          try { message = JSON.parse(nativeEvent.data) } catch { return }
          if (message?.type === 'ready') setError('')
          if (message?.type === 'tiles' || message?.type === 'map-error') setError('Some map data could not load.')
          if (message?.type === 'shop' && shops.some(shop => shop.id === message.id)) select(message.id)
        }} />
    </View>
    {error ? <Button onPress={() => { setError(''); setRevision(value => value + 1) }}>{error} Retry map</Button> : null}
  </View>
}
