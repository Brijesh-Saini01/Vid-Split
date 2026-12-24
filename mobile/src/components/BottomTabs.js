import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

const GUEST_TABS = [
  { id: "home", label: "Home", icon: "home-outline", activeIcon: "home" },
  { id: "splitter", label: "Split", icon: "cut-outline", activeIcon: "cut" },
  { id: "downloader", label: "Download", icon: "cloud-download-outline", activeIcon: "cloud-download" },
  { id: "dashboard", label: "Dashboard", icon: "grid-outline", activeIcon: "grid" },
  { id: "account", label: "Account", icon: "person-outline", activeIcon: "person" },
];

const AUTH_TABS = [
  { id: "dashboard", label: "Dashboard", icon: "grid-outline", activeIcon: "grid" },
  { id: "splitter", label: "Split", icon: "cut-outline", activeIcon: "cut" },
  { id: "downloader", label: "Download", icon: "cloud-download-outline", activeIcon: "cloud-download" },
  { id: "account", label: "Account", icon: "person-outline", activeIcon: "person" },
];

export default function BottomTabs({ activeTab, onSelectTab, theme, isLoggedIn }) {
  const tabs = isLoggedIn ? AUTH_TABS : GUEST_TABS;

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
        },
      ]}
    >
      {tabs.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onSelectTab(tab.id)}
            style={[
              styles.tabButton,
              active && { backgroundColor: theme.successBg },
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Ionicons
              name={active ? tab.activeIcon : tab.icon}
              size={19}
              color={active ? theme.aqua : theme.subtle}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: active ? theme.aqua : theme.subtle, fontWeight: active ? "800" : "600" },
              ]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    borderTopWidth: 1,
    paddingTop: 6,
    paddingBottom: 6,
    paddingHorizontal: 8,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  label: {
    fontSize: 11,
  },
});
