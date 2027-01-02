import { Accuracy, getCurrentPositionAsync, getLastKnownPositionAsync, requestForegroundPermissionsAsync } from 'expo-location';
import type { Position } from '../core/types';

const HOUR = 60 * 60 * 1000;
/** About 10 km. Nothing finer is kept on the phone or sent to iNaturalist. */
const coarse = (degrees: number) => Math.round(degrees * 10) / 10;

/** Roughly where this phone is, or null when that is not shared or not known. */
export async function here(): Promise<Position | null> {
  try {
    if (!(await requestForegroundPermissionsAsync()).granted) return null;
    const at = await getLastKnownPositionAsync({ maxAge: HOUR, requiredAccuracy: 20_000 })
      ?? await getCurrentPositionAsync({ accuracy: Accuracy.Low });
    return { lat: coarse(at.coords.latitude), lng: coarse(at.coords.longitude) };
  } catch {
    return null;
  }
}
