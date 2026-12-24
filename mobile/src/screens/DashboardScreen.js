import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { fetchDownloadHistory, fetchVideoJobs } from "../services/api";

export default function DashboardScreen({ theme, user, authApiUrl, onNavigate }) {
  const [jobs, setJobs] = useState([]);
  const [downloads, setDownloads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setError("");
    try {
      const [jobsResult, dlList] = await Promise.all([
        fetchVideoJobs(),
        authApiUrl && user ? fetchDownloadHistory().catch(() => []) : Promise.resolve([]),
      ]);
      setJobs(jobsResult.jobs || []);
      setDownloads(dlList || []);
    } catch (err) {
      setError(err.message || "Could not load dashboard.");
    } finally {
      setLoading(false);
    }
  }, [user, authApiUrl]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData]);

  const totalReels = useMemo(
    () => jobs.reduce((sum, job) => sum + (Array.isArray(job.clips) ? job.clips.length : 0), 0),
    [jobs]
  );

  if (!user && !authApiUrl && jobs.length === 0 && !loading) {
    return (
      <View style={styles.centerBox}>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.eyebrow, { color: theme.aqua }]}>LOGIN REQUIRED</Text>
          <Text style={[styles.title, { color: theme.text }]}>Your creator dashboard is private</Text>
          <Text style={[styles.copy, { color: theme.muted }]}>
            Sign in from the Account tab to view your saved split jobs and download history.
          </Text>
          <Pressable
            onPress={() => onNavigate("account")}
            style={[styles.primaryBtn, { backgroundColor: theme.aqua }]}
          >
            <Text style={styles.primaryBtnText}>Go to Login</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="large" color={theme.aqua} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await loadData();
            setRefreshing(false);
          }}
          tintColor={theme.aqua}
        />
      }
    >
      <View style={[styles.heroCard, { backgroundColor: theme.surface, borderColor: theme.aqua }]}>
        <View style={[styles.badgePill, { backgroundColor: theme.successBg }]}>
          <Text style={[styles.badgePillText, { color: theme.aqua }]}>
            {user ? "CREATOR WORKSPACE" : "RENDER CLOUD WORKSPACE"}
          </Text>
        </View>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
          {user ? `Welcome back, ${user.name}` : "VidSplit Mobile Studio"}
        </Text>
        <Text style={[styles.copy, { color: theme.muted }]} numberOfLines={2} ellipsizeMode="middle">
          {user
            ? user.email
            : "Connected to Render Video Splitter backend (HTTPS + WSS). Split jobs are saved on this device."}
        </Text>
        <View style={styles.quickRow}>
          <Pressable
            onPress={() => onNavigate("splitter")}
            style={[styles.primaryBtn, { backgroundColor: theme.aqua }]}
          >
            <Text style={styles.primaryBtnText}>Open Split Studio</Text>
          </Pressable>
          <Pressable
            onPress={() => onNavigate("downloader")}
            style={[styles.softBtn, { backgroundColor: theme.goldBg, borderColor: theme.gold }]}
          >
            <Text style={[styles.softBtnText, { color: theme.gold }]}>Open Downloader</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.statsGrid}>
        <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.statLabel, { color: theme.subtle }]}>Split jobs</Text>
          <Text style={[styles.statValue, { color: theme.aqua }]}>{jobs.length}</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.statLabel, { color: theme.subtle }]}>Total reels</Text>
          <Text style={[styles.statValue, { color: theme.gold }]}>{totalReels}</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.statLabel, { color: theme.subtle }]}>Downloads</Text>
          <Text style={[styles.statValue, { color: theme.aqua }]}>{downloads.length}</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.statLabel, { color: theme.subtle }]}>Clip sec</Text>
          <Text style={[styles.statValue, { color: theme.gold }]}>
            {user?.settings?.defaultClipDuration || 30}s
          </Text>
        </View>
      </View>

      {error ? (
        <View style={[styles.errorBox, { backgroundColor: theme.dangerBg }]}>
          <Text style={{ color: theme.danger, fontWeight: "700" }}>{error}</Text>
        </View>
      ) : null}

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent split jobs</Text>
          <Pressable onPress={() => onNavigate("splitter")}>
            <Text style={{ color: theme.aqua, fontSize: 12, fontWeight: "800" }}>Open all</Text>
          </Pressable>
        </View>
        {jobs.length === 0 ? (
          <Text style={[styles.copy, { color: theme.muted }]}>No split jobs yet.</Text>
        ) : (
          jobs.slice(0, 5).map((job) => (
            <Pressable
              key={job._id}
              onPress={() => onNavigate("splitter")}
              style={[styles.itemCard, { borderColor: theme.border, backgroundColor: theme.surfaceElevated }]}
            >
              <View style={styles.itemTop}>
                <Text style={[styles.itemTitle, { color: theme.text }]} numberOfLines={2}>
                  {job.title}
                </Text>
                <Text style={[styles.itemStatus, { color: theme.aqua }]}>{job.status}</Text>
              </View>
              <Text style={[styles.itemMeta, { color: theme.subtle }]}>
                {job.sourceType} · {job.chunkDuration}s · {(job.clips || []).length} reels
              </Text>
            </Pressable>
          ))
        )}
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent downloads</Text>
          <Pressable onPress={() => onNavigate("downloader")}>
            <Text style={{ color: theme.gold, fontSize: 12, fontWeight: "800" }}>Open all</Text>
          </Pressable>
        </View>
        {downloads.length === 0 ? (
          <Text style={[styles.copy, { color: theme.muted }]}>No downloads yet.</Text>
        ) : (
          downloads.slice(0, 5).map((item) => (
            <Pressable
              key={item._id}
              onPress={() => onNavigate("downloader")}
              style={[styles.itemCard, { borderColor: theme.border, backgroundColor: theme.surfaceElevated }]}
            >
              <View style={styles.itemTop}>
                <Text style={[styles.itemTitle, { color: theme.text }]} numberOfLines={1}>
                  {item.title || "Untitled download"}
                </Text>
                <Text style={[styles.itemStatus, { color: theme.aqua }]}>{item.status}</Text>
              </View>
              <Text style={[styles.itemMeta, { color: theme.subtle }]}>
                {item.platform} · {item.format?.toUpperCase() || "MP4"}
              </Text>
            </Pressable>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  container: { padding: 16, paddingBottom: 28, gap: 14 },
  centerBox: { flex: 1, padding: 16, justifyContent: "center" },
  heroCard: { borderRadius: 20, borderWidth: 1, padding: 18, gap: 10 },
  badgePill: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  badgePillText: { fontSize: 10, fontWeight: "900", letterSpacing: 1.1 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  eyebrow: { fontSize: 11, fontWeight: "900", letterSpacing: 1.4 },
  title: { fontSize: 22, fontWeight: "900" },
  copy: { fontSize: 14, lineHeight: 20 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 4 },
  primaryBtn: {
    flex: 1,
    minWidth: 135,
    minHeight: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  primaryBtnText: { color: "#0b1220", fontSize: 14, fontWeight: "900" },
  softBtn: {
    flex: 1,
    minWidth: 135,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  softBtnText: { fontSize: 14, fontWeight: "800" },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statCard: {
    flex: 1,
    minWidth: "45%",
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  statLabel: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6 },
  statValue: { fontSize: 26, fontWeight: "900" },
  errorBox: { borderRadius: 12, padding: 12 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sectionTitle: { fontSize: 17, fontWeight: "900" },
  itemCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 4 },
  itemTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  itemTitle: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: "800" },
  itemStatus: { fontSize: 12, fontWeight: "800", flexShrink: 0 },
  itemMeta: { fontSize: 12, fontWeight: "600" },
});
