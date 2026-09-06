import type { FareMatrix } from "../../types/fare";

export type FareDistanceRoundingMode = "ceil" | "floor" | "exact";

export type CalculateFareInput = {
  fareMatrix: FareMatrix;
  distanceKm: number;
  isDiscounted: boolean;

  /**
   * Default is "ceil" because many fare rules count succeeding kilometers
   * as whole chargeable kilometers.
   *
   * We can change this later if TFRO matrix says otherwise.
   */
  roundingMode?: FareDistanceRoundingMode;
};

export type FareCalculationResult = {
  distanceKm: number;
  chargedDistanceKm: number;

  baseFare: number;
  includedKm: number;
  perKm: number;

  rawAdditionalKm: number;
  chargedAdditionalKm: number;
  additionalFare: number;

  grossFare: number;

  isDiscounted: boolean;
  discountPercent: number;
  discountAmount: number;

  finalFare: number;
};

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function getChargedAdditionalKm(
  rawAdditionalKm: number,
  roundingMode: FareDistanceRoundingMode
) {
  if (rawAdditionalKm <= 0) return 0;

  if (roundingMode === "floor") {
    return Math.floor(rawAdditionalKm);
  }

  if (roundingMode === "exact") {
    return rawAdditionalKm;
  }

  return Math.ceil(rawAdditionalKm);
}

export function calculateFare({
  fareMatrix,
  distanceKm,
  isDiscounted,
  roundingMode = "ceil",
}: CalculateFareInput): FareCalculationResult {
  if (!fareMatrix) {
    throw new Error("Fare matrix is required.");
  }

  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new Error("Distance must be a valid positive number.");
  }

  const baseFare = Number(fareMatrix.baseFare || 0);
  const includedKm = Number(fareMatrix.includedKm || 0);
  const perKm = Number(fareMatrix.perKm || 0);
  const discountPercent = Number(fareMatrix.discountPercent || 0);

  const rawAdditionalKm = Math.max(0, distanceKm - includedKm);
  const chargedAdditionalKm = getChargedAdditionalKm(
    rawAdditionalKm,
    roundingMode
  );

  const additionalFare = chargedAdditionalKm * perKm;
  const grossFare = baseFare + additionalFare;

  const discountAmount = isDiscounted
    ? grossFare * (discountPercent / 100)
    : 0;

  const finalFare = grossFare - discountAmount;

  return {
    distanceKm: roundMoney(distanceKm),
    chargedDistanceKm: roundMoney(includedKm + chargedAdditionalKm),

    baseFare: roundMoney(baseFare),
    includedKm: roundMoney(includedKm),
    perKm: roundMoney(perKm),

    rawAdditionalKm: roundMoney(rawAdditionalKm),
    chargedAdditionalKm: roundMoney(chargedAdditionalKm),
    additionalFare: roundMoney(additionalFare),

    grossFare: roundMoney(grossFare),

    isDiscounted,
    discountPercent: roundMoney(discountPercent),
    discountAmount: roundMoney(discountAmount),

    finalFare: roundMoney(finalFare),
  };
}