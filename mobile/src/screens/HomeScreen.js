import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

const STUDIOS = [
  {
    id: "splitter",
    title: "Split Studio",
    description: "Pick a phone video, PC local path, or YouTube link and get reels one by one in sequence.",
    cta: "Open splitter",
    pills: ["One-by-one reels", "Clip estimates", "Split history"],
  },
  {
    id: "downloader",
    title: "Download Studio",
    description: "Paste YouTube, Instagram, or Facebook links, preview metadata, pick MP4/MP3, and save.",
    cta: "Open downloader",
    pills: ["MP4 or MP3", "Quality options", "Download history"],
  },
];

const FLOWS = [
  ["01", "Choose source", "Pick a video from your phone, paste a local path, or enter a YouTube URL."],
  ["02", "Set clip size", "Select clip duration in seconds and watch reels appear sequentially as they finish."],
  ["03", "Play & Save #1 -> #N", "Step through every split reel one by one with zero layout collapse."],
];

export default function HomeScreen({ theme, user, videoApiUrl, authApiUrl, serverError, onNavigate }) {
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.badge, { borderColor: "rgba(24,183,165,0.3)", backgroundColor: theme.successBg }]}>
        <Text style={[styles.badgeText, { color: theme.aqua }]}>
          VidSplit Mobile · {user ? `Signed in as ${user.name}` : authApiUrl ? "Render + Auth Ready" : "Render Splitter Ready"}
        </Text>
      </View>

      <Text style={[styles.heroTitle, { color: theme.text }]}>
        Two focused video tools. One clean mobile workspace.
      </Text>
      <Text style={[styles.heroCopy, { color: theme.muted }]}>
        Split long videos into sequential reels and download media cleanly—built with stable cards that never overlap or collapse.
      </Text>

      <View style={styles.ctaRow}>
        <Pressable
          onPress={() => onNavigate("splitter")}
          style={[styles.primaryCta, { backgroundColor: theme.aqua }]}
        >
          <Text style={styles.primaryCtaText}>Split video</Text>
        </Pressable>
        <Pressable
          onPress={() => onNavigate("downloader")}
          style={[styles.secondaryCta, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Text style={[styles.secondaryCtaText, { color: theme.text }]}>Download media</Text>
        </Pressable>
      </View>

      {STUDIOS.map((studio) => (
        <Pressable
          key={studio.id}
          onPress={() => onNavigate(studio.id)}
          style={[styles.studioCard, { backgroundColor: theme.surfaceDarkCard, borderColor: theme.border }]}
        >
          <View style={styles.studioTop}>
            <View style={styles.studioTextCol}>
              <Text style={styles.eyebrow}>WORKSPACE</Text>
              <Text style={styles.studioTitle}>{studio.title}</Text>
              <Text style={styles.studioDesc}>{studio.description}</Text>
            </View>
            <View style={styles.studioCtaPill}>
              <Text style={styles.studioCtaPillText}>{studio.cta}</Text>
            </View>
          </View>
          <View style={styles.pillsRow}>
            {studio.pills.map((pill) => (
              <View key={pill} style={styles.pill}>
                <Text style={styles.pillText}>{pill}</Text>
              </View>
            ))}
          </View>
        </Pressable>
      ))}

      <View style={[styles.flowCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.sectionHeading, { color: theme.text }]}>Sequential split workflow</Text>
        {FLOWS.map(([num, title, desc]) => (
          <View key={num} style={styles.flowRow}>
            <View style={styles.flowNumBox}>
              <Text style={styles.flowNum}>{num}</Text>
            </View>
            <View style={styles.flowTextCol}>
              <Text style={[styles.flowTitle, { color: theme.text }]}>{title}</Text>
              <Text style={[styles.flowDesc, { color: theme.muted }]}>{desc}</Text>
            </View>
          </View>
        ))}
      </View>

      <Pressable
        onPress={() => onNavigate("account")}
        style={[styles.serverBanner, { backgroundColor: theme.surface, borderColor: serverError ? theme.danger : theme.border }]}
      >
        <View style={styles.serverBannerText}>
          <Text style={[styles.serverTitle, { color: theme.text }]}>
            Video API (Render) & Auth API (Vercel)
          </Text>
          <Text style={[styles.serverUrl, { color: serverError ? theme.danger : theme.aqua }]} numberOfLines={2} ellipsizeMode="middle">
            {serverError ? serverError : `Video: ${videoApiUrl}\nAuth: ${authApiUrl || "Not set (tap to configure Vercel URL)"}`}
          </Text>
        </View>
        <Text style={[styles.serverAction, { color: theme.subtle }]}>Manage</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  container: {
    padding: 16,
    paddingBottom: 28,
    gap: 14,
  },
  badge: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "800",
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: "900",
    lineHeight: 33,
  },
  heroCopy: {
    fontSize: 15,
    lineHeight: 22,
  },
  ctaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  primaryCta: {
    flex: 1,
    minWidth: 140,
    minHeight: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryCtaText: {
    color: "#0b1220",
    fontSize: 14,
    fontWeight: "900",
  },
  secondaryCta: {
    flex: 1,
    minWidth: 140,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  secondaryCtaText: {
    fontSize: 14,
    fontWeight: "800",
  },
  studioCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  studioTop: {
    gap: 12,
  },
  studioTextCol: {
    gap: 6,
  },
  eyebrow: {
    color: "#18b7a5",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  studioTitle: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "900",
  },
  studioDesc: {
    color: "#cbd5e1",
    fontSize: 13,
    lineHeight: 19,
  },
  studioCtaPill: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  studioCtaPillText: {
    color: "#0b1220",
    fontSize: 12,
    fontWeight: "900",
  },
  pillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pill: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  pillText: {
    color: "#e2e8f0",
    fontSize: 12,
    fontWeight: "700",
  },
  flowCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  sectionHeading: {
    fontSize: 18,
    fontWeight: "900",
  },
  flowRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  flowNumBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#0b1220",
    borderWidth: 1,
    borderColor: "rgba(24,183,165,0.4)",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  flowNum: {
    color: "#18b7a5",
    fontSize: 13,
    fontWeight: "900",
  },
  flowTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  flowTitle: {
    fontSize: 14,
    fontWeight: "800",
  },
  flowDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  serverBanner: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  serverBannerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  serverTitle: {
    fontSize: 13,
    fontWeight: "800",
  },
  serverUrl: {
    fontSize: 12,
    fontWeight: "700",
  },
  serverAction: {
    fontSize: 12,
    fontWeight: "800",
    flexShrink: 0,
  },
});
