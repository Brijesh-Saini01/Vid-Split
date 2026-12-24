import * as DocumentPicker from "expo-document-picker";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import SequenceReelViewer, { sortClipsInSequence } from "../components/SequenceReelViewer";
import {
  cancelSplitTask,
  clearVideoJobs,
  fetchVideoJobs,
  normalizeTaskClips,
  saveVideoJob,
  startLocalOrYoutubeSplit,
  startMultipartSplit,
  subscribeToSplitTask,
} from "../services/api";

const MODES = [
  { id: "upload", label: "Phone video", hint: "Pick file" },
  { id: "local", label: "PC path", hint: "Server path" },
  { id: "youtube", label: "YouTube", hint: "Video URL" },
];

export default function SplitterScreen({ theme, user, authApiUrl }) {
  const canSplit = true;

  const [mode, setMode] = useState("upload");
  const [title, setTitle] = useState("");
  const [hasCustomTitle, setHasCustomTitle] = useState(false);
  const [sourceValue, setSourceValue] = useState("");
  const [pickedFile, setPickedFile] = useState(null);
  const [videoLengthMinutes, setVideoLengthMinutes] = useState("10");
  const [chunkDuration, setChunkDuration] = useState(
    String(user?.settings?.defaultClipDuration || 30)
  );
  const [jobs, setJobs] = useState([]);
  const [liveTask, setLiveTask] = useState(null);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("Waiting for source");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [wsStatus, setWsStatus] = useState("");
  const [etaSeconds, setEtaSeconds] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef(null);
  const wsCleanupRef = useRef(null);
  const cancelResolveRef = useRef(null);

  const parsedMinutes = Math.max(0, Number(videoLengthMinutes) || 0);
  const parsedChunk = Math.max(0, Number(chunkDuration) || 0);
  const estimatedClips = useMemo(() => {
    const totalSeconds = parsedMinutes * 60;
    return parsedChunk > 0 ? Math.max(1, Math.ceil(totalSeconds / parsedChunk)) : 0;
  }, [parsedMinutes, parsedChunk]);

  const loadJobs = useCallback(
    async (ensureJob = null) => {
      if (!canSplit) {
        setJobs([]);
        return;
      }
      try {
        const result = await fetchVideoJobs();
        const list = Array.isArray(result.jobs) ? result.jobs : [];
        if (ensureJob && !list.some((item) => String(item._id) === String(ensureJob._id))) {
          setJobs([ensureJob, ...list]);
        } else {
          setJobs(list);
        }
      } catch (err) {
        setError(err.message || "Could not load split history.");
      }
    },
    [canSplit]
  );

  useEffect(() => {
    loadJobs();
  }, [loadJobs, user, authApiUrl]);

  useEffect(() => {
    return () => {
      wsCleanupRef.current?.();
      wsCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (user?.settings?.defaultClipDuration) {
      setChunkDuration(String(user.settings.defaultClipDuration));
    }
  }, [user]);

  const pickVideoFile = async () => {
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "video/*",
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setPickedFile(asset);
      setSourceValue(asset.name || "selected-video.mp4");
      if (!hasCustomTitle) {
        setTitle((asset.name || "video").replace(/\.[^.]+$/, ""));
      }
    } catch (err) {
      setError(err.message || "Could not pick video file.");
    }
  };

  const waitForWebSocketTask = (taskId, activeTitle) =>
    new Promise((resolve, reject) => {
      let finished = false;

      cancelResolveRef.current = () => {
        if (finished) return;
        finished = true;
        wsCleanupRef.current?.();
        wsCleanupRef.current = null;
        resolve({ cancelled: true });
      };

      wsCleanupRef.current = subscribeToSplitTask(taskId, {
        onConnectionChange: (state) => {
          setWsStatus(state);
        },
        onUpdate: (taskState) => {
          setProgress(taskState.progress || 0);
          setProgressText(taskState.message || "Processing video...");
          setEtaSeconds(taskState.timeRemaining ?? null);
          setLiveTask({
            _id: `live-${taskId}`,
            title: activeTitle || "Splitting reels...",
            sourceType: mode,
            chunkDuration: parsedChunk || 30,
            status: taskState.status,
            outputDir: taskState.outputDir || "",
            clips: taskState.clips || [],
          });
        },
        onComplete: (taskState) => {
          if (finished) return;
          finished = true;
          cancelResolveRef.current = null;
          wsCleanupRef.current = null;
          setWsStatus("");
          setEtaSeconds(null);
          resolve(taskState);
        },
        onError: (err) => {
          if (finished) return;
          finished = true;
          cancelResolveRef.current = null;
          wsCleanupRef.current = null;
          setWsStatus("");
          setEtaSeconds(null);
          reject(err);
        },
      });
    });

  const handleCancelSplit = async () => {
    if (!activeTaskId || isCancelling) return;
    setIsCancelling(true);
    setProgressText("Cancelling task...");
    try {
      await cancelSplitTask(activeTaskId);
      cancelResolveRef.current?.();
      setLiveTask(null);
      setProgress(0);
      setProgressText("Cancelled");
      setStatus("Split task cancelled.");
    } catch (err) {
      setError(err.message || "Could not cancel task.");
    } finally {
      setIsCancelling(false);
    }
  };

  const handleSplit = async () => {
    setError("");
    setStatus("");
    setEtaSeconds(null);
    setWsStatus("");

    if (!canSplit) {
      Alert.alert(
        "Login required",
        "Login in Account tab to split videos into reels.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Login", onPress: () => onNavigate("account") },
        ]
      );
      return;
    }

    if (mode === "upload" && !pickedFile?.uri) {
      setError("Pick a video file first.");
      return;
    }
    if (mode !== "upload" && !sourceValue.trim()) {
      setError(mode === "local" ? "Enter a local PC file path." : "Paste a YouTube URL.");
      return;
    }
    if (!Number.isFinite(parsedChunk) || parsedChunk < 1) {
      setError("Clip duration must be at least 1 second.");
      return;
    }

    setIsProcessing(true);
    setProgress(5);
    setProgressText(mode === "upload" ? "Preparing video upload..." : "Starting split task...");

    try {
      const resolvedTitle =
        title.trim() ||
        (mode === "upload" ? pickedFile?.name?.replace(/\.[^.]+$/, "") : "") ||
        (mode === "youtube" ? "YouTube Split" : "VidSplit job");

      let startData;
      if (mode === "upload") {
        startData = await startMultipartSplit({
          fileUri: pickedFile.uri,
          fileName: pickedFile.name,
          mimeType: pickedFile.mimeType,
          title: resolvedTitle,
          chunkDuration: parsedChunk,
          onStatus: (msg) => setProgressText(msg),
        });
      } else if (mode === "local") {
        startData = await startLocalOrYoutubeSplit(
          {
            mode: "local",
            title: resolvedTitle,
            filePath: sourceValue.trim(),
            chunkDuration: parsedChunk,
          },
          { onStatus: (msg) => setProgressText(msg) }
        );
      } else {
        startData = await startLocalOrYoutubeSplit(
          {
            mode: "youtube",
            title: resolvedTitle,
            url: sourceValue.trim(),
            chunkDuration: parsedChunk,
          },
          { onStatus: (msg) => setProgressText(msg) }
        );
      }

      setActiveTaskId(startData.taskId || "");
      setStatus(
        startData.backendMode === "express-splitter"
          ? `Connected to Render task ${startData.taskId.slice(0, 8)}...`
          : `Splitting reels in sequence (${startData.folderName || "working"})...`
      );

      const completedTask = await waitForWebSocketTask(startData.taskId, resolvedTitle);

      if (completedTask?.cancelled) {
        return;
      }

      const generatedClips = sortClipsInSequence(
        normalizeTaskClips(completedTask.clips || [], startData.taskId)
      ).map((clip, idx) => ({
        _id: clip._id || `clip-${idx + 1}`,
        sequence: clip.sequence ?? idx + 1,
        name: clip.name,
        filePath: clip.filePath || "",
        publicUrl: clip.publicUrl || "",
        duration: clip.duration || parsedChunk,
        sizeBytes: clip.sizeBytes || 0,
      }));

      const saved = await saveVideoJob({
        taskId: startData.taskId,
        title: resolvedTitle || completedTask.title || "VidSplit job",
        sourceType: mode,
        sourceValue: sourceValue.trim() || "mobile-upload",
        chunkDuration: parsedChunk,
        status: "completed",
        outputDir: completedTask.outputDir || startData.outputDir || "",
        clips: generatedClips,
      });

      const savedJob = {
        ...(saved.job || {}),
        _id: saved.job?._id || completedTask.folderName || startData.taskId || `job-${Date.now()}`,
        title: saved.job?.title || resolvedTitle || completedTask.title || "VidSplit job",
        sourceType: saved.job?.sourceType || mode,
        chunkDuration: saved.job?.chunkDuration || parsedChunk,
        status: saved.job?.status || "completed",
        outputDir: saved.job?.outputDir || completedTask.outputDir || startData.outputDir || "",
        clips: sortClipsInSequence(
          Array.isArray(saved.clips) && saved.clips.length > 0 ? saved.clips : generatedClips
        ),
      };
      setLiveTask(null);
      setJobs((prev) => [savedJob, ...prev.filter((item) => String(item._id) !== String(savedJob._id))]);
      await loadJobs(savedJob);

      setStatus(`Created ${generatedClips.length} reels in sequence.`);
      setTitle("");
      setHasCustomTitle(false);
      setSourceValue("");
      setPickedFile(null);
    } catch (err) {
      setLiveTask(null);
      setError(err.message || "Video split failed.");
    } finally {
      wsCleanupRef.current?.();
      wsCleanupRef.current = null;
      cancelResolveRef.current = null;
      setActiveTaskId("");
      setWsStatus("");
      setEtaSeconds(null);
      setIsProcessing(false);
    }
  };

  const handleClearHistory = () => {
    if (jobs.length === 0) return;
    Alert.alert("Clear history", "Clear all split video history?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
            onPress: async () => {
              try {
                await clearVideoJobs();
                setJobs([]);
                setLiveTask(null);
                setStatus("Split history cleared.");
              } catch (err) {
                setError(err.message || "Could not clear split history.");
              }
            },
      },
    ]);
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await loadJobs();
            setRefreshing(false);
          }}
          tintColor={theme.aqua}
        />
      }
    >
      <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.eyebrow, { color: theme.aqua }]}>SPLIT STUDIO</Text>
        <Text style={[styles.heading, { color: theme.text }]}>Split reels in sequence</Text>

        {!canSplit && (
          <Pressable
            onPress={() => onNavigate("account")}
            style={[styles.loginBanner, { backgroundColor: theme.successBg, borderColor: theme.aqua }]}
          >
            <Text style={[styles.loginBannerText, { color: theme.aqua }]}>
              Login required to split videos into reels. Tap here to sign in.
            </Text>
          </Pressable>
        )}

        <View style={styles.modesRow}>
          {MODES.map((item) => {
            const active = mode === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  setMode(item.id);
                  setError("");
                  setStatus("");
                  if (item.id !== "upload") setPickedFile(null);
                  if (item.id === "youtube") setSourceValue("");
                }}
                style={[
                  styles.modeCard,
                  {
                    backgroundColor: active ? theme.successBg : theme.surfaceElevated,
                    borderColor: active ? theme.aqua : theme.border,
                  },
                ]}
              >
                <Text style={[styles.modeLabel, { color: active ? theme.aqua : theme.text }]}>
                  {item.label}
                </Text>
                <Text style={[styles.modeHint, { color: theme.subtle }]}>{item.hint}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.text }]}>Project title</Text>
          <TextInput
            value={title}
            onChangeText={(text) => {
              setTitle(text);
              setHasCustomTitle(text.trim().length > 0);
            }}
            placeholder="Episode 1 clips"
            placeholderTextColor={theme.subtle}
            style={[
              styles.input,
              { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
            ]}
          />
        </View>

        {mode === "upload" ? (
          <Pressable
            onPress={pickVideoFile}
            style={[
              styles.uploadBox,
              { backgroundColor: theme.surfaceElevated, borderColor: pickedFile ? theme.aqua : theme.border },
            ]}
          >
            <View style={[styles.upCircle, { backgroundColor: theme.successBg }]}>
              <Text style={[styles.upText, { color: theme.aqua }]}>UP</Text>
            </View>
            <Text style={[styles.uploadTitle, { color: theme.text }]} numberOfLines={2} ellipsizeMode="middle">
              {pickedFile ? pickedFile.name : "Tap to select a video file"}
            </Text>
            <Text style={[styles.uploadSub, { color: theme.subtle }]}>
              MP4, MOV, MKV, WEBM supported
            </Text>
          </Pressable>
        ) : (
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.text }]}>
              {mode === "local" ? "Server PC file path" : "YouTube URL"}
            </Text>
            <TextInput
              value={sourceValue}
              onChangeText={setSourceValue}
              placeholder={mode === "local" ? "E:\\Videos\\movie.mkv" : "https://youtu.be/..."}
              placeholderTextColor={theme.subtle}
              autoCapitalize="none"
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
              ]}
            />
          </View>
        )}

        <View style={styles.twoCol}>
          <View style={styles.colItem}>
            <Text style={[styles.label, { color: theme.text }]}>Length (min)</Text>
            <TextInput
              value={videoLengthMinutes}
              onChangeText={setVideoLengthMinutes}
              keyboardType="number-pad"
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
              ]}
            />
          </View>
          <View style={styles.colItem}>
            <Text style={[styles.label, { color: theme.text }]}>Clip (sec)</Text>
            <TextInput
              value={chunkDuration}
              onChangeText={setChunkDuration}
              keyboardType="number-pad"
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text },
              ]}
            />
          </View>
        </View>

        <View style={[styles.progressCard, { backgroundColor: theme.surfaceElevated }]}>
          <View style={styles.progressTop}>
            <Text style={[styles.progressLabel, { color: theme.text }]} numberOfLines={2}>
              {progressText}
            </Text>
            <Text style={[styles.progressPct, { color: theme.aqua }]}>{progress}%</Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { backgroundColor: theme.aqua, width: `${Math.min(100, Math.max(0, progress))}%` },
              ]}
            />
          </View>
          <Text style={[styles.estimateText, { color: theme.subtle }]}>
            Estimated clips: {estimatedClips} · {user && authApiUrl ? "Cloud + device saved" : "Render WSS · Saved on device"}
            {wsStatus ? ` · WS: ${wsStatus}` : ""}
            {Number.isFinite(etaSeconds) && etaSeconds > 0 ? ` · ETA: ~${etaSeconds}s` : ""}
          </Text>
        </View>

        <Pressable
          disabled={isProcessing}
          onPress={handleSplit}
          style={[styles.submitBtn, { backgroundColor: theme.aqua }, isProcessing && styles.disabledBtn]}
        >
          {isProcessing ? (
            <ActivityIndicator color="#0b1220" />
          ) : (
            <Text style={styles.submitBtnText}>Split and save job</Text>
          )}
        </Pressable>

        {isProcessing && activeTaskId ? (
          <Pressable
            disabled={isCancelling}
            onPress={handleCancelSplit}
            style={[
              styles.submitBtn,
              { backgroundColor: theme.dangerBg, borderWidth: 1, borderColor: theme.danger },
              isCancelling && styles.disabledBtn,
            ]}
          >
            <Text style={{ color: theme.danger, fontSize: 14, fontWeight: "900" }}>
              {isCancelling ? "Cancelling..." : "Cancel split task"}
            </Text>
          </Pressable>
        ) : null}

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

      <View style={styles.resultsHeader}>
        <Text style={[styles.resultsTitle, { color: theme.text }]}>
          Split results ({jobs.length})
        </Text>
        {jobs.length > 0 && (
          <Pressable onPress={handleClearHistory} disabled={isProcessing}>
            <Text style={{ color: theme.danger, fontSize: 13, fontWeight: "800" }}>Clear history</Text>
          </Pressable>
        )}
      </View>

      {liveTask && <SequenceReelViewer job={liveTask} theme={theme} isLive />}

      {jobs.length === 0 && !liveTask ? (
        <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>No split jobs yet</Text>
          <Text style={[styles.emptySub, { color: theme.muted }]}>
            {user
              ? "Split a video above and reels will appear here one by one in sequence."
              : "Sign in from the Account tab before splitting videos into reels."}
          </Text>
        </View>
      ) : (
        jobs.map((job, idx) => (
          <SequenceReelViewer
            key={job._id || idx}
            job={job}
            theme={theme}
            isLatest={!liveTask && idx === 0}
            defaultExpanded={!liveTask && idx === 0}
          />
        ))
      )}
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
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  heading: {
    fontSize: 22,
    fontWeight: "900",
  },
  loginBanner: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  loginBannerText: {
    fontSize: 13,
    fontWeight: "800",
  },
  modesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  modeCard: {
    flex: 1,
    minWidth: 96,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 2,
  },
  modeLabel: {
    fontSize: 13,
    fontWeight: "900",
  },
  modeHint: {
    fontSize: 11,
    fontWeight: "600",
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "800",
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  uploadBox: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    padding: 18,
    alignItems: "center",
    gap: 6,
  },
  upCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  upText: {
    fontSize: 13,
    fontWeight: "900",
  },
  uploadTitle: {
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center",
  },
  uploadSub: {
    fontSize: 12,
  },
  twoCol: {
    flexDirection: "row",
    gap: 10,
  },
  colItem: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  progressCard: {
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  progressTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  progressLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: "700",
  },
  progressPct: {
    fontSize: 13,
    fontWeight: "900",
    flexShrink: 0,
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: "rgba(148,163,184,0.25)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#18b7a5",
  },
  estimateText: {
    fontSize: 11,
    fontWeight: "600",
  },
  submitBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: "#18b7a5",
    alignItems: "center",
    justifyContent: "center",
  },
  submitBtnText: {
    color: "#0b1220",
    fontSize: 15,
    fontWeight: "900",
  },
  disabledBtn: {
    opacity: 0.55,
  },
  msgBox: {
    borderRadius: 10,
    padding: 12,
  },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  resultsTitle: {
    fontSize: 18,
    fontWeight: "900",
  },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    padding: 22,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "900",
  },
  emptySub: {
    fontSize: 13,
    textAlign: "center",
  },
});
