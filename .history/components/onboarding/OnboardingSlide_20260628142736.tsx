import React from "react";
import { StyleSheet, Text, View } from "react-native";

type Props = {
  icon: string;
  title: string;
  description: string;
};

export default function OnboardingSlide({ icon, title, description }: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        <Text style={styles.icon}>{icon}</Text>
      </View>

      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  iconCircle: {
    width: 112,
    height: 112,
    borderRadius: 34,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#DBEAFE",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 32,
  },
  icon: {
    fontSize: 48,
  },
  title: {
    fontSize: 28,
    fontWeight: "900",
    color: "#0F172A",
    textAlign: "center",
    marginBottom: 14,
  },
  description: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: "#64748B",
    textAlign: "center",
  },
});