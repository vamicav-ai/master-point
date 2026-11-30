import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

export default function App() {
  const [tab, setTab] = useState("Home");
  const batches = [
    { title: "Class 10 Science", progress: 68, color: "#7467df" },
    { title: "Class 10 Mathematics", progress: 54, color: "#58afb9" },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>MONDAY, 30 NOVEMBER</Text>
            <Text style={styles.title}>Good morning, Rahul 👋</Text>
          </View>
          <View style={styles.avatar}><Text style={styles.avatarText}>RS</Text></View>
        </View>

        <View style={styles.hero}>
          <Text style={styles.heroLabel}>TODAY'S CLASS</Text>
          <Text style={styles.heroTitle}>Electromagnetic Waves</Text>
          <Text style={styles.heroMeta}>Physics · 5:30 PM</Text>
          <TouchableOpacity style={styles.joinButton}><Text style={styles.joinText}>Join class</Text></TouchableOpacity>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>My batches</Text>
          <Text style={styles.link}>View all</Text>
        </View>
        {batches.map((batch) => (
          <TouchableOpacity style={styles.batchCard} key={batch.title}>
            <View style={[styles.batchIcon, { backgroundColor: batch.color }]}><Text style={styles.batchIconText}>{batch.title.includes("Science") ? "SCI" : "MATH"}</Text></View>
            <View style={styles.batchInfo}>
              <Text style={styles.batchTitle}>{batch.title}</Text>
              <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${batch.progress}%`, backgroundColor: batch.color }]} /></View>
              <Text style={styles.progressText}>{batch.progress}% completed</Text>
            </View>
          </TouchableOpacity>
        ))}

        <View style={styles.stats}>
          <View style={styles.stat}><Text style={styles.statValue}>72</Text><Text style={styles.statLabel}>Lectures</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>20</Text><Text style={styles.statLabel}>Reels</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>86%</Text><Text style={styles.statLabel}>Average</Text></View>
        </View>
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
  hero: { height: 190, borderRadius: 18, padding: 22, backgroundColor: "#6658D8", justifyContent: "center", marginBottom: 22 },
  heroLabel: { color: "#CEC9F7", fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  heroTitle: { color: "#fff", fontSize: 21, fontWeight: "800", marginTop: 8 },
  heroMeta: { color: "#DDD9FA", fontSize: 13, marginTop: 5 },
  joinButton: { width: 110, height: 38, borderRadius: 9, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", marginTop: 18 },
  joinText: { color: "#6253CF", fontWeight: "800", fontSize: 12 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  sectionTitle: { color: "#202337", fontSize: 17, fontWeight: "800" },
  link: { color: "#6656D4", fontSize: 12, fontWeight: "700" },
  batchCard: { height: 92, backgroundColor: "#fff", borderRadius: 12, marginBottom: 10, padding: 10, flexDirection: "row", alignItems: "center" },
  batchIcon: { width: 72, height: 72, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  batchIconText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  batchInfo: { flex: 1, marginLeft: 12 },
  batchTitle: { color: "#343747", fontSize: 14, fontWeight: "800", marginBottom: 10 },
  progressTrack: { height: 5, borderRadius: 5, backgroundColor: "#ECEEF4", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 5 },
  progressText: { color: "#9A9DAB", fontSize: 9, marginTop: 5, textAlign: "right" },
  stats: { height: 82, marginTop: 10, backgroundColor: "#fff", borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-around" },
  stat: { alignItems: "center" },
  statValue: { color: "#343747", fontSize: 18, fontWeight: "900" },
  statLabel: { color: "#9A9DAB", fontSize: 10, marginTop: 3 },
  tabs: { height: 68, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#ECEEF4", flexDirection: "row", paddingBottom: 5 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center" },
  tabDot: { width: 18, height: 5, borderRadius: 5, backgroundColor: "#D5D7DF", marginBottom: 5 },
  tabDotActive: { backgroundColor: "#6656D4" },
  tabText: { color: "#A3A6B2", fontSize: 9, fontWeight: "700" },
  tabTextActive: { color: "#6656D4" },
});
