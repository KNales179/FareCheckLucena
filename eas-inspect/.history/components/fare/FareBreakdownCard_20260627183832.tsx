import { Text, View } from "react-native";
import type { FareCalculationResult } from "../../services/fare/calculateFare";

type FareBreakdownCardProps = {
  result: FareCalculationResult | null;
};

function formatPeso(value: number) {
  return `₱${Number(value || 0).toFixed(2)}`;
}

function formatKm(value: number) {
  return `${Number(value || 0).toFixed(2)} km`;
}

export default function FareBreakdownCard({ result }: FareBreakdownCardProps) {
  if (!result) {
    return (
      <View className="rounded-3xl border border-amber-200 bg-amber-50 p-4">
        <Text className="text-base font-black text-amber-900">
          Fare result not ready
        </Text>

        <Text className="mt-2 text-sm font-bold leading-5 text-amber-700">
          Route distance is still unavailable. GraphHopper will provide the real
          distance and route line later.
        </Text>
      </View>
    );
  }

  return (
    <View className="rounded-3xl border border-slate-200 bg-white p-4">
      <View className="mb-4 flex-row items-start justify-between">
        <View className="flex-1 pr-4">
          <Text className="text-sm font-black uppercase tracking-widest text-slate-400">
            Estimated Fare
          </Text>

          <Text className="mt-1 text-3xl font-black text-slate-950">
            {formatPeso(result.finalFare)}
          </Text>
        </View>

        {result.isDiscounted ? (
          <View className="rounded-full bg-blue-50 px-3 py-2">
            <Text className="text-xs font-black text-blue-700">
              {result.discountPercent}% OFF
            </Text>
          </View>
        ) : (
          <View className="rounded-full bg-slate-100 px-3 py-2">
            <Text className="text-xs font-black text-slate-500">REGULAR</Text>
          </View>
        )}
      </View>

      <View className="gap-3">
        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Route Distance</Text>
          <Text className="font-black text-slate-950">
            {formatKm(result.distanceKm)}
          </Text>
        </View>

        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Base Fare</Text>
          <Text className="font-black text-slate-950">
            {formatPeso(result.baseFare)}
          </Text>
        </View>

        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Included Distance</Text>
          <Text className="font-black text-slate-950">
            {formatKm(result.includedKm)}
          </Text>
        </View>

        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Additional KM</Text>
          <Text className="font-black text-slate-950">
            {formatKm(result.chargedAdditionalKm)}
          </Text>
        </View>

        <View className="flex-row justify-between">
          <Text className="font-bold text-slate-500">Additional Fare</Text>
          <Text className="font-black text-slate-950">
            {formatPeso(result.additionalFare)}
          </Text>
        </View>

        {result.isDiscounted ? (
          <View className="flex-row justify-between">
            <Text className="font-bold text-blue-700">Discount</Text>
            <Text className="font-black text-blue-700">
              -{formatPeso(result.discountAmount)}
            </Text>
          </View>
        ) : null}

        <View className="mt-2 border-t border-slate-100 pt-3">
          <View className="flex-row justify-between">
            <Text className="text-base font-black text-slate-950">Total</Text>
            <Text className="text-base font-black text-slate-950">
              {formatPeso(result.finalFare)}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}