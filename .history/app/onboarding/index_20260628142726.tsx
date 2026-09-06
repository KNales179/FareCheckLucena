import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  StatusBar,
  Text,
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
  const [index, setIndex] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;

  const isLast = index === slides.length - 1;
  const currentSlide = slides[index];

  useEffect(() => {
    fadeAnim.setValue(0);
    slideAnim.setValue(16);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start();
  }, [index, fadeAnim, slideAnim]);

  const goToMap = () => {
    router.replace("/map" as any);
  };

  const handleNext = () => {
    if (isLast) {
      goToMap();
      return;
    }

    setIndex((current) => current + 1);
  };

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

        <Animated.View
          style={{
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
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
        </Animated.View>

        <View className="gap-5">
          <View className="flex-row justify-center gap-2">
            {slides.map((_, dotIndex) => (
              <View
                key={dotIndex}
                className={`h-2 rounded-full ${
                  index === dotIndex ? "w-8 bg-blue-600" : "w-2 bg-slate-200"
                }`}
              />
            ))}
          </View>

          <Pressable
            onPress={handleNext}
            className="items-center rounded-[24px] bg-blue-600 px-6 py-5 shadow-sm"
          >
            <Text className="text-base font-black text-white">
              {isLast ? "Get Started" : "Next"}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}