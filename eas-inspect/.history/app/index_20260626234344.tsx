//app/index.tsx
import { useEffect } from "react";
import { router } from "expo-router";
import { View } from "react-native";

export default function Index() {
  useEffect(() => {
    router.replace("/onboarding" as any);
  }, []);

  return <View />;
}