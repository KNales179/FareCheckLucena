import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StatusBar,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

const slides = [
  {
    icon: "🛺",
    title: "FareCheck Lucena",
    description:
      "Estimate Lucena tricycle fares using your origin, destination, and the saved official fare matrix.",
  },
  {
    icon: "🗺️",
    title: "Offline Ready",
    description:
      "Saved map, places, routing, and fare data can still be used even without internet.",
  },
  {
    icon: "₱",
    title: "Clear Fare Breakdown",
    description:
      "See the route distance, base fare, extra distance charge, discount, and estimated total.",
  },
];

export default function OnboardingScreen() {
  const { width } = useWindowDimensions();

  const [index, setIndex] = useState(0);

  const indexRef = useRef(0);
  const navigatingRef = useRef(false);
  const directionRef = useRef(1);

  const slideAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;
  const progressAnim = useRef(new Animated.Value(1 / slides.length)).current;

  const safeIndex = Math.min(Math.max(index, 0), slides.length - 1);
  const isLast = safeIndex === slides.length - 1;
  const isFirst = safeIndex === 0;
  const currentSlide = slides[safeIndex];

  const progressWidth = Math.max(width - 48, 1);
  const progressFillWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, progressWidth],
  });

  const goToMap = () => {
    if (navigatingRef.current) return;

    navigatingRef.current = true;
    router.replace("/map" as any);
  };

  const animateSlideIn = () => {
    slideAnim.setValue(directionRef.current * width * 0.22);
    opacityAnim.setValue(0);

    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(progressAnim, {
        toValue: (safeIndex + 1) / slides.length,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  };

  useEffect(() => {
    indexRef.current = safeIndex;
    animateSlideIn();
  }, [safeIndex]);

  const goNext = () => {
    const current = indexRef.current;

    if (current >= slides.length - 1) {
      goToMap();
      return;
    }

    directionRef.current = 1;
    setIndex(current + 1);
  };

  const goBack = () => {
    const current = indexRef.current;

    if (current <= 0) return;

    directionRef.current = -1;
    setIndex(current - 1);
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx < -45) {
          goNext();
          return;
        }

        if (gesture.dx > 45) {
          goBack();
        }
      },
    })
  ).current;

  return (
    <View className="flex-1 bg-slate-50">
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      <View className="flex-1 px-6 pb-8 pt-16">
        <View className="flex-row items-center justify-between">
          <Text className="text-sm font-black uppercase tracking-[3px] text-blue-600">
            LTFES
          </Text>

          {!isLast ? (
            <Pressable
              onPress={goToMap}
              className="rounded-full border border-slate-100 bg-white px-4 py-2"
            >
              <Text className="text-sm font-black text-slate-500">Skip</Text>
            </Pressable>
          ) : (
            <View className="h-9 w-16" />
          )}
        </View>

        <View className="mt-10">
          <View
            className="h-2 overflow-hidden rounded-full bg-slate-200"
            style={{ width: progressWidth }}
          >
            <Animated.View
              style={{ width: progressFillWidth }}
              className="h-full overflow-hidden rounded-full"
            >
              <View style={{ width: progressWidth }} className="h-full flex-row">
                <View className="h-full flex-1 bg-blue-600" />
                <View className="h-full flex-1 bg-red-500" />
              </View>
            </Animated.View>
          </View>

          <Text className="mt-3 text-xs font-black uppercase tracking-[2px] text-slate-400">
            Step {safeIndex + 1} of {slides.length}
          </Text>
        </View>

        <Animated.View
          {...panResponder.panHandlers}
          style={{
            opacity: opacityAnim,
            transform: [{ translateX: slideAnim }],
          }}
          className="flex-1 justify-center"
        >
          <View className="mx-auto h-32 w-32 items-center justify-center rounded-[40px] border border-blue-100 bg-blue-50 shadow-sm">
            <Text className="text-6xl">{currentSlide.icon}</Text>
          </View>

          <Text className="mt-10 text-center text-4xl font-black tracking-tight text-slate-950">
            {currentSlide.title}
          </Text>

          <Text className="mt-5 text-center text-base font-semibold leading-7 text-slate-500">
            {currentSlide.description}
          </Text>

          <Text className="mt-8 text-center text-xs font-bold text-slate-400">
            Swipe left or tap Next
          </Text>
        </Animated.View>

        <View className="gap-4">
          <View className="flex-row gap-3">
            {!isFirst ? (
              <Pressable
                onPress={goBack}
                className="h-[58px] flex-1 items-center justify-center rounded-[24px] border border-blue-100 bg-blue-50"
              >
                <Text className="text-base font-black text-blue-700">Back</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={goNext}
              className="h-[58px] flex-[1.4] items-center justify-center rounded-[24px] bg-blue-600 shadow-sm"
            >
              <Text className="text-base font-black text-white">
                {isLast ? "Get Started" : "Next"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}