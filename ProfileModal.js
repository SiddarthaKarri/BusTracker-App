import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function ProfileModal({ visible, driverName, onLogout, onClose, tripHistory = [] }) {
  if (!visible) return null;
  const initials = driverName ? driverName.split(' ').map(n => n[0]).join('').toUpperCase() : '?';
  // Trip stats
  const totalTrips = tripHistory.length;
  const totalDistance = tripHistory.reduce((sum, t) => sum + (t.distance || 0), 0);
  const avgSpeed = (() => {
    let totalDurationHrs = 0;
    tripHistory.forEach(t => {
      if (t.startTime && t.endTime) {
        const d = (new Date(t.endTime) - new Date(t.startTime)) / 3600000;
        totalDurationHrs += d > 0 ? d : 0;
      }
    });
    return totalDurationHrs > 0 ? totalDistance / totalDurationHrs : 0;
  })();
  return (
    <View style={styles.overlay}>
      <View style={styles.modal}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <Text style={styles.name}>{driverName}</Text>
        <View style={styles.statsBox}>
          <Text style={styles.statsTitle}>Trip Stats</Text>
          <Text style={styles.statsText}>Total Trips: {totalTrips}</Text>
          <Text style={styles.statsText}>Total Distance: {totalDistance.toFixed(2)} km</Text>
          <Text style={styles.statsText}>Avg Speed: {avgSpeed.toFixed(2)} km/h</Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
          <Ionicons name="log-out-outline" size={20} color="#fff" />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
          <Ionicons name="close" size={24} color="#888" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ovkerlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: '#0008',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000000,
  },
  modal: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 28,
    alignItems: 'center',
    minWidth: 260,
    position: 'relative',
  },
  avatarCircle: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: '#0057D9',
    justifyContent: 'center', alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: {
    color: '#fff', fontSize: 28, fontWeight: 'bold',
  },
  name: {
    fontSize: 18, fontWeight: 'bold', color: '#222', marginBottom: 18,
  },
  logoutBtn: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#E53935',
    paddingVertical: 10, paddingHorizontal: 22, borderRadius: 8, marginBottom: 10,
  },
  logoutText: {
    color: '#fff', fontWeight: 'bold', marginLeft: 8, fontSize: 16,
  },
  statsBox: {
    marginVertical: 10,
    alignItems: 'center',
    backgroundColor: '#f4f6fb',
    borderRadius: 10,
    padding: 10,
    width: 200,
  },
  statsTitle: {
    fontWeight: 'bold', fontSize: 16, marginBottom: 4, color: '#0057D9',
  },
  statsText: {
    fontSize: 14, color: '#222', marginBottom: 2,
  },
  closeBtn: {
    position: 'absolute', top: 10, right: 10,
    padding: 6,
  },
});
