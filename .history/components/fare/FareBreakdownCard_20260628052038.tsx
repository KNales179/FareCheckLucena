import { Text, View } from "react-native";
import type { FareCalculationResult } from "../../services/fare/calculateFare";

export default function FareBreakdownCard({
  result,
}: {
  result: FareCalculationResult | null;
}) {
  if (!result) return null;

  return (
    <View className="rounded-3xl border border-blue-100 bg-blue-50 p-5">
      <Text className="text-xs font-black uppercase tracking-widest text-blue-700">
        Estimated Fare
      </Text>

      <Text className="mt-2 text-5xl font-black text-slate-950">
        ₱{result.finalFare.toFixed(2)}
      </Text>

      <Text className="mt-1 text-sm font-bold text-slate-500">
        {result.isDiscounted
          ? `${result.discountPercent}% discount applied`
          : "Regular fare"}
      </Text>

      <View className="mt-5 gap-3">
        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Route Distance</Text>
          <Text className="font-black text-slate-950">
            {result.distanceKm.toFixed(2)} km
          </Text>
        </View>

        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Base Fare</Text>
          <Text className="font-black text-slate-950">
            ₱{result.baseFare.toFixed(2)}
          </Text>
        </View>

        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Included Distance</Text>
          <Text className="font-black text-slate-950">
            {result.includedKm.toFixed(2)} km
          </Text>
        </View>

        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Charged Extra KM</Text>
          <Text className="font-black text-slate-950">
            {result.chargedAdditionalKm.toFixed(2)} km
          </Text>
        </View>

        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Additional Fare</Text>
          <Text className="font-black text-slate-950">
            ₱{result.additionalFare.toFixed(2)}
          </Text>
        </View>

        {result.isDiscounted ? (
          <View className="flex-row justify-between">
            <Text className="font-bold text-slate-500">Discount</Text>
            <Text className="font-black text-green-700">
              -₱{result.discountAmount.toFixed(2)}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}