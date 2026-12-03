import { Ionicons } from "@expo/vector-icons";
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { getSheetChrome } from "./modalStyles";
import {
  MODAL_SHEET_CLOSE_MS,
  MODAL_SHEET_MAX_HEIGHT_RATIO,
  MODAL_SHEET_MIN_BOTTOM_PADDING,
  MODAL_SHEET_OPEN_MS,
  MODAL_SHEET_SLIDE_DISTANCE,
  MODAL_SWIPE_DISMISS_THRESHOLD,
} from "./modalTokens";
import type { AppSheetProps, ModalDismissReason } from "./types";

/**
 * Slide fully off-screen. A fixed 320px distance is shorter than many sheets
 * (e.g. routine actions with 4–5 rows), so the sheet would peek and look like
 * its height was growing during the open animation.
 */
function getSlideDistance(height: number) {
  return Math.max(height, MODAL_SHEET_SLIDE_DISTANCE);
}

export function AppSheet({
  visible,
  onDismiss,
  onDismissed,
  children,
  title,
  showHandle = true,
  dismissOnBackdrop = true,
  dismissOnBack = true,
  swipeToDismiss = true,
  avoidKeyboard = true,
  maxHeightRatio = MODAL_SHEET_MAX_HEIGHT_RATIO,
  scrollable = false,
  contentStyle,
  testID,
}: AppSheetProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const chrome = useMemo(() => getSheetChrome(theme), [theme]);
  const windowHeight = Dimensions.get("window").height;
  const slideDistance = getSlideDistance(windowHeight);

  /** Keep RN Modal mounted until close animation finishes (avoids flash). */
  const [presented, setPresented] = useState(false);
  /** Freeze bottom inset for the whole present cycle so height cannot jump. */
  const [bottomPad, setBottomPad] = useState(
    Math.max(insets.bottom, MODAL_SHEET_MIN_BOTTOM_PADDING),
  );

  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(slideDistance)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const closingRef = useRef(false);
  const visibleRef = useRef(visible);
  const openStartedRef = useRef(false);
  const onDismissRef = useRef(onDismiss);
  const onDismissedRef = useRef(onDismissed);
  const dismissOnBackdropRef = useRef(dismissOnBackdrop);
  const swipeToDismissRef = useRef(swipeToDismiss);
  const slideDistanceRef = useRef(slideDistance);
  const openAnimationRef = useRef<Animated.CompositeAnimation | null>(null);
  const closeAnimationRef = useRef<Animated.CompositeAnimation | null>(null);

  visibleRef.current = visible;
  slideDistanceRef.current = slideDistance;
  onDismissRef.current = onDismiss;
  onDismissedRef.current = onDismissed;
  dismissOnBackdropRef.current = dismissOnBackdrop;
  swipeToDismissRef.current = swipeToDismiss;

  const dismiss = (reason: ModalDismissReason) => {
    if (closingRef.current) return;
    closingRef.current = true;
    onDismissRef.current(reason);
  };

  const parkOffscreen = () => {
    const distance = slideDistanceRef.current;
    overlayOpacity.setValue(0);
    translateY.setValue(distance);
    dragY.setValue(0);
  };

  const startOpenAnimation = () => {
    if (!visibleRef.current || openStartedRef.current || closingRef.current) {
      return;
    }
    openStartedRef.current = true;
    parkOffscreen();
    const animation = Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: MODAL_SHEET_OPEN_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: MODAL_SHEET_OPEN_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    openAnimationRef.current = animation;
    animation.start(({ finished }) => {
      if (openAnimationRef.current === animation) {
        openAnimationRef.current = null;
      }
      if (!finished) {
        openStartedRef.current = false;
      }
    });
  };

  // Mount / unmount the native Modal; never start open until onShow (avoids end bounce).
  useLayoutEffect(() => {
    if (visible) {
      if (!presented) {
        closingRef.current = false;
        openStartedRef.current = false;
        setBottomPad(Math.max(insets.bottom, MODAL_SHEET_MIN_BOTTOM_PADDING));
        parkOffscreen();
        setPresented(true);
      }
      return;
    }

    if (!presented) {
      return;
    }

    // Closing
    openAnimationRef.current?.stop();
    openAnimationRef.current = null;
    openStartedRef.current = false;

    const distance = slideDistanceRef.current;
    const animation = Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: MODAL_SHEET_CLOSE_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: distance,
        duration: MODAL_SHEET_CLOSE_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    closeAnimationRef.current = animation;
    animation.start(({ finished }) => {
      if (closeAnimationRef.current === animation) {
        closeAnimationRef.current = null;
      }
      if (!finished) return;
      if (visibleRef.current) {
        // Re-opened during close — Modal still mounted, so onShow won't re-fire.
        closingRef.current = false;
        openStartedRef.current = false;
        startOpenAnimation();
        return;
      }
      setPresented(false);
      closingRef.current = false;
      onDismissedRef.current?.();
    });

    return () => {
      animation.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, presented]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => swipeToDismissRef.current,
        onMoveShouldSetPanResponder: (_, gesture) =>
          swipeToDismissRef.current && gesture.dy > 4,
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy > 0) dragY.setValue(gesture.dy);
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > MODAL_SWIPE_DISMISS_THRESHOLD || gesture.vy > 1.1) {
            if (closingRef.current) return;
            closingRef.current = true;
            onDismissRef.current("swipe");
            return;
          }
          Animated.spring(dragY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 0,
            speed: 20,
          }).start();
        },
      }),
    [dragY]
  );

  const maxHeight =
    (windowHeight - insets.top) * Math.min(Math.max(maxHeightRatio, 0.4), 0.95);

  const body = scrollable ? (
    <ScrollView
      bounces={false}
      keyboardShouldPersistTaps="handled"
      style={{ maxHeight: maxHeight - 72 }}
    >
      {children}
    </ScrollView>
  ) : (
    children
  );

  const sheet = (
    <Animated.View
      style={[
        chrome.sheet,
        {
          maxHeight,
          paddingBottom: bottomPad,
          transform: [
            {
              translateY: Animated.add(translateY, dragY),
            },
          ],
        },
        contentStyle,
      ]}
      accessibilityViewIsModal
    >
      <View {...(swipeToDismiss ? panResponder.panHandlers : {})}>
        {showHandle ? <View style={chrome.handle} /> : null}
        {title ? (
          <View style={chrome.headerRow}>
            <Text style={[chrome.title, { marginBottom: 0 }]} numberOfLines={1}>
              {title}
            </Text>
            <Pressable
              style={chrome.closeHit}
              onPress={() => dismiss("close")}
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              hitSlop={8}
            >
              <Ionicons name="close" size={22} color={theme.textSecondary} />
            </Pressable>
          </View>
        ) : null}
      </View>
      {body}
    </Animated.View>
  );

  const content = (
    <View style={{ flex: 1 }}>
      <Animated.View style={[chrome.overlay, { opacity: overlayOpacity }]}>
        <Pressable
          style={{ flex: 1 }}
          testID={testID ? `${testID}-overlay` : undefined}
          onPress={() => {
            if (dismissOnBackdropRef.current) dismiss("backdrop");
          }}
        />
      </Animated.View>
      <View
        pointerEvents="box-none"
        style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
      >
        {sheet}
      </View>
    </View>
  );

  if (!presented) {
    return null;
  }

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onShow={startOpenAnimation}
      onRequestClose={() => {
        if (dismissOnBack) dismiss("back");
      }}
      testID={testID}
    >
      {avoidKeyboard ? (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </Modal>
  );
}
