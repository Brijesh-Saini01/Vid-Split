import AsyncStorage from "@react-native-async-storage/async-storage";
import { ResizeMode, Video } from "expo-av";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { getStoredToken, resolvePublicUrl, saveAndShareFile } from "../services/api";

const PAGE_SIZE = 50;

export function sortClipsInSequence(clips = []) {
  return [...clips].sort(
    (a, b) =>
      (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER) ||
      String(a.name || "").localeCompare(String(b.name || ""), undefined, { numeric: true })
  );
}

function formatBytes(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SequenceReelViewer({
  job,
  theme,
  isLive = false,
  isLatest = false,
  defaultExpanded = true,
}) {
  const orderedClips = useMemo(() => sortClipsInSequence(job.clips || []), [job.clips]);
  const storageKey = job._id ? `vidsplit-mobile-seq:${job._id}` : "";

  const [isExpanded, setIsExpanded] = useState(Boolean(defaultExpanded || isLive || isLatest));
  const [viewMode, setViewMode] = useState("one-by-one");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [doneSequences, setDoneSequences] = useState([]);
  const [jumpInput, setJumpInput] = useState("1");
  const [autoPlayNext, setAutoPlayNext] = useState(false);
  const [shouldPlay, setShouldPlay] = useState(false);
  const [resolvedUrl, setResolvedUrl] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [savingClip, setSavingClip] = useState(false);
  const [listPage, setListPage] = useState(0);

  useEffect(() => {
    if (isLive || isLatest) setIsExpanded(true);
    else if (!defaultExpanded) setIsExpanded(false);
  }, [isLive, isLatest, defaultExpanded]);

  useEffect(() => {
    if (!storageKey) return;
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Number.isInteger(parsed?.index) && parsed.index >= 0) {
          const clamped = orderedClips.length > 0 ? Math.min(parsed.index, orderedClips.length - 1) : 0;
          setCurrentIndex(clamped);
          setJumpInput(String(clamped + 1));
        }
        if (Array.isArray(parsed?.done)) {
          setDoneSequences(parsed.done);
        }
      })
      .catch(() => {});
  }, [storageKey, orderedClips.length]);

  useEffect(() => {
    if (!storageKey) return;
    AsyncStorage.setItem(
      storageKey,
      JSON.stringify({ index: currentIndex, done: doneSequences })
    ).catch(() => {});
  }, [storageKey, currentIndex, doneSequences]);

  useEffect(() => {
    if (orderedClips.length > 0 && currentIndex >= orderedClips.length) {
      setCurrentIndex(orderedClips.length - 1);
    }
  }, [orderedClips.length, currentIndex]);

  useEffect(() => {
    setJumpInput(String(currentIndex + 1));
  }, [currentIndex]);

  const currentClip = orderedClips[currentIndex] || null;
  const currentSeq = currentClip ? currentClip.sequence ?? currentIndex + 1 : 1;
  const padWidth = Math.max(2, String(orderedClips.length).length);
  const doneSet = useMemo(() => new Set(doneSequences), [doneSequences]);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < orderedClips.length - 1;
  const isCurrentDone = currentClip ? doneSet.has(currentSeq) : false;

  useEffect(() => {
    let active = true;
    if (!currentClip?.publicUrl) {
      setResolvedUrl("");
      return () => {
        active = false;
      };
    }
    Promise.all([resolvePublicUrl(currentClip.publicUrl), getStoredToken()]).then(([url, token]) => {
      if (active) {
        setResolvedUrl(url);
        setAuthToken(token || "");
      }
    });
    return () => {
      active = false;
    };
  }, [currentClip?.publicUrl]);

  const markDone = (seq) => {
    setDoneSequences((prev) => (prev.includes(seq) ? prev : [...prev, seq]));
  };

  const toggleDone = (seq) => {
    setDoneSequences((prev) =>
      prev.includes(seq) ? prev.filter((item) => item !== seq) : [...prev, seq]
    );
  };

  const goToIndex = (target, autoPlay = false) => {
    if (orderedClips.length === 0) return;
    const clamped = Math.max(0, Math.min(orderedClips.length - 1, target));
    setShouldPlay(autoPlay);
    setCurrentIndex(clamped);
  };

  const handleSaveAndNext = async () => {
    if (!currentClip?.publicUrl || savingClip) return;
    setSavingClip(true);
    try {
      await saveAndShareFile(currentClip.publicUrl, currentClip.name);
      markDone(currentSeq);
      if (hasNext) {
        goToIndex(currentIndex + 1, autoPlayNext);
      }
    } catch (err) {
      Alert.alert("Save failed", err.message || "Could not download this reel.");
    } finally {
      setSavingClip(false);
    }
  };

  const handleJump = () => {
    const num = Number(jumpInput);
    if (!Number.isFinite(num)) return;
    goToIndex(Math.round(num) - 1, false);
  };

  const activePage = Math.floor(currentIndex / PAGE_SIZE);
  const queueClips = orderedClips.slice(activePage * PAGE_SIZE, (activePage + 1) * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(orderedClips.length / PAGE_SIZE));
  const clampedPage = Math.min(listPage, totalPages - 1);
  const pagedClips = orderedClips.slice(clampedPage * PAGE_SIZE, (clampedPage + 1) * PAGE_SIZE);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surfaceDarkCard,
          borderColor: isLive || isLatest ? theme.aqua : theme.border,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerTextCol}>
          {(isLive || isLatest) && (
            <View style={styles.badgePill}>
              <Text style={styles.badgePillText}>
                {isLive ? "SPLITTING NOW" : "CURRENT SPLIT"}
              </Text>
            </View>
          )}
          <Text style={styles.jobTitle} numberOfLines={2}>
            {job.title}
          </Text>
          <Text style={styles.jobMeta} numberOfLines={1}>
            {job.sourceType} · {job.chunkDuration}s · {orderedClips.length}{" "}
            {orderedClips.length === 1 ? "reel" : "reels"}
            {isLive ? " ready so far" : ""}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => setIsExpanded((prev) => !prev)}
            style={styles.collapseBtn}
          >
            <Text style={styles.collapseBtnText}>
              {isExpanded ? "Collapse" : "Show reels"}
            </Text>
          </Pressable>
        </View>
      </View>

      {isExpanded && (
        <View style={styles.body}>
          {orderedClips.length > 0 && (
            <View style={styles.modeSwitchRow}>
              <View style={styles.modeSwitch}>
                <Pressable
                  onPress={() => setViewMode("one-by-one")}
                  style={[
                    styles.modeOption,
                    viewMode === "one-by-one" && { backgroundColor: theme.aqua },
                  ]}
                >
                  <Text
                    style={[
                      styles.modeOptionText,
                      viewMode === "one-by-one" && styles.modeOptionTextActive,
                    ]}
                  >
                    One by one
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setViewMode("all")}
                  style={[
                    styles.modeOption,
                    viewMode === "all" && { backgroundColor: theme.aqua },
                  ]}
                >
                  <Text
                    style={[
                      styles.modeOptionText,
                      viewMode === "all" && styles.modeOptionTextActive,
                    ]}
                  >
                    All ({orderedClips.length})
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.statusTag}>{isLive ? "splitting..." : job.status}</Text>
            </View>
          )}

          {orderedClips.length === 0 ? (
            <Text style={styles.emptyWait}>Waiting for the first reel to finish...</Text>
          ) : viewMode === "one-by-one" && currentClip ? (
            <View style={styles.playerBox}>
              <View style={styles.reelMetaRow}>
                <View style={styles.reelMetaLeft}>
                  <View style={styles.seqChip}>
                    <Text style={styles.seqChipText}>
                      Reel #{String(currentSeq).padStart(padWidth, "0")} / {orderedClips.length}
                    </Text>
                  </View>
                  {isCurrentDone && (
                    <View style={styles.doneChip}>
                      <Text style={styles.doneChipText}>Done</Text>
                    </View>
                  )}
                  {currentClip.sizeBytes ? (
                    <Text style={styles.sizeText}>{formatBytes(currentClip.sizeBytes)}</Text>
                  ) : null}
                </View>
                <Text style={styles.completedText}>
                  Done: {doneSequences.length}/{orderedClips.length}
                </Text>
              </View>

              <Text style={styles.clipNameBox} numberOfLines={2} ellipsizeMode="middle">
                {currentClip.name}
              </Text>

              {resolvedUrl ? (
                <View style={styles.videoFrame}>
                  <Video
                    key={resolvedUrl}
                    source={{
                      uri: resolvedUrl,
                      ...(authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : {}),
                    }}
                    style={styles.video}
                    useNativeControls
                    resizeMode={ResizeMode.CONTAIN}
                    shouldPlay={shouldPlay}
                    onPlaybackStatusUpdate={(status) => {
                      if (status.isLoaded && status.didJustFinish) {
                        markDone(currentSeq);
                        if (autoPlayNext && hasNext) {
                          goToIndex(currentIndex + 1, true);
                        }
                      }
                    }}
                  />
                </View>
              ) : (
                <View
                  style={{
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.14)",
                    backgroundColor: "rgba(15,23,42,0.75)",
                    padding: 12,
                    gap: 4,
                  }}
                >
                  <Text style={{ color: "#18b7a5", fontSize: 12, fontWeight: "800" }}>
                    Created on Render server: {currentClip.name}
                  </Text>
                  <Text style={{ color: "#cbd5e1", fontSize: 11, lineHeight: 16 }}>
                    {job.outputDir
                      ? `Server folder: ${job.outputDir}\n`
                      : ""}
                    Direct clip playback/download is unavailable because the Express server (server/index.js) does not expose a clip file GET route.
                  </Text>
                </View>
              )}

              <View style={styles.navRow}>
                <Pressable
                  disabled={!hasPrev || savingClip}
                  onPress={() => goToIndex(currentIndex - 1)}
                  style={[styles.secondaryBtn, (!hasPrev || savingClip) && styles.disabledBtn]}
                >
                  <Text style={styles.secondaryBtnText}>Prev</Text>
                </Pressable>

                <Pressable
                  disabled={!currentClip.publicUrl || savingClip}
                  onPress={handleSaveAndNext}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: theme.aqua },
                    (!currentClip.publicUrl || savingClip) && styles.disabledBtn,
                  ]}
                >
                  {savingClip ? (
                    <ActivityIndicator size="small" color="#0b1220" />
                  ) : (
                    <Text style={styles.primaryBtnText} numberOfLines={1}>
                      {hasNext
                        ? `Save #${currentSeq} & Next (#${currentSeq + 1})`
                        : `Save #${currentSeq} (Last)`}
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  disabled={!hasNext || savingClip}
                  onPress={() => goToIndex(currentIndex + 1)}
                  style={[styles.secondaryBtn, (!hasNext || savingClip) && styles.disabledBtn]}
                >
                  <Text style={styles.secondaryBtnText}>Next</Text>
                </Pressable>
              </View>

              <View style={styles.toolsRow}>
                <Pressable
                  onPress={() => toggleDone(currentSeq)}
                  style={styles.smallPillBtn}
                >
                  <Text style={styles.smallPillText}>
                    {isCurrentDone ? "Unmark done" : "Mark done"}
                  </Text>
                </Pressable>

                <View style={styles.jumpGroup}>
                  <Text style={styles.jumpLabel}>Reel #</Text>
                  <TextInput
                    value={jumpInput}
                    onChangeText={setJumpInput}
                    keyboardType="number-pad"
                    style={styles.jumpInput}
                  />
                  <Pressable onPress={handleJump} style={styles.smallPillBtn}>
                    <Text style={styles.smallPillText}>Go</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.autoPlayRow}>
                <View style={styles.autoPlayLeft}>
                  <Switch
                    value={autoPlayNext}
                    onValueChange={setAutoPlayNext}
                    trackColor={{ false: "#334155", true: theme.aqua }}
                    thumbColor="#ffffff"
                  />
                  <Text style={styles.autoPlayText}>Auto-play next reel</Text>
                </View>
                {doneSequences.length > 0 && (
                  <Pressable
                    onPress={() => {
                      setDoneSequences([]);
                      goToIndex(0);
                    }}
                  >
                    <Text style={styles.resetText}>Reset #1</Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.queueWrap}>
                <Text style={styles.queueHeading}>
                  SEQUENCE QUEUE (#{activePage * PAGE_SIZE + 1}-
                  {Math.min((activePage + 1) * PAGE_SIZE, orderedClips.length)})
                </Text>
                <ScrollView style={styles.queueList} nestedScrollEnabled>
                  {queueClips.map((clip, offset) => {
                    const idx = activePage * PAGE_SIZE + offset;
                    const seq = clip.sequence ?? idx + 1;
                    const active = idx === currentIndex;
                    const done = doneSet.has(seq);
                    return (
                      <Pressable
                        key={clip._id || clip.name || idx}
                        onPress={() => goToIndex(idx)}
                        style={[
                          styles.queueRow,
                          active && { backgroundColor: theme.successBg, borderWidth: 1, borderColor: theme.aqua },
                        ]}
                      >
                        <Text style={[styles.queueSeq, { color: theme.aqua }]}>#{String(seq).padStart(padWidth, "0")}</Text>
                        <Text style={styles.queueName} numberOfLines={1} ellipsizeMode="middle">
                          {clip.name}
                        </Text>
                        <Text style={[styles.queueStatus, done && { color: "#34d399" }]}>
                          {active ? "Playing" : done ? "Done" : formatBytes(clip.sizeBytes)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          ) : (
            <View style={styles.allListWrap}>
              {totalPages > 1 && (
                <View style={styles.paginationRow}>
                  <Text style={styles.paginationText}>
                    #{clampedPage * PAGE_SIZE + 1}-
                    {Math.min((clampedPage + 1) * PAGE_SIZE, orderedClips.length)} / {orderedClips.length}
                  </Text>
                  <View style={styles.paginationBtns}>
                    <Pressable
                      disabled={clampedPage === 0}
                      onPress={() => setListPage((p) => Math.max(0, p - 1))}
                      style={[styles.smallPillBtn, clampedPage === 0 && styles.disabledBtn]}
                    >
                      <Text style={styles.smallPillText}>Prev</Text>
                    </Pressable>
                    <Pressable
                      disabled={clampedPage >= totalPages - 1}
                      onPress={() => setListPage((p) => Math.min(totalPages - 1, p + 1))}
                      style={[styles.smallPillBtn, clampedPage >= totalPages - 1 && styles.disabledBtn]}
                    >
                      <Text style={styles.smallPillText}>Next</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {pagedClips.map((clip, offset) => {
                const actualIndex = clampedPage * PAGE_SIZE + offset;
                const seq = clip.sequence ?? actualIndex + 1;
                const done = doneSet.has(seq);
                return (
                  <View key={clip._id || clip.name || actualIndex} style={styles.allRow}>
                    <View style={styles.allRowTop}>
                      <View style={styles.seqChip}>
                        <Text style={styles.seqChipText}>
                          #{String(seq).padStart(padWidth, "0")}
                        </Text>
                      </View>
                      <Text style={styles.allRowName} numberOfLines={1} ellipsizeMode="middle">
                        {clip.name}
                      </Text>
                      {done && (
                        <View style={styles.doneChip}>
                          <Text style={styles.doneChipText}>Done</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.allRowActions}>
                      <Pressable
                        onPress={() => {
                          goToIndex(actualIndex);
                          setViewMode("one-by-one");
                        }}
                        style={styles.smallPillBtn}
                      >
                        <Text style={styles.smallPillText}>Open #{seq}</Text>
                      </Pressable>
                      {clip.publicUrl && (
                        <Pressable
                          onPress={async () => {
                            try {
                              await saveAndShareFile(clip.publicUrl, clip.name);
                              markDone(seq);
                            } catch (err) {
                              Alert.alert("Download failed", err.message || "Could not save reel.");
                            }
                          }}
                          style={styles.saveSmallBtn}
                        >
                          <Text style={styles.saveSmallBtnText}>Save</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  badgePill: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(24,183,165,0.2)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgePillText: {
    color: "#18b7a5",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  jobTitle: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  jobMeta: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "600",
  },
  headerActions: {
    flexShrink: 0,
    alignItems: "flex-end",
  },
  collapseBtn: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  collapseBtnText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
  },
  body: {
    gap: 10,
  },
  modeSwitchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap",
  },
  modeSwitch: {
    flexDirection: "row",
    backgroundColor: "rgba(0,0,0,0.4)",
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  modeOption: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  modeOptionActive: {
    backgroundColor: "#18b7a5",
  },
  modeOptionText: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "800",
  },
  modeOptionTextActive: {
    color: "#0b1220",
  },
  statusTag: {
    color: "#18b7a5",
    fontSize: 12,
    fontWeight: "800",
  },
  emptyWait: {
    color: "#cbd5e1",
    fontSize: 13,
  },
  playerBox: {
    backgroundColor: "rgba(0,0,0,0.35)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    padding: 12,
    gap: 10,
  },
  reelMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  reelMetaLeft: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  seqChip: {
    backgroundColor: "rgba(24,183,165,0.2)",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  seqChipText: {
    color: "#18b7a5",
    fontSize: 11,
    fontWeight: "900",
  },
  doneChip: {
    backgroundColor: "rgba(52,211,153,0.2)",
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  doneChipText: {
    color: "#34d399",
    fontSize: 11,
    fontWeight: "800",
  },
  sizeText: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "600",
  },
  completedText: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "700",
  },
  clipNameBox: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  videoFrame: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#000000",
  },
  video: {
    width: "100%",
    height: "100%",
  },
  navRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  secondaryBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
  },
  primaryBtn: {
    flex: 1,
    minWidth: 150,
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#18b7a5",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    color: "#0b1220",
    fontSize: 12,
    fontWeight: "900",
  },
  disabledBtn: {
    opacity: 0.4,
  },
  toolsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.1)",
  },
  smallPillBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  smallPillText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  jumpGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  jumpLabel: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "700",
  },
  jumpInput: {
    width: 58,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    backgroundColor: "rgba(0,0,0,0.45)",
    color: "#ffffff",
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 6,
  },
  autoPlayRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  autoPlayLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  autoPlayText: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "700",
  },
  resetText: {
    color: "#94a3b8",
    fontSize: 12,
    textDecorationLine: "underline",
  },
  queueWrap: {
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.1)",
  },
  queueHeading: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  queueList: {
    maxHeight: 170,
  },
  queueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 5,
  },
  queueRowActive: {
    backgroundColor: "rgba(24,183,165,0.2)",
    borderWidth: 1,
    borderColor: "rgba(24,183,165,0.45)",
  },
  queueSeq: {
    color: "#18b7a5",
    fontSize: 12,
    fontWeight: "900",
    flexShrink: 0,
  },
  queueName: {
    flex: 1,
    minWidth: 0,
    color: "#e2e8f0",
    fontSize: 12,
    fontWeight: "600",
  },
  queueStatus: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "700",
    flexShrink: 0,
  },
  allListWrap: {
    gap: 8,
  },
  paginationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: "rgba(0,0,0,0.28)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  paginationText: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "700",
  },
  paginationBtns: {
    flexDirection: "row",
    gap: 6,
  },
  allRow: {
    backgroundColor: "rgba(0,0,0,0.28)",
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  allRowTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  allRowName: {
    flex: 1,
    minWidth: 0,
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  allRowActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  saveSmallBtn: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "#18b7a5",
    alignItems: "center",
    justifyContent: "center",
  },
  saveSmallBtnText: {
    color: "#0b1220",
    fontSize: 12,
    fontWeight: "900",
  },
});
