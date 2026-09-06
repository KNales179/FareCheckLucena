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
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <View className="flex-row items-center justify-between border-b border-slate-100 py-3">
      <Text className="text-sm font-semibold text-slate-500">{label}</Text>
      <Text
        className={`text-sm ${
          strong ? "font-black text-slate-950" : "font-bold text-slate-700"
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
        duration: 260,
        useNativeDriver: true,
      }),
      Animated.timing(translateAnim, {
        toValue: 0,
        duration: 260,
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
      className="overflow-hidden rounded-[32px] border border-slate-100 bg-white shadow-sm"
    >
      <View className="bg-slate-950 px-5 py-5">
        <Text className="text-xs font-black uppercase tracking-[3px] text-slate-300">
          Estimated Fare
        </Text>

        <Text className="mt-2 text-5xl font-black tracking-tight text-white">
          {money(result.finalFare)}
        </Text>

        <Text className="mt-2 text-sm font-bold text-slate-300">
          {result.isDiscounted
            ? `${result.discountPercent}% discount applied`
            : "Regular fare"}
        </Text>
      </View>

      <View className="px-5 py-3">
        <Row label="Route distance" value={km(result.distanceKm)} strong />
        <Row label="Base fare" value={money(result.baseFare)} />
        <Row label="Included distance" value={km(result.includedKm)} />
        <Row label="Charged extra KM" value={km(result.chargedAdditionalKm)} />
        <Row label="Additional fare" value={money(result.additionalFare)} />

        {result.isDiscounted ? (
          <Row label="Discount" value={`-${money(result.discountAmount)}`} />
        ) : null}

        <View className="flex-row items-center justify-between py-4">
          <Text className="text-base font-black text-slate-950">Total</Text>
          <Text className="text-xl font-black text-slate-950">
            {money(result.finalFare)}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}