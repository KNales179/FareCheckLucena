import { Animated, Text, View } from "react-native";
import { useEffect, useRef } from "react";
import type { FareCalculationResult } from "../../services/fare/calculateFare";

function money(value: number) {
  return `₱${value.toFixed(2)}`;
}

function km(value: number) {
  return `${value.toFixed(2)} km`;
}

function Row({
  label,
  value,
  strong,
  danger,
}: {
  label: string;
  value: string;
  strong?: boolean;
  danger?: boolean;
}) {
  return (
    <View className="flex-row items-center justify-between border-b border-slate-100 py-3">
      <Text className="text-sm font-semibold text-slate-500">{label}</Text>

      <Text
        className={`text-sm ${
          danger
            ? "font-black text-red-600"
            : strong
            ? "font-black text-slate-950"
            : "font-bold text-slate-700"
        }`}
      >
        {value}
      </Text>
    </View>
  );
}

export default function FareBreakdownCard({
  result,
}: {
  result: FareCalculationResult | null;
}) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const translateAnim = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    if (!result) return;

    fadeAnim.setValue(0);
    translateAnim.setValue(12);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }),
      Animated.timing(translateAnim, {
        toValue: 0,
        duration: 240,
        useNativeDriver: true,
      }),
    ]).start();
  }, [result, fadeAnim, translateAnim]);

  if (!result) return null;

  return (
    <Animated.View
      style={{
        opacity: fadeAnim,
        transform: [{ translateY: translateAnim }],
      }}
      className="overflow-hidden rounded-[28px] border border-slate-100 bg-white shadow-sm"
    >
      <View className="border-b border-blue-100 bg-blue-50 px-5 py-5">
        <Text className="text-xs font-black uppercase tracking-[3px] text-blue-600">
          Estimated Fare
        </Text>

        <Text className="mt-2 text-5xl font-black tracking-tight text-slate-950">
          {money(result.finalFare)}
        </Text>

        <View className="mt-3 self-start rounded-full bg-white px-3 py-1.5">
          <Text className="text-xs font-black text-blue-700">
            {result.isDiscounted
              ? `${result.discountPercent}% discount applied`
              : "Regular fare"}
          </Text>
        </View>
      </View>

      <View className="px-5 py-3">
        <Row label="Route distance" value={km(result.distanceKm)} strong />
        <Row label="Base fare" value={money(result.baseFare)} />
        <Row label="Included distance" value={km(result.includedKm)} />
        <Row label="Charged extra KM" value={km(result.chargedAdditionalKm)} />
        <Row label="Additional fare" value={money(result.additionalFare)} />

        {result.isDiscounted ? (
          <Row
            label="Discount"
            value={`-${money(result.discountAmount)}`}
            danger
          />
        ) : null}

        <View className="mt-1 flex-row items-center justify-between rounded-2xl bg-slate-50 px-4 py-4">
          <Text className="text-base font-black text-slate-950">Total</Text>
          <Text className="text-2xl font-black text-blue-700">
            {money(result.finalFare)}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}