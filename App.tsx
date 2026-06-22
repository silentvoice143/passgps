import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  PermissionsAndroid,
  Platform,
  ScrollView,
  NativeModules,
  Switch,
  Linking,
} from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import CoordinatePicker, {
  CoordinatePickerRef,
} from './src/components/coordinate-picker';
import { getLocation } from './src/utils/location';
import Clipboard from '@react-native-clipboard/clipboard';
import AppOpenAdManager from './src/ads/AppOpenAdManager';
import RewardedAdManager from './src/ads/RewardedAdManager';

const { MockLocationBypass } = NativeModules;

const App: React.FC = () => {
  const [latitude, setLatitude] = useState('37.7749');
  const [longitude, setLongitude] = useState('-122.4194');
  const [isMocking, setIsMocking] = useState(false);
  const [currentLat, setCurrentLat] = useState('');
  const [currentLng, setCurrentLng] = useState('');
  const [mockFlag, setMockFlag] = useState<boolean | null>(null);
  const [useShizuku, setUseShizuku] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [highAccuracy, setHighAccuracy] = useState(true);
  const mapRef = useRef<CoordinatePickerRef>(null);
  const [isVisible, setIsVisible] = useState(false);

  const addLog = (msg: string) =>
    setLog(prev =>
      [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 100),
    );

  useEffect(() => {
    requestLocationPermission();
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const requestLocationPermission = async () => {
    if (Platform.OS !== 'android') {
      return true;
    }

    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    );

    return result === PermissionsAndroid.RESULTS.GRANTED;
  };

  const startMocking = async () => {
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (isNaN(lat) || isNaN(lng)) {
      Alert.alert('Invalid coordinates');
      return;
    }
    try {
      await MockLocationBypass.startMocking(lat, lng);
      setIsMocking(true);
      addLog(`✅ Mock started at ${lat}, ${lng}`);

      // Simulate slight natural movement every 5 seconds
      // Real GPS fluctuates slightly — this makes it look authentic
      let currentLat = lat;
      let currentLng = lng;
      intervalRef.current = setInterval(async () => {
        // Add tiny random drift (±0.00005 degrees ≈ ~5 meters)
        const driftLat = (Math.random() - 0.5) * 0.0001;
        const driftLng = (Math.random() - 0.5) * 0.0001;
        currentLat += driftLat;
        currentLng += driftLng;

        try {
          await MockLocationBypass.updateLocation(currentLat, currentLng);
        } catch (_) {}
      }, 5000);
    } catch (e: any) {
      addLog(`❌ ${e.message}`);
      Alert.alert('Error', e.message);
    }
  };

  const updateLocation = async () => {
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    try {
      await MockLocationBypass.updateLocation(lat, lng);
      addLog(`📍 Updated to ${lat}, ${lng}`);
    } catch (e: any) {
      addLog(`❌ ${e.message}`);
    }
  };

  const stopMocking = async () => {
    try {
      if (intervalRef.current) clearInterval(intervalRef.current);
      await MockLocationBypass.stopMocking();
      setIsMocking(false);
      addLog('🛑 Mock stopped');
    } catch (e: any) {
      addLog(`❌ ${e.message}`);
    }
  };

  const startShizuku = async () => {
    try {
      await MockLocationBypass.applyShizukuMock();
      addLog('🔓 Shizuku grant requested');
      Alert.alert(
        'Shizuku Mode',
        '1. Install Shizuku from shizuku.rikka.app\n2. Run: adb shell sh /data/local/tmp/shizuku/start.sh\n3. Then tap Start Mocking',
      );
    } catch (e: any) {
      addLog(`❌ ${e.message}`);
    }
  };

  const pasteCoordinates = async () => {
    try {
      const text = await Clipboard.getString();

      const match = text.match(/(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)/);

      if (!match) {
        Alert.alert(
          'Invalid Format',
          'Clipboard must contain coordinates like: 23.986895,85.356247',
        );
        return;
      }

      const lat = match[1];
      const lng = match[2];

      setLatitude(lat);
      setLongitude(lng);

      mapRef.current?.moveToLocation(parseFloat(lat), parseFloat(lng));

      addLog(`📋 Pasted coordinates: ${lat}, ${lng}`);
    } catch (error) {
      Alert.alert('Error', 'Failed to read clipboard');
    }
  };

  const checkLocation = () => {
    Geolocation.getCurrentPosition(
      pos => {
        console.log(pos);
        setCurrentLat(pos.coords.latitude.toFixed(6));
        setCurrentLng(pos.coords.longitude.toFixed(6));
        setLatitude(pos.coords.latitude.toFixed(2).toString());
        setLongitude(pos.coords.longitude.toFixed(2).toString());
        mapRef.current?.moveToLocation(
          pos.coords.latitude,
          pos.coords.longitude,
        );
        // @ts-ignore
        const m = !!pos.coords.mock;
        setMockFlag(m);
        addLog(
          `📍 ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(
            4,
          )} | mock=${m}`,
        );
      },
      err => {
        addLog(`❌ ${err.message}`);
        console.log(err);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  useEffect(() => {
    AppOpenAdManager.register();
    AppOpenAdManager.load();
    RewardedAdManager.load();
  }, []);

  return (
    <ScrollView
      style={s.container}
      contentContainerStyle={s.content}
      scrollEnabled={scrollEnabled}
    >
      <Text style={s.title}>Mock Location Bypass</Text>
      <Text style={s.subtitle}>Developer Mode — No Root Required</Text>

      {/* Coordinates */}
      <View style={s.card}>
        <Text style={s.section}>Target Coordinates</Text>
        <View style={s.row}>
          <View style={s.grow}>
            <Text style={s.label}>Latitude</Text>
            <TextInput
              style={s.input}
              value={latitude}
              onChangeText={setLatitude}
              placeholder="37.7749"
              keyboardType="numeric"
            />
          </View>
          <View style={s.grow}>
            <Text style={s.label}>Longitude</Text>
            <TextInput
              style={s.input}
              value={longitude}
              onChangeText={setLongitude}
              placeholder="-122.4194"
              keyboardType="numeric"
            />
          </View>
        </View>

        <View style={s.switchRow}>
          <Text style={s.label}>Use Shizuku (stealth)</Text>
          <Switch
            value={useShizuku}
            onValueChange={setUseShizuku}
            trackColor={{ false: '#767577', true: '#58a6ff' }}
          />
        </View>

        <TouchableOpacity
          style={{
            backgroundColor: '#1f6feb',
            padding: 12,
            borderRadius: 8,
            alignItems: 'center',
            marginBottom: 12,
          }}
          onPress={pasteCoordinates}
        >
          <Text style={s.btnText}>📋 Paste Location</Text>
        </TouchableOpacity>

        {!isMocking ? (
          <TouchableOpacity
            style={s.btnStart}
            onPress={() =>
              RewardedAdManager.show(() =>
                useShizuku ? startShizuku() : startMocking(),
              )
            }
          >
            <Text style={s.btnText}>
              {useShizuku ? 'Setup Shizuku First' : 'Start Mocking'}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={s.row}>
            <TouchableOpacity style={s.btnUpdate} onPress={updateLocation}>
              <Text style={s.btnText}>Update</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.btnStop} onPress={stopMocking}>
              <Text style={s.btnText}>Stop</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={s.switchRow}>
        <TouchableOpacity
          style={{
            height: 40,
            justifyContent: 'center',
            alignItems: 'center',
            borderColor: '#fff',
            borderWidth: 1,
            flex: 1,
          }}
          onPress={() => {
            Linking.openSettings();
          }}
        >
          <Text style={{ color: '#fff' }}>Open Location Settings</Text>
        </TouchableOpacity>
      </View>

      {/* <View style={s.switchRow}>
        <TouchableOpacity
          style={{
            height: 40,
            justifyContent: 'center',
            alignItems: 'center',
            borderColor: '#fff',
            borderWidth: 1,
            flex: 1,
          }}
          onPress={() => {
            setIsVisible(true);
          }}
        >
          <Text style={{ color: '#fff' }}>Open Map</Text>
        </TouchableOpacity>
      </View> */}

      {/* Verify */}
      {/* <View style={s.card}>
        <Text style={s.section}>Verify Against Detection</Text>
        <TouchableOpacity style={s.btnCheck} onPress={checkLocation}>
          <Text style={s.btnText}>Read Current Location</Text>
        </TouchableOpacity>
        {currentLat !== '' && (
          <View style={s.result}>
            <Text style={s.resText}>Lat: {currentLat}</Text>
            <Text style={s.resText}>Lng: {currentLng}</Text>
            <Text
              style={[
                s.resText,
                {
                  fontWeight: 'bold',
                  fontSize: 16,
                  color: mockFlag ? '#f44336' : '#4CAF50',
                },
              ]}
            >
              Mock Flag:{' '}
              {mockFlag === null
                ? 'N/A'
                : mockFlag
                ? '⚠️ DETECTED'
                : '✅ HIDDEN'}
            </Text>
          </View>
        )}
        <Text style={s.hint}>
          Open Google Maps or any target app while mocking is active. If they
          show your fake coordinates, the bypass works.
        </Text>
      </View> */}

      {/* Instructions */}
      <View style={s.card}>
        <Text style={s.section}>Setup Instructions</Text>
        <Text style={s.body}>
          1. Settings → About phone → Tap "Build number" 7 times{'\n'}
          2. Settings → System → Developer options{'\n'}
          3. "Select mock location app" → choose MockLocationBypass{'\n'}
          4. Grant Location permission when prompted{'\n'}
          5. Enter coordinates and tap Start Mocking{'\n'}
          {'\n'}
          🔹 Shizuku (optional, more stealth):{'\n'}- Install from
          shizuku.rikka.app{'\n'}- Enable: adb shell sh
          /data/local/tmp/shizuku/start.sh{'\n'}- Toggle "Use Shizuku" in app
          and tap the button
        </Text>
      </View>

      {/* Log */}
      <View style={s.card}>
        <TouchableOpacity onPress={() => setLog([])}>
          <Text style={[s.section, { color: '#58a6ff' }]}>
            Event Log ({log.length}) — tap to clear
          </Text>
        </TouchableOpacity>
        <View style={s.logBox}>
          {log.length === 0 ? (
            <Text style={s.logEmpty}>No events yet</Text>
          ) : (
            log.map((e, i) => (
              <Text key={i} style={s.logEntry}>
                {e}
              </Text>
            ))
          )}
        </View>
      </View>
      {/* <CoordinatePicker
        isVisible={isVisible}
        onClose={() => setIsVisible(false)}
        ref={mapRef}
        initialLocation={{
          lat: latitude,
          lon: longitude,
        }}
        onMapTouchStart={() => setScrollEnabled(false)}
        onMapTouchEnd={() => setScrollEnabled(true)}
        onLocationSelect={(lat, lng) => {
          console.log(lat, lng);
          setLatitude(lat.toString());
          setLongitude(lng.toString());
        }}
      /> */}
    </ScrollView>
  );
};

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d1117' },
  content: { padding: 20, paddingBottom: 60 },
  title: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#58a6ff',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#8b949e',
    textAlign: 'center',
    marginBottom: 24,
  },
  card: {
    backgroundColor: '#161b22',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#30363d',
  },
  section: {
    fontSize: 18,
    fontWeight: '600',
    color: '#c9d1d9',
    marginBottom: 12,
  },
  row: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1 },
  label: { color: '#8b949e', fontSize: 13, marginBottom: 4 },
  input: {
    backgroundColor: '#0d1117',
    color: '#c9d1d9',
    borderWidth: 1,
    borderColor: '#30363d',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 12,
  },
  btnStart: {
    backgroundColor: '#238636',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnUpdate: {
    flex: 1,
    backgroundColor: '#1f6feb',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnStop: {
    flex: 1,
    backgroundColor: '#da3633',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnCheck: {
    backgroundColor: '#21262d',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#30363d',
  },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  result: {
    backgroundColor: '#0d1117',
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#30363d',
  },
  resText: { color: '#c9d1d9', fontSize: 14, marginVertical: 2 },
  hint: { color: '#8b949e', fontSize: 12, marginTop: 12, lineHeight: 18 },
  body: { color: '#8b949e', fontSize: 13, lineHeight: 22 },
  logBox: {
    backgroundColor: '#0d1117',
    borderRadius: 8,
    padding: 10,
    maxHeight: 200,
    borderWidth: 1,
    borderColor: '#30363d',
  },
  logEmpty: { color: '#484f58', fontStyle: 'italic' },
  logEntry: {
    color: '#8b949e',
    fontSize: 11,
    fontFamily: 'monospace',
    marginVertical: 1,
  },
});

export default App;
