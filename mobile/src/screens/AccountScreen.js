import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  buildMobileOAuthUrl,
  fetchCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  sendContactMessage,
  setAuthApiBaseUrl,
  setStoredToken,
  setVideoApiBaseUrl,
  testAuthServerConnection,
  testVideoServerConnection,
  updateUserProfile,
  VIDEO_API_URL,
  VIDEO_WS_URL,
} from "../services/api";
import { MOBILE_THEMES } from "../theme";

const SOURCE_OPTIONS = ["upload", "local", "youtube"];
const QUALITY_OPTIONS = ["best", "1080p", "720p", "480p"];
const CLIP_PRESETS = [15, 30, 45, 60];

function getInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function AccountScreen({
  theme,
  themeMode,
  onSelectTheme,
  user,
  videoApiUrl,
  authApiUrl,
  onUserChange,
  onVideoApiUrlChange,
  onAuthApiUrlChange,
  onVideoServerError,
}) {
  const [authMode, setAuthMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [defaultClipDuration, setDefaultClipDuration] = useState("30");
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authStatus, setAuthStatus] = useState("");

  const [profileSection, setProfileSection] = useState("details");
  const [profileForm, setProfileForm] = useState({
    name: "",
    email: "",
    phone: "",
    bio: "",
    location: "",
    socialHandle: "",
    defaultClipDuration: "30",
    preferredSourceType: "upload",
    preferredQuality: "best",
    autoPlaySequence: false,
  });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileStatus, setProfileStatus] = useState("");

  const [videoServerInput, setVideoServerInput] = useState(videoApiUrl);
  const [videoServerStatus, setVideoServerStatus] = useState("");
  const [testingVideoServer, setTestingVideoServer] = useState(false);

  const [authServerInput, setAuthServerInput] = useState(authApiUrl);
  const [authServerStatus, setAuthServerStatus] = useState("");
  const [testingAuthServer, setTestingAuthServer] = useState(false);

  const [contactSubject, setContactSubject] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactStatus, setContactStatus] = useState("");
  const [contactError, setContactError] = useState("");

  useEffect(() => {
    setVideoServerInput(videoApiUrl);
  }, [videoApiUrl]);

  useEffect(() => {
    setAuthServerInput(authApiUrl);
  }, [authApiUrl]);

  useEffect(() => {
    if (!user) return;
    setProfileForm({
      name: user.name || "",
      email: user.email || "",
      phone: user.phone || "",
      bio: user.bio || "",
      location: user.location || "",
      socialHandle: user.socialHandle || "",
      defaultClipDuration: String(user.settings?.defaultClipDuration ?? 30),
      preferredSourceType: user.settings?.preferredSourceType || "upload",
      preferredQuality: user.settings?.preferredQuality || "best",
      autoPlaySequence: Boolean(user.settings?.autoPlaySequence),
    });
  }, [user]);

  useEffect(() => {
    const handleIncomingOAuthUrl = async (incomingUrl) => {
      if (!incomingUrl || !incomingUrl.startsWith("vidsplit://auth-callback")) return;
      try {
        const queryPart = incomingUrl.split("?")[1] || "";
        const params = new URLSearchParams(queryPart);
        const token = params.get("token");
        const oauthError = params.get("error");
        if (oauthError) {
          setAuthError(oauthError);
          setAuthStatus("");
          return;
        }
        if (token) {
          await setStoredToken(token);
          const loaded = await fetchCurrentUser();
          if (loaded) {
            onUserChange(loaded);
            setAuthError("");
            setAuthStatus("Signed in successfully.");
          }
        }
      } catch (err) {
        setAuthError(err.message || "Could not complete social sign-in.");
      }
    };

    Linking.getInitialURL().then(handleIncomingOAuthUrl).catch(() => {});
    const sub = Linking.addEventListener("url", (event) => handleIncomingOAuthUrl(event?.url));
    return () => sub.remove();
  }, [onUserChange]);

  const handleSocialLogin = async (provider) => {
    setAuthError("");
    setAuthStatus("");
    try {
      const oauthUrl = await buildMobileOAuthUrl(provider);
      await Linking.openURL(oauthUrl);
    } catch (err) {
      setAuthError(err.message || `Could not open ${provider} sign-in.`);
    }
  };

  const handleAuthSubmit = async () => {
    setAuthError("");
    setAuthStatus("");
    setSubmitting(true);
    try {
      if (authMode === "login") {
        const res = await loginUser({ email: email.trim(), password });
        onUserChange(res.user || null);
        setAuthStatus("Logged in successfully.");
      } else {
        const res = await registerUser({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          defaultClipDuration: Number(defaultClipDuration || 30),
        });
        onUserChange(res.user || null);
        setAuthStatus("Account created.");
      }
      setPassword("");
    } catch (err) {
      setAuthError(err.message || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveProfileDetails = async () => {
    setProfileError("");
    setProfileStatus("");
    setSavingProfile(true);
    try {
      const res = await updateUserProfile({
        name: profileForm.name.trim(),
        email: profileForm.email.trim(),
        phone: profileForm.phone.trim(),
        bio: profileForm.bio.trim(),
        location: profileForm.location.trim(),
        socialHandle: profileForm.socialHandle.trim(),
      });
      if (res.user) onUserChange(res.user);
      setProfileStatus(res.message || "Profile details updated.");
    } catch (err) {
      setProfileError(err.message || "Could not update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePreferences = async () => {
    setProfileError("");
    setProfileStatus("");
    setSavingProfile(true);
    try {
      const res = await updateUserProfile({
        settings: {
          defaultClipDuration: Number(profileForm.defaultClipDuration || 30),
          preferredSourceType: profileForm.preferredSourceType,
          preferredQuality: profileForm.preferredQuality,
          autoPlaySequence: Boolean(profileForm.autoPlaySequence),
          preferredTheme: themeMode,
        },
      });
      if (res.user) onUserChange(res.user);
      setProfileStatus(res.message || "Preferences updated.");
    } catch (err) {
      setProfileError(err.message || "Could not update preferences.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async () => {
    setProfileError("");
    setProfileStatus("");
    if ((user?.hasPassword !== false && !currentPassword) || !newPassword) {
      setProfileError(
        user?.hasPassword !== false ? "Enter current password and new password." : "Enter a new password."
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setProfileError("Passwords do not match.");
      return;
    }
    setSavingProfile(true);
    try {
      const res = await updateUserProfile({
        currentPassword,
        newPassword,
      });
      if (res.user) onUserChange(res.user);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setProfileStatus(res.message || "Password updated.");
    } catch (err) {
      setProfileError(err.message || "Could not update password.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    onUserChange(null);
    setAuthStatus("Signed out.");
  };

  const handleSaveVideoServer = async (targetUrl = videoServerInput) => {
    setVideoServerStatus("Connecting to Render Video Server...");
    setTestingVideoServer(true);
    try {
      const saved = await setVideoApiBaseUrl(targetUrl);
      setVideoServerInput(saved);
      onVideoApiUrlChange(saved);
      const info = await testVideoServerConnection((msg) => setVideoServerStatus(msg));
      onVideoServerError?.("");
      setVideoServerStatus(`Connected: ${info.videoApiUrl} (${info.videoWsUrl})`);
    } catch (err) {
      onVideoServerError?.(err.message);
      setVideoServerStatus(`Saved URL, but check failed: ${err.message}`);
    } finally {
      setTestingVideoServer(false);
    }
  };

  const handleSaveAuthServer = async (targetUrl = authServerInput) => {
    setAuthServerStatus("Checking Vercel Auth Server...");
    setTestingAuthServer(true);
    try {
      const saved = await setAuthApiBaseUrl(targetUrl);
      setAuthServerInput(saved);
      onAuthApiUrlChange(saved);
      if (!saved) {
        onUserChange(null);
        setAuthServerStatus("Auth Server URL cleared.");
        return;
      }
      const info = await testAuthServerConnection((msg) => setAuthServerStatus(msg));
      onUserChange(info.user || null);
      setAuthServerStatus(
        `Connected to Auth API (${info.authApiUrl}) · Google OAuth: ${info.googleConfigured ? "Enabled" : "Not configured"}`
      );
    } catch (err) {
      setAuthServerStatus(`Saved URL, but Auth API check failed: ${err.message}`);
    } finally {
      setTestingAuthServer(false);
    }
  };

  const handleContact = async () => {
    setContactError("");
    setContactStatus("");
    try {
      await sendContactMessage({
        name: user?.name || name || "Mobile User",
        email: user?.email || email || "mobile@vidsplit.app",
        phone: user?.phone || phone,
        subject: contactSubject || "Mobile app support",
        message: contactMessage,
      });
      setContactStatus("Message sent.");
      setContactSubject("");
      setContactMessage("");
    } catch (err) {
      setContactError(err.message || "Could not send message.");
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      {user ? (
        <>
          <View style={[styles.heroCard, { backgroundColor: theme.surface, borderColor: theme.aqua }]}>
            <View style={styles.heroTopRow}>
              <View style={[styles.avatarBox, { backgroundColor: theme.aqua }]}>
                <Text style={styles.avatarText}>{getInitials(user.name)}</Text>
              </View>
              <View style={styles.heroInfo}>
                <Text style={[styles.eyebrow, { color: theme.aqua }]}>CREATOR PROFILE</Text>
                <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
                  {user.name}
                </Text>
                <Text style={[styles.copy, { color: theme.muted }]} numberOfLines={1} ellipsizeMode="middle">
                  {user.email}
                </Text>
                {user.socialHandle ? (
                  <Text style={{ color: theme.gold, fontSize: 12, fontWeight: "800" }}>
                    {user.socialHandle}
                  </Text>
                ) : null}
              </View>
            </View>
            {user.bio ? (
              <Text style={[styles.copy, { color: theme.muted }]}>{user.bio}</Text>
            ) : null}
            <Pressable onPress={handleLogout} style={[styles.dangerBtn, { backgroundColor: theme.dangerBg }]}>
              <Text style={{ color: theme.danger, fontSize: 14, fontWeight: "900" }}>Logout</Text>
            </Pressable>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.switchRow}>
              {[
                { id: "details", label: "Details" },
                { id: "prefs", label: "Preferences" },
                { id: "security", label: "Security" },
              ].map((tab) => {
                const active = profileSection === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => {
                      setProfileSection(tab.id);
                      setProfileError("");
                      setProfileStatus("");
                    }}
                    style={[
                      styles.switchTab,
                      active && { backgroundColor: theme.aqua },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? "#0b1220" : theme.muted,
                        fontWeight: "900",
                        fontSize: 12,
                      }}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {profileError ? (
              <View style={[styles.msgBox, { backgroundColor: theme.dangerBg }]}>
                <Text style={{ color: theme.danger, fontWeight: "700", fontSize: 13 }}>{profileError}</Text>
              </View>
            ) : null}
            {profileStatus ? (
              <View style={[styles.msgBox, { backgroundColor: theme.successBg }]}>
                <Text style={{ color: theme.aqua, fontWeight: "700", fontSize: 13 }}>{profileStatus}</Text>
              </View>
            ) : null}

            {profileSection === "details" && (
              <View style={styles.formStack}>
                <Text style={[styles.fieldLabel, { color: theme.text }]}>Full name</Text>
                <TextInput
                  value={profileForm.name}
                  onChangeText={(v) => setProfileForm({ ...profileForm, name: v })}
                  placeholder="Full name"
                  placeholderTextColor={theme.subtle}
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                />

                <Text style={[styles.fieldLabel, { color: theme.text }]}>Email address</Text>
                <TextInput
                  value={profileForm.email}
                  onChangeText={(v) => setProfileForm({ ...profileForm, email: v })}
                  placeholder="Email"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  placeholderTextColor={theme.subtle}
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                />

                <Text style={[styles.fieldLabel, { color: theme.text }]}>Phone number</Text>
                <TextInput
                  value={profileForm.phone}
                  onChangeText={(v) => setProfileForm({ ...profileForm, phone: v })}
                  placeholder="+91 98765 43210"
                  keyboardType="phone-pad"
                  placeholderTextColor={theme.subtle}
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                />

                <Text style={[styles.fieldLabel, { color: theme.text }]}>Social handle</Text>
                <TextInput
                  value={profileForm.socialHandle}
                  onChangeText={(v) => setProfileForm({ ...profileForm, socialHandle: v })}
                  placeholder="@yourchannel"
                  placeholderTextColor={theme.subtle}
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                />

                <Text style={[styles.fieldLabel, { color: theme.text }]}>Location</Text>
                <TextInput
                  value={profileForm.location}
                  onChangeText={(v) => setProfileForm({ ...profileForm, location: v })}
                  placeholder="City, Country"
                  placeholderTextColor={theme.subtle}
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                />

                <Text style={[styles.fieldLabel, { color: theme.text }]}>Creator bio</Text>
                <TextInput
                  value={profileForm.bio}
                  onChangeText={(v) => setProfileForm({ ...profileForm, bio: v })}
                  placeholder="Short creator bio..."
                  multiline
                  maxLength={280}
                  placeholderTextColor={theme.subtle}
                  style={[
                    styles.input,
                    { minHeight: 80, textAlignVertical: "top", backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
                  ]}
                />

                <Pressable
                  disabled={savingProfile}
                  onPress={handleSaveProfileDetails}
                  style={[styles.primaryBtn, { backgroundColor: theme.aqua }]}
                >
                  {savingProfile ? (
                    <ActivityIndicator color="#0b1220" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Save profile details</Text>
                  )}
                </Pressable>
              </View>
            )}

            {profileSection === "prefs" && (
              <View style={styles.formStack}>
                <Text style={[styles.fieldLabel, { color: theme.text }]}>Default clip duration (sec)</Text>
                <View style={styles.presetsRow}>
                  {CLIP_PRESETS.map((sec) => {
                    const active = Number(profileForm.defaultClipDuration) === sec;
                    return (
                      <Pressable
                        key={sec}
                        onPress={() => setProfileForm({ ...profileForm, defaultClipDuration: String(sec) })}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active ? theme.aqua : theme.surfaceElevated,
                            borderColor: active ? theme.aqua : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? "#0b1220" : theme.text, fontSize: 12, fontWeight: "900" }}>
                          {sec}s
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  value={profileForm.defaultClipDuration}
                  onChangeText={(v) => setProfileForm({ ...profileForm, defaultClipDuration: v })}
                  keyboardType="number-pad"
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                />

                <Text style={[styles.fieldLabel, { color: theme.text }]}>Preferred split source</Text>
                <View style={styles.presetsRow}>
                  {SOURCE_OPTIONS.map((src) => {
                    const active = profileForm.preferredSourceType === src;
                    return (
                      <Pressable
                        key={src}
                        onPress={() => setProfileForm({ ...profileForm, preferredSourceType: src })}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active ? theme.aqua : theme.surfaceElevated,
                            borderColor: active ? theme.aqua : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? "#0b1220" : theme.text, fontSize: 12, fontWeight: "800" }}>
                          {src}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.fieldLabel, { color: theme.text }]}>Preferred download quality</Text>
                <View style={styles.presetsRow}>
                  {QUALITY_OPTIONS.map((q) => {
                    const active = profileForm.preferredQuality === q;
                    return (
                      <Pressable
                        key={q}
                        onPress={() => setProfileForm({ ...profileForm, preferredQuality: q })}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active ? theme.aqua : theme.surfaceElevated,
                            borderColor: active ? theme.aqua : theme.border,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? "#0b1220" : theme.text, fontSize: 12, fontWeight: "800" }}>
                          {q}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={[styles.switchItem, { borderColor: theme.border }]}>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700", flex: 1 }}>
                    Auto-play next reel in sequence
                  </Text>
                  <Switch
                    value={profileForm.autoPlaySequence}
                    onValueChange={(v) => setProfileForm({ ...profileForm, autoPlaySequence: v })}
                    trackColor={{ false: "#334155", true: theme.aqua }}
                    thumbColor="#ffffff"
                  />
                </View>

                <Pressable
                  disabled={savingProfile}
                  onPress={handleSavePreferences}
                  style={[styles.primaryBtn, { backgroundColor: theme.aqua }]}
                >
                  {savingProfile ? (
                    <ActivityIndicator color="#0b1220" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Save preferences</Text>
                  )}
                </Pressable>
              </View>
            )}

            {profileSection === "security" && (
              <View style={styles.formStack}>
                {user?.hasPassword !== false && (
                  <>
                    <Text style={[styles.fieldLabel, { color: theme.text }]}>Current password</Text>
                    <TextInput
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                      placeholder="Current password"
                      secureTextEntry
                      placeholderTextColor={theme.subtle}
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                    />
                  </>
                )}

                <Text style={[styles.fieldLabel, { color: theme.text }]}>New password</Text>
                <TextInput
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="Min 6 characters"
                  secureTextEntry
                  placeholderTextColor={theme.subtle}
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                />

                <Text style={[styles.fieldLabel, { color: theme.text }]}>Confirm new password</Text>
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Repeat new password"
                  secureTextEntry
                  placeholderTextColor={theme.subtle}
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                />

                <Pressable
                  disabled={savingProfile}
                  onPress={handleUpdatePassword}
                  style={[styles.primaryBtn, { backgroundColor: theme.aqua }]}
                >
                  {savingProfile ? (
                    <ActivityIndicator color="#0b1220" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Update password</Text>
                  )}
                </Pressable>
              </View>
            )}
          </View>
        </>
      ) : (
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {!authApiUrl && (
            <View style={[styles.msgBox, { backgroundColor: theme.goldBg }]}>
              <Text style={{ color: theme.gold, fontWeight: "700", fontSize: 12, lineHeight: 18 }}>
                Auth Server URL (Vercel Next.js API) is not set yet. Deploy E:\VidSplit\vidsplit to Vercel and paste your https://your-app.vercel.app URL under Server Connection below to enable login, registration, and Google sign-in. Video splitting works via Render ({VIDEO_API_URL}) without login.
              </Text>
            </View>
          )}
          <View style={styles.switchRow}>
            <Pressable
              onPress={() => {
                setAuthMode("login");
                setAuthError("");
              }}
              style={[
                styles.switchTab,
                authMode === "login" && { backgroundColor: theme.aqua },
              ]}
            >
              <Text
                style={{
                  color: authMode === "login" ? "#0b1220" : theme.muted,
                  fontWeight: "900",
                  fontSize: 13,
                }}
              >
                Login
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setAuthMode("register");
                setAuthError("");
              }}
              style={[
                styles.switchTab,
                authMode === "register" && { backgroundColor: theme.aqua },
              ]}
            >
              <Text
                style={{
                  color: authMode === "register" ? "#0b1220" : theme.muted,
                  fontWeight: "900",
                  fontSize: 13,
                }}
              >
                Register
              </Text>
            </Pressable>
          </View>

          {authMode === "register" && (
            <>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Full name"
                placeholderTextColor={theme.subtle}
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              />
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="Phone (optional)"
                placeholderTextColor={theme.subtle}
                keyboardType="phone-pad"
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              />
              <TextInput
                value={defaultClipDuration}
                onChangeText={setDefaultClipDuration}
                placeholder="Default clip seconds (30)"
                placeholderTextColor={theme.subtle}
                keyboardType="number-pad"
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              />
            </>
          )}

          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            placeholderTextColor={theme.subtle}
            autoCapitalize="none"
            keyboardType="email-address"
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
          />
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            placeholderTextColor={theme.subtle}
            secureTextEntry
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
          />

          <Pressable
            disabled={submitting}
            onPress={handleAuthSubmit}
            style={[styles.primaryBtn, { backgroundColor: theme.aqua }]}
          >
            {submitting ? (
              <ActivityIndicator color="#0b1220" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {authMode === "login" ? "Login" : "Create account"}
              </Text>
            )}
          </Pressable>

          <Pressable
            disabled={submitting}
            onPress={() => handleSocialLogin("google")}
            style={[styles.oauthBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
          >
            <Text style={[styles.oauthBtnText, { color: theme.text }]}>Continue with Google</Text>
          </Pressable>

          {authError ? <Text style={{ color: theme.danger, fontWeight: "700" }}>{authError}</Text> : null}
          {authStatus ? <Text style={{ color: theme.aqua, fontWeight: "700" }}>{authStatus}</Text> : null}
        </View>
      )}

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.eyebrow, { color: theme.aqua }]}>APPEARANCE</Text>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Choose App Theme</Text>
        <View style={styles.themeGrid}>
          {MOBILE_THEMES.map((item) => {
            const active = item.id === themeMode;
            return (
              <Pressable
                key={item.id}
                onPress={() => onSelectTheme(item.id)}
                style={[
                  styles.themeCard,
                  {
                    backgroundColor: item.surface,
                    borderColor: active ? item.aqua : item.border,
                    borderWidth: active ? 2 : 1,
                  },
                ]}
              >
                <View style={styles.themeSwatchRow}>
                  <View style={[styles.swatchDot, { backgroundColor: item.aqua }]} />
                  <View style={[styles.swatchDot, { backgroundColor: item.gold }]} />
                </View>
                <Text style={{ color: item.text, fontSize: 13, fontWeight: "900" }}>
                  {item.label}
                </Text>
                <Text style={{ color: item.subtle, fontSize: 11, fontWeight: "700" }}>
                  {active ? "Active" : item.isDark ? "Dark" : "Light"}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.eyebrow, { color: theme.aqua }]}>SERVER CONNECTION</Text>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Dual Backend URLs</Text>

        <Text style={[styles.fieldLabel, { color: theme.text }]}>
          1. Auth &amp; Account Server (Vercel Next.js API)
        </Text>
        <Text style={[styles.copy, { color: theme.muted }]}>
          Used for Login, Registration, Google OAuth, Profile, and Download History (/api/auth/*).
        </Text>
        <TextInput
          value={authServerInput}
          onChangeText={setAuthServerInput}
          autoCapitalize="none"
          placeholder="https://your-vidsplit-app.vercel.app"
          placeholderTextColor={theme.subtle}
          style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
        />
        <Pressable
          disabled={testingAuthServer}
          onPress={() => handleSaveAuthServer()}
          style={[styles.primaryBtn, { backgroundColor: theme.aqua }]}
        >
          {testingAuthServer ? (
            <ActivityIndicator color="#0b1220" />
          ) : (
            <Text style={styles.primaryBtnText}>Save &amp; Test Auth Server</Text>
          )}
        </Pressable>
        {authServerStatus ? (
          <Text style={{ color: theme.aqua, fontSize: 13, fontWeight: "700" }}>{authServerStatus}</Text>
        ) : null}

        <Text style={[styles.fieldLabel, { color: theme.text, marginTop: 8 }]}>
          2. Video Splitting Server (Render Express + WSS)
        </Text>
        <Text style={[styles.copy, { color: theme.muted }]}>
          Used for Upload Split, YouTube Split, Cancel, and WebSocket Progress ({VIDEO_WS_URL}).
        </Text>
        <TextInput
          value={videoServerInput}
          onChangeText={setVideoServerInput}
          autoCapitalize="none"
          placeholder={VIDEO_API_URL}
          placeholderTextColor={theme.subtle}
          style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
        />
        <View style={styles.presetsRow}>
          <Pressable
            onPress={() => handleSaveVideoServer(VIDEO_API_URL)}
            style={[styles.presetChip, { borderColor: theme.aqua, backgroundColor: theme.successBg }]}
          >
            <Text style={{ color: theme.aqua, fontSize: 12, fontWeight: "800" }}>Render Cloud (HTTPS/WSS)</Text>
          </Pressable>
        </View>
        <Pressable
          disabled={testingVideoServer}
          onPress={() => handleSaveVideoServer()}
          style={[styles.softBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
        >
          {testingVideoServer ? (
            <ActivityIndicator color={theme.aqua} />
          ) : (
            <Text style={[styles.softBtnText, { color: theme.text }]}>Save &amp; Test Video Server</Text>
          )}
        </Pressable>
        {videoServerStatus ? (
          <Text style={{ color: theme.aqua, fontSize: 13, fontWeight: "700" }}>{videoServerStatus}</Text>
        ) : null}
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.eyebrow, { color: theme.aqua }]}>SUPPORT</Text>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Contact VidSplit</Text>
        <TextInput
          value={contactSubject}
          onChangeText={setContactSubject}
          placeholder="Subject"
          placeholderTextColor={theme.subtle}
          style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
        />
        <TextInput
          value={contactMessage}
          onChangeText={setContactMessage}
          placeholder="Message (min 10 characters)"
          placeholderTextColor={theme.subtle}
          multiline
          style={[
            styles.input,
            { minHeight: 90, textAlignVertical: "top", backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
          ]}
        />
        <Pressable
          onPress={handleContact}
          style={[styles.softBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
        >
          <Text style={[styles.softBtnText, { color: theme.text }]}>Send message</Text>
        </Pressable>
        {contactError ? <Text style={{ color: theme.danger, fontWeight: "700" }}>{contactError}</Text> : null}
        {contactStatus ? <Text style={{ color: theme.aqua, fontWeight: "700" }}>{contactStatus}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  container: { padding: 16, paddingBottom: 28, gap: 14 },
  heroCard: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 12 },
  heroTopRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatarBox: {
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  avatarText: { color: "#0b1220", fontSize: 20, fontWeight: "900" },
  heroInfo: { flex: 1, minWidth: 0, gap: 2 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  eyebrow: { fontSize: 11, fontWeight: "900", letterSpacing: 1.4 },
  title: { fontSize: 20, fontWeight: "900" },
  sectionTitle: { fontSize: 18, fontWeight: "900" },
  copy: { fontSize: 13, lineHeight: 19 },
  switchRow: {
    flexDirection: "row",
    borderRadius: 12,
    backgroundColor: "rgba(148,163,184,0.16)",
    padding: 4,
    gap: 4,
  },
  switchTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  formStack: { gap: 10 },
  fieldLabel: { fontSize: 12, fontWeight: "800", marginTop: 2 },
  msgBox: { borderRadius: 10, padding: 10 },
  switchItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  themeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  themeCard: {
    flex: 1,
    minWidth: "45%",
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  themeSwatchRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 4,
  },
  swatchDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  primaryBtnText: { color: "#0b1220", fontSize: 14, fontWeight: "900" },
  softBtn: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  softBtnText: { fontSize: 14, fontWeight: "800" },
  dangerBtn: {
    minHeight: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  presetsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  oauthBtn: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  oauthBtnText: {
    fontSize: 14,
    fontWeight: "800",
  },
});
