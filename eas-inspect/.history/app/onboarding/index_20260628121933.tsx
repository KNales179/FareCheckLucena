//app/onboarding/index.tsx
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import ScreenContainer from "../../components/common/ScreenContainer";
import AppButton from "../../components/common/AppButton";
import OnboardingSlide from "../../components/onboarding/OnboardingSlide";

const slides = [
  {
    icon: "🛺",
    title: "FareCheck Lucena",
    description:
      "Estimate tricycle fares around Lucena City using Point A and Point B.",
  },
  {
    icon: "🗺️",
    title: "Works Offline",
    description:
      "The app will use saved map, route, places, and fare data so fare checking can still work without internet.",
  },
  {
    icon: "₱",
    title: "Fare Estimate Only",
    description:
      "Fares are calculated based on the saved Lucena fare matrix. Actual fare may still depend on official updates.",
  },
];

export default function OnboardingScreen() {
  const [index, setIndex] = useState(0);
  const isLast = index === slides.length - 1;

  const handleNext = () => {
    if (isLast) {
      router.replace("/map" as any);
      return;
    }

    setIndex((current) => current + 1);
  };

  return (
    <ScreenContainer>
      <OnboardingSlide {...slides[index]} />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {slides.map((_, dotIndex) => (
            <View
              key={dotIndex}
              style={[styles.dot, index === dotIndex && styles.activeDot]}
            />
          ))}
        </View>

        <AppButton title={isLast ? "Get Started" : "Next"} onPress={handleNext} />

        {!isLast && (
          <Text style={styles.skip} onPress={() => router.replace("/map" as any)}>
            Skip
          </Text>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  footer: {
    padding: 24,
    gap: 16,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginBottom: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#CBD5E1",
  },
  activeDot: {
    width: 24,
    backgroundColor: "#0F4CA8",
  },
  skip: {
    textAlign: "center",
    color: "#64748B",
    fontSize: 15,
    fontWeight: "600",
  },
});