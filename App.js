import React, { useState, useEffect, useRef } from "react";
import * as Notifications from 'expo-notifications';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  FlatList,
  TouchableOpacity,
  StatusBar,
  Platform,
  Appearance,
  Animated,
  DeviceEventEmitter,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import ProfileModal from './ProfileModal';
import LoadingOverlay from './LoadingOverlay';
import MapPreview from './MapPreview';
import * as Animatable from 'react-native-animatable';
import { showToast } from './toastUtil';
import { useFonts } from 'expo-font';
const LOCATION_TASK = "background-location-task";

// Background Task with GPS batching
TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  try {
    if (error) {
      console.log("TaskManager Error:", error);
      return;
    }
    if (data) {
      const { locations } = data;
      const loc = locations[0];
      const { latitude, longitude, speed = 0, heading = 0, timestamp } = loc.coords;
      DeviceEventEmitter.emit("backgroundLocation", { latitude, longitude, speed, heading, timestamp });
    }
  } catch (err) {
    console.log("Background Task Exception:", err);
  }
});

// THEMES
const lightTheme = {
  primary: "#0057D9",
  accent: "#FFD600",
  background: "#F4F6FB",
  card: "#fff",
  text: "#222",
  border: "#E0E6ED",
  success: "#28a745",
  error: "#E53935",
};
const darkTheme = {
  primary: "#0057D9",
  accent: "#FFD600",
  background: "#181C24",
  card: "#232A36",
  text: "#fff",
  border: "#2C3440",
  success: "#28a745",
  error: "#E53935",
};

export default function App() {
  // Navigation state: 'dashboard' | 'profile' | 'tripHistory' | 'tripSummary'
  const [activePage, setActivePage] = useState('dashboard');
  const [lastTripSummary, setLastTripSummary] = useState(null);
  // fonts
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
  });
  // Notifications setup
  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: false, shouldSetBadge: false })
    });
    (async () => {
      await Notifications.requestPermissionsAsync();
    })();
  }, []);
  // Periodically send latest location to backend every 2 minutes
  useEffect(() => {
    if (!tracking || !tripId) return;
    const interval = setInterval(async () => {
      if (!location) {
        console.log('[LOCATION SEND] No location to send.');
        return;
      }
      try {
        const requestBody = {
          busId: String(busNumber),
          tripId: String(typeof tripId === 'object' && tripId.tripId ? tripId.tripId : tripId),
          point: {
            lat: Number(location.latitude),
            lng: Number(location.longitude),
            ts: Number(Date.now()),
          }
        };
        console.log('[LOCATION SEND] Sending:', JSON.stringify(requestBody, null, 2));
        const res = await fetch('https://travel-partner-backend-1.onrender.com/driver/gps/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });
        const resText = await res.text();
        if (!res.ok) {
          console.log('[LOCATION SEND ERROR] Backend responded with:', res.status, resText);
          showToast('error', 'Backend Sync Failed', `Status ${res.status}: ${resText}`);
        } else {
          console.log('[LOCATION SEND] Success! Response:', resText);
          setBackendSynced(new Date().toLocaleTimeString());
        }
      } catch (e) {
        console.log('[LOCATION SEND ERROR]', e);
        showToast('error', 'Backend Sync Failed', e.message || 'Could not reach backend for GPS');
      }
    }, 120000); // 2 minutes
    return () => clearInterval(interval);
  }, [tracking, tripId, location, busNumber]);
  const colorScheme = Appearance.getColorScheme();
  const [darkMode, setDarkMode] = useState(colorScheme === 'dark');
  const theme = darkMode ? darkTheme : lightTheme;

  const [driverName, setDriverName] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [busNumber, setBusNumber] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [routeId, setRouteId] = useState("");
  const [tripId, setTripId] = useState(null);
  const [gpsBatch, setGpsBatch] = useState([]);
  const [busHistory, setBusHistory] = useState([]);
  const [tracking, setTracking] = useState(false);
  const [lastSynced, setLastSynced] = useState(null); // Device time
  const [backendSynced, setBackendSynced] = useState(null); // Backend time
  // Removed profileVisible, navigation now handled by activePage
  const [loading, setLoading] = useState(false);
  const [location, setLocation] = useState(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [tripHistory, setTripHistory] = useState([]);
  // Removed showTripHistory, navigation now handled by activePage
  const [currentTrip, setCurrentTrip] = useState(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      setDarkMode(colorScheme === 'dark');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    (async () => {
      const savedBuses = await AsyncStorage.getItem("busHistory");
      if (savedBuses) setBusHistory(JSON.parse(savedBuses));
      const savedTrips = await AsyncStorage.getItem("tripHistory");
      if (savedTrips) setTripHistory(JSON.parse(savedTrips));
    })();
  }, []);

  // Listen to background location updates
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener("backgroundLocation", (coords) => {
      setLocation(coords);
      setLastSynced(new Date().toLocaleTimeString());
      if(coords.backendTime) setBackendSynced(new Date(coords.backendTime).toLocaleTimeString());

      // Update trip distance
      if (currentTrip && coords.latitude && coords.longitude) {
        setCurrentTrip(prev => {
          if (!prev) return prev;
          const last = prev.locations[prev.locations.length - 1];
          let dist = prev.distance || 0;
          if (last) {
            dist += getDistanceFromLatLonInKm(last.latitude, last.longitude, coords.latitude, coords.longitude);
          }
          return {
            ...prev,
            locations: [...prev.locations, coords],
            distance: dist,
          };
        });
      }
    });
    return () => sub.remove();
  }, [currentTrip]);

  function getDistanceFromLatLonInKm(lat1,lon1,lat2,lon2) {
    var R = 6371;
    var dLat = (lat2-lat1) * Math.PI/180;
    var dLon = (lon2-lon1) * Math.PI/180;
    var a = 0.5 - Math.cos(dLat)/2 + Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) * (1-Math.cos(dLon))/2;
    return R * 2 * Math.asin(Math.sqrt(a));
  }

  const saveBusHistory = async (history) => {
    setBusHistory(history);
    await AsyncStorage.setItem("busHistory", JSON.stringify(history));
  };

  const handleLogin = () => {
    if (!driverName.trim()) {
      showToast('error', 'Missing Name', 'Please enter driver name');
      return;
    }
    setLoggedIn(true);
    showToast('success', 'Welcome', `Hello, ${driverName}!`);
  };

  const selectBus = (bus) => {
    setBusNumber(bus.busNumber);
    setVehicleNumber(bus.vehicleNumber);
  };

  const startTracking = () => {
    if (!busNumber || !vehicleNumber) {
      showToast('error', 'Missing Info', 'Please enter Bus Number and Vehicle Number');
      return;
    }
    setShowConfirm(true);
  };

  const confirmStartTracking = async () => {
    setShowConfirm(false);
    setLoading(true);
    try {
      const exists = busHistory.find(
        (b) => b.busNumber === busNumber && b.vehicleNumber === vehicleNumber
      );
      if (!exists) {
        // Add bus to backend
        try {
          const busPayload = {
            _id: busNumber + '-' + vehicleNumber,
            routeId: routeId || 'default-route',
            number: busNumber,
          };
          const res = await fetch('https://travel-partner-backend-1.onrender.com/driver/buses/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(busPayload),
          });
          if (res.ok) {
            showToast('success', 'Bus Added', 'Bus added to backend');
          } else {
            const errText = await res.text();
            showToast('error', 'Bus Add Failed', errText);
          }
        } catch (e) {
          showToast('error', 'Bus Add Error', e.message || 'Could not add bus to backend');
        }
        const newHistory = [...busHistory, { busNumber, vehicleNumber }];
        await saveBusHistory(newHistory);
      }
      const { status: fgStatus } = await Location.requestForegroundPermissionsAsync();
      if (fgStatus !== 'granted') {
        showToast('error', 'Permission Denied', 'Foreground location required');
        setLoading(false);
        return;
      }
      const { status: bgStatus } = await Location.requestBackgroundPermissionsAsync();
      if (bgStatus !== 'granted') {
        showToast('error', 'Permission Denied', 'Background location required');
        setLoading(false);
        return;
      }
      // Extra Android 10+ check
      if (Platform.OS === 'android' && Platform.Version >= 29 && bgStatus !== 'granted') {
        showToast('error', 'Android 10+ requires background location permission. Please enable it in app settings.');
        setLoading(false);
        return;
      }
      // Start trip in backend
      let startRes;
      try {
        startRes = await fetch('https://travel-partner-backend-1.onrender.com/driver/trips/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            busId: busNumber,
            routeId: routeId || 'default-route',
            startTs: new Date().toISOString(),
          }),
        });
      } catch (e) {
        showToast('error', 'Backend Error', e.message || 'Could not reach backend to start trip');
        setLoading(false);
        return;
      }
      if (!startRes.ok) {
        showToast('error', 'Backend Error', 'Failed to start trip: ' + startRes.status);
        setLoading(false);
        return;
      }
      const tripIdVal = await startRes.json();
      setTripId(tripIdVal);
      setGpsBatch([]);
      await AsyncStorage.setItem("gpsBatch", JSON.stringify([]));
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setLocation(loc.coords);
      const trip = {
        busNumber,
        vehicleNumber,
        startTime: new Date().toLocaleString(),
        endTime: null,
        distance: 0,
        locations: [loc.coords],
      };
      setCurrentTrip(trip);
      await Location.startLocationUpdatesAsync(LOCATION_TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 180000, // 3 mins
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: "🚍 Bus Tracking",
          notificationBody: "Your location is being shared.",
        },
      });
      setTracking(true);
      setLastSynced(new Date().toLocaleTimeString());
      showToast('success', 'Tracking Started', 'Background location sharing is active.');
        // Push notification: Trip started
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Trip Started',
            body: `Trip started for Bus ${busNumber}`,
          },
          trigger: null,
        });
    } catch (err) {
      console.log(err);
      showToast('error', 'Error', 'Could not start tracking.');
    }
    setLoading(false);
  };

  const endTrip = async () => {
    if (currentTrip) {
      // Calculate duration and avg speed
      const endTime = new Date();
      const startTime = new Date(currentTrip.startTime);
      const durationMs = endTime - startTime;
      const durationMin = durationMs / 60000;
      const distance = currentTrip.distance || 0;
      const avgSpeed = distance && durationMin ? (distance / (durationMin / 60)) : 0;
      const finishedTrip = { ...currentTrip, endTime: endTime.toLocaleString() };
      const updatedTrips = [finishedTrip, ...tripHistory];
      setTripHistory(updatedTrips);
      await AsyncStorage.setItem("tripHistory", JSON.stringify(updatedTrips));
      setLastTripSummary({
        ...finishedTrip,
        durationMin,
        avgSpeed,
      });
      setActivePage('tripSummary');
      setCurrentTrip(null);
    }
  };

  const handleLogout = async () => {
  if (tracking) await endTrip();
  setLoggedIn(false);
  setTracking(false);
  setDriverName("");
  setBusNumber("");
  setVehicleNumber("");
  setLocation(null);
  setActivePage('dashboard');
  showToast('info', 'Logged Out', 'You have been logged out.');
  };

  const stopTracking = async () => {
    try {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK);
    } catch {}
    // Push notification: Trip ended
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Trip Ended',
        body: `Trip ended for Bus ${busNumber}`,
      },
      trigger: null,
    });
    // Send any remaining GPS batch
    let batch = gpsBatch;
    try {
      const stored = await AsyncStorage.getItem("gpsBatch");
      if (stored) batch = JSON.parse(stored);
    } catch {}
    if (location && tripId) {
      try {
        const requestBody = {
          busId: String(busNumber),
          tripId: String(typeof tripId === 'object' && tripId.tripId ? tripId.tripId : tripId),
          point: {
            lat: Number(location.latitude),
            lng: Number(location.longitude),
            ts: Number(Date.now()),
          }
        };
        await fetch('https://travel-partner-backend-1.onrender.com/driver/gps/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });
      } catch (e) {
        console.log('Final GPS send error', e);
        showToast('error', 'Backend Sync Failed', e.message || 'Could not reach backend for final GPS');
      }
    }
    // End trip in backend
    if (tripId) {
      try {
        await fetch('https://travel-partner-backend-1.onrender.com/driver/trips/end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tripId }),
        });
      } catch (e) {
        console.log('End trip error', e);
        showToast('error', 'Backend Error', e.message || 'Could not reach backend to end trip');
      }
    }
    await endTrip();
    setTracking(false);
    setCurrentTrip(null);
    setLocation(null);
    setTripId(null);
    setGpsBatch([]);
    await AsyncStorage.setItem("gpsBatch", JSON.stringify([]));
    showToast('info', 'Tracking Stopped', 'Trip ended and saved.');
  };
  if (!fontsLoaded) {
    return null; // Or you could return a <LoadingOverlay visible={true} />
  }
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}> 
      <StatusBar barStyle={darkMode ? 'light-content' : 'dark-content'} backgroundColor={theme.primary} />

      <View style={[styles.headerBar, { backgroundColor: theme.primary }]}> 
        <Text style={styles.headerText}>Bus Driver App</Text>
        {loggedIn && (
          <TouchableOpacity style={styles.avatarBtn} onPress={() => setActivePage('profile')}>
            <Ionicons name="person-circle" size={36} color={theme.accent} />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.themeBtn} onPress={() => setDarkMode(d => !d)}>
          <Ionicons name={darkMode ? "sunny" : "moon"} size={24} color={theme.accent} />
        </TouchableOpacity>
      </View>

      {/* Navigation: Full-page views */}
      {activePage === 'profile' && (
        <View style={{ flex: 1, backgroundColor: theme.background }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }}>
            <TouchableOpacity onPress={() => setActivePage('dashboard')} style={{ marginRight: 8 }}>
              <Ionicons name="arrow-back" size={28} color={theme.primary} />
            </TouchableOpacity>
            <Text style={{ fontSize: 20, fontWeight: 'bold', color: theme.primary }}>Profile</Text>
          </View>
          <ProfileModal
            visible={true}
            driverName={driverName}
            onLogout={handleLogout}
            onClose={() => setActivePage('dashboard')}
            tripHistory={tripHistory}
          />
        </View>
      )}

      {activePage === 'tripHistory' && (
        <View style={{ flex: 1, backgroundColor: theme.background }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }}>
            <TouchableOpacity onPress={() => setActivePage('dashboard')} style={{ marginRight: 8 }}>
              <Ionicons name="arrow-back" size={28} color={theme.primary} />
            </TouchableOpacity>
            <Text style={{ fontSize: 20, fontWeight: 'bold', color: theme.primary }}>Trip History</Text>
          </View>
          <FlatList
            data={tripHistory}
            keyExtractor={(item, index) => index.toString()}
            renderItem={({ item }) => (
              <View style={{ padding: 10, borderBottomWidth: 1, borderColor: theme.border }}>
                <Text style={{ fontWeight: 'bold', color: theme.text }}>Bus: {item.busNumber} | Vehicle: {item.vehicleNumber}</Text>
                <Text style={{ color: theme.text }}>Start: {item.startTime}</Text>
                <Text style={{ color: theme.text }}>End: {item.endTime || "Ongoing"}</Text>
                <Text style={{ color: theme.text }}>Distance: {item.distance ? item.distance.toFixed(2) : 0} km</Text>
              </View>
            )}
            ListEmptyComponent={<Text style={{ color: theme.text, textAlign: 'center', marginTop: 10 }}>No trips yet</Text>}
            style={{ margin: 12 }}
          />
        </View>
      )}

      {activePage === 'tripSummary' && lastTripSummary && (
        <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12, position: 'absolute', top: 0, left: 0 }}>
            <TouchableOpacity onPress={() => setActivePage('dashboard')} style={{ marginRight: 8 }}>
              <Ionicons name="arrow-back" size={28} color={theme.primary} />
            </TouchableOpacity>
            <Text style={{ fontSize: 20, fontWeight: 'bold', color: theme.primary }}>Trip Summary</Text>
          </View>
          <View style={{ backgroundColor: theme.card, borderRadius: 18, padding: 20, minWidth: 300, maxWidth: 350, alignItems: 'center', marginTop: 60 }}>
            <Text style={{ color: theme.text, marginBottom: 4 }}>Bus: {lastTripSummary.busNumber} | Vehicle: {lastTripSummary.vehicleNumber}</Text>
            <Text style={{ color: theme.text, marginBottom: 4 }}>Start: {lastTripSummary.startTime}</Text>
            <Text style={{ color: theme.text, marginBottom: 4 }}>End: {lastTripSummary.endTime}</Text>
            <Text style={{ color: theme.text, marginBottom: 4 }}>Distance: {lastTripSummary.distance ? lastTripSummary.distance.toFixed(2) : 0} km</Text>
            <Text style={{ color: theme.text, marginBottom: 4 }}>Duration: {lastTripSummary.durationMin ? lastTripSummary.durationMin.toFixed(1) : 0} min</Text>
            <Text style={{ color: theme.text, marginBottom: 8 }}>Avg Speed: {lastTripSummary.avgSpeed ? lastTripSummary.avgSpeed.toFixed(2) : 0} km/h</Text>
            <MapPreview
              latitude={lastTripSummary.locations && lastTripSummary.locations[0]?.latitude}
              longitude={lastTripSummary.locations && lastTripSummary.locations[0]?.longitude}
            />
            <TouchableOpacity style={[styles.button, { backgroundColor: theme.primary, marginTop: 10 }]} onPress={() => setActivePage('dashboard')}>
              <Text style={styles.buttonText}>Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Dashboard and overlays */}
      {activePage === 'dashboard' && (
        <>
          <LoadingOverlay visible={loading} />

          {showConfirm && (
            <View style={styles.confirmOverlay}>
              <View style={[styles.confirmBox, { backgroundColor: theme.card }]}> 
                <Text style={[styles.title, { color: theme.text }]}>Start Tracking?</Text>
                <Text style={{ color: theme.text, marginVertical: 18, textAlign: 'center' }}>
                  Are you sure you want to start background GPS tracking?
                </Text>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <TouchableOpacity style={[styles.button, { backgroundColor: theme.error }]} onPress={() => setShowConfirm(false)}>
                    <Text style={styles.buttonText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.button, { backgroundColor: theme.success }]} onPress={confirmStartTracking}>
                    <Text style={styles.buttonText}>Start</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}

          <Toast />

          <TouchableOpacity style={{ position: 'absolute', left: 18, top: Platform.OS === 'ios' ? 54 : 34, zIndex: 10, backgroundColor: theme.accent, borderRadius: 20, padding: 6 }} onPress={() => setActivePage('tripHistory')}>
            <Ionicons name="time" size={24} color={theme.primary} />
          </TouchableOpacity>

          {!loggedIn ? (
            <Animatable.View animation="fadeInUp" duration={600} style={[styles.loginBox, { backgroundColor: theme.card }]}> 
              <Ionicons name="person-circle" size={60} color={theme.primary} style={{ alignSelf: 'center', marginBottom: 10 }} />
              <Text style={[styles.title, { color: theme.primary }]}>Driver Login</Text>
              <TextInput
                style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]}
                placeholder="Enter Driver Name"
                value={driverName}
                onChangeText={setDriverName}
                placeholderTextColor={darkMode ? '#aaa' : '#888'}
              />
              <TouchableOpacity style={[styles.button, { backgroundColor: theme.primary }]} onPress={handleLogin}>
                <Text style={styles.buttonText}>Login</Text>
              </TouchableOpacity>
            </Animatable.View>
          ) : !tracking ? (
            <Animatable.View animation="fadeInUp" duration={600} style={[styles.form, { backgroundColor: theme.card }]}> 
              <Text style={[styles.title, { color: theme.primary }]}>Select or Add Bus</Text>
              <FlatList
                data={busHistory}
                keyExtractor={(item, idx) => idx.toString()}
                renderItem={({ item }) => (
                  <TouchableOpacity style={[styles.busItem, { backgroundColor: theme.background }]} onPress={() => selectBus(item)}>
                    <Ionicons name="bus" size={18} color={theme.primary} style={{ marginRight: 8 }} />
                    <Text style={{ color: theme.text }}>{item.busNumber} | {item.vehicleNumber}</Text>
                  </TouchableOpacity>
                )}
                ListEmptyComponent={<Text style={{ color: theme.text, textAlign: 'center', marginVertical: 10 }}>No saved buses yet.</Text>}
                style={{ marginBottom: 10, maxHeight: 120 }}
              />
              <TextInput style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]} placeholder="Bus Number" value={busNumber} onChangeText={setBusNumber} placeholderTextColor={darkMode ? '#aaa' : '#888'} />
              <TextInput style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]} placeholder="Vehicle Number" value={vehicleNumber} onChangeText={setVehicleNumber} placeholderTextColor={darkMode ? '#aaa' : '#888'} />
              <TextInput style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]} placeholder="Route ID" value={routeId} onChangeText={setRouteId} placeholderTextColor={darkMode ? '#aaa' : '#888'} />
              <TouchableOpacity style={[styles.button, { backgroundColor: theme.success }]} onPress={startTracking}>
                <Text style={styles.buttonText}>Start GPS Tracking</Text>
              </TouchableOpacity>
            </Animatable.View>
          ) : (
            <Animatable.View animation="fadeInUp" duration={600} style={[styles.trackingBox, { backgroundColor: theme.card }]}> 
              <Ionicons name="checkmark-circle" size={48} color={theme.success} style={{ marginBottom: 10 }} />
              <Text style={[styles.active, { color: theme.success }]}>Background Tracking Active</Text>
              <Text style={[styles.busInfo, { color: theme.text }]}> 
                Driver: {driverName}{"\n"}Bus: {busNumber} | Vehicle: {vehicleNumber}
              </Text>
              <Text style={[styles.synced, { color: theme.text }]}> 
                Last Device Sync: {lastSynced || "Waiting..."}
              </Text>
              <Text style={[styles.synced, { color: theme.text }]}> 
                Last Backend Sync: {backendSynced || "Waiting..."}
              </Text>
              <MapPreview latitude={location?.latitude} longitude={location?.longitude} />
              <Text style={{ color: theme.text, marginTop: 10, fontWeight: 'bold' }}>Distance: {currentTrip?.distance ? currentTrip.distance.toFixed(2) : 0} km</Text>
              <TouchableOpacity style={[styles.button, { backgroundColor: theme.error, marginTop: 16 }]} onPress={stopTracking}>
                <Text style={styles.buttonText}>Stop Tracking</Text>
              </TouchableOpacity>
            </Animatable.View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 0, justifyContent: "flex-start" },
  headerBar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingTop: Platform.OS === 'ios' ? 50 : 30, paddingBottom: 18, marginBottom: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4, elevation: 4, position: 'relative' },
  headerText: { color: '#fff', fontSize: 22, fontWeight: 'bold', letterSpacing: 1, flex: 1, textAlign: 'center' },
  avatarBtn: { position: 'absolute', right: 48, top: Platform.OS === 'ios' ? 48 : 28, zIndex: 2 },
  themeBtn: { position: 'absolute', right: 10, top: Platform.OS === 'ios' ? 52 : 32, zIndex: 2 },
  title: { fontSize: 20, fontWeight: "bold", marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: 6, padding: 10, marginVertical: 6 },
  button: { paddingVertical: 12, paddingHorizontal: 20, borderRadius: 6, marginVertical: 6, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold' },
  loginBox: { margin: 24, borderRadius: 16, padding: 24, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 4 },
  form: { margin: 24, borderRadius: 16, padding: 24, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 4 },
  busItem: { flexDirection: 'row', alignItems: 'center', padding: 8, marginVertical: 4, borderRadius: 8 },
  trackingBox: { margin: 24, borderRadius: 16, padding: 24, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 4, alignItems: 'center' },
  active: { fontSize: 18, fontWeight: 'bold', marginBottom: 6 },
  busInfo: { fontSize: 16, marginBottom: 6, textAlign: 'center' },
  synced: { fontSize: 14, marginBottom: 2 },
  confirmOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#0008', justifyContent: 'center', alignItems: 'center' },
  confirmBox: { padding: 20, borderRadius: 12, width: '80%', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4, elevation: 5 },
});