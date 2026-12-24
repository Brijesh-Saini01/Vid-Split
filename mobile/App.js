import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import AppHeader from "./src/components/AppHeader";
import BottomTabs from "./src/components/BottomTabs";
import AccountScreen from "./src/screens/AccountScreen";
import DashboardScreen from "./src/screens/DashboardScreen";
import DownloaderScreen from "./src/screens/DownloaderScreen";
import HomeScreen from "./src/screens/HomeScreen";
import SplitterScreen from "./src/screens/SplitterScreen";
import {
  fetchCurrentUser,
  getAuthApiBaseUrl,
  getDefaultAuthApiUrl,
  getDefaultVideoApiUrl,
  getVideoApiBaseUrl,
  testVideoServerConnection,
} from "./src/services/api";
import { getTheme, MOBILE_THEMES } from "./src/theme";

const THEME_KEY = "vidsplit_mobile_theme";

export default function App() {
  const [activeTab, setActiveTab] = useState("home");
  const [themeMode, setThemeMode] = useState("dark");
  const [user, setUser] = useState(null);
  const [videoApiUrl, setVideoApiUrl] = useState(getDefaultVideoApiUrl());
  const [authApiUrl, setAuthApiUrl] = useState(getDefaultAuthApiUrl());
  const [serverError, setServerError] = useState("");

  const theme = useMemo(() => getTheme(themeMode), [themeMode]);

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then((saved) => {
        if (saved && MOBILE_THEMES.some((item) => item.id === saved)) {
          setThemeMode(saved);
        }
      })
      .catch(() => {});

    getVideoApiBaseUrl().then(setVideoApiUrl).catch(() => {});
    getAuthApiBaseUrl().then(setAuthApiUrl).catch(() => {});

    testVideoServerConnection()
      .then(() => setServerError(""))
      .catch((err) => setServerError(err?.message || "Could not reach Render video server."));

    fetchCurrentUser()
      .then((loadedUser) => {
        setUser(loadedUser);
        if (loadedUser) {
          setActiveTab("dashboard");
        }
      })
      .catch(() => setUser(null));
  }, []);

  const selectTheme = (nextId) => {
    setThemeMode(nextId);
    AsyncStorage.setItem(THEME_KEY, nextId).catch(() => {});
  };

  const cycleTheme = () => {
    const currentIndex = MOBILE_THEMES.findIndex((item) => item.id === themeMode);
    const nextTheme = MOBILE_THEMES[(currentIndex + 1) % MOBILE_THEMES.length];
    selectTheme(nextTheme.id);
  };

  const handleUserChange = (nextUser) => {
    setUser(nextUser);
    if (nextUser) {
      setActiveTab("dashboard");
    } else if (activeTab === "dashboard") {
      setActiveTab("home");
    }
  };

  const effectiveTab = user && activeTab === "home" ? "dashboard" : activeTab;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={["top", "bottom"]}>
        <StatusBar style={theme.isDark ? "light" : "dark"} />
        <AppHeader
          theme={theme}
          user={user}
          onCycleTheme={cycleTheme}
          onOpenAccount={() => setActiveTab("account")}
        />

        <KeyboardAvoidingView
          style={styles.content}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.screenWrap}>
            {!user && effectiveTab === "home" && (
              <HomeScreen
                theme={theme}
                user={user}
                videoApiUrl={videoApiUrl}
                authApiUrl={authApiUrl}
                serverError={serverError}
                onNavigate={setActiveTab}
              />
            )}
            {effectiveTab === "splitter" && (
              <SplitterScreen
                theme={theme}
                user={user}
                authApiUrl={authApiUrl}
                onNavigate={setActiveTab}
              />
            )}
            {effectiveTab === "downloader" && (
              <DownloaderScreen
                theme={theme}
                user={user}
                authApiUrl={authApiUrl}
                onNavigate={setActiveTab}
              />
            )}
            {effectiveTab === "dashboard" && (
              <DashboardScreen
                theme={theme}
                user={user}
                authApiUrl={authApiUrl}
                onNavigate={setActiveTab}
              />
            )}
            {effectiveTab === "account" && (
              <AccountScreen
                theme={theme}
                themeMode={themeMode}
                onSelectTheme={selectTheme}
                user={user}
                videoApiUrl={videoApiUrl}
                authApiUrl={authApiUrl}
                onUserChange={handleUserChange}
                onVideoApiUrlChange={setVideoApiUrl}
                onAuthApiUrlChange={setAuthApiUrl}
                onVideoServerError={setServerError}
              />
            )}
          </View>
        </KeyboardAvoidingView>

        <BottomTabs
          activeTab={effectiveTab}
          onSelectTab={setActiveTab}
          theme={theme}
          isLoggedIn={Boolean(user)}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  screenWrap: {
    flex: 1,
    minWidth: 0,
  },
});
