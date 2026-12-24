import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  clearDownloadHistory,
  fetchDownloadHistory,
  fetchDownloadHistoryItem,
  fetchMediaInfo,
  saveAndShareFile,
  startMediaDownload,
  stopDownloadById,
} from "../services/api";

const PLATFORMS = [
  {
    id: "youtube",
    title: "YouTube",
    placeholder: "https://www.youtube.com/watch?v=...",
    match: /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i,
  },
  {
    id: "instagram",
    title: "Instagram",
    placeholder: "https://www.instagram.com/reel/...",
    match: /^(https?:\/\/)?(www\.)?instagram\.com\/(reel|p|tv)\//i,
  },
  {
    id: "facebook",
    title: "Facebook",
    placeholder: "https://www.facebook.com/.../videos/...",
    match: /^(https?:\/\/)?(www\.)?(facebook\.com|fb\.watch)\//i,
  },
];

const QUALITIES = ["best", "1080p", "720p", "480p"];
const FORMATS = ["mp4", "mp3"];
const YOUTUBE_MODES = [
  { id: "video", label: "Video download" },
  { id: "playlist", label: "Playlist download" },
];

function formatDuration(seconds) {
  if (!seconds) return "Unknown";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function DownloaderScreen({ theme, user, authApiUrl, onNavigate }) {
  const hasAuthBackend = Boolean(authApiUrl);
  const [platform, setPlatform] = useState("youtube");
  const [youtubeMode, setYoutubeMode] = useState("video");
  const [url, setUrl] = useState("");
  const [quality, setQuality] = useState("best");
  const [format, setFormat] = useState("mp4");
  const [mediaInfo, setMediaInfo] = useState(null);
  const [selectedPlaylistIndices, setSelectedPlaylistIndices] = useState([]);
  const [history, setHistory] = useState([]);
  const [lastDownload, setLastDownload] = useState(null);
  const [isLoadingInfo, setIsLoadingInfo] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [activeDownloadId, setActiveDownloadId] = useState("");
  const [isStopping, setIsStopping] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const selectedPlatform = useMemo(
    () => PLATFORMS.find((p) => p.id === platform) || PLATFORMS[0],
    [platform]
  );

  const loadHistory = useCallback(async () => {
    if (!user) {
      setHistory([]);
      return;
    }
    try {
      const list = await fetchDownloadHistory();
      setHistory(list);
    } catch {
      // Keep current list on transient failure
    }
  }, [user]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleFetchInfo = async () => {
    setError("");
    setStatus("");
    if (!hasAuthBackend) {
      setError(
        "Vercel Next.js URL (AUTH_API_URL) is not configured yet. Set it in Account -> Server Connection, or use Split Studio for YouTube video splitting."
      );
      return;
    }
    if (!user) {
      Alert.alert("Login required", "Login in Account tab to fetch and download media.", [
        { text: "Cancel", style: "cancel" },
        { text: "Login", onPress: () => onNavigate("account") },
      ]);
      return;
    }
    if (!selectedPlatform.match.test(url.trim())) {
      setError(`Paste a valid ${selectedPlatform.title} URL first.`);
      return;
    }
    if (platform === "youtube" && youtubeMode === "playlist" && !/[?&]list=/i.test(url.trim())) {
      setError("Paste a YouTube playlist URL containing list=...");
      return;
    }
    setIsLoadingInfo(true);
    try {
      const mode = platform === "youtube" ? youtubeMode : "auto";
      const data = await fetchMediaInfo(platform, url.trim(), mode);
      setMediaInfo(data.info || null);
      setSelectedPlaylistIndices(
        data.info?.isPlaylist && Array.isArray(data.info?.playlistItems)
          ? data.info.playlistItems.map((item) => item.index)
          : []
      );
      setStatus("Video info loaded.");
    } catch (err) {
      setError(err.message || "Could not load media info.");
    } finally {
      setIsLoadingInfo(false);
    }
  };

  const handleDownload = async () => {
    setError("");
    setStatus("");
    if (!user) {
      onNavigate("account");
      return;
    }
    if (!mediaInfo) {
      setError("Fetch video info first.");
      return;
    }
    if (
      mediaInfo.isPlaylist &&
      Array.isArray(mediaInfo.playlistItems) &&
      mediaInfo.playlistItems.length > 0 &&
      selectedPlaylistIndices.length === 0
    ) {
      setError("Select at least 1 playlist video to download.");
      return;
    }
    setIsDownloading(true);
    setStatus("Starting download...");
    try {
      const mode = platform === "youtube" ? youtubeMode : "auto";
      const data = await startMediaDownload(platform, {
        url: url.trim(),
        quality,
        format,
        mode,
        selectedIndices:
          mediaInfo.isPlaylist && mediaInfo.playlistItems?.length > 0
            ? selectedPlaylistIndices
            : undefined,
        prefetchedInfo: mediaInfo,
      });
      let currentDoc = data.download || null;
      setActiveDownloadId(currentDoc?._id ? String(currentDoc._id) : "");
      const upsertHistory = (doc) => {
        if (!doc?._id) return;
        setHistory((prev) => [
          doc,
          ...prev.filter((item) => String(item._id) !== String(doc._id)),
        ]);
      };
      upsertHistory(currentDoc);

      if (currentDoc?._id && (currentDoc.status === "processing" || currentDoc.status === "queued")) {
        let failures = 0;
        while (true) {
          await new Promise((resolve) => setTimeout(resolve, 800));
          try {
            const nextDoc = await fetchDownloadHistoryItem(currentDoc._id);
            if (!nextDoc) {
              failures += 1;
              if (failures > 5) break;
              continue;
            }
            failures = 0;
            currentDoc = nextDoc;
            upsertHistory(currentDoc);
            setStatus(currentDoc.progressText || `Downloading ${currentDoc.progress || 0}%...`);
            if (currentDoc.status === "completed" || currentDoc.status === "failed") {
              break;
            }
          } catch {
            failures += 1;
            if (failures > 5) break;
          }
        }
      }

      setLastDownload(currentDoc);
      if (currentDoc?.status === "failed") {
        setError(currentDoc.errorMessage || "Download failed.");
        setStatus("");
      } else {
        setStatus(
          currentDoc?.skippedItems > 0
            ? `Downloaded ${currentDoc.completedItems}/${currentDoc.totalItems} (${currentDoc.skippedItems} not downloaded).`
            : "Download completed."
        );
      }
      loadHistory();
    } catch (err) {
      setError(err.message || "Download failed.");
    } finally {
      setActiveDownloadId("");
      setIsStopping(false);
      setIsDownloading(false);
    }
  };

  const handleStopDownload = async (targetId = activeDownloadId) => {
    if (!targetId || isStopping) return;
    setIsStopping(true);
    setStatus("Stopping download...");
    try {
      await stopDownloadById(targetId);
      loadHistory();
    } catch (err) {
      setError(err.message || "Could not stop download.");
    } finally {
      setIsStopping(false);
    }
  };

  const handleClearForm = () => {
    setUrl("");
    setMediaInfo(null);
    setSelectedPlaylistIndices([]);
    setLastDownload(null);
    setError("");
    setStatus("");
  };

  const handleSaveToPhone = async (downloadUrl, fileName) => {
    try {
      await saveAndShareFile(downloadUrl, fileName);
    } catch (err) {
      Alert.alert("Save failed", err.message || "Could not save file.");
    }
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await loadHistory();
            setRefreshing(false);
          }}
          tintColor={theme.aqua}
        />
      }
    >
      <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.eyebrow, { color: theme.aqua }]}>DOWNLOAD STUDIO</Text>
        <Text style={[styles.heading, { color: theme.text }]}>Download social media</Text>

        {!hasAuthBackend ? (
          <Pressable
            onPress={() => onNavigate("account")}
            style={[styles.loginBanner, { backgroundColor: theme.goldBg, borderColor: theme.gold }]}
          >
            <Text style={[styles.loginBannerText, { color: theme.gold }]}>
              Configure your deployed Vercel Next.js URL in Account -&gt; Auth Server URL to use social media downloads. Video splitting works directly via Render in Split Studio.
            </Text>
          </Pressable>
        ) : !user ? (
          <Pressable
            onPress={() => onNavigate("account")}
            style={[styles.loginBanner, { backgroundColor: theme.successBg, borderColor: theme.aqua }]}
          >
            <Text style={[styles.loginBannerText, { color: theme.aqua }]}>
              Login required for downloads. Tap here to sign in.
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.platformRow}>
          {PLATFORMS.map((item) => {
            const active = item.id === platform;
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  setPlatform(item.id);
                  setMediaInfo(null);
                  setError("");
                  setStatus("");
                }}
                style={[
                  styles.platformChip,
                  {
                    backgroundColor: active ? theme.successBg : theme.surfaceElevated,
                    borderColor: active ? theme.aqua : theme.border,
                  },
                ]}
              >
                <Text style={[styles.platformText, { color: active ? theme.aqua : theme.text }]}>
                  {item.title}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {platform === "youtube" && (
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.text }]}>YouTube download option</Text>
            <View style={styles.platformRow}>
              {YOUTUBE_MODES.map((item) => {
                const active = youtubeMode === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      setYoutubeMode(item.id);
                      setMediaInfo(null);
                      setError("");
                      setStatus("");
                    }}
                    style={[
                      styles.platformChip,
                      {
                        backgroundColor: active ? theme.successBg : theme.surfaceElevated,
                        borderColor: active ? theme.aqua : theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.platformText, { color: active ? theme.aqua : theme.text }]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.text }]}>
            {platform === "youtube"
              ? youtubeMode === "playlist"
                ? "YouTube Playlist URL"
                : "YouTube Video URL"
              : `${selectedPlatform.title} URL`}
          </Text>
          <TextInput
            value={url}
            onChangeText={(text) => {
              setUrl(text);
              if (platform === "youtube" && /youtube\.com\/playlist\?/i.test(text)) {
                setYoutubeMode("playlist");
              }
              setMediaInfo(null);
              setError("");
            }}
            placeholder={
              platform === "youtube" && youtubeMode === "playlist"
                ? "https://www.youtube.com/playlist?list=..."
                : selectedPlatform.placeholder
            }
            placeholderTextColor={theme.subtle}
            autoCapitalize="none"
            style={[
              styles.input,
              { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
            ]}
          />
        </View>

        <Pressable
          disabled={isLoadingInfo || isDownloading}
          onPress={handleFetchInfo}
          style={[styles.softBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
        >
          {isLoadingInfo ? (
            <ActivityIndicator color={theme.aqua} />
          ) : (
            <Text style={[styles.softBtnText, { color: theme.text }]}>
              {platform === "youtube" && youtubeMode === "playlist"
                ? "Fetch playlist info"
                : "Fetch video info"}
            </Text>
          )}
        </Pressable>

        {(url || mediaInfo || error || status) && !isDownloading ? (
          <Pressable
            onPress={handleClearForm}
            style={[styles.softBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
          >
            <Text style={[styles.softBtnText, { color: theme.muted }]}>Clear</Text>
          </Pressable>
        ) : null}

        {mediaInfo && (
          <View style={[styles.previewCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            {mediaInfo.thumbnail ? (
              <Image source={{ uri: mediaInfo.thumbnail }} style={styles.thumb} resizeMode="cover" />
            ) : null}
            <View style={styles.previewBody}>
              <Text style={[styles.previewTitle, { color: theme.text }]} numberOfLines={2}>
                {mediaInfo.title}
              </Text>
              <Text style={[styles.previewMeta, { color: theme.subtle }]}>
                Duration: {formatDuration(mediaInfo.duration)} ·{" "}
                {mediaInfo.isPlaylist ? `${mediaInfo.playlistCount} items` : "Single media"}
              </Text>

              {mediaInfo.isPlaylist && Array.isArray(mediaInfo.playlistItems) && mediaInfo.playlistItems.length > 0 && (
                <View style={[styles.playlistBox, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                  <View style={styles.playlistHeader}>
                    <Text style={{ color: theme.aqua, fontSize: 12, fontWeight: "900" }}>
                      Playlist ({selectedPlaylistIndices.length}/{mediaInfo.playlistItems.length})
                    </Text>
                    <View style={styles.playlistActions}>
                      <Pressable
                        onPress={() =>
                          setSelectedPlaylistIndices(mediaInfo.playlistItems.map((item) => item.index))
                        }
                        style={[styles.miniPill, { backgroundColor: theme.successBg }]}
                      >
                        <Text style={{ color: theme.aqua, fontSize: 11, fontWeight: "800" }}>Select all</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setSelectedPlaylistIndices([])}
                        style={[styles.miniPill, { borderWidth: 1, borderColor: theme.border }]}
                      >
                        <Text style={{ color: theme.muted, fontSize: 11, fontWeight: "700" }}>Clear</Text>
                      </Pressable>
                    </View>
                  </View>

                  <ScrollView style={styles.playlistScroll} nestedScrollEnabled>
                    {mediaInfo.playlistItems.map((item) => {
                      const checked = selectedPlaylistIndices.includes(item.index);
                      return (
                        <Pressable
                          key={`${item.index}-${item.id || item.title}`}
                          onPress={() =>
                            setSelectedPlaylistIndices((prev) =>
                              prev.includes(item.index)
                                ? prev.filter((idx) => idx !== item.index)
                                : [...prev, item.index].sort((a, b) => a - b)
                            )
                          }
                          style={[
                            styles.playlistRow,
                            {
                              borderColor: checked ? theme.aqua : theme.border,
                              backgroundColor: checked ? theme.successBg : theme.surfaceElevated,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.checkBox,
                              {
                                borderColor: checked ? theme.aqua : theme.subtle,
                                backgroundColor: checked ? theme.aqua : "transparent",
                              },
                            ]}
                          >
                            {checked ? <Text style={styles.checkMark}>✓</Text> : null}
                          </View>
                          <Text style={{ color: theme.aqua, fontSize: 11, fontWeight: "900" }}>
                            #{String(item.index).padStart(2, "0")}
                          </Text>
                          <Text
                            style={{ flex: 1, minWidth: 0, color: theme.text, fontSize: 12, fontWeight: "700" }}
                            numberOfLines={1}
                            ellipsizeMode="middle"
                          >
                            {item.title}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}
            </View>
          </View>
        )}

        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.text }]}>Format</Text>
          <View style={styles.chipWrap}>
            {FORMATS.map((f) => {
              const active = format === f;
              return (
                <Pressable
                  key={f}
                  onPress={() => setFormat(f)}
                  style={[
                    styles.smallChip,
                    {
                      backgroundColor: active ? theme.aqua : theme.surfaceElevated,
                      borderColor: active ? theme.aqua : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? "#0b1220" : theme.text, fontWeight: "800", fontSize: 12 }}>
                    {f.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {format !== "mp3" && (
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.text }]}>Quality</Text>
            <View style={styles.chipWrap}>
              {QUALITIES.map((q) => {
                const active = quality === q;
                return (
                  <Pressable
                    key={q}
                    onPress={() => setQuality(q)}
                    style={[
                      styles.smallChip,
                      {
                        backgroundColor: active ? theme.aqua : theme.surfaceElevated,
                        borderColor: active ? theme.aqua : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? "#0b1220" : theme.text, fontWeight: "800", fontSize: 12 }}>
                      {q}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <Pressable
          disabled={
            isDownloading ||
            isLoadingInfo ||
            !mediaInfo ||
            (Boolean(mediaInfo?.isPlaylist && mediaInfo.playlistItems?.length > 0) &&
              selectedPlaylistIndices.length === 0)
          }
          onPress={handleDownload}
          style={[
            styles.primaryBtn,
            { backgroundColor: theme.aqua },
            (isDownloading ||
              isLoadingInfo ||
              !mediaInfo ||
              (Boolean(mediaInfo?.isPlaylist && mediaInfo.playlistItems?.length > 0) &&
                selectedPlaylistIndices.length === 0)) && { opacity: 0.5 },
          ]}
        >
          {isDownloading ? (
            <ActivityIndicator color="#0b1220" />
          ) : (
            <Text style={styles.primaryBtnText}>
              {platform === "youtube" && (youtubeMode === "playlist" || mediaInfo?.isPlaylist)
                ? mediaInfo?.playlistItems?.length > 0
                  ? selectedPlaylistIndices.length === 0
                    ? "Select at least 1 video"
                    : selectedPlaylistIndices.length === mediaInfo.playlistItems.length
                      ? `Download All (${mediaInfo.playlistItems.length} · ${format.toUpperCase()})`
                      : `Download Selected (${selectedPlaylistIndices.length} · ${format.toUpperCase()})`
                  : `Download Playlist (${format.toUpperCase()})`
                : `Download Video (${format.toUpperCase()})`}
            </Text>
          )}
        </Pressable>

        {isDownloading && activeDownloadId ? (
          <Pressable
            disabled={isStopping}
            onPress={() => handleStopDownload(activeDownloadId)}
            style={[
              styles.softBtn,
              { backgroundColor: theme.dangerBg, borderColor: theme.danger },
            ]}
          >
            <Text style={[styles.softBtnText, { color: theme.danger }]}>
              {isStopping ? "Stopping..." : "Stop download"}
            </Text>
          </Pressable>
        ) : null}

        {lastDownload?.downloadUrl && (
          <Pressable
            onPress={() => handleSaveToPhone(lastDownload.downloadUrl, lastDownload.outputFileName)}
            style={[styles.softBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.aqua }]}
          >
            <Text style={[styles.softBtnText, { color: theme.aqua }]}>Save / Share on Phone</Text>
          </Pressable>
        )}

        {error ? (
          <View style={[styles.msgBox, { backgroundColor: theme.dangerBg }]}>
            <Text style={{ color: theme.danger, fontWeight: "700", fontSize: 13 }}>{error}</Text>
          </View>
        ) : null}

        {status ? (
          <View style={[styles.msgBox, { backgroundColor: theme.successBg }]}>
            <Text style={{ color: theme.aqua, fontWeight: "700", fontSize: 13 }}>{status}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.historyHeaderRow}>
        <Text style={[styles.historyHeading, { color: theme.text }]}>
          Download history ({history.length})
        </Text>
        {history.length > 0 && (
          <Pressable
            onPress={() => {
              Alert.alert("Clear history", "Clear all download history?", [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Clear",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      await clearDownloadHistory();
                      setHistory([]);
                    } catch (err) {
                      setError(err.message || "Could not clear history.");
                    }
                  },
                },
              ]);
            }}
          >
            <Text style={{ color: theme.danger, fontSize: 13, fontWeight: "800" }}>Clear</Text>
          </Pressable>
        )}
      </View>

      {history.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.emptyText, { color: theme.muted }]}>
            {user ? "No downloads yet." : "Login to view saved download history."}
          </Text>
        </View>
      ) : (
        history.map((item) => {
          const itemPct =
            item.status === "completed"
              ? 100
              : Number.isFinite(item.progress)
                ? item.progress
                : 0;
          const statuses = Array.isArray(item.itemStatuses) ? item.itemStatuses : [];
          const downloadedCount =
            statuses.length > 0
              ? statuses.filter((s) => s.status === "downloaded").length
              : item.status === "completed"
                ? item.completedItems || 1
                : 0;
          const totalCount = statuses.length > 0 ? statuses.length : item.totalItems || 1;
          const notDownloadedCount =
            statuses.length > 0
              ? statuses.filter((s) => s.status === "failed").length
              : item.status === "failed"
                ? totalCount
                : item.skippedItems || 0;

          return (
            <View
              key={item._id}
              style={[styles.historyCard, { backgroundColor: theme.surfaceDarkCard, borderColor: theme.border }]}
            >
              <View style={styles.historyRow}>
                <View style={styles.historyText}>
                  <Text style={styles.historyTitle} numberOfLines={2}>
                    {item.title || item.currentVideoTitle || "Untitled download"}
                  </Text>
                  <Text style={styles.historyMeta}>
                    {item.platform} · {item.format?.toUpperCase() || "MP4"} · {item.quality || "best"}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.historyStatus,
                    {
                      color:
                        item.status === "failed"
                          ? theme.danger
                          : item.status === "completed"
                            ? "#34d399"
                            : theme.aqua,
                    },
                  ]}
                >
                  {item.status === "completed"
                    ? "Downloaded"
                    : item.status === "failed"
                      ? `Not downloaded (${itemPct}%)`
                      : `${item.status} · ${itemPct}%`}
                </Text>
              </View>

              <View style={styles.histProgWrap}>
                {item.status !== "completed" && (
                  <View style={styles.histProgTrack}>
                    <View
                      style={[
                        styles.histProgFill,
                        {
                          width: `${Math.min(100, Math.max(0, itemPct))}%`,
                          backgroundColor: item.status === "failed" ? theme.danger : theme.aqua,
                        },
                      ]}
                    />
                  </View>
                )}
                <View style={styles.histCountsRow}>
                  <Text style={{ color: "#34d399", fontSize: 11, fontWeight: "800" }}>
                    Downloaded: {downloadedCount}/{totalCount}
                  </Text>
                  {notDownloadedCount > 0 ? (
                    <Text style={{ color: theme.danger, fontSize: 11, fontWeight: "800" }}>
                      Not downloaded: {notDownloadedCount}
                    </Text>
                  ) : null}
                </View>
              </View>

              {statuses.length > 0 && (
                <ScrollView style={styles.histSubList} nestedScrollEnabled>
                  {statuses.map((sub, subIdx) => (
                    <View key={`${sub.index || subIdx}-${sub.title}`} style={styles.histSubRow}>
                      <Text style={{ color: theme.aqua, fontSize: 11, fontWeight: "900" }}>
                        #{String(sub.index || subIdx + 1).padStart(2, "0")}
                      </Text>
                      <Text
                        style={{ flex: 1, minWidth: 0, color: "#ffffff", fontSize: 11, fontWeight: "700" }}
                        numberOfLines={1}
                        ellipsizeMode="middle"
                      >
                        {sub.title}
                      </Text>
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: "900",
                          color:
                            sub.status === "downloaded"
                              ? "#34d399"
                              : sub.status === "failed"
                                ? theme.danger
                                : sub.status === "downloading"
                                  ? theme.aqua
                                  : "#94a3b8",
                        }}
                      >
                        {sub.status === "downloaded"
                          ? "Downloaded"
                          : sub.status === "failed"
                            ? `Not downloaded (${sub.progress || 0}%)`
                            : sub.status === "downloading"
                              ? `${sub.progress || 0}%`
                              : "Pending"}
                      </Text>
                      {sub.status === "downloaded" && sub.downloadUrl ? (
                        <Pressable
                          onPress={() => handleSaveToPhone(sub.downloadUrl, sub.fileName)}
                          style={{
                            backgroundColor: theme.aqua,
                            borderRadius: 6,
                            paddingHorizontal: 7,
                            paddingVertical: 3,
                          }}
                        >
                          <Text style={{ color: "#0b1220", fontSize: 10, fontWeight: "900" }}>Save</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                </ScrollView>
              )}

              <View style={styles.histCardActions}>
                {(item.status === "processing" || item.status === "queued") ? (
                  <Pressable
                    disabled={isStopping}
                    onPress={() => handleStopDownload(item._id)}
                    style={[styles.stopSmallBtn, { backgroundColor: theme.dangerBg, borderColor: theme.danger }]}
                  >
                    <Text style={{ color: theme.danger, fontSize: 12, fontWeight: "900" }}>
                      {isStopping ? "Stopping..." : "Stop download"}
                    </Text>
                  </Pressable>
                ) : null}
                {item.downloadUrl && item.status === "completed" ? (
                  <Pressable
                    onPress={() => handleSaveToPhone(item.downloadUrl, item.outputFileName)}
                    style={[styles.historySaveBtn, { backgroundColor: theme.aqua }]}
                  >
                    <Text style={styles.historySaveBtnText}>Save / Share</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={async () => {
                    setHistory((prev) => prev.filter((x) => String(x._id) !== String(item._id)));
                    await clearDownloadHistory(item._id).catch(() => {});
                  }}
                  style={styles.removeSmallBtn}
                >
                  <Text style={{ color: "#cbd5e1", fontSize: 12, fontWeight: "700" }}>Clear</Text>
                </Pressable>
              </View>
              {item.errorMessage ? (
                <Text style={{ color: theme.danger, fontSize: 12, fontWeight: "700" }}>
                  {item.errorMessage}
                </Text>
              ) : null}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  container: { padding: 16, paddingBottom: 28, gap: 14 },
  panel: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 13 },
  eyebrow: { fontSize: 11, fontWeight: "900", letterSpacing: 1.4 },
  heading: { fontSize: 22, fontWeight: "900" },
  loginBanner: { borderRadius: 12, borderWidth: 1, padding: 12 },
  loginBannerText: { fontSize: 13, fontWeight: "800" },
  platformRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  platformChip: {
    flex: 1,
    minWidth: 96,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  platformText: { fontSize: 13, fontWeight: "800" },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: "800" },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  softBtn: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  softBtnText: { fontSize: 14, fontWeight: "800" },
  previewCard: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  thumb: { width: "100%", aspectRatio: 16 / 9 },
  previewBody: { padding: 12, gap: 6 },
  previewTitle: { fontSize: 15, fontWeight: "900" },
  previewMeta: { fontSize: 12, fontWeight: "600" },
  playlistBox: { marginTop: 6, borderRadius: 12, borderWidth: 1, padding: 10, gap: 8 },
  playlistHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  playlistActions: { flexDirection: "row", gap: 6 },
  miniPill: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  playlistScroll: { maxHeight: 210 },
  playlistRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 6,
  },
  checkBox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  checkMark: { color: "#0b1220", fontSize: 11, fontWeight: "900" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  smallChip: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: "#18b7a5",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#0b1220", fontSize: 15, fontWeight: "900" },
  msgBox: { borderRadius: 10, padding: 12 },
  historyHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  historyHeading: { fontSize: 18, fontWeight: "900" },
  emptyCard: { borderRadius: 14, borderWidth: 1, borderStyle: "dashed", padding: 20, alignItems: "center" },
  emptyText: { fontSize: 13, fontWeight: "600" },
  historyCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  historyRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  historyText: { flex: 1, minWidth: 0, gap: 3 },
  historyTitle: { color: "#ffffff", fontSize: 14, fontWeight: "900" },
  historyMeta: { color: "#94a3b8", fontSize: 12, fontWeight: "600" },
  historyStatus: { color: "#18b7a5", fontSize: 12, fontWeight: "800", flexShrink: 0 },
  historySaveBtn: {
    alignSelf: "flex-start",
    backgroundColor: "#18b7a5",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  historySaveBtnText: { color: "#0b1220", fontSize: 12, fontWeight: "900" },
  histProgWrap: { gap: 6 },
  histProgTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
    overflow: "hidden",
  },
  histProgFill: { height: "100%", borderRadius: 999 },
  histCountsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  histSubList: {
    maxHeight: 140,
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: 8,
    padding: 6,
  },
  histSubRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  histCardActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  stopSmallBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  removeSmallBtn: {
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
});
