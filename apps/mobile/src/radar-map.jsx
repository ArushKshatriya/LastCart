import { useEffect, useMemo, useRef, useState } from 'react'
import { Linking, Platform, View } from 'react-native'
import { publicBaseOrigin } from './config'
import { useT } from './i18n'
import { Label, Button } from './ui'
import { useTheme } from './theme'

const mapOrigin = publicBaseOrigin

function mapDocument(center, radius, shops, showPosition, initialSelectedId) {
  const pins = shops.map(({ id, name, latitude, longitude }) => ({ id, name, lng: longitude, lat: latitude }))
  const data = JSON.stringify({ center, radius, pins, showPosition, selectedShopId: initialSelectedId }).replace(/</g, '\\u003c')
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https://unpkg.com; script-src 'unsafe-inline' https://unpkg.com; worker-src blob:; img-src data: blob: https://tiles.openfreemap.org; connect-src https://tiles.openfreemap.org;">
  <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.css" integrity="sha384-Nq6PQ+9vJPvw7U/VfDELyrWoGQMsy0gi6QShhaSrGzkpF5KkM40csg2leky+YMTd" crossorigin="anonymous">
  <style>
    html,body,#map{height:100%;margin:0}
    body{background:#151711}
    .position-pin{width:14px;height:14px;border-radius:50%;background:#2868ca;border:2px solid white;box-shadow:0 0 0 4px rgba(40,104,202,.25)}
  </style></head>
  <body><div id="map" aria-label="Nearby shops with discounts"></div>
  <script src="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.js" integrity="sha384-/L1njH4bbgNt9Uk3HwJ272N9fxJzRBQCxhtwGkZiqgl+Nxpq2ETUNZhNMNV1RgyW" crossorigin="anonymous"></script>
  <script>
  const send = value => window.ReactNativeWebView?.postMessage(JSON.stringify(value));
  function circleGeoJson(center, radiusKm) {
    const [lng, lat] = center;
    const coords = [];
    const latDeg = radiusKm / 111.32;
    const lngDeg = radiusKm / (111.32 * Math.max(0.15, Math.cos(lat * Math.PI / 180)));
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * 2 * Math.PI;
      coords.push([lng + lngDeg * Math.cos(a), lat + latDeg * Math.sin(a)]);
    }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] } };
  }
  try {
    const { center, radius, pins, showPosition, selectedShopId } = ${data};
    const map = new maplibregl.Map({
      container: 'map', style: 'https://tiles.openfreemap.org/styles/positron', center,
      zoom: radius <= 3 ? 13.4 : radius <= 10 ? 11.7 : 10.3, maxZoom: 19,
      dragRotate: false, touchPitch: false, pitchWithRotate: false
    });
    map.touchZoomRotate.disableRotation();
    map.on('error', () => send({ type: 'tiles' }));
    map.once('load', () => {
      for (const layer of map.getStyle().layers) {
        if (/poi|transit|aeroway|housenumber/i.test(layer.id)) map.setLayoutProperty(layer.id, 'visibility', 'none');
      }
      const circle = circleGeoJson(center, radius);
      map.addSource('search-radius', { type: 'geojson', data: circle });
      map.addLayer({ id: 'search-radius-fill', type: 'fill', source: 'search-radius', paint: { 'fill-color': '#BCABFF', 'fill-opacity': 0.12 } });
      map.addLayer({ id: 'search-radius-line', type: 'line', source: 'search-radius', paint: { 'line-color': '#8E78E6', 'line-width': 2, 'line-dasharray': [3, 2] } });

      const shopsGeo = {
        type: 'FeatureCollection',
        features: pins.map(p => ({
          type: 'Feature',
          properties: { id: p.id, name: p.name, selected: p.id === selectedShopId ? 1 : 0 },
          geometry: { type: 'Point', coordinates: [p.lng, p.lat] }
        }))
      };
      map.addSource('shops', { type: 'geojson', data: shopsGeo, cluster: true, clusterMaxZoom: 14, clusterRadius: 48 });
      map.addLayer({
        id: 'clusters', type: 'circle', source: 'shops', filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#BCABFF',
          'circle-radius': ['step', ['get', 'point_count'], 18, 10, 23, 30, 28],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#080908'
        }
      });
      map.addLayer({
        id: 'cluster-count', type: 'symbol', source: 'shops', filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12 },
        paint: { 'text-color': '#080908' }
      });
      map.addLayer({
        id: 'unclustered-point', type: 'circle', source: 'shops', filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['case', selectedShopId ? ['==', ['get', 'id'], selectedShopId] : false, '#ffffff', '#c8e337'],
          'circle-radius': ['case', selectedShopId ? ['==', ['get', 'id'], selectedShopId] : false, 11, 9],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#080908'
        }
      });

      window.__setSelectedShop = function(id) {
        if (!map.getLayer('unclustered-point')) return;
        const match = id ? ['==', ['get', 'id'], id] : false;
        map.setPaintProperty('unclustered-point', 'circle-color', ['case', match, '#ffffff', '#c8e337']);
        map.setPaintProperty('unclustered-point', 'circle-radius', ['case', match, 11, 9]);
      };

      map.on('click', 'clusters', e => {
        const features = map.queryRenderedFeatures(e.point, { layers: ['clusters'] });
        if (!features.length) return;
        const clusterId = features[0].properties.cluster_id;
        map.getSource('shops').getClusterExpansionZoom(clusterId).then(zoom => {
          map.easeTo({ center: features[0].geometry.coordinates, zoom });
        }).catch(() => {});
      });
      map.on('click', 'unclustered-point', e => {
        const f = e.features && e.features[0];
        if (f && f.properties?.id) send({ type: 'shop', id: f.properties.id });
      });
      map.on('click', e => {
        const hits = map.queryRenderedFeatures(e.point, { layers: ['clusters', 'unclustered-point'] });
        if (!hits.length) send({ type: 'clear' });
      });
      send({ type: 'ready' });
    });
    if (showPosition) {
      const element = document.createElement('div');
      element.className = 'position-pin';
      new maplibregl.Marker({ element }).setLngLat(center).addTo(map);
    }
    const bounds = new maplibregl.LngLatBounds(center, center);
    circleGeoJson(center, radius).geometry.coordinates[0].forEach(c => bounds.extend(c));
    pins.forEach(p => bounds.extend([p.lng, p.lat]));
    map.fitBounds(bounds, { padding: 26, maxZoom: 15.5, duration: 0 });
  } catch { send({ type: 'map-error' }); }
  </script></body></html>`
}

export function RadarMap({ center, radius, shops, showPosition, selectedShopId, select }) {
  const color = useTheme()
  const { t } = useT()
  const [errorKey, setErrorKey] = useState('')
  const [revision, setRevision] = useState(0)
  const webViewRef = useRef(null)
  const initialSelected = useRef(selectedShopId)
  const source = useMemo(() => ({
    baseUrl: mapOrigin + '/radar/',
    html: mapDocument(center, radius, shops, showPosition, initialSelected.current),
  }), [center, radius, shops, showPosition])
  useEffect(() => {
    initialSelected.current = selectedShopId
    webViewRef.current?.injectJavaScript(`window.__setSelectedShop?.(${JSON.stringify(selectedShopId ?? null)});true;`)
  }, [selectedShopId])
  if (Platform.OS === 'web') {
    return <Button onPress={() => Linking.openURL(`https://www.openstreetmap.org/#map=15/${center[1]}/${center[0]}`).catch(() => setErrorKey('mapOpenFailed'))}>
      {errorKey ? t(errorKey) : t('openStreetMap')}
    </Button>
  }
  const { WebView } = require('react-native-webview')
  return <View style={{ gap: 6 }}>
    <View style={{ height: 340, overflow: 'hidden', borderRadius: 12, backgroundColor: color.panel }}>
      <WebView ref={webViewRef} key={revision} source={source} originWhitelist={['about:blank', mapOrigin]} style={{ backgroundColor: color.panel }}
        applicationNameForUserAgent="LastCart/1.0 (lastcart.arush-kshatriya.workers.dev)"
        scrollEnabled={false} setSupportMultipleWindows={false} sharedCookiesEnabled={false}
        onShouldStartLoadWithRequest={({ url }) => {
          if (/^https:\/\/(www\.)?(openstreetmap\.org|openfreemap\.org|openmaptiles\.org)(\/|$)/.test(url)) {
            void Linking.openURL(url).catch(() => {})
            return false
          }
          return url === 'about:blank' || url === source.baseUrl
        }}
        onError={() => setErrorKey('mapLoadFailed')}
        onMessage={({ nativeEvent }) => {
          let message
          try { message = JSON.parse(nativeEvent.data) } catch { return }
          if (message?.type === 'ready') {
            setErrorKey('')
            webViewRef.current?.injectJavaScript(`window.__setSelectedShop?.(${JSON.stringify(selectedShopId ?? null)});true;`)
          }
          if (message?.type === 'tiles' || message?.type === 'map-error') setErrorKey('mapTilesFailed')
          if (message?.type === 'clear') select(null)
          if (message?.type === 'shop' && shops.some(shop => shop.id === message.id)) select(message.id)
        }} />
    </View>
    {errorKey ? <Button onPress={() => { setErrorKey(''); setRevision(value => value + 1) }}>{t(errorKey)} {t('retryMap')}</Button> : null}
  </View>
}

function pinPickerDocument(latitude, longitude) {
  const data = JSON.stringify({ center: [longitude, latitude] }).replace(/</g, '\\u003c')
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https://unpkg.com; script-src 'unsafe-inline' https://unpkg.com; worker-src blob:; img-src data: blob: https://tiles.openfreemap.org; connect-src https://tiles.openfreemap.org;">
  <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.css" integrity="sha384-Nq6PQ+9vJPvw7U/VfDELyrWoGQMsy0gi6QShhaSrGzkpF5KkM40csg2leky+YMTd" crossorigin="anonymous">
  <style>html,body,#map{height:100%;margin:0}body{background:#151711}</style></head>
  <body><div id="map" aria-label="Drag pin to shop entrance"></div>
  <script src="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.js" integrity="sha384-/L1njH4bbgNt9Uk3HwJ272N9fxJzRBQCxhtwGkZiqgl+Nxpq2ETUNZhNMNV1RgyW" crossorigin="anonymous"></script>
  <script>
  const send = value => window.ReactNativeWebView?.postMessage(JSON.stringify(value));
  try {
    const { center } = ${data};
    const map = new maplibregl.Map({
      container: 'map', style: 'https://tiles.openfreemap.org/styles/positron',
      center, zoom: 16, maxZoom: 19, dragRotate: false, touchPitch: false, pitchWithRotate: false
    });
    map.touchZoomRotate.disableRotation();
    const marker = new maplibregl.Marker({ color: '#c8e337', draggable: true }).setLngLat(center).addTo(map);
    const emit = lngLat => send({ type: 'pin', latitude: lngLat.lat, longitude: lngLat.lng });
    marker.on('dragstart', () => send({ type: 'dragging', value: true }));
    marker.on('dragend', () => { send({ type: 'dragging', value: false }); emit(marker.getLngLat()); });
    map.on('click', e => { marker.setLngLat(e.lngLat); emit(e.lngLat); });
    window.__movePin = function(lat, lng) {
      marker.setLngLat([lng, lat]);
      map.easeTo({ center: [lng, lat], zoom: 16 });
    };
    map.on('error', () => send({ type: 'map-error' }));
    map.once('load', () => send({ type: 'ready' }));
  } catch { send({ type: 'map-error' }); }
  </script></body></html>`
}

export function ShopPinMap({ latitude, longitude, onChange, onDragChange = undefined }) {
  const color = useTheme()
  const { t } = useT()
  const [errorKey, setErrorKey] = useState('')
  const [revision, setRevision] = useState(0)
  const webViewRef = useRef(null)
  const initialCenter = useRef({ latitude, longitude })
  const source = useMemo(() => ({
    baseUrl: mapOrigin + '/shop-pin/',
    html: pinPickerDocument(initialCenter.current.latitude, initialCenter.current.longitude),
  }), [revision])
  useEffect(() => {
    initialCenter.current = { latitude, longitude }
    webViewRef.current?.injectJavaScript(`window.__movePin?.(${JSON.stringify(latitude)},${JSON.stringify(longitude)});true;`)
  }, [latitude, longitude])
  if (Platform.OS === 'web') {
    return <Button onPress={() => Linking.openURL(`https://www.openstreetmap.org/#map=16/${latitude}/${longitude}`).catch(() => setErrorKey('mapOpenFailed'))}>
      {errorKey ? t(errorKey) : t('openStreetMap')}
    </Button>
  }
  const { WebView } = require('react-native-webview')
  return <View style={{ gap: 6 }}>
    <View style={{ height: 300, overflow: 'hidden', borderRadius: 14, backgroundColor: color.panel }}>
      <WebView ref={webViewRef} key={revision} source={source} originWhitelist={['about:blank', mapOrigin]} style={{ backgroundColor: color.panel }}
        applicationNameForUserAgent="LastCart/1.0 (lastcart.arush-kshatriya.workers.dev)"
        nestedScrollEnabled setSupportMultipleWindows={false} sharedCookiesEnabled={false}
        onShouldStartLoadWithRequest={({ url }) => {
          if (/^https:\/\/(www\.)?(openstreetmap\.org|openfreemap\.org|openmaptiles\.org)(\/|$)/.test(url)) {
            void Linking.openURL(url).catch(() => {})
            return false
          }
          return url === 'about:blank' || url === source.baseUrl
        }}
        onError={() => setErrorKey('mapLoadFailed')}
        onMessage={({ nativeEvent }) => {
          let message
          try { message = JSON.parse(nativeEvent.data) } catch { return }
          if (message?.type === 'ready') setErrorKey('')
          if (message?.type === 'map-error') setErrorKey('mapTilesFailed')
          if (message?.type === 'dragging') onDragChange?.(Boolean(message.value))
          if (message?.type === 'pin' && Number.isFinite(message.latitude) && Number.isFinite(message.longitude)) {
            onDragChange?.(false)
            onChange({ latitude: Number(message.latitude), longitude: Number(message.longitude) })
          }
        }} />
    </View>
    {errorKey ? <Button onPress={() => { setErrorKey(''); setRevision(v => v + 1) }}>{t(errorKey)} {t('retryMap')}</Button> : null}
  </View>
}
