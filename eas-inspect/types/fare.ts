export type FareMatrix = {
  _id: string;
  version: number;
  baseFare: number;
  includedKm: number;
  perKm: number;
  discountPercent: number;
  isActive: boolean;
  source: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};