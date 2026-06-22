import React, { useImperativeHandle, useRef } from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

export type CoordinatePickerRef = {
  moveToLocation: (lat: number, lng: number) => void;
};

type Props = {
  onLocationSelect?: (lat: number, lng: number) => void;
  onMapTouchStart?: () => void;
  onMapTouchEnd?: () => void;
  initialLocation?: {
    lat: string;
    lon: string;
  };
  ref: any;
  isVisible: boolean;
  onClose: () => void;
};

const CoordinatePicker = ({
  onLocationSelect,
  onMapTouchStart,
  onMapTouchEnd,
  initialLocation,
  ref,
  isVisible,
  onClose,
}: Props) => {
  const webViewRef = useRef<WebView>(null);

  useImperativeHandle(ref, () => ({
    moveToLocation(lat: number, lng: number) {
      webViewRef.current?.injectJavaScript(`
      if(window.moveMarker){
        window.moveMarker(${lat}, ${lng});
      }
      true;
    `);
    },
  }));
  const html = `
<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">

<link
  rel="stylesheet"
  href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
/>

<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

<style>
html, body, #map {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
}
</style>
</head>

<body>
<div id="map"></div>

<script>

const initialLat = ${Number(initialLocation?.lat || 28.6139)};
const initialLng = ${Number(initialLocation?.lon || 77.209)};


const map = L.map('map', {
  dragging: true,
  zoomControl: true,
}).setView([initialLat, initialLng], 16);

L.tileLayer(
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  {
    maxZoom: 19,
  }
).addTo(map);

let marker = L.marker([
  initialLat,
  initialLng,
]).addTo(map);

window.moveMarker = function(lat, lng) {

  const newPos = [lat, lng];

  map.setView(newPos, 16);

  if(marker){
    marker.setLatLng(newPos);
  }else{
    marker = L.marker(newPos).addTo(map);
  }
}
// ===== Select Location =====

map.on('click', function(e) {

  const lat = e.latlng.lat;
  const lng = e.latlng.lng;

  if(marker){
    map.removeLayer(marker);
  }

  marker = L.marker([lat, lng]).addTo(map);

  window.ReactNativeWebView.postMessage(
    JSON.stringify({
      type: 'LOCATION_SELECTED',
      latitude: lat,
      longitude: lng
    })
  );
});

// ===== ScrollView Control =====

function sendStart(){
  window.ReactNativeWebView.postMessage(
    JSON.stringify({
      type: 'TOUCH_START'
    })
  );
}

function sendEnd(){
  window.ReactNativeWebView.postMessage(
    JSON.stringify({
      type: 'TOUCH_END'
    })
  );
}

map.on('mousedown', sendStart);
map.on('mouseup', sendEnd);

map.on('dragstart', sendStart);
map.on('dragend', sendEnd);

map.on('zoomstart', sendStart);
map.on('zoomend', sendEnd);

</script>
</body>
</html>
`;

  return (
    <Modal
      visible={isVisible}
      animationType="slide"
      presentationStyle="fullScreen"
    >
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: '#000',
        }}
      >
        <View
          style={{
            height: 60,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            backgroundColor: '#161b22',
          }}
        >
          <Text
            style={{
              color: '#fff',
              fontSize: 18,
              fontWeight: '600',
            }}
          >
            Select Location
          </Text>

          <TouchableOpacity
            onPress={onClose}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
            }}
          >
            <Text
              style={{
                color: '#58a6ff',
                fontSize: 16,
              }}
            >
              Close
            </Text>
          </TouchableOpacity>
        </View>

        <WebView
          ref={webViewRef}
          style={{ flex: 1 }}
          originWhitelist={['*']}
          source={{ html }}
          javaScriptEnabled
          domStorageEnabled
          onMessage={event => {
            const data = JSON.parse(event.nativeEvent.data);

            if (data.type === 'LOCATION_SELECTED') {
              onLocationSelect?.(data.latitude, data.longitude);
            }
          }}
        />
      </SafeAreaView>
    </Modal>
  );

  return (
    <View
      style={{
        height: 400,
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        javaScriptEnabled
        domStorageEnabled
        geolocationEnabled={true}
        onMessage={event => {
          const data = JSON.parse(event.nativeEvent.data);

          switch (data.type) {
            case 'TOUCH_START':
              onMapTouchStart?.();
              break;

            case 'TOUCH_END':
              onMapTouchEnd?.();
              break;

            case 'LOCATION_SELECTED':
              onLocationSelect?.(data.latitude, data.longitude);
              break;
          }
        }}
      />
    </View>
  );
};

export default CoordinatePicker;
