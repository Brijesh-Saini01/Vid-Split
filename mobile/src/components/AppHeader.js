import { Ionicons } from "@expo/vector-icons";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

export default function AppHeader({ theme, user, onCycleTheme, onOpenAccount }) {
  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: theme.surface,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <View style={styles.brandRow}>
        <Image
          source={require("../../assets/logo.png")}
          style={styles.logoImage}
          resizeMode="cover"
        />
        <View style={styles.brandTextWrap}>
          <Text style={[styles.brandTitle, { color: theme.text }]} numberOfLines={1}>
            Vid<Text style={{ color: theme.aqua }}>Split</Text>
          </Text>
          <Text style={[styles.brandSub, { color: theme.subtle }]} numberOfLines={1}>
            {user ? "Creator Workspace" : "Mobile Studio"}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable
          onPress={onCycleTheme}
          style={[
            styles.themeButton,
            { borderColor: theme.border, backgroundColor: theme.surfaceElevated },
          ]}
          accessibilityLabel="Switch theme"
        >
          <View style={[styles.themeDot, { backgroundColor: theme.aqua }]} />
          <Text style={[styles.themeText, { color: theme.text }]} numberOfLines={1}>
            {theme.label}
          </Text>
          <Ionicons name="color-palette-outline" size={15} color={theme.aqua} />
        </Pressable>

        <Pressable
          onPress={onOpenAccount}
          style={[
            styles.userPill,
            {
              backgroundColor: user ? theme.successBg : theme.aqua,
              borderColor: user ? theme.aqua : "transparent",
            },
          ]}
        >
          <Text
            style={[
              styles.userPillText,
              { color: user ? theme.aqua : "#0b1220" },
            ]}
            numberOfLines={1}
          >
            {user ? user.name : "Login"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  brandRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logoImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
    flexShrink: 0,
  },
  brandTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: "900",
  },
  brandSub: {
    fontSize: 11,
    fontWeight: "700",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  themeButton: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  themeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  themeText: {
    fontSize: 12,
    fontWeight: "800",
    maxWidth: 68,
  },
  userPill: {
    maxWidth: 96,
    minHeight: 36,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  userPillText: {
    fontSize: 12,
    fontWeight: "800",
  },
});
