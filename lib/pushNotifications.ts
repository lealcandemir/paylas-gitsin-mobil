
import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";

import { supabase } from "./supabase";

export async function registerPushNotifications(userId: string) {
  if (!userId) return;

  try {
    console.log("PUSH TEST: Kayıt fonksiyonu başladı.", userId);

    if (!Device.isDevice) {
      console.log("Push bildirimi için gerçek cihaz gerekli.");
      return;
    }

    // Android bildirim kanalını oluştur.
    // Varsayılan sistem sesini kullanmak için sound alanını belirtmiyoruz.
    if (Platform.OS === "android") {
      try {
        await Notifications.setNotificationChannelAsync("mesajlar", {
          name: "Mesaj Bildirimleri",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#8200F5",
          enableVibrate: true,
          showBadge: true,
        });

        console.log("Android mesajlar bildirim kanalı hazır.");
      } catch (channelError) {
        console.warn(
          "Android bildirim kanalı oluşturulamadı:",
          channelError
        );
      }
    }

    // Bildirim iznini kontrol et.
    const existing = await Notifications.getPermissionsAsync();

    let allowed =
      existing.granted ||
      existing.ios?.status ===
        Notifications.IosAuthorizationStatus.PROVISIONAL;

    if (!allowed) {
      const requested = await Notifications.requestPermissionsAsync();

      allowed =
        requested.granted ||
        requested.ios?.status ===
          Notifications.IosAuthorizationStatus.PROVISIONAL;
    }

    if (!allowed) {
      console.log("Bildirim izni verilmedi.");
      return;
    }

    // EAS proje kimliğini al.
    const projectId =
      Constants.easConfig?.projectId ??
      Constants.expoConfig?.extra?.eas?.projectId;

    if (!projectId || typeof projectId !== "string") {
      console.warn("Expo projectId bulunamadı.");
      return;
    }

    // Expo push token al.
    let token: string;

    try {
      const result = await Notifications.getExpoPushTokenAsync({
        projectId,
      });

      token = result.data;

      console.log("Expo push token başarıyla alındı.");
    } catch (tokenError) {
      console.warn("Expo push token alınamadı:", tokenError);
      return;
    }

    // Token daha önce kaydedilmiş mi?
    const { data: existingDevice, error: lookupError } =
      await supabase
        .from("kullanici_cihazlari")
        .select("id")
        .eq("kullanici_id", userId)
        .eq("push_token", token)
        .maybeSingle();

    if (lookupError) throw lookupError;

    if (existingDevice) {
      // Mevcut cihaz kaydını aktif hale getir.
      const { error } = await supabase
        .from("kullanici_cihazlari")
        .update({
          aktif: true,
          son_gorulme_tarihi: new Date().toISOString(),
        })
        .eq("id", existingDevice.id)
        .eq("kullanici_id", userId);

      if (error) throw error;
    } else {
      // Yeni cihaz kaydı oluştur.
      const { error } = await supabase
        .from("kullanici_cihazlari")
        .insert({
          kullanici_id: userId,
          push_token: token,
          platform: Platform.OS,
          aktif: true,
          son_gorulme_tarihi: new Date().toISOString(),
        });

      if (error) throw error;
    }

    console.log("Push token Supabase'e başarıyla kaydedildi.");
  } catch (error) {
    console.warn("Push bildirim kaydı tamamlanamadı:", error);
  }
}
