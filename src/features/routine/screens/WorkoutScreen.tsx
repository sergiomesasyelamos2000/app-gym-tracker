import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RoutineResponseDto } from "@sergiomesasyelamos2000/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal as RNModal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { AppRefreshControl } from "../../common/components/AppRefreshControl";
import DraggableFlatList from "react-native-draggable-flatlist";
import {
  applyRoutineListDrag,
  isOrphanedNested,
  type DragListItem,
} from "../utils/applyRoutineListDrag";

/** Drag-reorder needs RNGH; on web use FlatList to avoid React 19 element.ref spam. */
const USE_WEB_FLAT_LIST = Platform.OS === "web";
const RoutineList = USE_WEB_FLAT_LIST ? FlatList : DraggableFlatList;
import {
  beginLocalEdit,
  currentLayoutEpoch,
  currentServerGeneration,
  enqueue,
  fail,
  markLayoutSaved,
  shouldApplyServerLayout,
} from "../utils/routineLayoutGate";
import { RFValue } from "react-native-responsive-fontsize";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import { Theme, useTheme } from "../../../contexts/ThemeContext";
import {
  themeBarStyle,
  useFocusedStatusBar,
} from "../../../hooks/useFocusedStatusBar";
import { AppDialog, AppSheet } from "../../../ui/modal";
import { notificationService } from "../../../services/notificationService";
import { consumeAppTerminatedAt } from "../../../services/restTimerLiveService";
import { endWorkoutLive } from "../../../services/workoutLiveService";
import { RoutineListSkeleton } from "../components/RoutineListSkeleton";
import {
  folderKey,
  parseRootKey,
  routineKey,
  useRoutineFolderStore,
  type RootKey,
  type RoutineFolder,
} from "../../../store/useRoutineFolderStore";
import { useSubscription } from "../../subscription/hooks/useSubscription";
import { useSubscriptionStore } from "../../../store/useSubscriptionStore";
import { useSyncStore } from "../../../store/useSyncStore";
import { useWorkoutInProgressStore } from "../../../store/useWorkoutInProgressStore";
import { CaughtError, getErrorMessage } from "../../../types";
import {
  canCreateRoutine,
  canExportData,
  isAtRoutineLimitFromState,
  openPremiumPlans,
  routineLimitMessage,
} from "../../../utils/subscriptionHelpers";
import {
  shareRoutine,
  type RoutineShareFormat,
} from "../../../services/shareRoutineService";
import {
  fetchRoutineFolders,
  findAllRoutines,
  getRoutineById,
  hasLocalRoutinesSnapshot,
} from "../services/routineService";
import {
  createRoutineFolderOffline,
  deleteRoutineFolderOffline,
  deleteRoutineOffline,
  duplicateRoutineOffline,
  renameRoutineFolderOffline,
  saveRoutineLayoutOffline,
} from "../../../services/offlineRoutineService";
import { WorkoutStackParamList } from "./WorkoutStack";

type WorkoutScreenNavigationProp = NativeStackNavigationProp<
  WorkoutStackParamList,
  "WorkoutList"
>;

type ListItem =
  | { key: string; type: "routine"; routine: RoutineResponseDto }
  | { key: string; type: "folder"; folder: RoutineFolder }
  | {
      key: string;
      type: "nested";
      folderId: string;
      routine: RoutineResponseDto;
    };

const FOLDER_HOVER_MS = 200;
const DRAG_LONG_PRESS_MS = 250;

type FolderDropSurfaceProps = {
  folderId: string;
  armedFolderId: SharedValue<string | null>;
  armedBorderColor: string;
  armedBackgroundColor: string;
  idleBackgroundColor: string;
  /** Border when not an armed drop target (e.g. primary while this folder is dragged). */
  idleBorderColor?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
};

/**
 * Color-only drop-target highlight. Uses a shared value so mid-drag updates
 * do not remeasure list cells (avoids overlap from setState + growing rows).
 */
function FolderDropSurface({
  folderId,
  armedFolderId,
  armedBorderColor,
  armedBackgroundColor,
  idleBackgroundColor,
  idleBorderColor = "transparent",
  style,
  children,
}: FolderDropSurfaceProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const armed = armedFolderId.value === folderId;
    return {
      borderColor: armed ? armedBorderColor : idleBorderColor,
      backgroundColor: armed ? armedBackgroundColor : idleBackgroundColor,
    };
  }, [
    folderId,
    armedBorderColor,
    armedBackgroundColor,
    idleBackgroundColor,
    idleBorderColor,
  ]);

  return (
    <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
  );
}

function getRoutineExercisePreview(
  routine: RoutineResponseDto,
  details?: RoutineResponseDto
): string {
  const full = details ?? routine;
  const names =
    full.routineExercises
      ?.map((re) => re.exercise?.name)
      .filter((name): name is string => Boolean(name)) ?? [];

  if (names.length > 0) return names.join(", ");

  if (typeof full.totalExercises === "number" && full.totalExercises > 0) {
    return `${full.totalExercises} ejercicio${
      full.totalExercises === 1 ? "" : "s"
    }`;
  }

  return "Sin ejercicios";
}

function isRoutinePendingSync(routine: RoutineResponseDto): boolean {
  if (typeof routine.id === "string" && routine.id.startsWith("local_")) {
    return true;
  }
  return Boolean((routine as RoutineResponseDto & { _isPending?: boolean })._isPending);
}

export default function WorkoutScreen() {
  const navigation = useNavigation<WorkoutScreenNavigationProp>();
  const { theme, isDark } = useTheme();
  useFocusedStatusBar(themeBarStyle(isDark));
  const insets = useSafeAreaInsets();
  useSubscription();
  const { isPremium, features } = useSubscriptionStore(
    useShallow((state) => ({
      isPremium: state.isPremium,
      features: state.features,
    }))
  );
  const lastSyncAt = useSyncStore((state) => state.lastSyncAt);

  const [routines, setRoutines] = useState<RoutineResponseDto[]>([]);
  const atRoutineLimit = isAtRoutineLimitFromState(routines.length, {
    isPremium,
    features,
  });
  const routineCap = features?.maxRoutines;
  const [routineDetailsById, setRoutineDetailsById] = useState<
    Record<string, RoutineResponseDto>
  >({});
  const [loading, setLoading] = useState(true);
  /** False until a routines cache snapshot exists (never synced / after logout). */
  const [hasLocalSnapshot, setHasLocalSnapshot] = useState(true);
  const [selectedRoutine, setSelectedRoutine] =
    useState<RoutineResponseDto | null>(null);
  /** Frozen while the sheet is presented so option rows/height never change mid-animation. */
  const [routineSheetShowUngroup, setRoutineSheetShowUngroup] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<RoutineFolder | null>(
    null
  );
  const [isActionModalVisible, setActionModalVisible] = useState(false);
  const actionModalVisibleRef = useRef(false);
  const [isFolderModalVisible, setFolderModalVisible] = useState(false);
  const folderModalVisibleRef = useRef(false);
  const [isRenameModalVisible, setRenameModalVisible] = useState(false);
  const [renameDraft, setRenameDraft] = useState("Grupo");
  const [renameFolderId, setRenameFolderId] = useState<string | null>(null);
  const [renameMode, setRenameMode] = useState<"create" | "rename">("rename");
  const [refreshing, setRefreshing] = useState(false);
  /** Bumps after drag end so DraggableFlatList drops stale cell transforms. */
  const [listRemountKey, setListRemountKey] = useState(0);
  const listRef = useRef<{
    scrollToOffset?: (params: { offset: number; animated?: boolean }) => void;
  } | null>(null);
  const listScrollYRef = useRef(0);
  const pendingScrollRestoreRef = useRef<number | null>(null);

  const bumpListRemount = useCallback(() => {
    pendingScrollRestoreRef.current = listScrollYRef.current;
    setListRemountKey((key) => key + 1);
  }, []);

  useLayoutEffect(() => {
    const y = pendingScrollRestoreRef.current;
    if (y == null) return;
    pendingScrollRestoreRef.current = null;
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset?.({ offset: y, animated: false });
    });
  }, [listRemountKey]);
  const [processingMessage, setProcessingMessage] = useState<string | null>(
    null
  );
  const { workoutInProgress, clearWorkoutInProgress, patchWorkoutInProgress } =
    useWorkoutInProgressStore(
      useShallow((state) => ({
        workoutInProgress: state.workoutInProgress,
        clearWorkoutInProgress: state.clearWorkoutInProgress,
        patchWorkoutInProgress: state.patchWorkoutInProgress,
      }))
    );
  const {
    folders,
    rootOrder,
    expandedFolderIds,
    migratedLocalFolders,
    syncWithRoutines,
    hydrateFromApi,
    markLocalFoldersMigrated,
    insertFolder,
    removeRoutineFromFolder,
    renameFolder,
    dissolveFolder,
    replaceLayout,
    toggleFolderExpanded,
    getFolderIdForRoutine,
  } = useRoutineFolderStore(
    useShallow((state) => ({
      folders: state.folders,
      rootOrder: state.rootOrder,
      expandedFolderIds: state.expandedFolderIds,
      migratedLocalFolders: state.migratedLocalFolders,
      syncWithRoutines: state.syncWithRoutines,
      hydrateFromApi: state.hydrateFromApi,
      markLocalFoldersMigrated: state.markLocalFoldersMigrated,
      insertFolder: state.insertFolder,
      removeRoutineFromFolder: state.removeRoutineFromFolder,
      renameFolder: state.renameFolder,
      dissolveFolder: state.dissolveFolder,
      replaceLayout: state.replaceLayout,
      toggleFolderExpanded: state.toggleFolderExpanded,
      getFolderIdForRoutine: state.getFolderIdForRoutine,
    }))
  );
  const [showWorkoutBanner, setShowWorkoutBanner] = useState(false);
  const prefetchedRoutineIdsRef = useRef<Set<string>>(new Set());
  const [pendingTerminationAt, setPendingTerminationAt] = useState<
    number | null
  >(null);
  const hasConsumedTerminationMarkerRef = useRef(false);
  const listDataRef = useRef<ListItem[]>([]);
  const draggingKeyRef = useRef<string | null>(null);
  /** Mirrors draggingKeyRef so inactive rows re-render (dim) while dragging. */
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  const clearDraggingKey = useCallback(() => {
    draggingKeyRef.current = null;
    setDraggingKey(null);
  }, []);
  /** Open rename AppDialog only after folder AppSheet close animation ends. */
  const pendingRenameAfterFolderSheetRef = useRef<{
    id: string;
    title: string;
  } | null>(null);
  const folderHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const folderDropTargetIdRef = useRef<string | null>(null);
  const armedFolderId = useSharedValue<string | null>(null);
  const layoutSnapshotRef = useRef<{
    folders: RoutineFolder[];
    rootOrder: RootKey[];
    expandedFolderIds: string[];
    routines: RoutineResponseDto[];
  } | null>(null);

  const styles = useMemo(() => createStyles(theme), [theme]);
  const routinesById = useMemo(() => {
    const map: Record<string, RoutineResponseDto> = {};
    routines.forEach((routine) => {
      map[routine.id] = routine;
    });
    return map;
  }, [routines]);

  // Flatten: folder header + nested routines when expanded (Hevy-style drag).
  const listData = useMemo<ListItem[]>(() => {
    const folderById = new Map(folders.map((folder) => [folder.id, folder]));
    const items: ListItem[] = [];

    rootOrder.forEach((key) => {
      const parsed = parseRootKey(key);
      if (parsed.type === "folder") {
        const folder = folderById.get(parsed.id);
        if (!folder) return;
        items.push({ key, type: "folder", folder });
        if (expandedFolderIds.includes(folder.id)) {
          folder.routineIds.forEach((routineId) => {
            const routine = routinesById[routineId];
            if (!routine) return;
            items.push({
              key: `nested:${folder.id}:${routineId}`,
              type: "nested",
              folderId: folder.id,
              routine,
            });
          });
        }
        return;
      }
      const routine = routinesById[parsed.id];
      if (routine) {
        items.push({ key, type: "routine", routine });
      }
    });

    return items;
  }, [folders, rootOrder, routinesById, expandedFolderIds]);

  listDataRef.current = listData;

  useEffect(() => {
    if (hasConsumedTerminationMarkerRef.current) return;
    hasConsumedTerminationMarkerRef.current = true;

    consumeAppTerminatedAt().then((terminatedAt) => {
      if (!terminatedAt) return;
      setPendingTerminationAt(terminatedAt);
    });
  }, []);

  useEffect(() => {
    const terminatedAt = pendingTerminationAt;
    if (!terminatedAt || !workoutInProgress) {
      return;
    }

    // Leave-to-pause already froze duration; still end Live Activity on kill.
    if (workoutInProgress.pausedAt) {
      void endWorkoutLive();
      setPendingTerminationAt(null);
      return;
    }

    const durationAtTermination = Math.max(
      workoutInProgress.duration,
      Math.floor((terminatedAt - workoutInProgress.startedAt) / 1000)
    );

    patchWorkoutInProgress({
      duration: durationAtTermination,
      pausedAt: terminatedAt,
    });
    void notificationService.cancelAllRestTimers();
    void endWorkoutLive();
    setPendingTerminationAt(null);
  }, [pendingTerminationAt, workoutInProgress, patchWorkoutInProgress]);

  useEffect(() => {
    const checkWorkoutState = async () => {
      try {
        const stored = await AsyncStorage.getItem(
          "workout-in-progress-storage"
        );
        if (!stored) {
          setShowWorkoutBanner(false);
          return;
        }

        const parsed = JSON.parse(stored);
        setShowWorkoutBanner(!!parsed.state.workoutInProgress);
      } catch (error) {
        console.error("Error checking workout state:", error);
        setShowWorkoutBanner(false);
      }
    };

    checkWorkoutState();
  }, [workoutInProgress]);

  useEffect(() => {
    return () => {
      setShowWorkoutBanner(false);
      if (folderHoverTimerRef.current) clearTimeout(folderHoverTimerRef.current);
    };
  }, []);

  const handleResumeWorkout = () => {
    if (workoutInProgress) {
      navigation.navigate("RoutineDetail", {
        routineId: workoutInProgress.routineId,
        start: true,
      });
    }
  };

  const handleDiscardWorkout = () => {
    void notificationService.clearRestNotifications();
    void endWorkoutLive();
    clearWorkoutInProgress();
    setShowWorkoutBanner(false);
  };

  const prefetchRoutineDetails = useCallback((items: RoutineResponseDto[]) => {
    items.slice(0, 8).forEach((item) => {
      if (prefetchedRoutineIdsRef.current.has(item.id)) return;
      prefetchedRoutineIdsRef.current.add(item.id);

      getRoutineById(item.id)
        .then((fullRoutine) => {
          setRoutineDetailsById((prev) => {
            if (prev[item.id]) return prev;
            return { ...prev, [item.id]: fullRoutine };
          });
        })
        .catch(() => {
          prefetchedRoutineIdsRef.current.delete(item.id);
        });
    });
  }, []);

  const buildRootOrderFromApi = useCallback(
    (
      routinesList: RoutineResponseDto[],
      apiFolders: Array<{
        id: string;
        title: string;
        sortOrder: number;
        routineIds: string[];
      }>
    ): { folders: RoutineFolder[]; rootOrder: RootKey[] } => {
      const folderModels: RoutineFolder[] = apiFolders.map((folder) => ({
        id: folder.id,
        title: folder.title,
        routineIds: [...folder.routineIds],
      }));

      type RootEntry =
        | { type: "folder"; id: string; sortOrder: number }
        | { type: "routine"; id: string; sortOrder: number };

      const entries: RootEntry[] = [
        ...apiFolders.map((folder) => ({
          type: "folder" as const,
          id: folder.id,
          sortOrder: folder.sortOrder,
        })),
        ...routinesList
          .filter((routine) => !routine.folderId)
          .map((routine) => ({
            type: "routine" as const,
            id: routine.id,
            sortOrder: routine.sortOrder ?? 0,
          })),
      ];

      entries.sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
        return a.id.localeCompare(b.id);
      });

      return {
        folders: folderModels,
        rootOrder: entries.map((entry) =>
          entry.type === "folder" ? folderKey(entry.id) : routineKey(entry.id)
        ),
      };
    },
    []
  );

  const persistRoutineLayout = useCallback(
    async (
      nextRootOrder: RootKey[],
      nextFolders: RoutineFolder[],
      ownedRoutineIds: string[],
      editEpoch: number
    ) => {
      const layoutFolders = nextFolders.map((folder) => ({
        id: folder.id,
        title: folder.title,
        routineIds: folder.routineIds,
      }));

      const layoutRoot = nextRootOrder.map((key) => {
        const parsed = parseRootKey(key);
        return { type: parsed.type, id: parsed.id };
      });

      const mentioned = new Set<string>();
      layoutRoot.forEach((item) => {
        if (item.type === "routine") mentioned.add(item.id);
      });
      layoutFolders.forEach((folder) => {
        folder.routineIds.forEach((id) => mentioned.add(id));
      });
      ownedRoutineIds.forEach((id) => {
        if (!mentioned.has(id)) {
          layoutRoot.push({ type: "routine", id });
        }
      });

      try {
        await enqueue(async () => {
          await saveRoutineLayoutOffline({
            rootOrder: layoutRoot,
            folders: layoutFolders,
          });
          markLayoutSaved(editEpoch);
        });
      } catch (error: CaughtError) {
        if (fail(editEpoch) && layoutSnapshotRef.current) {
          const snap = layoutSnapshotRef.current;
          replaceLayout(snap.folders, snap.rootOrder, snap.expandedFolderIds);
          setRoutines(snap.routines);
        }
        Alert.alert(
          "Error",
          getErrorMessage(error) ||
            "No se pudo guardar el orden de rutinas. Inténtalo de nuevo."
        );
      }
    },
    [replaceLayout]
  );

  const toDragListItem = useCallback((item: ListItem): DragListItem => {
    if (item.type === "folder") {
      return { key: item.key, type: "folder", folderId: item.folder.id };
    }
    if (item.type === "nested") {
      return {
        key: item.key,
        type: "nested",
        folderId: item.folderId,
        routineId: item.routine.id,
      };
    }
    return {
      key: item.key,
      type: "routine",
      routineId: item.routine.id,
    };
  }, []);

  const fetchRoutines = useCallback(async () => {
    const fetchEpoch = currentLayoutEpoch();
    const fetchGeneration = currentServerGeneration();
    try {
      const [data, apiFolders] = await Promise.all([
        findAllRoutines(),
        fetchRoutineFolders(),
      ]);

      if (draggingKeyRef.current) {
        setLoading(false);
        setRefreshing(false);
        setHasLocalSnapshot(await hasLocalRoutinesSnapshot());
        return;
      }

      const localState = useRoutineFolderStore.getState();
      const allowLayoutHydrate = shouldApplyServerLayout(
        fetchEpoch,
        fetchGeneration
      );
      const shouldMigrate =
        allowLayoutHydrate &&
        !localState.migratedLocalFolders &&
        apiFolders.length === 0 &&
        localState.folders.length > 0;

      if (shouldMigrate) {
        try {
          const idMap = new Map<string, string>();
          for (const localFolder of localState.folders) {
            const created = await createRoutineFolderOffline(
              localFolder.title
            );
            idMap.set(localFolder.id, created.id);
          }

          const migratedFolders = localState.folders.map((folder) => ({
            id: idMap.get(folder.id)!,
            title: folder.title,
            routineIds: folder.routineIds.filter((id) =>
              data.some((routine) => routine.id === id)
            ),
          }));

          const migratedRoot = localState.rootOrder
            .map((key) => {
              const parsed = parseRootKey(key);
              if (parsed.type === "folder") {
                const newId = idMap.get(parsed.id);
                return newId
                  ? { type: "folder" as const, id: newId }
                  : null;
              }
              if (!data.some((routine) => routine.id === parsed.id)) return null;
              if (
                migratedFolders.some((f) => f.routineIds.includes(parsed.id))
              ) {
                return null;
              }
              return { type: "routine" as const, id: parsed.id };
            })
            .filter(
              (item): item is { type: "routine" | "folder"; id: string } =>
                Boolean(item)
            );

          migratedFolders.forEach((folder) => {
            if (!migratedRoot.some((item) => item.type === "folder" && item.id === folder.id)) {
              migratedRoot.push({ type: "folder", id: folder.id });
            }
          });
          data.forEach((routine) => {
            const inFolder = migratedFolders.some((f) =>
              f.routineIds.includes(routine.id)
            );
            if (
              !inFolder &&
              !migratedRoot.some(
                (item) => item.type === "routine" && item.id === routine.id
              )
            ) {
              migratedRoot.push({ type: "routine", id: routine.id });
            }
          });

          await saveRoutineLayoutOffline({
            rootOrder: migratedRoot,
            folders: migratedFolders,
          });
          markLocalFoldersMigrated();

          const refreshedFolders = await fetchRoutineFolders();
          const hydrated = buildRootOrderFromApi(data, refreshedFolders);
          setRoutines(data);
          hydrateFromApi(hydrated.folders, hydrated.rootOrder);
          prefetchRoutineDetails(data);
          setHasLocalSnapshot(await hasLocalRoutinesSnapshot());
          return;
        } catch (migrationError) {
          console.error("Folder migration failed", migrationError);
          // Fall through to normal hydrate / local sync.
        }
      }

      if (allowLayoutHydrate) {
        if (apiFolders.length > 0 || localState.migratedLocalFolders) {
          const hydrated = buildRootOrderFromApi(data, apiFolders);
          setRoutines(data);
          hydrateFromApi(hydrated.folders, hydrated.rootOrder);
          if (!localState.migratedLocalFolders) {
            markLocalFoldersMigrated();
          }
        } else {
          setRoutines(data);
          syncWithRoutines(data.map((routine) => routine.id));
        }
      } else {
        // Keep optimistic layout; still refresh routine payloads in store order.
        const orderIds: string[] = [];
        localState.rootOrder.forEach((key) => {
          const parsed = parseRootKey(key);
          if (parsed.type === "routine") {
            orderIds.push(parsed.id);
            return;
          }
          const folder = localState.folders.find((f) => f.id === parsed.id);
          folder?.routineIds.forEach((id) => orderIds.push(id));
        });
        const byId = new Map(data.map((routine) => [routine.id, routine]));
        const ordered: RoutineResponseDto[] = [];
        orderIds.forEach((id) => {
          const routine = byId.get(id);
          if (routine) ordered.push(routine);
        });
        data.forEach((routine) => {
          if (!orderIds.includes(routine.id)) ordered.push(routine);
        });
        setRoutines(ordered);
      }
      prefetchRoutineDetails(data);
      setHasLocalSnapshot(await hasLocalRoutinesSnapshot());
    } catch (err) {
      console.error("Error fetching routines", err);
      setHasLocalSnapshot(await hasLocalRoutinesSnapshot());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    buildRootOrderFromApi,
    hydrateFromApi,
    markLocalFoldersMigrated,
    prefetchRoutineDetails,
    syncWithRoutines,
  ]);

  useFocusEffect(
    useCallback(() => {
      fetchRoutines();
    }, [fetchRoutines])
  );

  // After background sync remaps local_* → server ids, refresh the list.
  useEffect(() => {
    if (!lastSyncAt) return;
    fetchRoutines();
  }, [lastSyncAt, fetchRoutines]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchRoutines();
  }, [fetchRoutines]);

  const clearFolderHover = useCallback(() => {
    if (folderHoverTimerRef.current) {
      clearTimeout(folderHoverTimerRef.current);
      folderHoverTimerRef.current = null;
    }
    folderDropTargetIdRef.current = null;
    armedFolderId.value = null;
  }, [armedFolderId]);

  const openCreateFolderModal = () => {
    setRenameMode("create");
    setRenameFolderId(null);
    setRenameDraft("Grupo");
    setRenameModalVisible(true);
  };

  const openRenameFolder = (folderId: string, currentTitle: string) => {
    setRenameMode("rename");
    setRenameFolderId(folderId);
    setRenameDraft(currentTitle || "Grupo");
    setRenameModalVisible(true);
  };

  const closeRenameFolderModal = () => {
    setRenameModalVisible(false);
    setRenameFolderId(null);
    setRenameMode("rename");
  };

  const handleRootDragEnd = useCallback(
    ({ data, from, to }: { data: ListItem[]; from: number; to: number }) => {
      const dropFolderId = folderDropTargetIdRef.current;
      clearFolderHover();

      const draggedKey = draggingKeyRef.current;
      // Prefer post-drag row from `data` (order after gesture).
      const draggedItem =
        data.find((row) => row.key === draggedKey) ??
        listDataRef.current.find((row) => row.key === draggedKey);

      if (!draggedItem) {
        clearDraggingKey();
        bumpListRemount();
        return;
      }

      const flat = data.map(toDragListItem);
      const draggedDrag = toDragListItem(draggedItem);
      const orphanedOut =
        draggedDrag.type === "nested" &&
        isOrphanedNested(flat, draggedDrag);

      // Dwell on the origin folder while pulling out must not re-join.
      const canDropOnFolder =
        Boolean(dropFolderId) &&
        (draggedItem.type === "routine" || draggedItem.type === "nested") &&
        !(orphanedOut && dropFolderId === draggedDrag.folderId);

      if (from === to && !canDropOnFolder && !orphanedOut) {
        clearDraggingKey();
        bumpListRemount();
        return;
      }

      const storeState = useRoutineFolderStore.getState();
      const editEpoch = beginLocalEdit();
      layoutSnapshotRef.current = {
        folders: storeState.folders,
        rootOrder: storeState.rootOrder,
        expandedFolderIds: storeState.expandedFolderIds,
        routines,
      };

      const result = applyRoutineListDrag({
        flat,
        dragged: draggedDrag,
        dropFolderId: canDropOnFolder ? dropFolderId : null,
        folders: storeState.folders,
        allRoutineIds: routines.map((routine) => routine.id),
      });

      let nextExpanded = storeState.expandedFolderIds;
      if (
        result.expandFolderId &&
        !nextExpanded.includes(result.expandFolderId)
      ) {
        nextExpanded = [...nextExpanded, result.expandFolderId];
      }

      replaceLayout(result.folders, result.rootOrder, nextExpanded);
      bumpListRemount();

      const orderedIds: string[] = [];
      result.rootOrder.forEach((key) => {
        const parsed = parseRootKey(key);
        if (parsed.type === "routine") {
          orderedIds.push(parsed.id);
          return;
        }
        const folder = result.folders.find((f) => f.id === parsed.id);
        folder?.routineIds.forEach((id) => orderedIds.push(id));
      });

      setRoutines((prev) => {
        const byId = new Map(prev.map((routine) => [routine.id, routine]));
        const next: RoutineResponseDto[] = [];
        orderedIds.forEach((id, index) => {
          const routine = byId.get(id);
          if (!routine) return;
          next.push({ ...routine, sortOrder: index });
        });
        prev.forEach((routine) => {
          if (!orderedIds.includes(routine.id)) next.push(routine);
        });
        return next;
      });

      void persistRoutineLayout(
        result.rootOrder,
        result.folders,
        routines.map((routine) => routine.id),
        editEpoch
      );
      clearDraggingKey();
    },
    [
      bumpListRemount,
      clearDraggingKey,
      clearFolderHover,
      persistRoutineLayout,
      replaceLayout,
      routines,
      toDragListItem,
    ]
  );

  const openRoutineOptions = (routine: RoutineResponseDto) => {
    // Never stack with the folder sheet (two Modals = wrong options / height jump).
    if (folderModalVisibleRef.current || isFolderModalVisible) {
      folderModalVisibleRef.current = false;
      setFolderModalVisible(false);
      setSelectedFolder(null);
    }
    setSelectedRoutine(routine);
    setRoutineSheetShowUngroup(Boolean(getFolderIdForRoutine(routine.id)));
    actionModalVisibleRef.current = true;
    setActionModalVisible(true);
  };

  const closeRoutineOptions = () => {
    actionModalVisibleRef.current = false;
    setActionModalVisible(false);
  };

  const handleRoutineSheetDismissed = () => {
    // Ignore stale close callbacks if the sheet was re-opened.
    if (actionModalVisibleRef.current) return;
    setSelectedRoutine(null);
    setRoutineSheetShowUngroup(false);
  };

  const openFolderOptions = (folder: RoutineFolder) => {
    if (actionModalVisibleRef.current || isActionModalVisible) {
      actionModalVisibleRef.current = false;
      setActionModalVisible(false);
      setSelectedRoutine(null);
      setRoutineSheetShowUngroup(false);
    }
    setSelectedFolder(folder);
    folderModalVisibleRef.current = true;
    setFolderModalVisible(true);
  };

  const closeFolderOptions = () => {
    folderModalVisibleRef.current = false;
    setFolderModalVisible(false);
  };

  const handleFolderSheetDismissed = () => {
    if (folderModalVisibleRef.current) return;
    const pending = pendingRenameAfterFolderSheetRef.current;
    pendingRenameAfterFolderSheetRef.current = null;
    setSelectedFolder(null);
    if (pending) {
      openRenameFolder(pending.id, pending.title);
    }
  };

  const performRoutineMutation = useCallback(
    async (action: "duplicate" | "delete", routine: RoutineResponseDto) => {
      setProcessingMessage(
        action === "duplicate" ? "Duplicando rutina..." : "Eliminando rutina..."
      );

      try {
        if (action === "duplicate") {
          await duplicateRoutineOffline(routine.id);
        } else {
          await deleteRoutineOffline(routine.id);
          removeRoutineFromFolder(routine.id);
        }
        await fetchRoutines();
      } catch (error: CaughtError) {
        Alert.alert(
          "Error",
          getErrorMessage(error) ||
            (action === "duplicate"
              ? "No se pudo duplicar la rutina. Inténtalo de nuevo."
              : "No se pudo eliminar la rutina. Inténtalo de nuevo.")
        );
      } finally {
        setProcessingMessage(null);
      }
    },
    [fetchRoutines, removeRoutineFromFolder]
  );

  const performShareRoutine = useCallback(
    async (routineId: string, format: RoutineShareFormat) => {
      try {
        setProcessingMessage("Preparando rutina...");
        const fullRoutine = await getRoutineById(routineId);
        await shareRoutine(fullRoutine, format);
      } catch (error) {
        console.error("Error sharing routine:", error);
        Alert.alert("Error", "No se pudo compartir la rutina");
      } finally {
        setProcessingMessage(null);
      }
    },
    []
  );

  const handleRoutineAction = (
    action: "duplicate" | "delete" | "edit" | "ungroup" | "share"
  ) => {
    if (!selectedRoutine || processingMessage) return;
    const routine = selectedRoutine;

    if (action === "edit") {
      closeRoutineOptions();
      navigation.navigate("RoutineEdit", { id: routine.id });
      return;
    }

    if (action === "share") {
      closeRoutineOptions();
      setTimeout(() => {
        if (!canExportData(navigation)) return;
        Alert.alert(
          "Compartir rutina",
          "Elige el formato para el sheet de compartir",
          [
            { text: "Cancelar", style: "cancel" },
            {
              text: "Texto",
              onPress: () => {
                void performShareRoutine(routine.id, "text");
              },
            },
            {
              text: "JSON",
              onPress: () => {
                void performShareRoutine(routine.id, "json");
              },
            },
          ]
        );
      }, 300);
      return;
    }

    if (action === "ungroup") {
      closeRoutineOptions();
      removeRoutineFromFolder(routine.id);
      const state = useRoutineFolderStore.getState();
      void persistRoutineLayout(state.rootOrder, state.folders);
      return;
    }

    if (action === "delete") {
      closeRoutineOptions();
      setTimeout(() => {
        Alert.alert(
          "Eliminar rutina",
          `¿Estás seguro de que deseas eliminar "${routine.title}"? Esta acción no se puede deshacer.`,
          [
            { text: "Cancelar", style: "cancel" },
            {
              text: "Eliminar",
              style: "destructive",
              onPress: () => {
                void performRoutineMutation("delete", routine);
              },
            },
          ]
        );
      }, 300);
      return;
    }

    closeRoutineOptions();
    if (isAtRoutineLimitFromState(routines.length, { isPremium, features })) {
      setTimeout(() => {
        canCreateRoutine(routines.length, navigation);
      }, 300);
      return;
    }
    void performRoutineMutation("duplicate", routine);
  };

  const handleCreateRoutine = () => {
    if (canCreateRoutine(routines.length, navigation)) {
      navigation.navigate("ExerciseList", {
        mode: "createRoutine",
      });
    }
  };

  const renderRoutineCard = (
    routine: RoutineResponseDto,
    options: {
      drag?: () => void;
      isActive?: boolean;
      nested?: boolean;
      isLastNested?: boolean;
    } = {}
  ) => {
    const details = routineDetailsById[routine.id];
    const preview = getRoutineExercisePreview(routine, details);
    const nested = Boolean(options.nested);
    const isActive = Boolean(options.isActive);

    return (
      <View
        style={[
          styles.routineCard,
          nested && styles.nestedRoutineCard,
          nested && options.isLastNested && styles.nestedRoutineCardLast,
          {
            backgroundColor: isActive
              ? theme.backgroundSecondary
              : nested
                ? isDark
                  ? theme.surfaceElevated
                  : theme.backgroundSecondary
                : theme.card,
            borderColor: isActive
              ? theme.primary
              : nested
                ? "transparent"
                : theme.border,
            borderWidth: isActive ? 2 : nested ? 0 : 1,
            shadowColor: isActive ? theme.primary : theme.shadowColor,
            elevation: isActive ? 8 : nested ? 0 : 0,
            shadowOpacity: isActive ? 0.3 : nested ? 0 : 0.03,
            shadowOffset: isActive
              ? { width: 0, height: 4 }
              : { width: 0, height: 2 },
            shadowRadius: isActive ? 8 : 6,
          },
          isActive && styles.dragItemActive,
        ]}
      >
        <View style={styles.cardTopRow}>
          <Pressable
            style={styles.dragHandle}
            onLongPress={options.drag}
            delayLongPress={DRAG_LONG_PRESS_MS}
            disabled={Boolean(processingMessage) || !options.drag}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Reordenar rutina"
            accessibilityHint="Mantén pulsado y arrastra para cambiar el orden"
          >
            <MaterialIcons
              name="drag-indicator"
              size={20}
              color={isActive ? theme.primary : theme.textTertiary}
            />
          </Pressable>

          <Pressable
            style={styles.routineBody}
            disabled={Boolean(processingMessage)}
            onPress={() =>
              navigation.navigate("RoutineDetail", {
                routineId: routine.id,
                routine: details ?? routine,
              })
            }
            onLongPress={options.drag}
            delayLongPress={DRAG_LONG_PRESS_MS}
            accessibilityLabel="Rutina"
            accessibilityHint="Toca para abrir. Mantén pulsado para reordenar."
          >
            <View style={styles.routineTitleRow}>
              <Text
                style={[
                  nested ? styles.nestedRoutineName : styles.routineName,
                  styles.routineTitleText,
                  { color: theme.text },
                ]}
                numberOfLines={2}
              >
                {routine.title}
              </Text>
              {isRoutinePendingSync(routine) ? (
                <View
                  style={[
                    styles.pendingBadge,
                    { backgroundColor: theme.selection },
                  ]}
                  accessibilityLabel="Pendiente de sincronizar"
                >
                  <MaterialIcons
                    name="cloud-upload"
                    size={14}
                    color={theme.primary}
                  />
                </View>
              ) : null}
            </View>
            <Text
              style={[
                nested ? styles.nestedRoutinePreview : styles.routinePreview,
                { color: theme.textSecondary },
              ]}
              numberOfLines={nested ? 1 : 2}
            >
              {preview}
            </Text>
          </Pressable>

          <Pressable
            style={styles.moreButton}
            onPress={() => openRoutineOptions(routine)}
            disabled={Boolean(processingMessage)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <MaterialIcons
              name="more-horiz"
              size={22}
              color={theme.textTertiary}
            />
          </Pressable>
        </View>

        <TouchableOpacity
          style={[
            nested ? styles.nestedStartButton : styles.startRoutineButton,
            {
              backgroundColor: nested ? theme.selection : theme.primary,
            },
          ]}
          onPress={() =>
            navigation.navigate("RoutineDetail", {
              routineId: routine.id,
              routine: details ?? routine,
              start: true,
            })
          }
          activeOpacity={0.9}
        >
          <Text
            style={[
              nested
                ? styles.nestedStartButtonText
                : styles.startRoutineButtonText,
              { color: nested ? theme.primary : theme.onPrimary },
            ]}
          >
            {nested ? "Empezar" : "Empezar rutina"}
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderRoutineCreateSlot = () => {
    if (loading) return null;

    if (atRoutineLimit && typeof routineCap === "number") {
      return (
        <TouchableOpacity
          style={[
            styles.limitCard,
            {
              backgroundColor: theme.selection,
              borderColor: theme.primary,
            },
          ]}
          onPress={() => openPremiumPlans(navigation)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Ver planes Premium"
        >
          <View style={styles.limitCardHeader}>
            <MaterialIcons name="lock" size={20} color={theme.primary} />
            <Text style={[styles.limitCardTitle, { color: theme.text }]}>
              Límite de rutinas
            </Text>
          </View>
          <Text style={[styles.limitCardBody, { color: theme.textSecondary }]}>
            {routineLimitMessage(routineCap)}
          </Text>
          <View
            style={[styles.limitCardCta, { backgroundColor: theme.primary }]}
          >
            <Text style={[styles.limitCardCtaText, { color: theme.onPrimary }]}>
              Ver Premium
            </Text>
          </View>
        </TouchableOpacity>
      );
    }

    return (
      <TouchableOpacity
        style={[
          styles.createCard,
          {
            backgroundColor: isDark ? theme.surfaceElevated : theme.divider,
          },
        ]}
        onPress={handleCreateRoutine}
        activeOpacity={0.85}
      >
        <MaterialIcons name="add" size={22} color={theme.primary} />
        <Text style={[styles.createCardText, { color: theme.text }]}>
          Nueva rutina
        </Text>
      </TouchableOpacity>
    );
  };

  const listHeader = (
    <View>
      <View style={styles.screenHeader}>
        <Text style={[styles.screenTitle, { color: theme.text }]}>
          Entrenamiento
        </Text>
      </View>

      {renderRoutineCreateSlot()}

      <View style={styles.sectionRow}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Mis rutinas
          {!loading && routines.length > 0 ? ` (${routines.length})` : ""}
        </Text>
        <TouchableOpacity
          onPress={openCreateFolderModal}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Crear grupo de rutinas"
          style={[styles.folderCreateBtn, { backgroundColor: theme.selection }]}
        >
          <MaterialIcons
            name="create-new-folder"
            size={20}
            color={theme.primary}
          />
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderEmpty = () => {
    if (loading) {
      return <RoutineListSkeleton />;
    }

    const neverSynced = !hasLocalSnapshot;

    return (
      <View style={styles.emptyState}>
        <View style={[styles.emptyIconWrap, { backgroundColor: theme.selection }]}>
          <MaterialIcons
            name={neverSynced ? "cloud-off" : "fitness-center"}
            size={28}
            color={theme.primary}
          />
        </View>
        <Text style={[styles.emptyTitle, { color: theme.text }]}>
          {neverSynced
            ? "Sin datos locales aún"
            : "Aún no tienes rutinas"}
        </Text>
        <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
          {neverSynced
            ? "Puedes crear rutinas sin conexión; se sincronizarán al recuperar internet. Si ya tenías rutinas en la nube, conéctate una vez para descargarlas."
            : "Crea tu primera rutina para empezar a entrenar"}
        </Text>
        <TouchableOpacity
          style={[styles.emptyCta, { backgroundColor: theme.primary }]}
          onPress={handleCreateRoutine}
          activeOpacity={0.9}
        >
          <Text style={[styles.emptyCtaText, { color: theme.onPrimary }]}>
            Crear rutina
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View
      style={[
        { flex: 1, backgroundColor: theme.backgroundSecondary },
        Platform.OS === "android"
          ? { paddingTop: insets.top }
          : { paddingTop: Math.max(insets.top, 8) },
      ]}
    >
      <View style={styles.listWrapper}>
        <RoutineList
          ref={listRef as any}
          key={`routine-list-${listRemountKey}`}
          data={loading || listData.length === 0 ? [] : listData}
          extraData={{
            rootOrder,
            folders,
            expandedFolderIds,
            listRemountKey,
          }}
          keyExtractor={(item) => item.key}
          onScroll={(event) => {
            listScrollYRef.current = event.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          {...(USE_WEB_FLAT_LIST
            ? {}
            : {
                activationDistance: 8,
                dragHitSlop: { top: 4, bottom: 4, left: 4, right: 4 },
                animationConfig: {
                  damping: 22,
                  stiffness: 280,
                  mass: 0.35,
                  overshootClamping: true,
                },
                onDragBegin: (index: number) => {
                  const key = listDataRef.current[index]?.key ?? null;
                  draggingKeyRef.current = key;
                  setDraggingKey(key);
                  clearFolderHover();
                },
                onPlaceholderIndexChange: (index: number) => {
                  if (folderHoverTimerRef.current) {
                    clearTimeout(folderHoverTimerRef.current);
                    folderHoverTimerRef.current = null;
                  }
                  folderDropTargetIdRef.current = null;
                  armedFolderId.value = null;

                  const item = listDataRef.current[index];
                  const dragged = listDataRef.current.find(
                    (row) => row.key === draggingKeyRef.current
                  );
                  const canHoverFolder =
                    item?.type === "folder" &&
                    (dragged?.type === "routine" ||
                      dragged?.type === "nested") &&
                    item.key !== draggingKeyRef.current;

                  if (!canHoverFolder || !item || item.type !== "folder") {
                    return;
                  }

                  // Shared value + ref only — no React setState mid-drag.
                  folderHoverTimerRef.current = setTimeout(() => {
                    folderDropTargetIdRef.current = item.folder.id;
                    armedFolderId.value = item.folder.id;
                  }, FOLDER_HOVER_MS);
                },
                onDragEnd: ({
                  data,
                  from,
                  to,
                }: {
                  data: ListItem[];
                  from: number;
                  to: number;
                }) => {
                  handleRootDragEnd({ data, from, to });
                },
              })}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <AppRefreshControl
              gestureHandler={!USE_WEB_FLAT_LIST}
              refreshing={refreshing}
              onRefresh={onRefresh}
            />
          }
          contentContainerStyle={[
            styles.listContent,
            showWorkoutBanner && styles.listContentWithBanner,
            (loading || listData.length === 0) && styles.listContentEmpty,
          ]}
          renderItem={(params: any) => {
            const item = params.item as ListItem;
            const drag =
              typeof params.drag === "function" ? params.drag : () => {};
            const isActive = Boolean(params.isActive);
            const isDimmed = Boolean(draggingKey) && !isActive;

            if (item.type === "folder") {
              const isExpanded = expandedFolderIds.includes(item.folder.id);
              const count = item.folder.routineIds.length;
              const showEmptyHint = isExpanded && count === 0;

              const startFolderDrag = () => {
                if (processingMessage) return;
                // Immediate drag: applyRoutineListDrag preserves folder.routineIds
                // even if nested rows visually separate during the gesture.
                drag();
              };

              return (
                <FolderDropSurface
                  folderId={item.folder.id}
                  armedFolderId={armedFolderId}
                  armedBorderColor={theme.primary}
                  armedBackgroundColor={theme.selection}
                  idleBackgroundColor={
                    isActive
                      ? theme.backgroundSecondary
                      : isDark
                        ? theme.surfaceElevated
                        : theme.backgroundSecondary
                  }
                  idleBorderColor={isActive ? theme.primary : "transparent"}
                  style={[
                    styles.folderCard,
                    isExpanded && styles.folderCardExpanded,
                    {
                      borderWidth: isActive ? 2 : 1.5,
                      zIndex: isActive ? 10 : 0,
                      elevation: isActive ? 8 : 0,
                      shadowColor: isActive ? theme.primary : theme.shadowColor,
                      shadowOpacity: isActive ? 0.3 : 0,
                      shadowOffset: isActive
                        ? { width: 0, height: 4 }
                        : { width: 0, height: 2 },
                      shadowRadius: isActive ? 8 : 0,
                    },
                    isActive && styles.dragItemActive,
                    isDimmed && styles.dragItemDimmed,
                  ]}
                >
                  <View style={styles.folderHeader}>
                    <Pressable
                      style={styles.dragHandle}
                      onLongPress={startFolderDrag}
                      delayLongPress={DRAG_LONG_PRESS_MS}
                      disabled={Boolean(processingMessage)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Reordenar grupo"
                      accessibilityHint="Mantén pulsado y arrastra para cambiar el orden"
                    >
                      <MaterialIcons
                        name="drag-indicator"
                        size={20}
                        color={
                          isActive ? theme.primary : theme.textTertiary
                        }
                      />
                    </Pressable>

                    <Pressable
                      style={styles.folderHeaderBody}
                      onPress={() => toggleFolderExpanded(item.folder.id)}
                      onLongPress={startFolderDrag}
                      delayLongPress={DRAG_LONG_PRESS_MS}
                      disabled={Boolean(processingMessage)}
                      accessibilityLabel="Grupo"
                      accessibilityHint="Toca para abrir. Mantén pulsado para reordenar."
                    >
                      <MaterialIcons
                        name={isExpanded ? "folder-open" : "folder"}
                        size={22}
                        color={theme.primary}
                      />
                      <View style={styles.folderTextWrap}>
                        <Text
                          style={[styles.folderTitle, { color: theme.text }]}
                          numberOfLines={1}
                        >
                          {item.folder.title}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.folderCountBadge,
                          { backgroundColor: theme.selection },
                        ]}
                      >
                        <Text
                          style={[
                            styles.folderCountText,
                            { color: theme.primary },
                          ]}
                        >
                          {count}
                        </Text>
                      </View>
                      <MaterialIcons
                        name={
                          isExpanded
                            ? "keyboard-arrow-up"
                            : "keyboard-arrow-down"
                        }
                        size={22}
                        color={theme.textTertiary}
                      />
                    </Pressable>

                    <Pressable
                      style={styles.moreButton}
                      onPress={() => openFolderOptions(item.folder)}
                    >
                      <MaterialIcons
                        name="more-horiz"
                        size={22}
                        color={theme.textTertiary}
                      />
                    </Pressable>
                  </View>

                  {showEmptyHint ? (
                    <Text
                      style={[
                        styles.folderEmptyHint,
                        { color: theme.textTertiary },
                      ]}
                    >
                      Arrastra rutinas aquí para agruparlas
                    </Text>
                  ) : null}
                </FolderDropSurface>
              );
            }

            if (item.type === "nested") {
              // Defensive: only use nested chrome when this row still sits under
              // its folder in the committed list (avoids orphan purple-rail cards).
              const nestedIndex = listData.findIndex(
                (row) => row.key === item.key
              );
              let underParent = false;
              for (let i = nestedIndex - 1; i >= 0; i -= 1) {
                const prev = listData[i];
                if (
                  prev.type === "folder" &&
                  prev.folder.id === item.folderId
                ) {
                  underParent = true;
                  break;
                }
                if (
                  prev.type === "nested" &&
                  prev.folderId === item.folderId
                ) {
                  continue;
                }
                break;
              }

              if (!underParent) {
                return (
                  <View
                    style={[
                      {
                        zIndex: isActive ? 10 : 0,
                        elevation: isActive ? 8 : 0,
                      },
                      isDimmed && styles.dragItemDimmed,
                    ]}
                  >
                    {renderRoutineCard(item.routine, { drag, isActive })}
                  </View>
                );
              }

              const folder = folders.find((f) => f.id === item.folderId);
              const isLastNested =
                !!folder &&
                folder.routineIds[folder.routineIds.length - 1] ===
                  item.routine.id;

              return (
                <View
                  style={[
                    styles.nestedListWrap,
                    {
                      backgroundColor: isDark
                        ? theme.surfaceElevated
                        : theme.backgroundSecondary,
                      borderLeftColor: theme.primary,
                      zIndex: isActive ? 10 : 0,
                      elevation: isActive ? 8 : 0,
                    },
                    isLastNested && styles.nestedListWrapLast,
                    isDimmed && styles.dragItemDimmed,
                  ]}
                >
                  {renderRoutineCard(item.routine, {
                    drag,
                    isActive,
                    nested: true,
                    isLastNested,
                  })}
                </View>
              );
            }

            return (
              <View
                style={[
                  {
                    zIndex: isActive ? 10 : 0,
                    elevation: isActive ? 8 : 0,
                  },
                  isDimmed && styles.dragItemDimmed,
                ]}
              >
                {renderRoutineCard(item.routine, {
                  drag,
                  isActive,
                })}
              </View>
            );
          }}
        />
      </View>

      <AppSheet
        visible={isActionModalVisible}
        onDismiss={closeRoutineOptions}
        onDismissed={handleRoutineSheetDismissed}
        title="Acciones de rutina"
        avoidKeyboard={false}
        testID="routine-actions-sheet"
      >
        <TouchableOpacity
          style={[
            styles.modalOption,
            { borderBottomColor: theme.backgroundSecondary },
          ]}
          onPress={() => handleRoutineAction("duplicate")}
          disabled={Boolean(processingMessage)}
        >
          <View style={styles.modalOptionLeft}>
            <MaterialIcons
              name="content-copy"
              size={24}
              color={theme.primary}
            />
            <Text style={[styles.modalOptionText, { color: theme.text }]}>
              Duplicar rutina
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.modalOption,
            { borderBottomColor: theme.backgroundSecondary },
          ]}
          onPress={() => handleRoutineAction("edit")}
          disabled={Boolean(processingMessage)}
        >
          <View style={styles.modalOptionLeft}>
            <MaterialIcons name="edit" size={24} color={theme.primary} />
            <Text style={[styles.modalOptionText, { color: theme.text }]}>
              Editar rutina
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.modalOption,
            { borderBottomColor: theme.backgroundSecondary },
          ]}
          onPress={() => handleRoutineAction("share")}
          disabled={Boolean(processingMessage)}
          testID="routine-action-share"
        >
          <View style={styles.modalOptionLeft}>
            <MaterialIcons
              name={Platform.OS === "ios" ? "ios-share" : "share"}
              size={24}
              color={theme.primary}
            />
            <Text style={[styles.modalOptionText, { color: theme.text }]}>
              Compartir rutina
            </Text>
          </View>
        </TouchableOpacity>
        {routineSheetShowUngroup ? (
          <TouchableOpacity
            style={[
              styles.modalOption,
              { borderBottomColor: theme.backgroundSecondary },
            ]}
            onPress={() => handleRoutineAction("ungroup")}
          >
            <View style={styles.modalOptionLeft}>
              <MaterialIcons
                name="drive-file-move-outline"
                size={24}
                color={theme.primary}
              />
              <Text style={[styles.modalOptionText, { color: theme.text }]}>
                Sacar del grupo
              </Text>
            </View>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[styles.modalOption, styles.modalOptionLast]}
          onPress={() => handleRoutineAction("delete")}
          disabled={Boolean(processingMessage)}
        >
          <View style={styles.modalOptionLeft}>
            <MaterialIcons name="delete" size={24} color={theme.error} />
            <Text style={[styles.modalOptionText, { color: theme.error }]}>
              Borrar rutina
            </Text>
          </View>
        </TouchableOpacity>
      </AppSheet>

      <AppSheet
        visible={isFolderModalVisible}
        onDismiss={closeFolderOptions}
        onDismissed={handleFolderSheetDismissed}
        title="Acciones del grupo"
        avoidKeyboard={false}
        testID="folder-actions-sheet"
      >
        <TouchableOpacity
          style={[
            styles.modalOption,
            { borderBottomColor: theme.backgroundSecondary },
          ]}
          onPress={() => {
            if (!selectedFolder) return;
            pendingRenameAfterFolderSheetRef.current = {
              id: selectedFolder.id,
              title: selectedFolder.title,
            };
            closeFolderOptions();
          }}
        >
          <View style={styles.modalOptionLeft}>
            <MaterialIcons name="edit" size={24} color={theme.primary} />
            <Text style={[styles.modalOptionText, { color: theme.text }]}>
              Renombrar grupo
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modalOption, styles.modalOptionLast]}
          onPress={() => {
            if (!selectedFolder) return;
            const folder = selectedFolder;
            closeFolderOptions();
            void (async () => {
              try {
                dissolveFolder(folder.id);
                await deleteRoutineFolderOffline(folder.id);
              } catch (error: CaughtError) {
                Alert.alert(
                  "Error",
                  getErrorMessage(error) ||
                    "No se pudo deshacer el grupo. Inténtalo de nuevo."
                );
              }
            })();
          }}
        >
          <View style={styles.modalOptionLeft}>
            <MaterialIcons name="folder-off" size={24} color={theme.error} />
            <Text style={[styles.modalOptionText, { color: theme.error }]}>
              Deshacer grupo
            </Text>
          </View>
        </TouchableOpacity>
      </AppSheet>

      <AppDialog
        visible={isRenameModalVisible}
        onDismiss={closeRenameFolderModal}
        maxWidth={360}
        testID="rename-folder"
      >
        <Text style={[styles.renameTitle, { color: theme.text }]}>
          {renameMode === "create" ? "Nuevo grupo" : "Nombre del grupo"}
        </Text>
        <TextInput
          value={renameDraft}
          onChangeText={setRenameDraft}
          autoFocus
          placeholder="Grupo"
          placeholderTextColor={theme.inputPlaceholder}
          style={[
            styles.renameInput,
            {
              color: theme.text,
              borderColor: theme.inputBorder,
              backgroundColor: theme.inputBackground,
            },
          ]}
        />
        <View style={styles.renameActions}>
          <TouchableOpacity
            onPress={closeRenameFolderModal}
            style={styles.renameButton}
          >
            <Text style={{ color: theme.textSecondary, fontWeight: "600" }}>
              Cancelar
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              void (async () => {
                try {
                  if (renameMode === "create") {
                    const created = await createRoutineFolderOffline(
                      renameDraft
                    );
                    insertFolder({
                      id: created.id,
                      title: created.title,
                      routineIds: created.routineIds ?? [],
                    });
                  } else if (renameFolderId) {
                    await renameRoutineFolderOffline(
                      renameFolderId,
                      renameDraft
                    );
                    renameFolder(renameFolderId, renameDraft);
                  }
                  closeRenameFolderModal();
                } catch (error: CaughtError) {
                  Alert.alert(
                    "Error",
                    getErrorMessage(error) ||
                      "No se pudo guardar el grupo. Inténtalo de nuevo."
                  );
                }
              })();
            }}
            style={[
              styles.renameButton,
              styles.renameSave,
              { backgroundColor: theme.primary },
            ]}
          >
            <Text style={{ color: theme.onPrimary, fontWeight: "700" }}>
              Guardar
            </Text>
          </TouchableOpacity>
        </View>
      </AppDialog>

      <RNModal
        visible={Boolean(processingMessage)}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => {}}
      >
        <View style={styles.processingOverlay}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[styles.processingText, { color: theme.text }]}>
            {processingMessage}
          </Text>
        </View>
      </RNModal>

      {showWorkoutBanner && workoutInProgress && (
        <View style={styles.workoutBannerContainer}>
          <View
            style={[
              styles.workoutBanner,
              { backgroundColor: theme.primaryDark },
            ]}
          >
            <Pressable
              style={({ pressed }) => [
                styles.bannerContent,
                pressed && styles.buttonPressed,
              ]}
              onPress={handleResumeWorkout}
              accessibilityRole="button"
              accessibilityLabel={`Continuar entrenamiento ${workoutInProgress.routineTitle}`}
            >
              <View style={styles.bannerTextContainer}>
                <Text style={styles.bannerTitle}>Continuar entrenamiento</Text>
                <Text
                  style={styles.bannerRoutineName}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {workoutInProgress.routineTitle}
                </Text>
              </View>
            </Pressable>

            <View style={styles.bannerActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.bannerContinueButton,
                  { backgroundColor: theme.primary },
                  pressed && styles.buttonPressed,
                ]}
                onPress={handleResumeWorkout}
                accessibilityRole="button"
                accessibilityLabel="Continuar"
              >
                <Text
                  style={[
                    styles.bannerContinueText,
                    { color: theme.onPrimary },
                  ]}
                >
                  Continuar
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.bannerDiscardIcon,
                  pressed && styles.buttonPressed,
                ]}
                onPress={handleDiscardWorkout}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Descartar entrenamiento"
              >
                <MaterialIcons
                  name="close"
                  size={20}
                  color="rgba(255,255,255,0.85)"
                />
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screenHeader: {
      paddingTop: 8,
      paddingBottom: 16,
    },
    screenTitle: {
      fontSize: RFValue(28),
      fontWeight: "800",
      letterSpacing: -0.4,
    },
    createCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      borderRadius: 14,
      paddingVertical: 16,
      marginBottom: 22,
    },
    createCardText: {
      fontSize: RFValue(15),
      fontWeight: "700",
    },
    limitCard: {
      borderRadius: 14,
      borderWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 14,
      marginBottom: 22,
      gap: 8,
    },
    limitCardHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    limitCardTitle: {
      fontSize: RFValue(15),
      fontWeight: "700",
    },
    limitCardBody: {
      fontSize: RFValue(12),
      lineHeight: RFValue(18),
    },
    limitCardCta: {
      alignSelf: "flex-start",
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      marginTop: 4,
    },
    limitCardCtaText: {
      fontSize: RFValue(13),
      fontWeight: "700",
    },
    sectionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
      gap: 12,
    },
    sectionTitle: {
      fontSize: RFValue(16),
      fontWeight: "700",
      flexShrink: 1,
    },
    folderCreateBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    listWrapper: {
      flex: 1,
    },
    listContent: {
      paddingHorizontal: 20,
      paddingBottom: 24,
    },
    listContentEmpty: {
      flexGrow: 1,
    },
    listContentWithBanner: {
      paddingBottom: 88,
    },
    dragItemActive: {
      transform: [{ scale: 1.02 }],
    },
    dragItemDimmed: {
      opacity: 0.5,
    },
    routineCard: {
      borderRadius: 16,
      borderWidth: 1,
      padding: 16,
      marginBottom: 12,
      shadowOpacity: 0.03,
      shadowOffset: { width: 0, height: 2 },
      shadowRadius: 6,
    },
    routineTitleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      marginBottom: 4,
    },
    routineTitleText: {
      flex: 1,
    },
    pendingBadge: {
      width: 24,
      height: 24,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 2,
    },
    nestedRoutineCard: {
      marginLeft: 0,
      borderRadius: 12,
      padding: 12,
      marginHorizontal: 10,
      marginTop: 2,
      marginBottom: 8,
    },
    nestedRoutineCardLast: {
      marginBottom: 12,
    },
    nestedListWrap: {
      marginTop: 0,
      marginBottom: 0,
      paddingTop: 4,
      borderLeftWidth: 3,
      marginLeft: 18,
      paddingLeft: 4,
      borderBottomLeftRadius: 0,
    },
    nestedListWrapLast: {
      borderBottomLeftRadius: 14,
      marginBottom: 12,
      paddingBottom: 2,
    },
    folderCard: {
      borderRadius: 14,
      borderWidth: 1.5,
      paddingVertical: 10,
      paddingHorizontal: 8,
      marginBottom: 10,
    },
    folderCardExpanded: {
      marginBottom: 0,
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
    },
    folderHeader: {
      flexDirection: "row",
      alignItems: "center",
    },
    folderHeaderBody: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 40,
    },
    folderTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    folderTitle: {
      fontSize: RFValue(15),
      fontWeight: "700",
    },
    folderCountBadge: {
      minWidth: 24,
      height: 24,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 6,
    },
    folderCountText: {
      fontSize: RFValue(12),
      fontWeight: "700",
    },
    folderEmptyHint: {
      fontSize: RFValue(12),
      paddingHorizontal: 36,
      paddingTop: 4,
      paddingBottom: 8,
      fontWeight: "500",
    },
    cardTopRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 4,
    },
    dragHandle: {
      paddingTop: 2,
      paddingRight: 2,
      width: 28,
      alignItems: "center",
    },
    dragHandleSpacer: {
      width: 8,
    },
    routineBody: {
      flex: 1,
      paddingRight: 4,
      paddingBottom: 4,
    },
    routineName: {
      fontSize: RFValue(16),
      fontWeight: "700",
      marginBottom: 6,
      lineHeight: RFValue(21),
    },
    nestedRoutineName: {
      fontSize: RFValue(14),
      fontWeight: "700",
      marginBottom: 3,
      lineHeight: RFValue(18),
    },
    routinePreview: {
      fontSize: RFValue(13),
      lineHeight: RFValue(18),
    },
    nestedRoutinePreview: {
      fontSize: RFValue(12),
      lineHeight: RFValue(16),
    },
    moreButton: {
      padding: 2,
      marginTop: -2,
    },
    startRoutineButton: {
      marginTop: 14,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: "center",
      justifyContent: "center",
    },
    startRoutineButtonText: {
      fontWeight: "700",
      fontSize: RFValue(15),
    },
    nestedStartButton: {
      marginTop: 10,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    nestedStartButtonText: {
      fontWeight: "700",
      fontSize: RFValue(13),
    },
    emptyState: {
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 28,
      paddingTop: 36,
      paddingBottom: 48,
      gap: 8,
    },
    emptyIconWrap: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 8,
    },
    emptyTitle: {
      fontSize: RFValue(17),
      fontWeight: "700",
      textAlign: "center",
    },
    emptyText: {
      fontSize: RFValue(14),
      textAlign: "center",
      lineHeight: RFValue(20),
    },
    emptyCta: {
      marginTop: 14,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 22,
    },
    emptyCtaText: {
      fontSize: RFValue(14),
      fontWeight: "700",
    },
    modalOption: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 16,
      paddingHorizontal: 4,
      borderBottomWidth: 1,
    },
    modalOptionLast: {
      borderBottomWidth: 0,
    },
    modalOptionLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
    },
    modalOptionText: {
      fontSize: RFValue(15),
      fontWeight: "600",
    },
    renameTitle: {
      fontSize: RFValue(17),
      fontWeight: "700",
      marginBottom: 12,
    },
    renameInput: {
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: Platform.OS === "ios" ? 12 : 10,
      fontSize: RFValue(15),
      marginBottom: 16,
    },
    renameActions: {
      flexDirection: "row",
      justifyContent: "flex-end",
      gap: 10,
    },
    renameButton: {
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 10,
    },
    renameSave: {
      minWidth: 96,
      alignItems: "center",
    },
    workoutBannerContainer: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      paddingHorizontal: 12,
      paddingBottom: 10,
      backgroundColor: "transparent",
      zIndex: 1000,
    },
    workoutBanner: {
      borderRadius: 14,
      paddingVertical: 12,
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.22,
      shadowRadius: 8,
      elevation: 6,
    },
    bannerContent: {
      flex: 1,
      minWidth: 0,
      justifyContent: "center",
      paddingVertical: 2,
    },
    bannerTextContainer: {
      flexShrink: 1,
    },
    bannerTitle: {
      fontSize: RFValue(12),
      fontWeight: "600",
      color: theme.onPrimary,
      opacity: 0.75,
      marginBottom: 2,
    },
    bannerRoutineName: {
      fontSize: RFValue(15),
      fontWeight: "700",
      color: theme.onPrimary,
    },
    bannerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flexShrink: 0,
    },
    bannerContinueButton: {
      borderRadius: 10,
      paddingVertical: 10,
      paddingHorizontal: 14,
      minHeight: 40,
      justifyContent: "center",
      alignItems: "center",
    },
    bannerContinueText: {
      fontSize: RFValue(13),
      fontWeight: "700",
    },
    bannerDiscardIcon: {
      width: 40,
      height: 40,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(255, 255, 255, 0.12)",
    },
    buttonPressed: {
      opacity: 0.8,
      transform: [{ scale: 0.96 }],
    },

    processingOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: "rgba(0,0,0,0.25)",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 2000,
    },
    processingText: {
      marginTop: 12,
      fontSize: RFValue(14),
      fontWeight: "600",
    },
  });
