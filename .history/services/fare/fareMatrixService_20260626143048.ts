import { API_BASE_URL } from "../../constants/api";
import { FareMatrix } from "../../types/fare";

export async function getLatestFareMatrix(): Promise<FareMatrix> {
  const response = await fetch(`${API_BASE_URL}/api/v1/fare-matrix/latest`);

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(result.message || "Failed to fetch fare matrix");
  }

  return result.data;
}