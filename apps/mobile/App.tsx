import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export default function App() {
  const [tab, setTab] = useState("Home");

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>MASTER POINT</Text>
            <Text style={styles.title}>Welcome to learning</Text>
          </View>
          <View style={styles.avatar}><Text style={styles.avatarText}>MP</Text></View>
        </View>

        <View style={styles.emptyCard}>
          <Text style={styles.sectionTitle}>Your learning starts here</Text>
          <Text style={styles.emptyText}>Classes and learning materials will appear when they are available.</Text>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>My batches</Text>
        </View>
        <Text style={styles.emptyText}>No batches are available yet.</Text>
      </ScrollView>

      <View style={styles.tabs}>
        {["Home", "Classes", "Reels", "Tests", "Profile"].map((item) => (
          <TouchableOpacity key={item} style={styles.tab} onPress={() => setTab(item)}>
            <View style={[styles.tabDot, tab === item && styles.tabDotActive]} />
            <Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F7F8FC" },
  container: { padding: 20, paddingBottom: 30 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  eyebrow: { color: "#9A9DAA", fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  title: { color: "#202337", fontSize: 23, fontWeight: "800", marginTop: 5 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#ECE9FB", alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#6656D4", fontWeight: "800" },
  emptyCard: { borderRadius: 18, padding: 22, backgroundColor: "#fff", marginBottom: 22 },
  emptyText: { color: "#8B8E9B", fontSize: 13, lineHeight: 20, marginTop: 8 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  sectionTitle: { color: "#202337", fontSize: 17, fontWeight: "800" },
  tabs: { height: 68, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#ECEEF4", flexDirection: "row", paddingBottom: 5 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center" },
  tabDot: { width: 18, height: 5, borderRadius: 5, backgroundColor: "#D5D7DF", marginBottom: 5 },
  tabDotActive: { backgroundColor: "#6656D4" },
  tabText: { color: "#A3A6B2", fontSize: 9, fontWeight: "700" },
  tabTextActive: { color: "#6656D4" },
});
