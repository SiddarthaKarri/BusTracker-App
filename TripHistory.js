import React from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';

export default function TripHistory({ trips = [] }) {
  if (!trips.length) return (
    <View style={styles.empty}><Text style={styles.emptyText}>No trips yet.</Text></View>
  );
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Trip History</Text>
      <FlatList
        data={trips}
        keyExtractor={(_, i) => i.toString()}
        renderItem={({ item }) => (
          <View style={styles.tripItem}>
            <Text style={styles.tripText}>🚌 {item.busNumber} | {item.vehicleNumber}</Text>
            <Text style={styles.tripText}>Start: {item.startTime}</Text>
            <Text style={styles.tripText}>End: {item.endTime || 'Ongoing'}</Text>
            <Text style={styles.tripText}>Distance: {item.distance ? `${item.distance.toFixed(2)} km` : 'N/A'}</Text>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { margin: 16},
  title: { fontWeight: 'bold', fontSize: 18, marginBottom: 8 },
  tripItem: { backgroundColor: '#F4F6FB', borderRadius: 8, padding: 10, marginBottom: 10 },
  tripText: { fontSize: 14, color: '#222' },
  empty: { alignItems: 'center', margin: 20 },
  emptyText: { color: '#888', fontSize: 16 },
});
