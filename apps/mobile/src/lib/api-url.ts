import { Platform } from "react-native";
import Constants from "expo-constants";

export function resolveApiBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }
  // On native device running Expo Go, localhost points to the phone, so use hostUri if available
  if (Platform.OS !== "web") {
    const host = Constants.expoConfig?.hostUri?.split(":")[0];
    if (host) return `http://${host}:3001`;
  }
  return "http://localhost:3001";
}
