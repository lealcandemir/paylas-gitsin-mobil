import * as Notifications from "expo-notifications";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as SozlesmeWebBrowser from "expo-web-browser";
import {
  getTrackingPermissionsAsync,
  requestTrackingPermissionsAsync,
} from "expo-tracking-transparency";

import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  type ImageStyle,
  Linking,
  KeyboardAvoidingView,
  Keyboard,
  Modal,
  useWindowDimensions,
  Platform,
  RefreshControl,
  Switch,
  SafeAreaView,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import Constants from "expo-constants";

// Expo Go, Google Mobile Ads native modülünü içermez.
const IS_EXPO_GO = Constants.appOwnership === "expo";
const AdsModule: typeof import("react-native-google-mobile-ads") | null =
  IS_EXPO_GO ? null : require("react-native-google-mobile-ads");

const ADS_TEST_MODE = false;
const ADS_DEBUG_MODE = false;

let adsInitPromise: Promise<boolean> | null = null;
let adsSdkInitialized = false;
let adsDiagnostic = "";
let adsPrivacyUpdating = false;
const adsPrivacyListeners = new Set<() => void>();

function notifyAdsPrivacyChanged() {
  adsPrivacyListeners.forEach((listener) => listener());
}

function initializeAds(): Promise<boolean> {
  if (!AdsModule) {
    adsDiagnostic = "AdMob native modulu bulunamadi.";
    return Promise.resolve(false);
  }

  if (!adsInitPromise) {
    const ads = AdsModule;

    adsInitPromise = (async () => {
      try {
        if (Platform.OS === "ios") {
  const { status } = await getTrackingPermissionsAsync();

  if (status === "undetermined") {
    await requestTrackingPermissionsAsync();
  }
}
        const consent = await ads.AdsConsent.gatherConsent();

        if (!consent.canRequestAds) {
          adsDiagnostic = "Reklam istegine izin yok. Consent: " + consent.status;
          return false;
        }

        if (!adsSdkInitialized) {
          await ads.default().initialize();
          adsSdkInitialized = true;
        }
        adsDiagnostic = "AdMob SDK baslatildi.";
        return true;
      } catch (error) {
        adsDiagnostic = "AdMob baslatma hatasi: " + String(error);
        console.warn(adsDiagnostic);
        return false;
      }
    })().then((ready) => {
      if (!ready) adsInitPromise = null;
      return ready;
    });
  }

  return adsInitPromise;
}

async function openAdsPrivacyOptions() {
  if (!AdsModule || adsPrivacyUpdating) return;

  adsPrivacyUpdating = true;
  notifyAdsPrivacyChanged();

  try {
    await initializeAds();

    const info = await AdsModule.AdsConsent.requestInfoUpdate();

    if (ADS_DEBUG_MODE) {
      Alert.alert(
        "AdMob Teshis",
        JSON.stringify(info, null, 2)
      );
    }

    if (info.privacyOptionsRequirementStatus === "REQUIRED") {
      await AdsModule.AdsConsent.showPrivacyOptionsForm();

      Alert.alert(
        "Reklam tercihleri",
        "Reklam gizlilik tercihlerin güncellendi."
      );
    } else {
      Alert.alert(
        "Reklam gizliliği",
        "Şu anda değiştirilebilir bir reklam izin formu bulunmuyor."
      );
    }
  } catch (error) {
    Alert.alert(
      "Reklam tercihleri",
      ADS_DEBUG_MODE
        ? String(error)
        : "Reklam tercihleri şu anda açılamıyor."
    );
  } finally {
    adsInitPromise = null;
    adsPrivacyUpdating = false;
    notifyAdsPrivacyChanged();
  }
}

function SafeBannerAd({ context, feed = false }: { context: string; feed?: boolean }) {
  const [adsReady, setAdsReady] = useState(false);
  const [adLoaded, setAdLoaded] = useState(false);
  const [adFailed, setAdFailed] = useState(false);
  const [diagnostic, setDiagnostic] = useState("Reklam hazirlaniyor...");
  const { width } = useWindowDimensions();

  useEffect(() => {
    let active = true;
    let revision = 0;

    const refresh = () => {
      const current = ++revision;
      setAdsReady(false);
      setAdLoaded(false);
      setAdFailed(false);

      if (adsPrivacyUpdating) return;

      initializeAds().then((ready) => {
        if (active && current === revision) {
          setAdsReady(ready);
          setDiagnostic(adsDiagnostic);
        }
      });
    };

    adsPrivacyListeners.add(refresh);
    refresh();

    return () => {
      active = false;
      adsPrivacyListeners.delete(refresh);
    };
  }, []);

  if (width < (feed ? 350 : 348)) {
    return ADS_DEBUG_MODE ? (
      <Text style={{ padding: 10, color: "#777777" }}>
        Reklam icin ekran genisligi yetersiz: {width}
      </Text>
    ) : null;
  }

  if (!adsReady || !AdsModule || adFailed) {
    return ADS_DEBUG_MODE ? (
      <View style={styles.feedAdContainer}>
        <Text style={styles.feedAdLabel}>REKLAM TESTI</Text>
        <Text style={{ padding: 10, color: "#777777", fontSize: 12 }}>
          {context} {diagnostic}
        </Text>
      </View>
    ) : null;
  }

  const { BannerAd, BannerAdSize, TestIds } = AdsModule;

  const unitId = (__DEV__ || ADS_TEST_MODE)
    ? TestIds.BANNER
    : Platform.select({
        ios: "ca-app-pub-4340749598602071/9357193721",
        android: "ca-app-pub-4340749598602071/6771392987",
      }) || TestIds.BANNER;

  return (
    <View style={[styles.feedAdContainer, feed && styles.newFeedAd]}>
      <Text style={styles.feedAdLabel}>REKLAM</Text>

      {ADS_DEBUG_MODE && !adLoaded && (
        <Text style={{ color: "#777777", fontSize: 11, marginBottom: 6 }}>
          Test reklami yukleniyor...
        </Text>
      )}

      <BannerAd
        unitId={unitId}
        size={BannerAdSize.BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
        onAdLoaded={() => {
          setAdLoaded(true);
          setDiagnostic("Reklam yuklendi.");
        }}
        onAdFailedToLoad={(error) => {
          setDiagnostic(error.message);
          setAdFailed(true);
          console.warn(context, error.message);
        }}
      />
    </View>
  );
}
import type { Session } from "@supabase/supabase-js";

import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Clock3,
  Gift,
  Heart,
  Home,
  Inbox,
  Info,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  X,
  RefreshCw,
  Smartphone,
  Shirt,
  BookOpen,
  Baby,
  Dumbbell,
  Sofa,
  CircleHelp,
  FileText,
  ImagePlus,
  AlertCircle,
  Share2,
  CalendarDays,
  Hash,
  Flag,
  Ban,
  Camera,
  Save,
  Armchair,
  CookingPot,
  Wrench,
  Gamepad2,
  Flower2,
  PawPrint,
  Bike,
  Tent,
  Navigation,
  Zap,
  LayoutGrid,
  Laptop,
} from "lucide-react-native";

import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { File as ExpoFile } from "expo-file-system";
import WebView from "react-native-webview";
// Compatibility wrapper for installations whose WebView JSX props resolve to never.
const MapWebView = WebView as unknown as React.ComponentType<any>;

import AuthScreen from "./components/AuthScreen";
import { supabase } from "./lib/supabase";
import { registerPushNotifications } from "./lib/pushNotifications";

// Uygulama ön plandayken gelen push bildirimlerini görünür ve sesli göster.
// Android arka plan bildirimleri ayrıca sunucu payload'ı ve kanal ayarlarına bağlıdır.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// =====================================================
// PAYLAŞ GİTSİN — TASARIM SİSTEMİ
// =====================================================

const C = {
  purple: "#8200F5",
  purpleDark: "#42117A",
  purpleSoft: "#F2E9FF",
  orange: "#FF761B",
  orangeSoft: "#FFF0E5",
  ink: "#211630",
  muted: "#80758E",
  background: "#F8F6FC",
  white: "#FFFFFF",
  border: "#EAE4F1",
  green: "#168451",
  greenSoft: "#E8F8EF",
  red: "#C4334C",
  redSoft: "#FFF0F2",
};

// Yeni Keşfet ve Favoriler görünümü; diğer ekranların C teması korunur.
const F = {
  purple: "#5A169F",
  orange: "#FF6A0A",
  ink: "#14132B",
  muted: "#62627A",
  border: "#E8E8EE",
  surface: "#F4F4F7",
  white: "#FFFFFF",
};

const feedCategoryColors = [
  ["#EDE5FB", "#5A169F"], ["#FFF0E3", "#C64D00"],
  ["#E6EFFE", "#1D5FD1"], ["#F1E9FC", "#6D28B8"],
  ["#FDE8EF", "#D92662"], ["#E8F6EC", "#16854A"],
  ["#FFF0E3", "#C64D00"], ["#E6F4F0", "#147A65"],
  ["#E6EFFE", "#1D5FD1"], ["#F1E9FC", "#6D28B8"],
  ["#E8F6EC", "#16854A"], ["#FFF0E3", "#C64D00"],
  ["#E6EFFE", "#1D5FD1"], ["#EDE5FB", "#5A169F"],
] as const;

const feedShortCategoryLabels: Record<string, string> = {
  "Giyim & Aksesuar": "Giyim",
  "Kitap & Kırtasiye": "Kitap",
  "Evcil Hayvan Ürünleri": "Evcil Hayvan",
};

function feedListingAge(value?: string | null) {
  if (!value) return "";
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return "Şimdi";
  if (minutes < 60) return `${minutes} dk`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} sa`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)} gün`;
  return new Date(time).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

type Tab = "kesfet" | "favoriler" | "ilan" | "mesajlar" | "profil";

type Page =
  | "main"
  | "detail"
  | "chat"
  | "notifications"
  | "requests"
  | "myListings"
  | "accountWarnings"
  | "publicProfile";

type Listing = {
  id: number;
  baslik: string;
  aciklama: string;
  kategori: string;
  sehir: string;
  ilce: string;
  il: string | null;
  foto_url: string | null;
  fotograf_url: string | null;
  fotograflar: string[] | null;
  kullanici_id: string | null;
  durum: string;
  olusturulma_tarihi: string;
  enlem: number | null;
  boylam: number | null;
  acil_mi: boolean | null;
  acil_bitis_tarihi: string | null;
  telefon_goster: boolean;
};

type Message = {
  id: number;
  ilan_id: number;
  gonderen_id: string;
  alici_id: string;
  sohbet_id?: string | null;
  gonderen_taraf?: number | null;
  mesaj: string;
  okundu: boolean;
  olusturulma_tarihi: string;
};

type Notification = {
  id: number;
  ilan_id: number | null;
  kullanici_id: string;
  baslik: string;
  icerik: string | null;
  tur: string;
  okundu: boolean;
  olusturulma_tarihi: string;
};

type AccountWarning = {
  id: number;
  sebep: string;
  olusturulma_tarihi: string;
  gecerlilik_bitis_tarihi: string;
};

type Request = {
  id: number;
  ilan_id: number;
  talep_eden_id: string;
  durum: string;
  created_at: string;
};

// Supabase Storage'da aynı isimli PUBLIC bucket oluşturulmalı.
const LISTING_PHOTO_BUCKET = "ilan-fotograflari";
const PRIVATE_CHAT_PHOTO_BUCKET = "sohbet-fotograflari";
const MAX_LISTING_PHOTOS = 10;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

type SelectedPhoto = {
  uri: string;
  mimeType: string;
  extension: string;
};

const LISTING_COLUMNS =
  "id,baslik,aciklama,kategori,sehir,ilce,il,foto_url,fotograf_url,fotograflar,kullanici_id,durum,olusturulma_tarihi,enlem,boylam,acil_mi,acil_bitis_tarihi,telefon_goster";

// Web: app/page.tsx ve app/ilan-ver/page.tsx ile birebir kategori değerleri.
// Bu etiketler Supabase'e kaydedildiği için yazımlarını değiştirmeyin.
const categories = [
  { label: "Tümü", Icon: Sparkles },
  { label: "Mobilya", Icon: Sofa },
  { label: "Elektronik", Icon: Smartphone },
  { label: "Giyim & Aksesuar", Icon: Shirt },
  { label: "Bebek & Çocuk", Icon: Baby },
  { label: "Kitap & Kırtasiye", Icon: BookOpen },
  { label: "Ev & Mutfak", Icon: CookingPot },
  { label: "Spor & Outdoor", Icon: Tent },
  { label: "Yapı & Tamirat", Icon: Wrench },
  { label: "Oyuncak & Oyun", Icon: Gamepad2 },
  { label: "Bahçe & Bitki", Icon: Flower2 },
  { label: "Evcil Hayvan Ürünleri", Icon: PawPrint },
  { label: "Araç & Bisiklet", Icon: Bike },
  { label: "Diğer", Icon: Package },
];

const tabs = [
  { id: "kesfet", title: "Keşfet", Icon: Home },
  { id: "favoriler", title: "Favoriler", Icon: Heart },
  { id: "ilan", title: "İlan Ver", Icon: Heart },
  { id: "mesajlar", title: "Mesajlar", Icon: MessageCircle },
  { id: "profil", title: "Profil", Icon: UserRound },
] as const;

function photoOf(item: Listing): string | null {
  const candidates = [
    ...(Array.isArray(item.fotograflar)
      ? item.fotograflar
      : []),
    item.foto_url,
    item.fotograf_url,
  ];

  return (
    candidates.find(
      (url): url is string =>
        typeof url === "string" &&
        /^https?:\/\//i.test(url.trim())
    ) || null
  );
}


function photosOf(item: Listing): string[] {
  const candidates = [
    item.fotograf_url,
    ...(Array.isArray(item.fotograflar) ? item.fotograflar : []),
    item.foto_url,
  ];
  return [...new Set(candidates.filter(
    (url): url is string =>
      typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))
  ))];
}

// Galeri kendi state'ini yönetir; diğer ekranların davranışını değiştirmez.
function ListingPhotoGallery({ item }: { item: Listing }) {
  const photos = photosOf(item);
  const { width } = useWindowDimensions();
  const [active, setActive] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const imageWidth = Math.max(1, width - 36);
  const fullWidth = Math.max(1, width);

  if (!photos.length) {
    return (
      <View style={styles.detailImageArea}>
        <Package size={75} color="#B59CCC" strokeWidth={1.4} />
      </View>
    );
  }

  return (
    <View>
      <View style={styles.galleryFrame}>
        <FlatList
          data={photos}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(url) => url}
          getItemLayout={(_, index) => ({
            length: imageWidth, offset: imageWidth * index, index
          })}
          onMomentumScrollEnd={(event) => {
            const index = Math.round(event.nativeEvent.contentOffset.x / imageWidth);
            setActive(Math.max(0, Math.min(index, photos.length - 1)));
          }}
          renderItem={({ item: uri }) => (
            <TouchableOpacity
              activeOpacity={0.92}
              onPress={() => setFullscreen(true)}
              style={{ width: imageWidth, height: 280 }}
              accessibilityLabel="Fotoğrafı tam ekran görüntüle"
            >
              <Image source={{ uri }} resizeMode="contain" style={{ width: "100%", height: "100%" }} />
            </TouchableOpacity>
          )}
        />
        <View style={styles.galleryCounter}>
          <Text style={styles.galleryCounterText}>{active + 1} / {photos.length}</Text>
        </View>
        <TouchableOpacity
          onPress={() => setFullscreen(true)}
          style={styles.galleryExpand}
          accessibilityLabel="Fotoğraf galerisini büyüt"
        >
          <ImagePlus size={17} color={C.purple} />
        </TouchableOpacity>
      </View>
      {photos.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.galleryThumbRow}>
          {photos.map((uri, index) => (
            <TouchableOpacity key={`${uri}-${index}`}
              onPress={() => { setActive(index); setFullscreen(true); }}
              style={[styles.galleryThumbBorder, index === active && styles.galleryThumbActive]}
              accessibilityLabel={`${index + 1}. fotoğrafı aç`}
            >
              <Image source={{ uri }} style={styles.galleryThumb as ImageStyle} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      <Modal visible={fullscreen} animationType="fade" transparent={false}
        onRequestClose={() => setFullscreen(false)}>
        <SafeAreaView style={styles.galleryModal}>
          <View style={styles.galleryModalHeader}>
            <Text style={styles.galleryModalTitle} numberOfLines={1}>{item.baslik}</Text>
            <TouchableOpacity onPress={() => setFullscreen(false)}
              style={styles.galleryModalClose} accessibilityLabel="Galeriyi kapat">
              <X size={24} color={C.white} />
            </TouchableOpacity>
          </View>
          <FlatList
            key={`${fullWidth}-${active}`}
            data={photos}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={active}
            getItemLayout={(_, index) => ({
              length: fullWidth, offset: fullWidth * index, index
            })}
            onMomentumScrollEnd={(event) => {
              const index = Math.round(event.nativeEvent.contentOffset.x / fullWidth);
              setActive(Math.max(0, Math.min(index, photos.length - 1)));
            }}
            keyExtractor={(url) => url}
            renderItem={({ item: uri }) => (
              <View style={{ width: fullWidth, flex: 1, justifyContent: "center" }}>
                <ScrollView
                  contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
                  maximumZoomScale={3}
                  minimumZoomScale={1}
                  centerContent
                  bouncesZoom
                >
                  <Image source={{ uri }} resizeMode="contain"
                    style={{ width: fullWidth, height: Math.max(250, 0.68 * width + 150) }} />
                </ScrollView>
              </View>
            )}
          />
          <Text style={styles.galleryModalCount}>{active + 1} / {photos.length}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.galleryModalThumbs}>
            {photos.map((uri, index) => (
              <TouchableOpacity key={`${uri}-${index}`}
                onPress={() => setActive(index)}
                style={[styles.galleryThumbBorder, index === active && styles.galleryThumbActive]}>
                <Image source={{ uri }} style={styles.galleryThumb as ImageStyle} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function locationOf(item: Listing) {
  return [item.il || item.sehir, item.ilce]
    .filter(Boolean)
    .join(", ");
}

function dateOf(value?: string | null) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function errorOf(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const details = error as Record<string, unknown>;
    const parts = [details.message, details.details, details.hint, details.code]
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
    if (parts.length) return parts.join(" | ");
  }
  return typeof error === "string" ? error : "Beklenmeyen bir hata oluştu.";
}

function requestStatus(value: string) {
  const names: Record<string, string> = {
    bekliyor: "Değerlendirme bekliyor",
    kabul_edildi: "Kabul edildi",
    reddedildi: "Reddedildi",
    iptal_edildi: "İptal edildi",
    tamamlandi: "Tamamlandı",
  };

  return names[value] || value;
}

// =====================================================
// ORTAK BİLEŞENLER
// =====================================================

function ActionButton({
  title,
  onPress,
  Icon,
  kind = "primary",
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  Icon?: React.ComponentType<any>;
  kind?: "primary" | "orange" | "light" | "danger";
  disabled?: boolean;
}) {
  const background =
    kind === "orange"
      ? C.orange
      : kind === "light"
      ? C.purpleSoft
      : kind === "danger"
      ? C.redSoft
      : C.purple;

  const foreground =
    kind === "light"
      ? C.purple
      : kind === "danger"
      ? C.red
      : C.white;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.actionButton,
        {
          backgroundColor: background,
          opacity: disabled ? 0.55 : 1,
        },
      ]}
    >
      {Icon && (
        <Icon size={19} color={foreground} strokeWidth={2.2} />
      )}

      <Text
        style={[
          styles.actionText,
          { color: foreground },
        ]}
      >
        {title}
      </Text>
    </TouchableOpacity>
  );
}

function EmptyState({
  title,
  description,
  Icon = Package,
}: {
  title: string;
  description: string;
  Icon?: React.ComponentType<any>;
}) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Icon size={35} color={C.purple} strokeWidth={1.7} />
      </View>

      <Text style={styles.emptyTitle}>{title}</Text>

      <Text style={styles.emptyDescription}>
        {description}
      </Text>
    </View>
  );
}

function FormField({
  title,
  value,
  onChange,
  placeholder,
  multiline = false,
}: {
  title: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldTitle}>{title}</Text>

      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#A298AD"
        multiline={multiline}
        style={[
          styles.fieldInput,
          multiline && styles.multilineInput,
        ]}
      />
    </View>
  );
}



function CityDistrictPicker({
  title, value, options, placeholder, disabled = false, onChange,
}: {
  title: string; value: string; options: string[]; placeholder: string;
  disabled?: boolean; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const normalized = (v: string) => v.toLocaleLowerCase("tr-TR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");
  const matches = options.filter((v) => normalized(v).includes(normalized(filter)));
  return (
    <View style={styles.cityPickerOuter}>
      <Text style={styles.fieldTitle}>{title}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        disabled={disabled}
        onPress={() => { setFilter(""); setOpen(true); }}
        style={[styles.cityPickerButton, disabled && styles.cityPickerDisabled]}>
        <MapPin size={17} color={C.purple} />
        <Text style={[styles.cityPickerValue, !value && {color: C.muted}]}>
          {value || placeholder}
        </Text>
        <ChevronRight size={18} color={C.purple} />
      </TouchableOpacity>
      <Modal visible={open} animationType="slide" transparent
        onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.cityPickerOverlay}>
          <View style={styles.cityPickerSheet}>
            <View style={styles.reportHeader}>
              <Text style={styles.reportTitle}>{title} seç</Text>
              <TouchableOpacity onPress={() => setOpen(false)}>
                <X size={23} color={C.ink} />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.cityPickerSearch}
              placeholder={`${title} ara...`}
              placeholderTextColor={C.muted}
              value={filter}
              onChangeText={setFilter}
              autoFocus
            />
            <FlatList
              keyboardShouldPersistTaps="handled"
              keyExtractor={(item) => item}
              data={matches}
              renderItem={({item}) => (
                <TouchableOpacity style={styles.cityPickerOption}
                  onPress={() => { onChange(item); setOpen(false); setFilter(""); }}>
                  <Text style={styles.cityPickerOptionText}>{item}</Text>
                  {value === item && <Check size={18} color={C.purple} />}
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={styles.mapError}>Sonuç bulunamadı.</Text>}
            />
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

// Leaflet + MapTiler Streets haritası; internet bağlantısı ve EXPO_PUBLIC_MAPTILER_KEY gerektirir.
function DeliveryMap({
  value, onChange, city, district, address, readOnly = false,
}: {
  value: {enlem: number; boylam: number} | null;
  onChange?: (point: {enlem: number; boylam: number}) => void;
  city?: string; district?: string; address?: string; readOnly?: boolean;
}) {
  const [mapError, setMapError] = useState("");
  const mapRef = useRef<React.ElementRef<typeof WebView>>(null);
  const initialPoint = useRef(value);
  const initialCenter = useRef({lat: value?.enlem ?? 39, lng: value?.boylam ?? 35, zoom: value ? 15 : 6});
  const [mapFocus, setMapFocus] = useState<{enlem: number; boylam: number; zoom: number} | null>(null);
  const [focusLoading, setFocusLoading] = useState(false);
  useEffect(() => {
    if (readOnly) return;
    if (!city) { setMapFocus(null); setMapError(""); return; }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setFocusLoading(true);
      setMapError("");
      try {
        const q = [address?.trim(), district, city, "Türkiye"].filter(Boolean).join(", ");
        const key = process.env.EXPO_PUBLIC_MAPTILER_KEY?.trim();
        if (!key) throw new Error("MapTiler anahtarı bulunamadı.");
        const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${encodeURIComponent(key)}&limit=1&country=tr`;
        const response = await fetch(url, {signal: controller.signal});
        if (!response.ok) throw new Error(`MapTiler geocoding HTTP ${response.status}`);
        const result = await response.json();
        const items = result?.features;
        if (!Array.isArray(items) || !items.length) throw new Error("Seçilen konum bulunamadı.");
        const enlem = Number(items[0].center?.[1]), boylam = Number(items[0].center?.[0]);
        if (!Number.isFinite(enlem) || !Number.isFinite(boylam) ||
          enlem < 35.5 || enlem > 42.7 || boylam < 25.5 || boylam > 45) {
          throw new Error("Konum Türkiye sınırları dışında.");
        }
        if (!controller.signal.aborted) setMapFocus({enlem, boylam, zoom: district ? 13 : 10});
      } catch (e) {
        if (!controller.signal.aborted) {
          setMapError("Konum otomatik bulunamadı. Haritadan elle seçebilirsin.");
        }
      } finally {
        if (!controller.signal.aborted) setFocusLoading(false);
      }
    }, 1000);
    return () => {clearTimeout(timer); controller.abort();};
  }, [city, district, address, readOnly]);
  // Keep the WebView document stable when the user selects a point or changes an address.
  // Recreating Leaflet on every tap resets the map zoom and interrupts gestures.
  const lat = initialCenter.current.lat;
  const lng = initialCenter.current.lng;
  const zoom = initialCenter.current.zoom;
  useEffect(() => {
    if (!mapFocus) return;
    mapRef.current?.injectJavaScript(
      `window.pgSetCenter && window.pgSetCenter(${mapFocus.enlem},${mapFocus.boylam},${mapFocus.zoom}); true;`
    );
  }, [mapFocus]);
  useEffect(() => {
    if (!value) return;
    mapRef.current?.injectJavaScript(
      `window.pgSetMarker && window.pgSetMarker(${value.enlem},${value.boylam}); true;`
    );
  }, [value?.enlem, value?.boylam]);
  const mapTilerKey = process.env.EXPO_PUBLIC_MAPTILER_KEY?.trim() ?? "";
  const html = useMemo(() => `<!DOCTYPE html><html><head>
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
  <style>html,body,#map{height:100%;width:100%;margin:0}body{background:#f2e9ff}
  .leaflet-container{touch-action:pan-x pan-y;overscroll-behavior:contain} .note{position:absolute;z-index:1000;top:10px;left:10px;right:10px;background:white;
  border-radius:10px;padding:9px;color:#42117a;font:12px sans-serif;box-shadow:0 2px 8px #8886}</style>
  </head><body><div id="map"></div>
  <div class="note">${readOnly ? "İlanın teslim noktası" : "Teslim noktası için haritaya dokun"}</div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
  (function(){
    if(!window.L){window.ReactNativeWebView.postMessage(JSON.stringify({type:"error"}));return;}
    var bounds=L.latLngBounds([35.5,25.5],[42.7,45]);
    var map=L.map("map",{maxBounds:bounds,maxBoundsViscosity:1,minZoom:5,zoomControl:true,dragging:true,touchZoom:true,doubleClickZoom:true,scrollWheelZoom:true,boxZoom:true,tap:false})
      .setView([${lat},${lng}],${zoom});
    var mapTilerKey=${JSON.stringify(mapTilerKey)};
    if (!mapTilerKey) {
      window.ReactNativeWebView.postMessage(JSON.stringify({type:"map_key_missing"}));
    } else {
      L.tileLayer("https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=" + encodeURIComponent(mapTilerKey), {
        attribution:'&copy; <a href="https://www.maptiler.com/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
        maxZoom:19, tileSize:256
      }).on("tileerror",function(){
        window.ReactNativeWebView.postMessage(JSON.stringify({type:"map_tile_error"}));
      }).addTo(map);
    }
    var marker=${initialPoint.current ? `L.marker([${initialPoint.current.enlem},${initialPoint.current.boylam}]).addTo(map)` : "null"};
    window.pgSetCenter=function(a,b,z){map.setView([a,b],z,{animate:true});};
    window.pgSetMarker=function(a,b){if(marker)marker.setLatLng([a,b]);else marker=L.marker([a,b]).addTo(map);};
    ${readOnly ? "" : `map.on("click",function(e){
      if(!bounds.contains(e.latlng))return;
      if(marker)marker.setLatLng(e.latlng);else marker=L.marker(e.latlng).addTo(map);
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type:"point",enlem:e.latlng.lat,boylam:e.latlng.lng
      }));
    });`}
    window.ReactNativeWebView.postMessage(JSON.stringify({type:"ready"}));
  })();
  </script></body></html>`, [readOnly, mapTilerKey]);

  return (
    <View style={styles.deliveryMapContainer}>
      <MapWebView
        ref={mapRef}
        originWhitelist={["*"]}
        source={{html, baseUrl: "https://api.maptiler.com"}}
        javaScriptEnabled
        domStorageEnabled
        nestedScrollEnabled
        androidLayerType="hardware"
        style={{height: 310, backgroundColor: C.purpleSoft}}
        onMessage={(event: { nativeEvent: { data: string } }) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.type === "point" && !readOnly &&
              typeof data.enlem === "number" && typeof data.boylam === "number" &&
              data.enlem >= 35.5 && data.enlem <= 42.7 &&
              data.boylam >= 25.5 && data.boylam <= 45) {
              onChange?.({enlem: data.enlem, boylam: data.boylam});
            } else if (data.type === "ready") {
              if (mapFocus) mapRef.current?.injectJavaScript(`window.pgSetCenter && window.pgSetCenter(${mapFocus.enlem},${mapFocus.boylam},${mapFocus.zoom}); true;`);
              if (value) mapRef.current?.injectJavaScript(`window.pgSetMarker && window.pgSetMarker(${value.enlem},${value.boylam}); true;`);
            } else if (data.type === "error") setMapError("Harita yüklenemedi. İnternet bağlantını kontrol et.");
            else if (data.type === "map_key_missing") setMapError("MapTiler anahtarı bulunamadı. .env dosyasını kontrol edip Expo’yu yeniden başlat.");
            else if (data.type === "map_tile_error") setMapError("MapTiler harita görselleri yüklenemedi. API anahtarını ve kullanım izinlerini kontrol et.");
          } catch {}
        }}
        onError={() => setMapError("Harita bağlantısı kurulamadı.")}
      />
      {focusLoading && <Text style={styles.mapCoordinates}>Harita seçilen konuma odaklanıyor...</Text>}
      {!!mapError && <Text style={styles.mapError}>{mapError}</Text>}
      {value && (
        <Text style={styles.mapCoordinates}>
          {value.enlem.toFixed(5)}, {value.boylam.toFixed(5)}
        </Text>
      )}
      {!readOnly && !!city && (
        <Text style={styles.mapCoordinates}>
          {city}{district ? " / " + district : ""} • Noktayı haritadan seç
        </Text>
      )}
    </View>
  );
}

const TURKIYE_IL_ILCELERI: Record<string, string[]> = {"Adana":["Aladağ","Ceyhan","Çukurova","Feke","İmamoğlu","Karai̇sali","Karataş","Kozan","Pozanti","Sai̇mbeyli̇","Sariçam","Seyhan","Tufanbeyli̇","Yumurtalik","Yüreği̇r"],"Adiyaman":["Adiyaman","Besni̇","Çeli̇khan","Gerger","Gölbaşi","Kâhta","Samsat","Si̇nci̇k","Tut"],"Afyonkarahi̇sar":["Afyonkarahisar","Başmakçi","Bayat","Bolvadi̇n","Çay","Çobanlar","Dazkiri","Di̇nar","Emi̇rdağ","Evci̇ler","Hocalar","İhsani̇ye","İscehi̇sar","Kizilören","Sandikli","Si̇nanpaşa","Sultandaği","Şuhut"],"Ağri":["Ağri","Di̇yadi̇n","Doğubayazit","Eleşki̇rt","Hamur","Patnos","Taşliçay","Tutak"],"Aksaray":["Ağaçören","Aksaray","Eski̇l","Gülağaç","Güzelyurt","Ortaköy","Sariyahşi̇","Sultanhani"],"Amasya":["Amasya","Göynücek","Gümüşhaciköy","Hamamözü","Merzi̇fon","Suluova","Taşova"],"Ankara":["Akyurt","Altindağ","Ayaş","Bala","Beypazari","Çamlidere","Çankaya","Çubuk","Elmadağ","Eti̇mesgut","Evren","Gölbaşi","Güdül","Haymana","Kahramankazan","Kaleci̇k","Keçi̇ören","Kizilcahamam","Mamak","Nallihan","Polatli","Pursaklar","Si̇ncan","Şerefli̇koçhi̇sar","Yeni̇mahalle"],"Antalya":["Akseki̇","Aksu","Alanya","Demre","Döşemealti","Elmali","Fi̇ni̇ke","Gazi̇paşa","Gündoğmuş","İbradi","Kaş","Kemer","Kepez","Konyaalti","Korkuteli̇","Kumluca","Manavgat","Muratpaşa","Seri̇k"],"Ardahan":["Ardahan","Çildir","Damal","Göle","Hanak","Posof"],"Artvi̇n":["Ardanuç","Arhavi̇","Artvin","Borçka","Hopa","Kemalpaşa","Murgul","Şavşat","Yusufeli̇"],"Aydin":["Bozdoğan","Buharkent","Çi̇ne","Di̇di̇m","Efeler","Germenci̇k","İnci̇rli̇ova","Karacasu","Karpuzlu","Koçarli","Köşk","Kuşadasi","Kuyucak","Nazi̇lli̇","Söke","Sultanhi̇sar","Yeni̇pazar"],"Balikesi̇r":["Altieylül","Ayvalik","Balya","Bandirma","Bi̇gadi̇ç","Burhani̇ye","Dursunbey","Edremi̇t","Erdek","Gömeç","Gönen","Havran","İvri̇ndi̇","Karesi̇","Kepsut","Manyas","Marmara","Savaştepe","Sindirgi","Susurluk"],"Bartin":["Amasra","Bartin","Kurucaşi̇le","Ulus"],"Batman":["Batman","Beşi̇ri̇","Gercüş","Hasankeyf","Kozluk","Sason"],"Bayburt":["Aydintepe","Bayburt","Demi̇rözü"],"Bi̇leci̇k":["Bilecik","Bozüyük","Gölpazari","İnhi̇sar","Osmaneli̇","Pazaryeri̇","Söğüt","Yeni̇pazar"],"Bi̇ngöl":["Adakli","Bingöl","Genç","Karliova","Ki̇ği","Solhan","Yayladere","Yedi̇su"],"Bi̇tli̇s":["Adi̇lcevaz","Ahlat","Bitlis","Güroymak","Hi̇zan","Mutki̇","Tatvan"],"Bolu":["Bolu","Dörtdi̇van","Gerede","Göynük","Kibriscik","Mengen","Mudurnu","Seben","Yeni̇çağa"],"Burdur":["Ağlasun","Altinyayla","Bucak","Burdur","Çavdir","Çelti̇kçi̇","Gölhi̇sar","Karamanli","Kemer","Tefenni̇","Yeşi̇lova"],"Bursa":["Büyükorhan","Gemli̇k","Gürsu","Harmancik","İnegöl","İzni̇k","Karacabey","Keles","Kestel","Mudanya","Mustafakemalpaşa","Ni̇lüfer","Orhaneli̇","Orhangazi̇","Osmangazi̇","Yeni̇şehi̇r","Yildirim"],"Çanakkale":["Ayvacik","Bayrami̇ç","Bi̇ga","Bozcaada","Çan","Çanakkale","Eceabat","Ezi̇ne","Geli̇bolu","Gökçeada","Lâpseki̇","Yeni̇ce"],"Çankiri":["Atkaracalar","Bayramören","Çankiri","Çerkeş","Eldi̇van","Ilgaz","Kizilirmak","Korgun","Kurşunlu","Orta","Şabanözü","Yaprakli"],"Çorum":["Alaca","Bayat","Boğazkale","Çorum","Dodurga","İski̇li̇p","Kargi","Lâçi̇n","Meci̇tözü","Oğuzlar","Ortaköy","Osmancik","Sungurlu","Uğurludağ"],"Deni̇zli̇":["Acipayam","Babadağ","Baklan","Beki̇lli̇","Beyağaç","Bozkurt","Buldan","Çal","Çameli̇","Çardak","Çi̇vri̇l","Güney","Honaz","Kale","Merkezefendi̇","Pamukkale","Sarayköy","Seri̇nhi̇sar","Tavas"],"Di̇yarbakir":["Bağlar","Bi̇smi̇l","Çermi̇k","Çinar","Çüngüş","Di̇cle","Eği̇l","Ergani̇","Hani̇","Hazro","Kayapinar","Kocaköy","Kulp","Li̇ce","Si̇lvan","Sur","Yeni̇şehi̇r"],"Düzce":["Akçakoca","Cumayeri̇","Çi̇li̇mli̇","Düzce","Gölyaka","Gümüşova","Kaynaşli","Yiğilca"],"Edi̇rne":["Edirne","Enez","Havsa","İpsala","Keşan","Lalapaşa","Meri̇ç","Süloğlu","Uzunköprü"],"Elaziğ":["Ağin","Alacakaya","Aricak","Baski̇l","Elaziğ","Karakoçan","Keban","Kovancilar","Maden","Palu","Si̇vri̇ce"],"Erzi̇ncan":["Çayirli","Erzincan","İli̇ç","Kemah","Kemali̇ye","Otlukbeli̇","Refahi̇ye","Tercan","Üzümlü"],"Erzurum":["Aşkale","Azi̇zi̇ye","Çat","Hinis","Horasan","İspi̇r","Karaçoban","Karayazi","Köprüköy","Narman","Oltu","Olur","Palandöken","Pasi̇nler","Pazaryolu","Şenkaya","Tekman","Tortum","Uzundere","Yakuti̇ye"],"Eski̇şehir":["Alpu","Beyli̇kova","Çi̇fteler","Günyüzü","Han","İnönü","Mahmudi̇ye","Mi̇halgazi̇","Mi̇haliççik","Odunpazari","Saricakaya","Seyi̇tgazi̇","Si̇vri̇hi̇sar","Tepebaşi"],"Gazi̇antep":["Araban","İslahi̇ye","Karkamiş","Ni̇zi̇p","Nurdaği","Oğuzeli̇","Şahi̇nbey","Şehi̇tkami̇l","Yavuzeli̇"],"Gi̇resun":["Alucra","Bulancak","Çamoluk","Çanakçi","Dereli̇","Doğankent","Espi̇ye","Eynesi̇l","Giresun","Görele","Güce","Keşap","Pi̇razi̇z","Şebi̇nkarahi̇sar","Ti̇rebolu","Yağlidere"],"Gümüşhane":["Gümüşhane","Kelki̇t","Köse","Kürtün","Şi̇ran","Torul"],"Hakkari̇":["Çukurca","Hakkari","Şemdi̇nli̇","Yüksekova","Dereci̇k"],"Hatay":["Altinözü","Antakya","Arsuz","Belen","Defne","Dörtyol","Erzi̇n","Hassa","İskenderun","Kirikhan","Kumlu","Payas","Reyhanli","Samandağ","Yayladaği"],"Iğdir":["Aralik","Iğdir","Karakoyunlu","Tuzluca"],"Isparta":["Aksu","Atabey","Eği̇rdi̇r","Gelendost","Gönen","Isparta","Keçi̇borlu","Seni̇rkent","Sütçüler","Şarki̇karaağaç","Uluborlu","Yalvaç","Yeni̇şarbademli̇"],"İstanbul":["Adalar","Arnavutköy","Ataşehi̇r","Avcilar","Bağcilar","Bahçeli̇evler","Bakirköy","Başakşehi̇r","Bayrampaşa","Beşi̇ktaş","Beykoz","Beyli̇kdüzü","Beyoğlu","Büyükçekmece","Çatalca","Çekmeköy","Esenler","Esenyurt","Eyüpsultan","Fati̇h","Gazi̇ Osmanpaşa","Güngören","Kadiköy","Kağithane","Kartal","Küçükçekmece","Maltepe","Pendi̇k","Sancaktepe","Sariyer","Si̇li̇vri̇","Sultanbeyli̇","Sultangazi̇","Şi̇le","Şi̇şli̇","Tuzla","Ümrani̇ye","Üsküdar","Zeyti̇nburnu"],"İzmi̇r":["Ali̇ağa","Balçova","Bayindir","Bayrakli","Bergama","Beydağ","Bornova","Buca","Çeşme","Çi̇ğli̇","Di̇ki̇li̇","Foça","Gazi̇emi̇r","Güzelbahçe","Karabağlar","Karaburun","Karşiyaka","Kemalpaşa","Kinik","Ki̇raz","Konak","Menderes","Menemen","Narlidere","Ödemi̇ş","Seferi̇hi̇sar","Selçuk","Ti̇re","Torbali","Urla"],"Kahramanmaraş":["Afşi̇n","Andirin","Çağlayanceri̇t","Dulkadi̇roğlu","Eki̇nözü","Elbi̇stan","Göksun","Nurhak","Oni̇ki̇ Şubat","Pazarcik","Türkoğlu"],"Karabük":["Eflani̇","Eski̇pazar","Karabük","Ovacik","Safranbolu","Yeni̇ce"],"Karaman":["Ayranci","Başyayla","Ermenek","Karaman","Kazimkarabeki̇r","Sariveli̇ler"],"Kars":["Akyaka","Arpaçay","Di̇gor","Kağizman","Kars","Sarikamiş","Seli̇m","Susuz"],"Kastamonu":["Abana","Ağli","Araç","Azdavay","Bozkurt","Ci̇de","Çatalzeyti̇n","Daday","Devrekâni̇","Doğanyurt","Hanönü","İhsangazi̇","İnebolu","Kastamonu","Küre","Pinarbaşi","Seydi̇ler","Şenpazar","Taşköprü","Tosya"],"Kayseri̇":["Akkişla","Bünyan","Develi̇","Felahi̇ye","Hacilar","İncesu","Kocasi̇nan","Meli̇kgazi̇","Özvatan","Pinarbaşi","Sarioğlan","Sariz","Talas","Tomarza","Yahyali","Yeşi̇lhi̇sar"],"Ki̇li̇s":["Elbeyli̇","Kilis","Musabeyli̇","Polateli̇"],"Kirikkale":["Bahşi̇li̇","Balişeyh","Çelebi̇","Deli̇ce","Karakeçi̇li̇","Keski̇n","Kirikkale","Sulakyurt","Yahşi̇han"],"Kirklareli̇":["Babaeski̇","Demi̇rköy","Kirklareli","Kofçaz","Lüleburgaz","Pehli̇vanköy","Pinarhi̇sar","Vi̇ze"],"Kirşehi̇r":["Akçakent","Akpinar","Boztepe","Çi̇çekdaği","Kaman","Kirşehir","Mucur"],"Kocaeli̇":["Başi̇skele","Çayirova","Darica","Deri̇nce","Di̇lovasi","Gebze","Gölcük","İzmi̇t","Kandira","Karamürsel","Kartepe","Körfez"],"Konya":["Ahirli","Akören","Akşehi̇r","Altineki̇n","Beyşehi̇r","Bozkir","Ci̇hanbeyli̇","Çelti̇k","Çumra","Derbent","Derebucak","Doğanhi̇sar","Emi̇rgazi̇","Ereğli̇","Güneysinir","Hadi̇m","Halkapinar","Hüyük","Ilgin","Kadinhani","Karapinar","Karatay","Kulu","Meram","Sarayönü","Selçuklu","Seydi̇şehi̇r","Taşkent","Tuzlukçu","Yalihüyük","Yunak"],"Kütahya":["Altintaş","Aslanapa","Çavdarhi̇sar","Domani̇ç","Dumlupinar","Emet","Gedi̇z","Hi̇sarcik","Kütahya","Pazarlar","Si̇mav","Şaphane","Tavşanli"],"Malatya":["Akçadağ","Arapgi̇r","Arguvan","Battalgazi̇","Darende","Doğanşehi̇r","Doğanyol","Heki̇mhan","Kale","Kuluncak","Pütürge","Yazihan","Yeşi̇lyurt"],"Mani̇sa":["Ahmetli̇","Akhi̇sar","Alaşehi̇r","Demi̇rci̇","Gölmarmara","Gördes","Kirkağaç","Köprübaşi","Kula","Sali̇hli̇","Sarigöl","Saruhanli","Selendi̇","Soma","Şehzadeler","Turgutlu","Yunusemre"],"Mardi̇n":["Artuklu","Dargeçi̇t","Deri̇k","Kiziltepe","Mazidaği","Mi̇dyat","Nusaybi̇n","Ömerli̇","Savur","Yeşi̇lli̇"],"Mersi̇n":["Akdeni̇z","Anamur","Aydincik","Bozyazi","Çamliyayla","Erdemli̇","Gülnar","Mezi̇tli̇","Mut","Si̇li̇fke","Tarsus","Toroslar","Yeni̇şehi̇r"],"Muğla":["Bodrum","Dalaman","Datça","Fethi̇ye","Kavaklidere","Köyceği̇z","Marmari̇s","Menteşe","Mi̇las","Ortaca","Seydi̇kemer","Ula","Yatağan"],"Muş":["Bulanik","Hasköy","Korkut","Malazgi̇rt","Muş","Varto"],"Nevşehi̇r":["Acigöl","Avanos","Deri̇nkuyu","Gülşehi̇r","Hacibektaş","Kozakli","Nevşehir","Ürgüp"],"Ni̇ğde":["Altunhi̇sar","Bor","Çamardi","Çi̇ftli̇k","Niğde","Ulukişla"],"Ordu":["Akkuş","Altinordu","Aybasti","Çamaş","Çatalpinar","Çaybaşi","Fatsa","Gölköy","Gülyali","Gürgentepe","İki̇zce","Kabadüz","Kabataş","Korgan","Kumru","Mesudi̇ye","Perşembe","Ulubey","Ünye"],"Osmani̇ye":["Bahçe","Düzi̇çi̇","Hasanbeyli̇","Kadi̇rli̇","Osmaniye","Sumbas","Toprakkale"],"Ri̇ze":["Ardeşen","Çamlihemşi̇n","Çayeli̇","Derepazari","Findikli","Güneysu","Hemşi̇n","İki̇zdere","İyi̇dere","Kalkandere","Pazar","Rize"],"Sakarya":["Adapazari","Akyazi","Ari̇fi̇ye","Erenler","Feri̇zli̇","Geyve","Hendek","Karapürçek","Karasu","Kaynarca","Kocaali̇","Pamukova","Sapanca","Serdi̇van","Söğütlü","Tarakli"],"Samsun":["19 Mayis","Alaçam","Asarcik","Atakum","Ayvacik","Bafra","Cani̇k","Çarşamba","Havza","İlkadim","Kavak","Ladi̇k","Salipazari","Tekkeköy","Terme","Vezi̇rköprü","Yakakent"],"Şanliurfa":["Akçakale","Bi̇reci̇k","Bozova","Ceylanpinar","Eyyübi̇ye","Halfeti̇","Hali̇li̇ye","Harran","Hi̇lvan","Karaköprü","Si̇verek","Suruç","Vi̇ranşehi̇r"],"Si̇i̇rt":["Baykan","Eruh","Kurtalan","Pervari̇","Siirt","Şi̇rvan","Ti̇llo"],"Si̇nop":["Ayancik","Boyabat","Di̇kmen","Durağan","Erfelek","Gerze","Saraydüzü","Sinop","Türkeli̇"],"Şirnak":["Beytüşşebap","Ci̇zre","Güçlükonak","İdi̇l","Si̇lopi̇","Şirnak","Uludere"],"Si̇vas":["Akincilar","Altinyayla","Di̇vri̇ği̇","Doğanşar","Gemerek","Gölova","Gürün","Hafi̇k","İmranli","Kangal","Koyulhi̇sar","Sivas","Suşehri̇","Sarkişla","Ulaş","Yildizeli̇","Zara"],"Teki̇rdağ":["Çerkezköy","Çorlu","Ergene","Hayrabolu","Kapakli","Malkara","Marmara Ereğli̇si̇","Muratli","Saray","Süleymanpaşa","Şarköy"],"Tokat":["Almus","Artova","Başçi̇ftli̇k","Erbaa","Ni̇ksar","Pazar","Reşadi̇ye","Sulusaray","Tokat","Turhal","Yeşi̇lyurt","Zi̇le"],"Trabzon":["Akçaabat","Arakli","Arsi̇n","Beşi̇kdüzü","Çarşibaşi","Çaykara","Dernekpazari","Düzköy","Hayrat","Köprübaşi","Maçka","Of","Ortahi̇sar","Sürmene","Şalpazari","Tonya","Vakfikebi̇r","Yomra"],"Tunceli̇":["Çemi̇şgezek","Hozat","Mazgi̇rt","Nazimi̇ye","Ovacik","Pertek","Pülümür","Tunceli"],"Uşak":["Banaz","Eşme","Karahalli","Si̇vasli","Ulubey","Uşak"],"Van":["Bahçesaray","Başkale","Çaldiran","Çatak","Edremi̇t","Erci̇ş","Gevaş","Gürpinar","İpekyolu","Muradi̇ye","Özalp","Saray","Tuşba"],"Yalova":["Altinova","Armutlu","Çi̇ftli̇kköy","Çinarcik","Termal","Yalova"],"Yozgat":["Akdağmadeni̇","Aydincik","Boğazliyan","Çandir","Çayiralan","Çekerek","Kadişehri̇","Saraykent","Sarikaya","Sorgun","Şefaatli̇","Yeni̇fakili","Yerköy","Yozgat"],"Zonguldak":["Alapli","Çaycuma","Devrek","Ereğli̇","Gökçebey","Ki̇li̇mli̇","Kozlu","Zonguldak"]};

// =====================================================
// ANA UYGULAMA
// =====================================================

// Private sohbet fotoğrafları için her görüntülemede süreli erişim bağlantısı.
function PrivateChatPhoto({ path }: { path: string }) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState(false);
  useEffect(() => {
    let active = true;
    setSignedUrl(null);
    setPhotoError(false);
    if (!path || !/^[0-9a-f-]{36}\/[^/]+\.(jpg|jpeg|png|webp)$/i.test(path)) {
      setPhotoError(true);
      return;
    }
    supabase.storage.from(PRIVATE_CHAT_PHOTO_BUCKET)
      .createSignedUrl(path, 60 * 10)
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data?.signedUrl) setPhotoError(true);
        else setSignedUrl(data.signedUrl);
      })
      .catch(() => { if (active) setPhotoError(true); });
    return () => { active = false; };
  }, [path]);
  if (photoError) return <Text style={{ color: C.muted }}>Fotoğrafa erişilemiyor.</Text>;
  if (!signedUrl) return <ActivityIndicator color={C.purple} style={{ width: 210, height: 180 }} />;
  return (
    <TouchableOpacity onPress={() => { void Linking.openURL(signedUrl); }}>
      <Image source={{ uri: signedUrl }}
        style={{ width: 210, height: 210, borderRadius: 12, backgroundColor: C.purpleSoft }}
        resizeMode="cover" />
      <Text style={{ color: C.purple, marginTop: 5, fontWeight: "700" }}>Fotoğrafı aç</Text>
    </TouchableOpacity>
  );
}

export default function App() {
  const { width: feedWindowWidth } = useWindowDimensions();
  const feedCategoryWidth = Math.min(54, Math.max(44, (feedWindowWidth - 28 - 35) / 6));
  const [tab, setTab] = useState<Tab>("kesfet");
  const [page, setPage] = useState<Page>("main");

  const [authOpen, setAuthOpen] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
useEffect(() => {
  const userId = session?.user?.id;

  if (!userId) return;

  registerPushNotifications(userId).catch((error) => {
    console.error("Push bildirim kayıt hatası:", error);
  });
}, [session?.user?.id]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [myListings, setMyListings] = useState<Listing[]>([]);
  const [myListingsFilter, setMyListingsFilter] = useState<"all" | "aktif" | "teslim_edildi" | "onay_bekliyor">("all");
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [notifications, setNotifications] =
    useState<Notification[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [requestedListings, setRequestedListings] = useState<Listing[]>([]);
  const [accountWarnings, setAccountWarnings] = useState<AccountWarning[]>([]);
  const [warningLoading, setWarningLoading] = useState(false);
  const [warningError, setWarningError] = useState("");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Tümü");
  const [citySearch, setCitySearch] = useState("");
  const [districtSearch, setDistrictSearch] = useState("");

  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editPhoneVisible, setEditPhoneVisible] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editExistingPhotos, setEditExistingPhotos] = useState<string[]>([]);
  const [editNewPhotos, setEditNewPhotos] = useState<SelectedPhoto[]>([]);
  const [editCoverIndex, setEditCoverIndex] = useState(0);
  const [unreadMessagesOnly, setUnreadMessagesOnly] = useState(false);
  const [messageSearch, setMessageSearch] = useState("");
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [chatOptionsOpen, setChatOptionsOpen] = useState(false);
  const [onlyUrgent, setOnlyUrgent] = useState(false);
  const [exploreFiltersOpen, setExploreFiltersOpen] = useState(false);
  const [selectedListing, setSelectedListing] =
    useState<Listing | null>(null);

  // Bildirime dokunulduğunda Mesajlar sekmesine yönlendir.
  // Hem uygulama açıkken hem de kapalıyken açılışta çalışır.
  useEffect(() => {
    let active = true;

    const openNotification = (response: Notifications.NotificationResponse | null) => {
      if (!active || !response) return;
      const data = response.notification.request.content.data;
      if (data?.tur === "mesaj" || data?.adres === "/mesajlar") {
        setSelectedListing(null);
        setPage("main");
        setTab("mesajlar");
        void Notifications.clearLastNotificationResponseAsync().catch((error) => {
          console.warn("Bildirim geçmişi temizlenemedi:", error);
        });
      }
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(openNotification);
    void Notifications.getLastNotificationResponseAsync()
      .then(openNotification)
      .catch((error) => console.warn("Açılış bildirimi okunamadı:", error));

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);


  const [deletedChatMode, setDeletedChatMode] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [chatUserId, setChatUserId] =
    useState<string | null>(null);
  // Aynı sohbet için eşzamanlı okundu güncellemelerini önle.
  const readingMessagesRef = useRef(false);
  const [messageDraft, setMessageDraft] = useState("");

  const [listingStep, setListingStep] = useState<1 | 2 | 3>(1);
  const [shippingAvailable, setShippingAvailable] = useState(false);
  const [newPhoneVisible, setNewPhoneVisible] = useState(false);
  const [revealedPhone, setRevealedPhone] = useState("");
  const [phoneRevealBusy, setPhoneRevealBusy] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] =
    useState("Mobilya");
  const [newCity, setNewCity] = useState("");
  const [newDistrict, setNewDistrict] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newPhotos, setNewPhotos] = useState<SelectedPhoto[]>([]);
  const [newUrgent, setNewUrgent] = useState(false);
  const [urgentHours, setUrgentHours] = useState<6 | 12 | 24 | 48>(24);
  const [newLocation, setNewLocation] = useState<{enlem: number; boylam: number} | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [coverPhotoIndex, setCoverPhotoIndex] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportExplanation, setReportExplanation] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [blockStatus, setBlockStatus] = useState<{
    user: string; blocked: boolean; eitherBlocked: boolean; loading: boolean;
  } | null>(null);
  const [blockBusy, setBlockBusy] = useState(false);

  const [profile, setProfile] = useState({
    ad_soyad: "", kullanici_adi: "", biyografi: "", telefon: "",
    telefon_goster: false, profil_fotografi: "",
  });
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileCheck, setProfileCheck] = useState<{
  userId: string;
  status: "required" | "complete" | "error";
} | null>(null);

const [profileCheckRetry, setProfileCheckRetry] = useState(0);
const [sozlesmeKontrol, setSozlesmeKontrol] = useState<{
  userId: string;
  status: "required" | "complete" | "error";
} | null>(null);

const [sozlesmeRetry, setSozlesmeRetry] = useState(0);
const [sozlesmeKabul, setSozlesmeKabul] = useState(false);
const [yasOnayi, setYasOnayi] = useState(false);
const [sozlesmeSaving, setSozlesmeSaving] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profilePhotoBusy, setProfilePhotoBusy] = useState(false);
  const [publicProfileId, setPublicProfileId] = useState<string | null>(null);
  const [publicProfileBack, setPublicProfileBack] = useState<Page>("detail");
  const [publicProfile, setPublicProfile] = useState<{
    gorunen_ad: string; profil_fotografi: string | null;
  } | null>(null);
  const [publicListings, setPublicListings] = useState<Listing[]>([]);
  const [publicProfileBusy, setPublicProfileBusy] = useState(false);
  const [publicProfileError, setPublicProfileError] = useState("");
  const [safetyReport, setSafetyReport] = useState<{
    tur: "kullanici" | "mesaj"; kisiId: string;
    mesajId: number | null; mesajMetni?: string;
  } | null>(null);
  const [safetyReason, setSafetyReason] = useState("");
  const [safetyExplanation, setSafetyExplanation] = useState("");
  const [safetyBusy, setSafetyBusy] = useState(false);
  const userId = session?.user.id || null;

useEffect(() => {
  setSozlesmeKabul(false);
  setYasOnayi(false);
  setSozlesmeKontrol(null);
  setSozlesmeSaving(false);

  if (!userId) return;

  let cancelled = false;

  async function checkSozlesme() {
    try {
      const { data, error } = await supabase
        .from("sozlesme_onaylari")
        .select("id")
        .eq("kullanici_id", userId)
        .eq("sozlesme_surumu", "2026-12-05")
        .eq("kvkk_surumu", "2026-12-05")
        .eq("gizlilik_surumu", "2026-12-05")
        .not("yas_onay_tarihi", "is", null)
        .maybeSingle();

      if (error) throw error;
      if (cancelled || !userId) return;

      setSozlesmeKontrol({
        userId,
        status: data ? "complete" : "required",
      });
    } catch {
      if (!cancelled && userId) {
        setSozlesmeKontrol({
          userId,
          status: "error",
        });
      }
    }
  }

  void checkSozlesme();

  return () => {
    cancelled = true;
  };
}, [userId, sozlesmeRetry]);


useEffect(() => {
  setProfile({
    ad_soyad: "",
    kullanici_adi: "",
    biyografi: "",
    telefon: "",
    telefon_goster: false,
    profil_fotografi: "",
  });
}, [userId]);

useEffect(() => {
  if (
    !userId ||
    profileCheck?.userId !== userId ||
    profileCheck.status !== "required"
  ) {
    return;
  }

  const metadata = session?.user.user_metadata;

  const suggestedName = [
    metadata?.apple_full_name,
    metadata?.full_name,
    metadata?.name,
  ].find(
    value =>
      typeof value === "string" &&
      value.trim().length >= 3 &&
      !value.includes("@")
  );

  if (!suggestedName) return;

  setProfile(old => {
    if (old.ad_soyad.trim()) return old;

    return {
      ...old,
      ad_soyad: suggestedName.trim().slice(0, 120),
    };
  });
}, [userId, profileCheck, session?.user.user_metadata]);


useEffect(() => {
  if (!userId) {
    setProfileCheck(null);
    return;
  }

  let cancelled = false;

  setProfileCheck(null);

  async function checkRequiredProfile() {
    try {
      const { data, error } = await supabase
        .from("profiller")
        .select("ad_soyad, kullanici_adi")
        .eq("id", userId)
        .maybeSingle();

      if (error) throw error;
      if (cancelled || !userId) return;

      const adSoyad = data?.ad_soyad?.trim() || "";
      const kullaniciAdi = data?.kullanici_adi?.trim() || "";

setProfile(old => ({
  ...old,
  ad_soyad: adSoyad,
  kullanici_adi: kullaniciAdi,
}));


      setProfileCheck({
        userId,
        status:
          adSoyad && kullaniciAdi
            ? "complete"
            : "required",
      });
    } catch (error) {
      if (!cancelled && userId) {
        setProfileCheck({
          userId,
          status: "error",
        });
      }
    }
  }

  void checkRequiredProfile();

  return () => {
    cancelled = true;
  };
}, [userId, profileCheckRetry]);


  useEffect(() => {
    setRevealedPhone("");
  }, [selectedListing?.id, selectedListing?.telefon_goster, userId]);

  async function revealListingPhone(item: Listing) {
    if (phoneRevealBusy || !item.telefon_goster || !item.kullanici_id || !userId || item.kullanici_id === userId) return;
    setPhoneRevealBusy(true);
    try {
      const { data, error } = await supabase.rpc("paylasilan_telefon", {
        profil_id: item.kullanici_id,
        p_ilan_id: item.id,
      });
      if (error) throw error;
      if (typeof data === "string" && data.trim()) {
        setRevealedPhone(data.trim());
      } else {
        Alert.alert("Telefon gizli", "Telefonu görmek için bu ilan üzerinden mesajlaşmış olmanız, iki paylaşım izninin açık olması ve aranızda engel bulunmaması gerekir.");
      }
    } catch (error) {
      Alert.alert("Telefon alınamadı", errorOf(error));
    } finally {
      setPhoneRevealBusy(false);
    }
  }

  // ---------------------------------------------------
  // OTURUM
  // ---------------------------------------------------

  useEffect(() => {
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;

        setSession(data.session);
        setAuthLoading(false);
      })
      .catch(() => {
        if (mounted) setAuthLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, currentSession) => {
        if (!mounted) return;

        setSession(currentSession);
        setAuthLoading(false);

        if (currentSession) setAuthOpen(false);
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // ---------------------------------------------------
  // İLANLARI GETİR
  // ---------------------------------------------------

  const loadListings = useCallback(async () => {
    try {
      setLoadError("");

      const { data, error } = await supabase
        .from("ilanlar")
        .select(LISTING_COLUMNS)
        .eq("durum", "aktif")
        .order("olusturulma_tarihi", {
          ascending: false,
        });

      if (error) throw error;

      setListings((data || []) as Listing[]);
    } catch (error) {
      setLoadError(errorOf(error));
    } finally {
      setLoading(false);
    }
  }, []);

  // ---------------------------------------------------
  // KULLANICI VERİLERİ
  // ---------------------------------------------------

  const userDataRequestRef = useRef(0);

  const loadUserData = useCallback(async () => {
    const requestId = ++userDataRequestRef.current;
    if (!userId) {
      setFavoriteIds([]);
      setMessages([]);
      setNotifications([]);
      setRequests([]);
      setRequestedListings([]);
      setAccountWarnings([]);
      setMyListings([]);
      return;
    }

    const [
      favoriteResult,
      messageResult,
      notificationResult,
      requestResult,
      listingResult,
    ] = await Promise.all([
      supabase
        .from("favoriler")
        .select("ilan_id")
        .eq("kullanici_id", userId),

      supabase
        .from("mesajlar")
        .select("*")
        .or(
          `gonderen_id.eq.${userId},alici_id.eq.${userId}`
        )
        .order("olusturulma_tarihi", {
          ascending: true,
        }),

      supabase
        .from("bildirimler")
        .select("*")
        .eq("kullanici_id", userId)
        .order("olusturulma_tarihi", {
          ascending: false,
        })
        .limit(100),

      supabase
        .from("ilan_talepleri")
        .select("*")
        .eq("talep_eden_id", userId)
        .order("created_at", {
          ascending: false,
        }),

      supabase
        .from("ilanlar")
        .select(LISTING_COLUMNS)
        .eq("kullanici_id", userId)
        .order("olusturulma_tarihi", {
          ascending: false,
        }),
    ]);

    if (requestId !== userDataRequestRef.current) return;

    if (!favoriteResult.error) {
      setFavoriteIds(
        (favoriteResult.data || []).map(
          (item) => item.ilan_id
        )
      );
    }

    if (!messageResult.error) {
      setMessages(
        (messageResult.data || []) as Message[]
      );
    }

    if (!notificationResult.error) {
      setNotifications(
        (notificationResult.data || []) as Notification[]
      );
    }

    if (!requestResult.error) {
      const incoming = (requestResult.data || []) as Request[];
      setRequests(incoming);
      const ids = [...new Set(incoming.map((item) => item.ilan_id))];
      if (ids.length > 0) {
        const { data: requestedData, error: requestedError } = await supabase
          .from("ilanlar")
          .select(LISTING_COLUMNS)
          .in("id", ids);
        if (requestId !== userDataRequestRef.current) return;
        if (!requestedError) setRequestedListings((requestedData || []) as Listing[]);
        else setRequestedListings([]);
      } else {
        setRequestedListings([]);
      }
    }

    if (!listingResult.error) {
      setMyListings(
        (listingResult.data || []) as Listing[]
      );
    }
  }, [userId]);

  const loadAccountWarnings = useCallback(async () => {
    if (!userId) {
      setAccountWarnings([]);
      setWarningError("");
      return;
    }
    setWarningLoading(true);
    setWarningError("");
    try {
      const { data, error } = await supabase
        .from("kullanici_uyarilari")
        .select("id,sebep,olusturulma_tarihi,gecerlilik_bitis_tarihi")
        .eq("kullanici_id", userId)
        .order("olusturulma_tarihi", { ascending: false });
      if (error) throw error;
      setAccountWarnings((data || []) as AccountWarning[]);
    } catch (error) {
      setWarningError(errorOf(error));
    } finally {
      setWarningLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  useEffect(() => {
    loadUserData();
  }, [loadUserData]);

  // ---------------------------------------------------
  // CANLI BİLDİRİM / MESAJ
  // ---------------------------------------------------

  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`pg-mobile-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bildirimler",
          filter: `kullanici_id=eq.${userId}`,
        },
        () => {
          loadUserData();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "mesajlar",
        },
        (payload) => {
          const row = payload.new as Partial<Message>;

          if (
            row.gonderen_id === userId ||
            row.alici_id === userId
          ) {
            loadUserData();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "sohbet_gizlenen_mesajlar",
          filter: `kullanici_id=eq.${userId}`,
        },
        () => {
          void loadUserData();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void loadUserData();
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, loadUserData]);

  async function refreshAll() {
    setRefreshing(true);

    try {
      await Promise.all([
        loadListings(),
        loadUserData(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  const loadProfile = useCallback(async () => {
    if (!userId) return;
    setProfileLoading(true);
    try {
      const { data, error } = await supabase.from("profiller")
        .select("ad_soyad, kullanici_adi, biyografi, telefon, telefon_goster, profil_fotografi")
        .eq("id", userId).maybeSingle();
      if (error) throw error;
      setProfile({
        ad_soyad: data?.ad_soyad ?? "",
        kullanici_adi: data?.kullanici_adi ?? "",
        biyografi: data?.biyografi ?? "",
        telefon: data?.telefon ?? "",
        telefon_goster: data?.telefon_goster ?? false,
        profil_fotografi: data?.profil_fotografi ?? "",
      });
    } catch (e) {
      Alert.alert("Profil yüklenemedi", errorOf(e));
    } finally {
      setProfileLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (userId && tab === "profil" && page === "main") {
      void loadProfile();
    }
  }, [userId, tab, page, loadProfile]);


async function sozlesmeyiKaydet() {
  if (!userId || !sozlesmeKabul || !yasOnayi || sozlesmeSaving) return;

  setSozlesmeSaving(true);

  try {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError) throw authError;

    if (!user || user.id !== userId) {
      throw new Error("Oturum doğrulanamadı.");
    }

    const { error } = await supabase.rpc(
      "sozlesmeyi_kabul_et_v3", { p_surum: "2026-12-05", p_yas_onayi: yasOnayi }
    );

    if (error) throw error;

    const { data, error: kontrolHatasi } = await supabase
      .from("sozlesme_onaylari")
      .select("id")
      .eq("kullanici_id", userId)
      .eq("sozlesme_surumu", "2026-12-05")
      .eq("kvkk_surumu", "2026-12-05")
      .eq("gizlilik_surumu", "2026-12-05")
        .not("yas_onay_tarihi", "is", null)
      .maybeSingle();

    if (kontrolHatasi) throw kontrolHatasi;

    if (!data) {
      throw new Error("Sözleşme kaydı doğrulanamadı.");
    }

    setSozlesmeRetry(v => v + 1);
    setProfileCheckRetry(v => v + 1);

  } catch (e) {
    Alert.alert(
      "Sözleşme onaylanamadı",
      errorOf(e)
    );
  } finally {
    setSozlesmeSaving(false);
  }
}


  async function saveProfile(photoUrl?: string) {
    if (!userId || profileSaving) return false;
    if (profile.biyografi.trim().length > 300) {
      Alert.alert("Biyografi", "Biyografi en fazla 300 karakter olabilir.");
      return false;
    }
    setProfileSaving(true);
    try {
      const payload = {
        ad_soyad: profile.ad_soyad.trim(),
        kullanici_adi: profile.kullanici_adi.trim(),
        biyografi: profile.biyografi.trim(),
        telefon: profile.telefon.trim(),
        telefon_goster: profile.telefon_goster,
        profil_fotografi: photoUrl ?? profile.profil_fotografi ?? null,
      };
      const { data: existing, error: checkError } = await supabase
        .from("profiller").select("id").eq("id", userId).maybeSingle();
      if (checkError) throw checkError;
      const result = existing
        ? await supabase.from("profiller").update(payload).eq("id", userId)
        : await supabase.from("profiller").insert({ id: userId, ...payload });
      if (result.error) throw result.error;
      if (photoUrl) setProfile((old) => ({ ...old, profil_fotografi: photoUrl }));
      Alert.alert("Kaydedildi", "Profil bilgilerin başarıyla kaydedildi.");
      return true;
    } catch (e) {
      Alert.alert("Profil kaydedilemedi", errorOf(e));
      return false;
    } finally {
      setProfileSaving(false);
    }
  }

  async function chooseProfilePhoto() {
    if (!userId || profilePhotoBusy || profileSaving) return;
    setProfilePhotoBusy(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Fotoğraf izni", "Galeriden fotoğraf seçmek için erişim izni vermelisin.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1],
        quality: 0.7, exif: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      if (typeof asset.fileSize === "number" && asset.fileSize > 2 * 1024 * 1024) {
        Alert.alert("Fotoğraf çok büyük", "Profil fotoğrafı en fazla 2 MB olabilir.");
        return;
      }
      const mime = asset.mimeType || "image/jpeg";
      if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) {
        Alert.alert("Desteklenmeyen biçim", "JPG, PNG veya WebP seç.");
        return;
      }
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const path = `${userId}/profil-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const bytes = await new ExpoFile(asset.uri).arrayBuffer();
      if (bytes.byteLength > 2 * 1024 * 1024) {
        Alert.alert("Fotoğraf çok büyük", "Profil fotoğrafı en fazla 2 MB olabilir.");
        return;
      }
      const { error } = await supabase.storage.from("profil-fotograflari")
        .upload(path, bytes, { contentType: mime, upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from("profil-fotograflari").getPublicUrl(path);
      await saveProfile(data.publicUrl);
    } catch (e) {
      Alert.alert("Fotoğraf yüklenemedi", errorOf(e));
    } finally {
      setProfilePhotoBusy(false);
    }
  }

  // Sohbet ekrandayken gelen mesajları veritabanında okundu işaretle.
  // Böylece Mesajlarım sayacı hem burada hem diğer cihazlarda güncellenir.
  useEffect(() => {
    if (page !== "chat" || !userId || !chatUserId || !selectedListing || readingMessagesRef.current) return;
    const ids = messages
      .filter((m) => (activeConversationId ? m.sohbet_id === activeConversationId : m.ilan_id === selectedListing.id) &&
        m.alici_id === userId && m.gonderen_id === chatUserId && !m.okundu)
      .map((m) => m.id);
    if (!ids.length) return;

    let cancelled = false;
    readingMessagesRef.current = true;
    void (async () => {
      try {
        const { error } = await supabase.from("mesajlar")
          .update({ okundu: true })
          .eq("alici_id", userId)
          .eq("gonderen_id", chatUserId)
          .eq("ilan_id", selectedListing.id)
          .in("id", ids);
        if (error) throw error;
        if (!cancelled) {
          const marked = new Set(ids);
          setMessages((old) => old.map((m) =>
            marked.has(m.id) ? { ...m, okundu: true } : m));
        }
      } catch (error) {
        console.warn("Mesajlar okundu olarak güncellenemedi:", errorOf(error));
      } finally {
        readingMessagesRef.current = false;
      }
    })();
    return () => { cancelled = true; };
  }, [page, userId, chatUserId, selectedListing, messages, activeConversationId]);

  // ---------------------------------------------------
  // NAVİGASYON
  // ---------------------------------------------------

  function requireLogin() {
    if (session) return false;

    setAuthOpen(true);
    return true;
  }

  function openTab(nextTab: Tab) {
    if (
      nextTab !== "kesfet" &&
      !session
    ) {
      setTab(nextTab);
      setPage("main");
      setAuthOpen(true);
      return;
    }

    setTab(nextTab);
    setPage("main");
    setSelectedListing(null);

    if (session) loadUserData();
  }

  function openListing(item: Listing) {
    setSelectedListing(item);
    setPage("detail");
  }

  function goBack() {
    if (page === "publicProfile") {
      setPage(publicProfileBack);
      setPublicProfileId(null);
      return;
    }
    if (page === "chat") {
      setPage(
        selectedListing ? "detail" : "main"
      );
      return;
    }

    setPage("main");
    setSelectedListing(null);
  }

  async function openPublicProfile(otherId: string) {
    if (!otherId) return;
    if (otherId === userId) {
      openTab("profil");
      return;
    }
    setPublicProfileBack(page);
    setPublicProfileId(otherId);
    if (userId) void checkBlock(otherId);
    setPublicProfile(null);
    setPublicListings([]);
    setPublicProfileError("");
    setPublicProfileBusy(true);
    setPage("publicProfile");
    try {
      // Webdeki sohbet_kullanici_profili RPC'si yalnızca herkese açık bilgileri döndürür.
      const [profileResult, listingsResult] = await Promise.all([
        supabase.rpc("sohbet_kullanici_profili", { p_kullanici_id: otherId }),
        supabase.from("ilanlar").select(LISTING_COLUMNS)
          .eq("kullanici_id", otherId).eq("durum", "aktif")
          .order("olusturulma_tarihi", { ascending: false }).limit(50),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (listingsResult.error) throw listingsResult.error;
      const entry = Array.isArray(profileResult.data) ? profileResult.data[0] : null;
      setPublicProfile({
        gorunen_ad: entry?.gorunen_ad || "Paylaş Gitsin kullanıcısı",
        profil_fotografi: entry?.profil_fotografi || null,
      });
      setPublicListings((listingsResult.data || []) as Listing[]);
    } catch (e) {
      setPublicProfileError(errorOf(e));
    } finally {
      setPublicProfileBusy(false);
    }
  }

  function openSafetyReport(tur: "kullanici" | "mesaj", kisiId: string,
    mesajId: number | null = null, mesajMetni?: string) {
    if (requireLogin() || !userId || kisiId === userId) return;
    setSafetyReport({ tur, kisiId, mesajId, mesajMetni });
    setSafetyReason("");
    setSafetyExplanation("");
  }

  async function submitSafetyReport() {
    if (!userId || !safetyReport || !safetyReason || safetyBusy) return;
    setSafetyBusy(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user || user.id !== userId) {
        throw new Error(
  authError
    ? `Kimlik doğrulama hatası: ${authError.message}`
    : !user
      ? "Supabase kullanıcı bilgisi alınamadı."
      : `Oturum kullanıcı ID'si uygulamayla eşleşmiyor.`
);
      }
      const { error } = await supabase.from("kullanici_sikayetleri").insert({
        sikayet_eden_id: user.id,
        sikayet_edilen_id: safetyReport.kisiId,
        mesaj_id: safetyReport.tur === "mesaj" ? safetyReport.mesajId : null,
        sikayet_turu: safetyReport.tur,
        sebep: safetyReason,
        aciklama: safetyExplanation.trim() || null,
        durum: "beklemede",
      });
      if (error) throw error;
      setSafetyReport(null);
      Alert.alert("Şikâyet kaydedildi", "Şikâyetin incelenmek üzere gönderildi.");
    } catch (e) {
      Alert.alert("Şikâyet gönderilemedi", errorOf(e));
    } finally {
      setSafetyBusy(false);
    }
  }

  // Web ile aynı kullanıcı engeli ve ilan şikâyeti tabloları kullanılır.
  const checkBlock = useCallback(async (otherId: string) => {
    if (!userId || otherId === userId) return;
    setBlockStatus({ user: otherId, blocked: false, eitherBlocked: true, loading: true });
    const [own, between] = await Promise.all([
      supabase.from("kullanici_engelleri").select("id")
        .eq("engelleyen_id", userId).eq("engellenen_id", otherId).maybeSingle(),
      supabase.rpc("kullanicilar_arasinda_engel_var_mi", {
        p_birinci_id: userId, p_ikinci_id: otherId,
      }),
    ]);
    if (own.error || between.error) {
      setBlockStatus({ user: otherId, blocked: false, eitherBlocked: true, loading: false });
      Alert.alert("Engel kontrolü", "Engel durumu doğrulanamadı. Güvenlik için mesaj gönderimi kapatıldı.");
      return;
    }
    setBlockStatus({
      user: otherId, blocked: !!own.data, eitherBlocked: between.data === true, loading: false,
    });
  }, [userId]);

  useEffect(() => {
    const other = selectedListing?.kullanici_id;
    if (userId && other && other !== userId) {
      void checkBlock(other);
    } else {
      setBlockStatus(null);
    }
  }, [userId, selectedListing?.kullanici_id, checkBlock]);

  async function changeBlock(otherId: string) {
    if (requireLogin() || !userId || blockBusy || blockStatus?.loading) return;
    if (blockStatus?.user !== otherId) return;
    const isBlocked = blockStatus.blocked;
    const perform = async () => {
      setBlockBusy(true);
      try {
        const result = isBlocked
          ? await supabase.from("kullanici_engelleri").delete()
              .eq("engelleyen_id", userId).eq("engellenen_id", otherId)
          : await supabase.from("kullanici_engelleri").insert({
              engelleyen_id: userId, engellenen_id: otherId,
            });
        if (result.error) throw result.error;
        await checkBlock(otherId);
        Alert.alert("İşlem başarılı", isBlocked ? "Kullanıcı engeli kaldırıldı." : "Kullanıcı engellendi.");
      } catch (e) {
        Alert.alert("İşlem başarısız", errorOf(e));
      } finally {
        setBlockBusy(false);
      }
    };
    if (isBlocked) {
      void perform();
    } else {
      Alert.alert("Kullanıcıyı engelle", "Engellediğinde aranızda yeni mesaj gönderilemez.", [
        { text: "Vazgeç", style: "cancel" },
        { text: "Engelle", style: "destructive", onPress: () => { void perform(); } },
      ]);
    }
  }

  async function submitListingReport(item: Listing) {
    if (requireLogin() || !userId || reportBusy || !reportReason) return;
    if (item.kullanici_id === userId) {
      Alert.alert("Şikâyet", "Kendi ilanını şikâyet edemezsin.");
      return;
    }
    setReportBusy(true);
    try {
      const { error } = await supabase.from("ilan_sikayetleri").insert({
        ilan_id: item.id,
        sikayet_eden_id: userId,
        sebep: reportReason,
        aciklama: reportExplanation.trim() || null,
      });
      if (error) {
        if (error.code === "23505") {
          Alert.alert("Şikâyet", "Bu ilanı daha önce şikâyet ettin.");
          return;
        }
        throw error;
      }
      setReportOpen(false);
      setReportReason("");
      setReportExplanation("");
      Alert.alert("Teşekkürler", "Şikâyetin alındı ve incelenmek üzere kaydedildi.");
    } catch (e) {
      Alert.alert("Şikâyet gönderilemedi", errorOf(e));
    } finally {
      setReportBusy(false);
    }
  }

  // ---------------------------------------------------
  // FAVORİLER
  // ---------------------------------------------------

  async function toggleFavorite(item: Listing) {
    if (requireLogin() || !userId || busy) return;

    setBusy(true);

    try {
      const isFavorite = favoriteIds.includes(item.id);

      const result = isFavorite
        ? await supabase
            .from("favoriler")
            .delete()
            .eq("kullanici_id", userId)
            .eq("ilan_id", item.id)
        : await supabase
            .from("favoriler")
            .insert({
              kullanici_id: userId,
              ilan_id: item.id,
            });

      if (result.error) throw result.error;

      await loadUserData();
    } catch (error) {
      Alert.alert(
        "Favori işlemi başarısız",
        `${errorOf(error)}\n\nKullanıcı sözleşmesi onayını kontrol et.`
      );
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------
  // ÜRÜN TALEBİ — MEVCUT WEB RPC
  // ---------------------------------------------------

  async function requestListing(item: Listing) {
    if (requireLogin() || !userId || busy) return;

    if (item.kullanici_id === userId) {
      Alert.alert(
        "Kendi ilanın",
        "Kendi ilanını talep edemezsin."
      );
      return;
    }

    const previousRequest = requests.find(
      (request) => request.ilan_id === item.id
    );

    if (previousRequest) {
      Alert.alert(
        "Mevcut talebin",
        requestStatus(previousRequest.durum)
      );
      return;
    }

    Alert.alert(
      "Ürünü Talep Et",
      `"${item.baslik}" için talep göndermek istiyor musun?`,
      [
        {
          text: "Vazgeç",
          style: "cancel",
        },
        {
          text: "Talep Gönder",
          onPress: async () => {
            setBusy(true);

            try {
              const { data, error } =
                await supabase.rpc(
                  "ilan_talep_et",
                  { p_ilan_id: item.id }
                );

              if (error) throw error;

              await loadUserData();

              Alert.alert(
                "Talep işlemi",
                "Talebin işlendi. Güncel durumunu Taleplerim bölümünden kontrol edebilirsin."
              );
            } catch (error) {
              Alert.alert(
                "Talep oluşturulamadı",
                errorOf(error)
              );
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  }

  // ---------------------------------------------------
  // MESAJLAŞMA
  // ---------------------------------------------------

  function openChat(
    item: Listing,
    otherUserId?: string | null, conversationId?: string | null
  ) {
    if (requireLogin() || !userId) return;

    // null: hesap silinmiş; ilan sahibine geri dönme (kendinle sohbet hatası).
    const other = otherUserId === undefined ? item.kullanici_id : otherUserId;

    if (other && other === userId) {
      Alert.alert("Mesajlaşma", "Kendinle sohbet başlatamazsın.");
      return;
    }
    // Silinen hesabın kimliği null olabilir: geçmişi salt okunur aç.
    setDeletedChatMode(!other);
    setActiveConversationId(conversationId ?? null);
    setSelectedListing(item);
    setChatUserId(other || "");
    setMessageDraft("");
    setPage("chat");
  }

  function confirmDeleteConversation(sohbetId?: string | null) {
    if (!userId || busy) return;

    if (!sohbetId) {
      Alert.alert("Sohbeti sil", "Silinecek sohbet bulunamadı.");
      return;
    }

    setChatOptionsOpen(false);

    Alert.alert(
      "Sohbeti sil",
      "Sohbet geçmişi yalnızca senin hesabından kaldırılacak. Karşı tarafın mesajları silinmeyecek.",
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Sohbeti Sil",
          style: "destructive",
          onPress: () => {
            void deleteConversation(sohbetId);
          },
        },
      ]
    );
  }

  async function deleteConversation(sohbetId: string) {
    if (!userId || busy) return;

    setBusy(true);

    try {
      const { error } = await supabase.rpc("sohbeti_sil", {
        p_sohbet_id: sohbetId,
      });

      if (error) throw error;

      setMessages((old) =>
        old.filter((m) => m.sohbet_id !== sohbetId)
      );

      setChatOptionsOpen(false);
      setMessageDraft("");
      setSelectedListing(null);
      setChatUserId("");
      setDeletedChatMode(false);
      setActiveConversationId(null);
      setTab("mesajlar");
      setPage("main");

      await loadUserData();
    } catch (error) {
      Alert.alert("Sohbet silinemedi", errorOf(error));
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage() {
    if (
      !userId ||
      !selectedListing ||
      !chatUserId ||
      deletedChatMode ||
      !messageDraft.trim() ||
      busy
    ) {
      return;
    }

    setBusy(true);

    try {
      const { data: blocked, error: blockError } = await supabase.rpc(
        "kullanicilar_arasinda_engel_var_mi",
        { p_birinci_id: userId, p_ikinci_id: chatUserId }
      );
      if (blockError) throw blockError;
      if (blocked === true) {
        Alert.alert("Mesaj gönderilemiyor", "Bu kullanıcıyla aranızda engel bulunuyor.");
        return;
      }
      const { error } = await supabase
        .from("mesajlar")
        .insert({
          ilan_id: selectedListing.id,
          gonderen_id: userId,
          alici_id: chatUserId,
          mesaj: messageDraft.trim(),
        });

      if (error) throw error;

      setMessageDraft("");
      await loadUserData();
    } catch (error) {
      Alert.alert(
        "Mesaj gönderilemedi",
        errorOf(error)
      );
    } finally {
      setBusy(false);
    }
  }

  // Sohbet ekleri, mevcut mesajlar tablosunun mesaj alanında tipli bağlantı olarak tutulur.
  async function sendChatAttachment(content: string): Promise<boolean> {
    if (!userId || !selectedListing || !chatUserId || deletedChatMode || busy) return false;
    setBusy(true);
    try {
      const { data: blocked, error: blockError } = await supabase.rpc(
        "kullanicilar_arasinda_engel_var_mi",
        { p_birinci_id: userId, p_ikinci_id: chatUserId }
      );
      if (blockError) throw blockError;
      if (blocked === true) {
        Alert.alert("Gönderilemedi", "Bu kullanıcıyla aranızda engel bulunuyor.");
        return false;
      }
      const { error } = await supabase.from("mesajlar").insert({
        ilan_id: selectedListing.id,
        gonderen_id: userId,
        alici_id: chatUserId,
        mesaj: content,
      });
      if (error) throw error;
      await loadUserData();
      return true;
    } catch (error) {
      Alert.alert("Ek gönderilemedi", errorOf(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function sendChatPhoto() {
    if (!userId || busy) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Fotoğraf izni", "Fotoğraf göndermek için galeri izni gerekli.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], quality: 0.75, exif: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const bytes = await new ExpoFile(asset.uri).arrayBuffer();
      if (bytes.byteLength > 8 * 1024 * 1024) {
        Alert.alert("Fotoğraf büyük", "En fazla 8 MB fotoğraf gönderebilirsin.");
        return;
      }
      const mime = asset.mimeType === "image/png" ? "image/png" :
        asset.mimeType === "image/webp" ? "image/webp" : "image/jpeg";
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const path = `${userId}/sohbet-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      // Özel bucket: public URL oluşturma, yalnızca dosya yolunu mesajda sakla.
      const { error } = await supabase.storage.from(PRIVATE_CHAT_PHOTO_BUCKET)
        .upload(path, bytes, { contentType: mime, upsert: false });
      if (error) throw error;
      const sent = await sendChatAttachment(`[PG_FOTO]${path}`);
      if (!sent) {
        // Mesaj yazılamadıysa yetim dosyayı temizle (DELETE politikası yoksa sessiz geç).
        await supabase.storage.from(PRIVATE_CHAT_PHOTO_BUCKET).remove([path]);
      }
    } catch (error) {
      Alert.alert("Fotoğraf gönderilemedi", errorOf(error));
    }
  }

  async function sendChatLocation() {
    if (busy) return;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Konum izni", "Konum paylaşabilmek için izin vermelisin.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const lat = pos.coords.latitude.toFixed(6);
      const lng = pos.coords.longitude.toFixed(6);
      Alert.alert("Konumunu paylaş", "Mevcut konumun bu sohbetteki kişiyle paylaşılacak. Onaylıyor musun?", [
        { text: "Vazgeç", style: "cancel" },
        { text: "Paylaş", onPress: () => { void sendChatAttachment(`[PG_KONUM]${lat},${lng}`); } },
      ]);
    } catch (error) {
      Alert.alert("Konum alınamadı", errorOf(error));
    }
  }

  // ---------------------------------------------------
  // BİLDİRİMLER
  // ---------------------------------------------------

  async function openNotification(
    notification: Notification
  ) {
    if (!userId) return;

    if (!notification.okundu) {
      const { error } = await supabase
        .from("bildirimler")
        .update({ okundu: true })
        .eq("id", notification.id)
        .eq("kullanici_id", userId);

      if (!error) {
        setNotifications((old) =>
          old.map((item) =>
            item.id === notification.id
              ? { ...item, okundu: true }
              : item
          )
        );
      }
    }

    const item = listings.find(
      (listing) =>
        listing.id === notification.ilan_id
    );

    if (item) openListing(item);
  }

  // ---------------------------------------------------
  // GALERİDEN FOTOĞRAF SEÇME
  // ---------------------------------------------------

  async function chooseListingPhotos() {
    if (busy) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Fotoğraf izni gerekli", "Galeriden fotoğraf seçmek için erişim izni vermelisin.");
      return;
    }

    const remaining = MAX_LISTING_PHOTOS - newPhotos.length;
    if (remaining <= 0) {
      Alert.alert("Fotoğraf sınırı", `En fazla ${MAX_LISTING_PHOTOS} fotoğraf ekleyebilirsin.`);
      return;
    }

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.8,
        exif: false,
      });

      if (result.canceled) return;

      const oversized = result.assets.some(
        (asset) => typeof asset.fileSize === "number" && asset.fileSize > MAX_PHOTO_BYTES
      );
      if (oversized) {
        Alert.alert("Dosya çok büyük", "Her fotoğraf en fazla 5 MB olabilir.");
        return;
      }
      const chosen: SelectedPhoto[] = result.assets.map((asset) => {
        const rawExtension = (asset.fileName?.split(".").pop() || "").toLowerCase();
        const mimeType = asset.mimeType || (rawExtension === "png" ? "image/png" : "image/jpeg");
        const extension = mimeType === "image/png" ? "png" :
          mimeType === "image/webp" ? "webp" :
          mimeType === "image/heic" ? "heic" :
          mimeType === "image/heif" ? "heif" : "jpg";
        return { uri: asset.uri, mimeType, extension };
      });

      setNewPhotos((previous) => [...previous, ...chosen].slice(0, MAX_LISTING_PHOTOS));
    } catch (error) {
      Alert.alert("Galeri açılamadı", errorOf(error));
    }
  }

  // ---------------------------------------------------
  // İLAN OLUŞTURMA
  // ---------------------------------------------------

  async function createListing() {
    if (requireLogin() || !userId || busy) return;

    if (
      !newTitle.trim() ||
      !newDescription.trim() ||
      !newCity.trim() ||
      !newDistrict.trim()
    ) {
      Alert.alert(
        "Eksik bilgi",
        "Lütfen bütün alanları doldur."
      );
      return;
    }

    if (!newLocation) {
      Alert.alert("Teslim noktası", "Lütfen haritadan teslim noktasını seç.");
      return;
    }

    setBusy(true);

    const uploadedPaths: string[] = [];
    let listingCreated = false;

    try {
      if (newUrgent) {
        const { count, error: countError } = await supabase
          .from("ilanlar").select("id", {count: "exact", head: true})
          .eq("kullanici_id", userId).eq("acil_mi", true)
          .gt("acil_bitis_tarihi", new Date().toISOString())
          .in("durum", ["aktif", "onay_bekliyor"]);
        if (countError) throw countError;
        if ((count ?? 0) >= 2) {
          Alert.alert("Acil ilan sınırı", "Aynı anda en fazla 2 aktif acil ilan oluşturabilirsin.");
          return;
        }
      }
      const photoUrls: string[] = [];

      // Web sürümündeki gibi seçilen kapak fotoğrafını ilk sıraya al.
      const orderedPhotos = [...newPhotos];
      if (orderedPhotos.length > 0 && coverPhotoIndex > 0 && coverPhotoIndex < orderedPhotos.length) {
        const [cover] = orderedPhotos.splice(coverPhotoIndex, 1);
        orderedPhotos.unshift(cover);
      }
      for (let index = 0; index < orderedPhotos.length; index++) {
        const photo = orderedPhotos[index];
        const path = `${userId}/${Date.now()}-${index}-${Math.random().toString(36).slice(2, 10)}.${photo.extension}`;
        const bytes = await new ExpoFile(photo.uri).arrayBuffer();
        if (bytes.byteLength > MAX_PHOTO_BYTES) {
          throw new Error("Her ilan fotoğrafı en fazla 5 MB olabilir.");
        }

        const { error: uploadError } = await supabase.storage
          .from(LISTING_PHOTO_BUCKET)
          .upload(path, bytes, {
            contentType: photo.mimeType,
            upsert: false,
          });

        if (uploadError) throw uploadError;
        uploadedPaths.push(path);

        const { data: urlData } = supabase.storage
          .from(LISTING_PHOTO_BUCKET)
          .getPublicUrl(path);

        photoUrls.push(urlData.publicUrl);
      }

      const { error } = await supabase
        .from("ilanlar")
        .insert({
          baslik: newTitle.trim(),
          aciklama: shippingAvailable
            ? `${newDescription.trim()}\n\nTeslimat: Elden teslim veya kargo (kargo ücreti ve koşulları alıcıyla kararlaştırılır).`
            : newDescription.trim(),
          kategori: newCategory,
          sehir: newCity.trim(),
          il: newCity.trim(),
          ilce: newDistrict.trim(),
          kullanici_id: userId,
          durum: "onay_bekliyor",
          foto_url: photoUrls[0] || null,
          fotograf_url: photoUrls[0] || null,
          fotograflar: photoUrls,
          enlem: newLocation.enlem,
          boylam: newLocation.boylam,
          telefon_goster: newPhoneVisible,
          acil_mi: newUrgent,
          acil_bitis_tarihi: newUrgent
            ? new Date(Date.now() + urgentHours * 60 * 60 * 1000).toISOString()
            : null,
        });

      if (error) throw error;
      listingCreated = true;

      setNewPhotos([]);
      setCoverPhotoIndex(0);
      setNewTitle("");
      setNewDescription("");
      setNewCity("");
      setNewDistrict("");
      setNewAddress("");
      setNewLocation(null);
      setNewUrgent(false);
      setShippingAvailable(false);
      setNewPhoneVisible(false);
      setListingStep(1);
      setUrgentHours(24);

      await loadUserData();

      Alert.alert(
        "İlan gönderildi",
        "İlanın yönetici onayına gönderildi. Onaylandıktan sonra yayımlanacak."
      );

      openTab("profil");
    } catch (error) {
      // İlan oluşturulamadıysa yüklenen dosyaları temizlemeyi dene.
      if (!listingCreated && uploadedPaths.length) {
        await supabase.storage.from(LISTING_PHOTO_BUCKET).remove(uploadedPaths);
      }
      Alert.alert(
        "İlan oluşturulamadı",
        errorOf(error)
      );
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------
  // OTURUMDAN ÇIKIŞ
  // ---------------------------------------------------

  async function signOut() {
    setBusy(true);

    try {
      const { error } =
        await supabase.auth.signOut();

      if (error) throw error;

      setSession(null);
      setTab("kesfet");
      setPage("main");
      setSelectedListing(null);
    } catch (error) {
      Alert.alert(
        "Çıkış hatası",
        errorOf(error)
      );
    } finally {
      setBusy(false);
    }
  }

  // Hesap silme yalnızca doğrulanmış oturum ile Edge Function üzerinden yapılır.
  async function deleteAccountPermanently() {
    if (busy || !userId) return;
    setBusy(true);

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError || !sessionData.session) {
        throw new Error("Oturumun sona ermiş. Lütfen yeniden giriş yap.");
      }
      if (sessionData.session.user.id !== userId) {
        throw new Error("Oturum ile silinecek hesap eşleşmiyor.");
      }

      const { data, error } = await supabase.functions.invoke("hesap-sil", {
        method: "POST",
      });

      if (error || !data?.success) {
        if (data?.error === "ISLEM_DEVAM_EDIYOR") {
          throw new Error("Hesap silme işlemi devam ediyor. Lütfen bekle.");
        }
        if (data?.recoveryRequired) {
          throw new Error(
            "Silme işleminin sonucu kontrol edilmeli. Tekrar denemeden önce destek ekibiyle iletişime geç."
          );
        }
        throw new Error(
          typeof data?.error === "string"
            ? `Hesap silinemedi: ${data.error}`
            : error?.message || "Hesap silinemedi. Lütfen tekrar dene."
        );
      }

      // Sunucuda Auth hesabı silindi; yalnızca cihazdaki oturumu temizle.
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Sunucudaki silme başarılıysa oturum temizleme hatası silmeyi geri almaz.
      }
      setSession(null);
      setTab("kesfet");
      setPage("main");
      setSelectedListing(null);
      Alert.alert("Hesap silindi", "Hesabın ve ilişkili verilerin kalıcı olarak silindi.");
    } catch (error) {
      Alert.alert("Hesap silinemedi", errorOf(error));
    } finally {
      setBusy(false);
    }
  }

  function confirmDeleteAccount() {
    if (busy || !userId) return;
    Alert.alert(
      "Hesabı kalıcı olarak sil",
      "Bu işlem geri alınamaz. İlanların, profilin ve hesabına ait veriler silinir. Diğer kullanıcıların geçmiş sohbetlerinde anonimleştirilmiş mesajlar kalabilir. Devam etmek istiyor musun?",
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Devam Et",
          style: "destructive",
          onPress: () => {
            Alert.alert(
              "Son onay",
              "Hesabın kalıcı olarak silinecek. Bu işlemi onaylıyor musun?",
              [
                { text: "İptal", style: "cancel" },
                {
                  text: "Hesabımı Kalıcı Sil",
                  style: "destructive",
                  onPress: () => { void deleteAccountPermanently(); },
                },
              ]
            );
          },
        },
      ]
    );
  }

  async function markAllNotificationsRead() {
    if (!userId || busy) return;
    setBusy(true);
    try {
      const {error} = await supabase.from("bildirimler")
        .update({okundu: true}).eq("kullanici_id", userId).eq("okundu", false);
      if (error) throw error;
      setNotifications((old) => old.map((n) => ({...n, okundu: true})));
    } catch (e) {
      Alert.alert("Bildirimler güncellenemedi", errorOf(e));
    } finally {setBusy(false);}
  }

  function beginEditListing(item: Listing) {
    if (item.kullanici_id !== userId) return;
    setEditingListing(item);
    setEditTitle(item.baslik);
    setEditDescription(item.aciklama || "");
    setEditCategory(item.kategori);
    setEditPhoneVisible(item.telefon_goster === true);
    setEditExistingPhotos(photosOf(item));
    setEditNewPhotos([]);
    setEditCoverIndex(0);
  }

  async function chooseEditListingPhotos() {
    if (editBusy || !editingListing) return;
    const remaining = MAX_LISTING_PHOTOS - editExistingPhotos.length - editNewPhotos.length;
    if (remaining <= 0) {
      Alert.alert("Fotoğraf sınırı", `Bir ilanda en fazla ${MAX_LISTING_PHOTOS} fotoğraf olabilir.`);
      return;
    }
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Fotoğraf izni gerekli", "Galeriden fotoğraf seçmek için erişim izni vermelisin.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsMultipleSelection: true,
        selectionLimit: remaining, quality: 0.8, exif: false,
      });
      if (result.canceled) return;
      if (result.assets.some((asset) => typeof asset.fileSize === "number" && asset.fileSize > MAX_PHOTO_BYTES)) {
        Alert.alert("Dosya çok büyük", "Her fotoğraf en fazla 5 MB olabilir.");
        return;
      }
      const selected: SelectedPhoto[] = result.assets.map((asset) => {
        const rawExtension = (asset.fileName?.split(".").pop() || "").toLowerCase();
        const mimeType = asset.mimeType || (rawExtension === "png" ? "image/png" : "image/jpeg");
        const extension = mimeType === "image/png" ? "png" :
          mimeType === "image/webp" ? "webp" :
          mimeType === "image/heic" ? "heic" :
          mimeType === "image/heif" ? "heif" : "jpg";
        return { uri: asset.uri, mimeType, extension };
      });
      setEditNewPhotos((old) => [...old, ...selected].slice(0, remaining + old.length));
    } catch (error) {
      Alert.alert("Fotoğraf seçilemedi", errorOf(error));
    }
  }

  function removeEditPhoto(index: number) {
    if (editBusy) return;
    const existingCount = editExistingPhotos.length;
    if (index < existingCount) {
      setEditExistingPhotos((old) => old.filter((_, i) => i !== index));
    } else {
      setEditNewPhotos((old) => old.filter((_, i) => i !== index - existingCount));
    }
    setEditCoverIndex((old) => old === index ? 0 : old > index ? old - 1 : old);
  }

  async function saveListingEdit() {
    if (!editingListing || !userId || editBusy) return;
    if (editTitle.trim().length < 5 || editDescription.trim().length < 10) {
      Alert.alert("Eksik bilgi", "Başlık en az 5, açıklama en az 10 karakter olmalı.");
      return;
    }
    if (editExistingPhotos.length + editNewPhotos.length > MAX_LISTING_PHOTOS) {
      Alert.alert("Fotoğraf sınırı", "En fazla 10 fotoğraf ekleyebilirsin.");
      return;
    }
    setEditBusy(true);
    const uploadedPaths: string[] = [];
    let databaseSaved = false;
    try {
      const newUrls: string[] = [];
      for (let index = 0; index < editNewPhotos.length; index++) {
        const photo = editNewPhotos[index];
        const bytes = await new ExpoFile(photo.uri).arrayBuffer();
        if (bytes.byteLength > MAX_PHOTO_BYTES) {
          throw new Error("Her ilan fotoğrafı en fazla 5 MB olabilir.");
        }
        const path = `${userId}/${Date.now()}-edit-${index}-${Math.random().toString(36).slice(2, 10)}.${photo.extension}`;
        const { error: uploadError } = await supabase.storage
          .from(LISTING_PHOTO_BUCKET).upload(path, bytes, {
            contentType: photo.mimeType, upsert: false,
          });
        if (uploadError) throw uploadError;
        uploadedPaths.push(path);
        const { data: urlData } = supabase.storage.from(LISTING_PHOTO_BUCKET).getPublicUrl(path);
        newUrls.push(urlData.publicUrl);
      }
      const photoUrls = [...editExistingPhotos, ...newUrls];
      if (photoUrls.length && editCoverIndex > 0 && editCoverIndex < photoUrls.length) {
        const [cover] = photoUrls.splice(editCoverIndex, 1);
        photoUrls.unshift(cover);
      }
      const payload = {
        baslik: editTitle.trim(), aciklama: editDescription.trim(),
        kategori: editCategory,
        telefon_goster: editPhoneVisible,
        foto_url: photoUrls[0] || null,
        fotograf_url: photoUrls[0] || null,
        fotograflar: photoUrls,
      };
      const contentChanged =
        payload.baslik !== editingListing.baslik ||
        payload.aciklama !== (editingListing.aciklama || "") ||
        payload.kategori !== editingListing.kategori ||
        payload.telefon_goster !== editingListing.telefon_goster ||
        JSON.stringify(photoUrls) !== JSON.stringify(photosOf(editingListing));
      const { data, error } = await supabase.from("ilanlar")
        .update(payload).eq("id", editingListing.id).eq("kullanici_id", userId)
        .select("id,durum").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("İlan güncellenemedi. Yetkinizi kontrol edin.");
      databaseSaved = true;
      const updatedListing = { ...payload, durum: data.durum };
      setMyListings((old) => old.map((item) => item.id === editingListing.id ? { ...item, ...updatedListing } : item));
      setListings((old) => old.filter((item) => item.id !== editingListing.id || data.durum === "aktif").map((item) => item.id === editingListing.id ? { ...item, ...updatedListing } : item));
      setSelectedListing((old) => old?.id === editingListing.id ? { ...old, ...updatedListing } : old);
      setEditingListing(null);
      setEditExistingPhotos([]);
      setEditNewPhotos([]);
      setEditCoverIndex(0);
      Alert.alert("Kaydedildi", contentChanged && data.durum === "onay_bekliyor"
        ? "Değişiklikler kaydedildi. İlanın yayından kaldırıldı ve yeniden yönetici onayına gönderildi."
        : "İlan bilgileri kaydedildi.");
      // Eski fotoğraflar Storage'dan otomatik silinmez: mevcut Storage DELETE
      // yetkisi yoksa silme hatası oluşur; ilan üzerindeki bağlantıları kaldırılır.
    } catch (error) {
      if (!databaseSaved && uploadedPaths.length) {
        // Başarısız kayıt sonrasında yüklenen yeni dosyaları mümkünse temizle.
        await supabase.storage.from(LISTING_PHOTO_BUCKET).remove(uploadedPaths);
      }
      Alert.alert("Güncelleme başarısız", errorOf(error));
    } finally {
      setEditBusy(false);
    }
  }

  function confirmDeleteListing(item: Listing) {
    if (!userId || item.kullanici_id !== userId || busy) return;
    Alert.alert("İlanı sil", "Bu ilanı kalıcı olarak silmek istiyor musun? Bu işlem geri alınamaz.", [
      {text: "Vazgeç", style: "cancel"},
      {text: "İlanı sil", style: "destructive", onPress: () => {void (async () => {
        setBusy(true);
        try {
          const {data, error} = await supabase.from("ilanlar")
            .delete().eq("id", item.id).eq("kullanici_id", userId)
            .select("id").maybeSingle();
          if (error) throw error;
          if (!data) throw new Error("İlan silinemedi. Yetkinizi kontrol edin.");
          setMyListings((old) => old.filter((x) => x.id !== item.id));
          setListings((old) => old.filter((x) => x.id !== item.id));
          setFavoriteIds((old) => old.filter((id) => id !== item.id));
          if (selectedListing?.id === item.id) {
            setSelectedListing(null);
            setPage("main");
            setTab("profil");
          }
          Alert.alert("İlan silindi", "İlan başarıyla silindi.");
        } catch (e) {Alert.alert("İlan silinemedi", errorOf(e));}
        finally {setBusy(false);}
      })();}},
    ]);
  }

  // ---------------------------------------------------
  // FİLTRELEME
  // ---------------------------------------------------

  const filteredListings = useMemo(() => {
    const query = search
      .trim()
      .toLocaleLowerCase("tr-TR");

    const city = citySearch
      .trim()
      .toLocaleLowerCase("tr-TR");

    const district = districtSearch
      .trim()
      .toLocaleLowerCase("tr-TR");

    return listings.filter((item) => {
      const text = [
        item.baslik,
        item.aciklama,
        item.kategori,
        locationOf(item),
      ]
        .join(" ")
        .toLocaleLowerCase("tr-TR");

      const matchesCategory =
        category === "Tümü" ||
        item.kategori === category;

      const matchesCity = (
        item.il ||
        item.sehir ||
        ""
      )
        .toLocaleLowerCase("tr-TR")
        .includes(city);

      const matchesDistrict = (
        item.ilce || ""
      )
        .toLocaleLowerCase("tr-TR")
        .includes(district);

      return (
        text.includes(query) &&
        matchesCategory &&
        matchesCity &&
        matchesDistrict &&
        (!onlyUrgent || (!!item.acil_mi && !!item.acil_bitis_tarihi &&
          new Date(item.acil_bitis_tarihi).getTime() > Date.now()))
      );
    });
  }, [
    listings,
    search,
    category,
    citySearch,
    districtSearch,
    onlyUrgent,
  ]);

  const visibleListings =
    tab === "favoriler"
      ? filteredListings.filter((item) =>
          favoriteIds.includes(item.id)
        )
      : filteredListings;

  // İki sütunlu ilan akışı: her 4 ilandan sonra tam genişlikte reklam.
  // Favorilerde reklam gösterilmez.
  const feedHasFilters = !!search.trim() || category !== "Tümü" || !!citySearch || !!districtSearch || onlyUrgent;

  function resetFeedFilters() {
    setSearch("");
    setCitySearch("");
    setDistrictSearch("");
    setCategory("Tümü");
    setOnlyUrgent(false);
  }

  const feedRows = useMemo(() => {
    const rows: Array<
      | { type: "listings"; key: string; items: Listing[] }
      | { type: "ad"; key: string }
    > = [];
    for (let i = 0; i < visibleListings.length; i += 2) {
      const items = visibleListings.slice(i, i + 2);
      rows.push({ type: "listings", key: `listings-${items[0].id}`, items });
      const shown = i + items.length;
      if (tab === "kesfet" && !IS_EXPO_GO && !loading && !loadError && shown % 4 === 0) {
        rows.push({ type: "ad", key: `ad-${shown}` });
      }
    }
    return rows;
  }, [visibleListings, tab, loading, loadError]);

  const unreadCount = notifications.filter(
    (item) => !item.okundu
  ).length;
  const unreadMessageCount = messages.filter(
    (item) => item.alici_id === userId && !item.okundu
  ).length;

  // Ters FlatList: en yeni mesaj ilk elemandır ve ekranın altında görünür.
  // scrollToEnd zamanlamasına bağımlı değildir.
  const chatMessages = messages.filter(
    (item) =>
      activeConversationId
        ? item.sohbet_id === activeConversationId
        : !deletedChatMode &&
          item.ilan_id === selectedListing?.id &&
          (item.gonderen_id === chatUserId || item.alici_id === chatUserId)
  ).sort((a, b) =>
    new Date(b.olusturulma_tarihi).getTime() - new Date(a.olusturulma_tarihi).getTime()
  );
  const chatListRef = useRef<FlatList<Message>>(null);
  const currentChatKey = activeConversationId ?? `${selectedListing?.id ?? ""}:${chatUserId ?? ""}:${deletedChatMode}`;

  // Sohbet kişisi ve ilan bilgileri farklı kaynaklardan alınır.
  // Profil erişimi RLS ile kısıtlıysa web ile ortak güvenli RPC kullanılır.
  type ChatProfile = {
    ad_soyad: string | null;
    kullanici_adi: string | null;
    profil_fotografi: string | null;
  };
  const [chatProfiles, setChatProfiles] = useState<Record<string, ChatProfile>>({});
  const [chatListings, setChatListings] = useState<Record<number, Listing>>({});

  const chatParticipantIds = useMemo(() => {
    if (!userId) return [] as string[];
    const ids = messages.map(m => m.gonderen_id === userId ? m.alici_id : m.gonderen_id);
    if (chatUserId) ids.push(chatUserId);
    return Array.from(new Set(ids.filter((id): id is string => !!id && id !== userId))).sort();
  }, [userId, chatUserId, messages]);
  const chatParticipantKey = chatParticipantIds.join("|");
  const chatListingIds = useMemo(() => Array.from(new Set(messages.map(m => m.ilan_id))).sort((a,b) => a-b), [messages]);
  const chatListingKey = chatListingIds.join("|");

  useEffect(() => {
    if (!userId || !chatParticipantKey) return;
    let cancelled = false;
    const ids = chatParticipantKey.split("|");
    const fetchProfiles = async () => {
      // Doğrudan profil sorgusu başarısız olsa da RPC ile isimleri almayı dene.
      const direct = await supabase.from("profiller")
        .select("id,ad_soyad,kullanici_adi,profil_fotografi").in("id", ids);
      const profiles: Record<string, ChatProfile> = {};
      if (!direct.error) {
        for (const p of direct.data ?? []) {
          profiles[p.id] = {
            ad_soyad: p.ad_soyad ?? null,
            kullanici_adi: p.kullanici_adi ?? null,
            profil_fotografi: p.profil_fotografi ?? null,
          };
        }
      }
      const missingIds = ids.filter(id =>
        !profiles[id]?.ad_soyad?.trim() && !profiles[id]?.kullanici_adi?.trim()
      );
      if (missingIds.length) {
        const results = await Promise.all(missingIds.map(async id => {
          const { data, error } = await supabase.rpc("sohbet_kullanici_profili", { p_kullanici_id: id });
          if (error) return { id, data: null };
          const row = Array.isArray(data) ? data[0] : data;
          return { id, data: row ?? null };
        }));
        for (const { id, data } of results) {
          if (!data) continue;
          const visibleName = typeof data.gorunen_ad === "string" ? data.gorunen_ad.trim() : "";
          profiles[id] = {
            ad_soyad: visibleName || profiles[id]?.ad_soyad || null,
            kullanici_adi: profiles[id]?.kullanici_adi ?? null,
            profil_fotografi: data.profil_fotografi || profiles[id]?.profil_fotografi || null,
          };
        }
      }
      if (!cancelled) setChatProfiles(prev => ({ ...prev, ...profiles }));
    };
    void fetchProfiles();
    return () => { cancelled = true; };
  }, [userId, chatParticipantKey]);

  useEffect(() => {
    if (!userId || !chatListingKey) return;
    let cancelled = false;
    const ids = chatListingKey.split("|").map(Number).filter(Number.isFinite);
    void (async () => {
      const { data, error } = await supabase.from("ilanlar")
        .select(LISTING_COLUMNS).in("id", ids);
      if (cancelled || error || !data) return;
      const found: Record<number, Listing> = {};
      for (const listing of data as Listing[]) found[listing.id] = listing;
      setChatListings(prev => ({ ...prev, ...found }));
    })();
    return () => { cancelled = true; };
  }, [userId, chatListingKey]);

  const chatDisplayName = (id: string) => {
    const p = chatProfiles[id];
    if (!id) return "Silinmiş Kullanıcı";
    return p?.ad_soyad?.trim() || p?.kullanici_adi?.trim() || "Kullanıcı adı yüklenemedi";
  };

  const conversations = useMemo(() => {
    const result = new Map<string, Message>();

    messages.forEach((message) => {
      const other =
        message.gonderen_id === userId
          ? message.alici_id
          : message.gonderen_id;

      result.set(
        message.sohbet_id ?? `${message.ilan_id}-${other ?? "silinmis"}`,
        message
      );
    });

    return Array.from(result.values()).reverse();
  }, [messages, userId]);

  // ---------------------------------------------------
  // ÜST NAVİGASYON
  // ---------------------------------------------------

  function PageHeader({ title }: { title: string }) {
    return (
      <View style={styles.pageHeader}>
        <TouchableOpacity
          onPress={goBack}
          style={styles.backButton}
        >
          <ArrowLeft
            size={22}
            color={C.purple}
          />
        </TouchableOpacity>

        <Text style={styles.pageHeaderTitle}>
          {title}
        </Text>

        <View style={{ width: 38 }} />
      </View>
    );
  }

  // ---------------------------------------------------
  // İLAN KARTI
  // ---------------------------------------------------

  function ListingCard({ item }: { item: Listing }) {
    const photo = photoOf(item);
    const favorite = favoriteIds.includes(item.id);
    const age = feedListingAge(item.olusturulma_tarihi);
    const urgent = !!item.acil_mi && !!item.acil_bitis_tarihi &&
      new Date(item.acil_bitis_tarihi).getTime() > Date.now();

    return (
      <View style={styles.newFeedCard}>
        <TouchableOpacity
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel={`${item.baslik}, ücretsiz, ${locationOf(item)}`}
          onPress={() => openListing(item)}
          style={styles.newFeedCardTap}
        >
          <View style={styles.newFeedImage}>
            {photo ? (
              <Image source={{ uri: photo }} style={styles.listingImage as ImageStyle} resizeMode="cover" />
            ) : (
              <Package size={38} color={F.muted} strokeWidth={1.5} />
            )}
            {urgent && (
              <View style={styles.newFeedUrgentBadge}>
                <Zap size={11} color="#9A4100" />
                <Text style={styles.newFeedUrgentText}>Acil</Text>
              </View>
            )}
          </View>
          <View style={styles.newFeedCardInfo}>
            <Text style={styles.newFeedCardTitle} numberOfLines={1}>{item.baslik}</Text>
            <View style={styles.newFeedFreeBadge}>
              <Text style={styles.newFeedFreeText}>Ücretsiz</Text>
            </View>
            <View style={styles.newFeedMeta}>
              <View style={styles.newFeedLocation}>
                <MapPin size={12} color={F.muted} strokeWidth={1.8} />
                <Text style={styles.newFeedMetaText} numberOfLines={1}>{item.ilce || item.il || item.sehir || "Konum yok"}</Text>
              </View>
              {!!age && (
                <View style={styles.newFeedAge}>
                  <Clock3 size={11} color={F.muted} strokeWidth={1.8} />
                  <Text style={styles.newFeedMetaText} numberOfLines={1}>{age}</Text>
                </View>
              )}
            </View>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={favorite ? "Favorilerden çıkar" : "Favorilere ekle"}
          accessibilityState={{ selected: favorite }}
          style={styles.newFeedFavorite}
          onPress={() => toggleFavorite(item)}
        >
          <Heart size={20} color={favorite ? F.orange : F.ink}
            fill={favorite ? F.orange : "none"} strokeWidth={1.9} />
        </TouchableOpacity>
      </View>
    );
  }

  // ===================================================
  // GİRİŞ EKRANI
  // ===================================================

  const startupChecking = authLoading || Boolean(
    userId && (
      sozlesmeKontrol?.userId !== userId ||
      (sozlesmeKontrol.status === "complete" && profileCheck?.userId !== userId)
    )
  );

  const [startupSlow, setStartupSlow] = useState(false);

  useEffect(() => {
    setStartupSlow(false);
    if (!startupChecking) return;
    const timer = setTimeout(() => setStartupSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [startupChecking, userId]);

  if (startupChecking && (!startupSlow || authLoading)) {
    return (
      <SafeAreaView style={{
        flex: 1,
        backgroundColor: C.white,
        alignItems: "center",
        justifyContent: "center",
        padding: 24
      }}>
        <StatusBar barStyle="dark-content" />
        <Text style={{
          fontSize: 30,
          fontWeight: "900",
          color: C.purple
        }}>
          Paylaş <Text style={{ color: C.orange }}>Gitsin</Text>
        </Text>
        <ActivityIndicator
          color={C.purple}
          size="small"
          style={{ marginTop: 24 }}
        />
        <Text style={{ color: C.muted, marginTop: 12 }}>
          {startupSlow ? "Bağlantı kontrol ediliyor..." : "Yükleniyor..."}
        </Text>
      </SafeAreaView>
    );
  }

if (
  userId &&
  (
    sozlesmeKontrol?.userId !== userId ||
    sozlesmeKontrol.status !== "complete"
  )
) {
  const sozlesmeGerekli =
    sozlesmeKontrol?.userId === userId &&
    sozlesmeKontrol.status === "required";

  const sozlesmeHatasi =
    sozlesmeKontrol?.userId === userId &&
    sozlesmeKontrol.status === "error";

  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        padding: 24,
        backgroundColor: "#FAF7FF",
      }}
    >
      <Text style={{
        fontSize: 34,
        fontWeight: "900",
        color: "#6D28D9",
        textAlign: "center",
        marginBottom: 32,
      }}>
        Paylaş <Text style={{ color: "#F97316" }}>Gitsin</Text>
      </Text>

      <View style={{
        backgroundColor: "#FFFFFF",
        borderRadius: 24,
        padding: 24,
        borderWidth: 1,
        borderColor: "#E9D5FF",
      }}>

        {sozlesmeGerekli ? (
          <>
            <Text style={{
              fontSize: 24,
              fontWeight: "800",
              color: "#20172E",
              textAlign: "center",
            }}>
              Sözleşme ve bilgilendirme
            </Text>

            <Text style={{
              color: "#746A80",
              textAlign: "center",
              marginVertical: 20,
              lineHeight: 22,
            }}>
              Paylaş Gitsin üyeliği için 18 yaşını doldurmuş olman gerekmektedir. Devam etmeden önce aşağıdaki belgeleri incele.
            </Text>

            {[
              {
                baslik: "Kullanıcı Sözleşmesi",
                yol: "/hukuki/2026-12-05/kullanici-sozlesmesi",
              },
              {
                baslik: "Gizlilik Politikası",
                yol: "/hukuki/2026-12-05/gizlilik-politikasi",
              },
              {
                baslik: "KVKK Aydınlatma Metni",
                yol: "/hukuki/2026-12-05/kvkk",
              },
            ].map((belge) => (
              <TouchableOpacity
                key={belge.yol}
                onPress={async () => {
                  try {
                    await SozlesmeWebBrowser.openBrowserAsync(
                      "https://paylasgitsin.tr" + belge.yol
                    );
                  } catch {
                    Alert.alert(
                      "Bağlantı açılamadı",
                      "Lütfen tekrar dene."
                    );
                  }
                }}
                style={{
                  padding: 16,
                  borderWidth: 1,
                  borderColor: "#DDD6FE",
                  borderRadius: 12,
                  marginBottom: 12,
                }}
              >
                <Text style={{
                  color: "#6D28D9",
                  fontWeight: "700",
                  fontSize: 15,
                }}>
                  {belge.baslik} ↗
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              disabled={sozlesmeSaving}
              accessibilityRole="checkbox"
              accessibilityState={{
                checked: yasOnayi,
              }}
              onPress={() => setYasOnayi(v => !v)}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                marginVertical: 20,
              }}
            >
              <View style={{
                width: 24,
                height: 24,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: "#6D28D9",
                backgroundColor: yasOnayi
                  ? "#6D28D9"
                  : "#FFFFFF",
                alignItems: "center",
                justifyContent: "center",
                marginRight: 12,
              }}>
                {yasOnayi && (
                  <Text style={{
                    color: "#FFFFFF",
                    fontWeight: "800",
                  }}>
                    ✓
                  </Text>
                )}
              </View>

              <Text style={{
                flex: 1,
                color: "#40364D",
                fontSize: 14,
                lineHeight: 21,
              }}>
                18 yaşımı doldurduğumu beyan ediyorum.
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={sozlesmeSaving}
              accessibilityRole="checkbox"
              accessibilityState={{
                checked: sozlesmeKabul,
              }}
              onPress={() => setSozlesmeKabul(v => !v)}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                marginVertical: 20,
              }}
            >
              <View style={{
                width: 24,
                height: 24,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: "#6D28D9",
                backgroundColor: sozlesmeKabul
                  ? "#6D28D9"
                  : "#FFFFFF",
                alignItems: "center",
                justifyContent: "center",
                marginRight: 12,
              }}>
                {sozlesmeKabul && (
                  <Text style={{
                    color: "#FFFFFF",
                    fontWeight: "800",
                  }}>
                    ✓
                  </Text>
                )}
              </View>

              <Text style={{
                flex: 1,
                color: "#40364D",
                fontSize: 14,
                lineHeight: 21,
              }}>
                Kullanıcı Sözleşmesi'ni okudum ve kabul
                ediyorum. Gizlilik Politikası ve KVKK
                Aydınlatma Metni'ni inceledim.
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={!sozlesmeKabul || !yasOnayi || sozlesmeSaving}
              onPress={sozlesmeyiKaydet}
              style={{
                backgroundColor:
                  sozlesmeKabul && yasOnayi && !sozlesmeSaving
                    ? "#6D28D9"
                    : "#C4B5DC",
                padding: 17,
                borderRadius: 14,
                alignItems: "center",
              }}
            >
              <Text style={{
                color: "#FFFFFF",
                fontSize: 16,
                fontWeight: "800",
              }}>
                {sozlesmeSaving
                  ? "Kaydediliyor..."
                  : "Onayla ve devam et"}
              </Text>
            </TouchableOpacity>
          </>
        ) : sozlesmeHatasi ? (
          <>
            <Text style={{
              textAlign: "center",
              fontSize: 17,
              color: "#40364D",
              marginBottom: 20,
            }}>
              Sözleşme bilgileri kontrol edilemedi.
            </Text>

            <TouchableOpacity
              onPress={() => setSozlesmeRetry(v => v + 1)}
              style={{
                backgroundColor: "#6D28D9",
                padding: 16,
                borderRadius: 12,
                alignItems: "center",
              }}
            >
              <Text style={{
                color: "#FFFFFF",
                fontWeight: "700",
              }}>
                Tekrar dene
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <Text style={{
            textAlign: "center",
            color: "#746A80",
            fontSize: 16,
          }}>
            Sözleşme bilgileri kontrol ediliyor...
          </Text>
        )}

        <TouchableOpacity
          disabled={sozlesmeSaving || busy}
          onPress={signOut}
          style={{
            padding: 16,
            alignItems: "center",
            marginTop: 12,
          }}
        >
          <Text style={{
            color: "#746A80",
            fontSize: 16,
            fontWeight: "600",
          }}>
            Çıkış yap
          </Text>
        </TouchableOpacity>

      </View>
          <TouchableOpacity
        disabled={busy || sozlesmeSaving}
        onPress={confirmDeleteAccount}
        accessibilityRole="button"
        style={{
          marginTop: 18,
          padding: 14,
          opacity: busy || sozlesmeSaving ? 0.5 : 1
        }}
      >
        <Text style={{
          color: "#DC2626",
          textAlign: "center",
          fontWeight: "700"
        }}>
          {busy ? "İşlem yapılıyor..." : "Hesabımı Kalıcı Sil"}
        </Text>
      </TouchableOpacity>
<TouchableOpacity
        onPress={async () => {
          try {
            await SozlesmeWebBrowser.openBrowserAsync(
              "https://paylasgitsin.tr/destek"
            );
          } catch {
            Alert.alert("Hata", "Destek sayfası açılamadı.");
          }
        }}
        accessibilityRole="button"
        style={{ padding: 14, marginTop: 8 }}
      >
        <Text style={{
          color: "#7C3AED",
          textAlign: "center",
          fontWeight: "700"
        }}>
          Destek ve İletişim
        </Text>
      </TouchableOpacity>
</ScrollView>
  );
}

if (
  userId &&
  profileCheck?.userId === userId &&
  profileCheck.status === "required"
) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        padding: 24,
        backgroundColor: "#FAF7FF",
      }}
    >
      <Text style={{
        fontSize: 34,
        fontWeight: "900",
        color: "#6D28D9",
        textAlign: "center",
        marginBottom: 30,
      }}>
        Paylaş <Text style={{ color: "#F97316" }}>Gitsin</Text>
      </Text>

      <View style={{
        backgroundColor: "#FFFFFF",
        borderRadius: 24,
        padding: 24,
        borderWidth: 1,
        borderColor: "#EDE5FF",
      }}>
        <Text style={{
          fontSize: 24,
          fontWeight: "800",
          color: "#20172E",
          textAlign: "center",
        }}>
          Profilini tamamla
        </Text>

        <Text style={{
          color: "#746A80",
          textAlign: "center",
          marginTop: 12,
          marginBottom: 28,
          lineHeight: 21,
        }}>
          Paylaş Gitsin'e hoş geldin!
          Devam etmek için profil bilgilerini tamamla.
        </Text>

        <Text style={{
          fontWeight: "700",
          marginBottom: 8,
          color: "#352846",
        }}>
          Ad soyad *
        </Text>

        <TextInput
          value={profile.ad_soyad}
          onChangeText={v =>
            setProfile(old => ({ ...old, ad_soyad: v }))
          }
          placeholder="Adın ve soyadın"
          placeholderTextColor="#A49AAF"
          autoCapitalize="words"
          maxLength={120}
          style={{
            borderWidth: 1,
            borderColor: "#E5DEEF",
            borderRadius: 12,
            padding: 15,
            color: "#20172E",
            marginBottom: 20,
          }}
        />

        <Text style={{
          fontWeight: "700",
          marginBottom: 8,
          color: "#352846",
        }}>
          Kullanıcı adı *
        </Text>

        <TextInput
          value={profile.kullanici_adi}
          onChangeText={v =>
            setProfile(old => ({ ...old, kullanici_adi: v }))
          }
          placeholder="Kullanıcı adın"
          placeholderTextColor="#A49AAF"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={30}
          style={{
            borderWidth: 1,
            borderColor: "#E5DEEF",
            borderRadius: 12,
            padding: 15,
            color: "#20172E",
            marginBottom: 24,
          }}
        />

        <TouchableOpacity
          disabled={profileSaving}
          
onPress={async () => {
  if (!userId || profileSaving) return;

  const adSoyad = profile.ad_soyad.trim();
  const kullaniciAdi = profile.kullanici_adi.trim();

  if (adSoyad.length < 3) {
    Alert.alert(
      "Ad soyad",
      "Lütfen geçerli bir ad soyad gir."
    );
    return;
  }

  if (!/^[a-zA-Z0-9_]{3,30}$/.test(kullaniciAdi)) {
    Alert.alert(
      "Kullanıcı adı",
      "Kullanıcı adı 3-30 karakter olmalı. Harf, rakam ve alt çizgi kullanabilirsin."
    );
    return;
  }

  setProfileSaving(true);

  try {
    
const { data: existingProfile, error: checkError } =
  await supabase
    .from("profiller")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

if (checkError) throw checkError;

const result = existingProfile
  ? await supabase
      .from("profiller")
      .update({
        ad_soyad: adSoyad,
        kullanici_adi: kullaniciAdi,
      })
      .eq("id", userId)
      .select("id")
      .single()
  : await supabase
      .from("profiller")
      .insert({
        id: userId,
        ad_soyad: adSoyad,
        kullanici_adi: kullaniciAdi,
      })
      .select("id")
      .single();

const { error } = result;


    if (error) {
      if (error.code === "23505") {
        Alert.alert(
          "Kullanıcı adı",
          "Bu kullanıcı adı zaten kullanılıyor."
        );
        return;
      }

      throw error;
    }

    setProfileCheckRetry(v => v + 1);

  } catch (error) {
    Alert.alert(
      "Profil kaydedilemedi",
      errorOf(error)
    );
  } finally {
    setProfileSaving(false);
  }
}}

          style={{
            backgroundColor: "#6D28D9",
            borderRadius: 13,
            padding: 17,
            alignItems: "center",
          }}
        >
          <Text style={{
            color: "#FFFFFF",
            fontWeight: "800",
            fontSize: 16,
          }}>
            Kaydet ve devam et
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={async () => {
            const { error } = await supabase.auth.signOut();
            if (error) {
              Alert.alert("Çıkış yapılamadı", error.message);
            }
          }}
          style={{
            padding: 16,
            alignItems: "center",
            marginTop: 10,
          }}
        >
          <Text style={{
            color: "#746A80",
            fontWeight: "600",
          }}>
            Çıkış yap
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

 

if (
  userId &&
  (
    profileCheck?.userId !== userId ||
    profileCheck.status === "error"
  )
) {
  return (
    <View style={{
      flex: 1,
      backgroundColor: "#FAF7FF",
      justifyContent: "center",
      alignItems: "center",
      padding: 24,
    }}>
      {profileCheck?.userId === userId &&
      profileCheck.status === "error" ? (
        <>
          <Text style={{ fontSize: 17, marginBottom: 20 }}>
            Profil bilgileri kontrol edilemedi.
          </Text>

          <TouchableOpacity
            onPress={() => setProfileCheckRetry(v => v + 1)}
            style={{
              backgroundColor: "#6D28D9",
              padding: 15,
              borderRadius: 12,
            }}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
              Tekrar dene
            </Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color="#6D28D9" />
          <Text style={{ marginTop: 15, color: "#746A80" }}>
            Profil bilgilerin kontrol ediliyor...
          </Text>
        </>
      )}
    </View>
  );
}
if (authOpen) {
    return (
      <AuthScreen
        onClose={() => {
          setAuthOpen(false);

          if (!session) {
            setTab("kesfet");
            setPage("main");
          }
        }}
      />
    );
  }

  // ===================================================
  // İLAN DETAYI
  // ===================================================

  if (page === "detail" && selectedListing) {
    const item = selectedListing;
    const photo = photoOf(item);
    const favorite = favoriteIds.includes(item.id);
    const isOwner =
      !!userId && item.kullanici_id === userId;

    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar barStyle="dark-content" />

        <PageHeader title="İlan Detayı" />

        <ScrollView
          contentContainerStyle={styles.detailContent}
          showsVerticalScrollIndicator={false}
        >
          <ListingPhotoGallery item={item} />

          <View style={styles.detailBadges}>
            <View style={styles.detailStatusPill}>
              <CheckCircle2 size={14} color={C.green} />
              <Text style={styles.detailStatusText}>
                {item.durum === "teslim_edildi" ? "TESLİM EDİLDİ" :
                  item.durum === "aktif" ? "PAYLAŞIMDA" :
                  item.durum.replace(/_/g, " ").toLocaleUpperCase("tr-TR")}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.detailHeart}
              onPress={() => toggleFavorite(item)}
              accessibilityLabel={favorite ? "Favorilerimden çıkar" : "Favorilere ekle"}
            >
              <Heart size={22} color={favorite ? "#E54867" : C.purple}
                fill={favorite ? "#E54867" : "none"} />
            </TouchableOpacity>
          </View>

          <View style={styles.detailCategoryLine}>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryPillText}>{item.kategori || "Diğer"}</Text>
            </View>
            <View style={styles.greenBadge}>
              <Gift size={14} color={C.green} />
              <Text style={styles.greenBadgeText}>TAMAMEN ÜCRETSİZ</Text>
            </View>
          </View>

          <Text style={styles.detailTitle}>{item.baslik}</Text>

          <View style={styles.detailMetaRow}>
            <View style={styles.detailMetaItem}>
              <Hash size={14} color={C.muted} />
              <Text style={styles.detailMetaText}>İlan No: {item.id}</Text>
            </View>
            {!!item.olusturulma_tarihi && (
              <View style={styles.detailMetaItem}>
                <CalendarDays size={14} color={C.muted} />
                <Text style={styles.detailMetaText}>{dateOf(item.olusturulma_tarihi)}</Text>
              </View>
            )}
          </View>

          <View style={styles.detailLocation}>
            <MapPin size={17} color={C.muted} />
            <Text style={styles.detailLocationText}>{locationOf(item)}</Text>
          </View>

          {typeof item.enlem === "number" && typeof item.boylam === "number" && (
            <View style={styles.deliverySection}>
              <Text style={styles.sectionTitle}>Teslim noktası</Text>
              <DeliveryMap readOnly value={{enlem: item.enlem, boylam: item.boylam}} />
              <TouchableOpacity style={styles.mapDirectionsButton}
                onPress={() => {
                  const url = `https://www.google.com/maps/dir/?api=1&destination=${item.enlem},${item.boylam}`;
                  void Linking.openURL(url).catch(() =>
                    Alert.alert("Harita açılamadı", "Harita uygulaması açılamıyor."));
                }}>
                <Navigation size={17} color={C.white} />
                <Text style={styles.mapDirectionsText}>Yol tarifi al</Text>
              </TouchableOpacity>
            </View>
          )}
          {!!item.acil_mi && !!item.acil_bitis_tarihi &&
            new Date(item.acil_bitis_tarihi).getTime() > Date.now() && (
              <View style={styles.urgentActiveBanner}>
                <Zap size={18} color={C.orange} />
                <Text style={styles.urgentActiveText}>ACİL PAYLAŞIM • Süreli ilan</Text>
              </View>
            )}

          <TouchableOpacity
            style={styles.detailShareButton}
            accessibilityLabel="İlanı paylaş"
            onPress={async () => {
              try {
                await Share.share({
                  message: `Paylaş Gitsin'de ücretsiz bir ürün: ${item.baslik}\nKonum: ${locationOf(item)}\nİlan No: ${item.id}`,
                  title: item.baslik,
                });
              } catch {
                Alert.alert("Paylaşılamadı", "Paylaşım ekranı açılamadı. Tekrar dene.");
              }
            }}
          >
            <Share2 size={17} color={C.purple} />
            <Text style={styles.detailShareText}>İlanı Paylaş</Text>
          </TouchableOpacity>

          <View style={styles.divider} />
          <Text style={styles.sectionTitle}>Ürün açıklaması</Text>
          <Text style={styles.description}>
            {item.aciklama || "Bu ilan için açıklama eklenmemiş."}
          </Text>

          <View style={styles.detailFreeCard}>
            <Text style={styles.detailFreeEyebrow}>PAYLAŞ GİTSİN</Text>
            <Text style={styles.detailFreeTitle}>Bu ürün ücretsiz paylaşılıyor</Text>
            <Text style={styles.detailFreeSubtitle}>
              Ürünle ilgili soruların için ilan sahibiyle iletişime geçebilirsin.
            </Text>
          </View>

          {!!item.kullanici_id && (
            <TouchableOpacity style={styles.publicOwnerLink}
              onPress={() => { void openPublicProfile(item.kullanici_id!); }}>
              <View style={styles.publicOwnerIcon}>
                <UserRound size={22} color={C.purple} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.publicOwnerTitle}>İlan sahibinin profili</Text>
                <Text style={styles.publicOwnerSub}>Diğer ilanlarını ve profilini gör</Text>
              </View>
              <ChevronRight size={18} color={C.purple} />
            </TouchableOpacity>
          )}

          {isOwner && (
            <View style={styles.ownerManageCard}>
              <Text style={styles.ownerManageHeading}>İlan yönetimi</Text>
              <Text style={styles.ownerManageSub}>
                Durum: {item.durum.replace(/_/g, " ")}
              </Text>
              <View style={styles.ownerManageRow}>
                <TouchableOpacity style={styles.ownerEditButton}
                  onPress={() => beginEditListing(item)}>
                  <Text style={styles.ownerEditText}>İlanı düzenle</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.ownerDeleteButton}
                  disabled={busy} onPress={() => confirmDeleteListing(item)}>
                  <Text style={styles.ownerDeleteText}>İlanı sil</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {isOwner ? (
            <View style={styles.noticeBox}>
              <Info
                size={19}
                color={C.purple}
              />

              <Text style={styles.noticeText}>
                Bu ilan sana ait. Gelen mesajları
                Mesajlar bölümünden takip edebilirsin.
              </Text>
            </View>
          ) : (
            <>
              <ActionButton
                title={
                  busy
                    ? "İşlem yapılıyor..."
                    : "Ürünü Talep Et"
                }
                Icon={Gift}
                kind="orange"
                disabled={busy}
                onPress={() => requestListing(item)}
              />

              {item.telefon_goster === true && !!userId && (
                <View style={{ marginTop: 12, marginBottom: 8 }}>
                  {revealedPhone ? (
                    <TouchableOpacity style={{ padding: 15, borderRadius: 14, backgroundColor: C.purpleSoft, alignItems: "center" }}
                      onPress={() => { void Linking.openURL(`tel:${revealedPhone.replace(/[^+\d]/g, "")}`); }}>
                      <Text style={{ color: C.purple, fontWeight: "800" }}>📞 {revealedPhone}</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity disabled={phoneRevealBusy} onPress={() => { void revealListingPhone(item); }}
                      style={{ padding: 15, borderRadius: 14, backgroundColor: C.purple, alignItems: "center", opacity: phoneRevealBusy ? 0.6 : 1 }}>
                      <Text style={{ color: C.white, fontWeight: "800" }}>{phoneRevealBusy ? "Telefon getiriliyor..." : "📞 Telefon Numarasını Göster"}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
              <ActionButton
                title="İlan Sahibine Mesaj Gönder"
                Icon={MessageCircle}
                onPress={() => {
                  if (blockStatus?.loading || blockStatus?.eitherBlocked || blockStatus?.user !== item.kullanici_id) {
                    Alert.alert("Mesajlaşma", "Engel durumu nedeniyle mesajlaşma şu anda kullanılamıyor.");
                    return;
                  }
                  openChat(item);
                }}
              />
            </>
          )}

          <ActionButton
            title={favorite ? "Favorilerimden Çıkar" : "Favorilerime Ekle"}
            Icon={Heart}
            kind="light"
            onPress={() => toggleFavorite(item)}
          />

          {!isOwner && (
            <View style={styles.moderationPanel}>
              <Text style={styles.moderationTitle}>Güvenlik ve bildirim</Text>
              <TouchableOpacity style={styles.moderationButton}
                onPress={() => { if (!requireLogin()) setReportOpen(true); }}>
                <Flag size={17} color={C.red} />
                <Text style={styles.moderationRed}>İlanı şikâyet et</Text>
                <ChevronRight size={16} color={C.muted} />
              </TouchableOpacity>
              {!!item.kullanici_id && (
                <TouchableOpacity style={styles.moderationButton}
                  disabled={blockBusy || blockStatus?.loading}
                  onPress={() => { if (item.kullanici_id) void changeBlock(item.kullanici_id); }}>
                  <Ban size={17} color={C.purple} />
                  <Text style={styles.moderationText}>
                    {blockStatus?.loading || blockBusy
                      ? "Engel durumu kontrol ediliyor..."
                      : blockStatus?.blocked ? "Kullanıcının engelini kaldır" : "Kullanıcıyı engelle"}
                  </Text>
                  <ChevronRight size={16} color={C.muted} />
                </TouchableOpacity>
              )}
            </View>
          )}

          <Modal visible={reportOpen} transparent animationType="slide"
            onRequestClose={() => setReportOpen(false)}>
            <View style={styles.reportBackdrop}>
              <View style={styles.reportSheet}>
                <View style={styles.reportHeader}>
                  <Text style={styles.reportTitle}>İlanı şikâyet et</Text>
                  <TouchableOpacity onPress={() => setReportOpen(false)}>
                    <X size={22} color={C.ink} />
                  </TouchableOpacity>
                </View>
                <ScrollView keyboardShouldPersistTaps="handled">
                  <Text style={styles.reportHint}>Şikâyet nedenini seç</Text>
                  {[
                    "Sahte veya yanıltıcı ilan",
                    "Ücret talep ediliyor",
                    "Uygunsuz içerik",
                    "Yasaklı ürün",
                    "Diğer",
                  ].map((reason) => (
                    <TouchableOpacity key={reason}
                      onPress={() => setReportReason(reason)}
                      style={[styles.reportReason,
                        reportReason === reason && styles.reportReasonActive]}>
                      <Text style={styles.reportReasonText}>{reason}</Text>
                      {reportReason === reason && <Check size={18} color={C.purple} />}
                    </TouchableOpacity>
                  ))}
                  <TextInput
                    style={styles.reportInput}
                    placeholder="Açıklama (isteğe bağlı)"
                    placeholderTextColor={C.muted}
                    value={reportExplanation}
                    onChangeText={(v) => setReportExplanation(v.slice(0, 1000))}
                    multiline
                    maxLength={1000}
                    textAlignVertical="top"
                  />
                  <ActionButton title={reportBusy ? "Gönderiliyor..." : "Şikâyeti Gönder"}
                    Icon={Flag} kind="orange"
                    disabled={reportBusy || !reportReason}
                    onPress={() => { void submitListingReport(item); }} />
                </ScrollView>
              </View>
            </View>
          </Modal>

          <View style={styles.safetyBox}>
            <ShieldCheck size={23} color={C.purple} />
            <View style={{ flex: 1 }}>
              <Text style={styles.detailSafetyTitle}>Güvenli paylaşım</Text>
              <Text style={styles.safetyText}>
                Paylaş Gitsin'de ürünler ücretsizdir. Kişisel bilgilerini
                paylaşırken dikkatli ol; para isteyen veya şüpheli davranan
                kullanıcılara karşı tedbirli ol.
              </Text>
            </View>
          </View>
        </ScrollView>

        {/* Sabit ilan detay reklamı: Expo Go'da gizli. */}
        {!IS_EXPO_GO && (
          <SafeBannerAd context="İlan detay reklamı:" />
        )}
                <Modal visible={!!safetyReport} transparent animationType="slide"
            onRequestClose={() => { if (!safetyBusy) setSafetyReport(null); }}>
            <View style={styles.reportBackdrop}>
              <View style={styles.reportSheet}>
                <View style={styles.reportHeader}>
                  <Text style={styles.reportTitle}>
                    {safetyReport?.tur === "mesaj" ? "Mesajı şikâyet et" : "Kullanıcıyı şikâyet et"}
                  </Text>
                  <TouchableOpacity onPress={() => { if (!safetyBusy) setSafetyReport(null); }}>
                    <X size={22} color={C.ink} />
                  </TouchableOpacity>
                </View>
                <ScrollView keyboardShouldPersistTaps="handled">
                  {!!safetyReport?.mesajMetni && (
                    <Text style={styles.reportHint} numberOfLines={3}>
                      Mesaj: {safetyReport.mesajMetni}
                    </Text>
                  )}
                  {[
                    ["hakaret", "Hakaret veya küfür"],
                    ["taciz", "Taciz veya tehdit"],
                    ["dolandiricilik", "Dolandırıcılık"],
                    ["spam", "Spam veya reklam"],
                    ["uygunsuz_icerik", "Uygunsuz içerik"],
                    ["diger", "Diğer"],
                  ].map(([value, label]) => (
                    <TouchableOpacity key={value}
                      style={[styles.reportReason, safetyReason === value && styles.reportReasonActive]}
                      onPress={() => setSafetyReason(value)}>
                      <Text style={styles.reportReasonText}>{label}</Text>
                      {safetyReason === value && <Check size={18} color={C.purple} />}
                    </TouchableOpacity>
                  ))}
                  <TextInput style={styles.reportInput} multiline maxLength={1000}
                    placeholder="Açıklama (isteğe bağlı)"
                    placeholderTextColor={C.muted}
                    value={safetyExplanation} onChangeText={setSafetyExplanation}
                    textAlignVertical="top" />
                  <ActionButton title={safetyBusy ? "Gönderiliyor..." : "Şikâyeti Gönder"}
                    Icon={Flag} kind="orange"
                    disabled={!safetyReason || safetyBusy}
                    onPress={() => { void submitSafetyReport(); }} />
                </ScrollView>
              </View>
            </View>
          </Modal>

        <Modal visible={!!editingListing} transparent animationType="slide"
          onRequestClose={() => { if (!editBusy) setEditingListing(null); }}>
          <View style={styles.reportBackdrop}>
            <View style={[styles.reportSheet, { maxHeight: "93%" }]}>
              <View style={styles.reportHeader}>
                <Text style={styles.reportTitle}>İlanı düzenle</Text>
                <TouchableOpacity disabled={editBusy} onPress={() => setEditingListing(null)}>
                  <X size={22} color={C.ink} />
                </TouchableOpacity>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={styles.profileEditLabel}>İlan başlığı</Text>
                <TextInput style={styles.editInput} value={editTitle}
                  onChangeText={setEditTitle} maxLength={120} editable={!editBusy} />
                <Text style={styles.profileEditLabel}>Açıklama</Text>
                <TextInput style={[styles.editInput, { minHeight: 100 }]}
                  multiline value={editDescription} onChangeText={setEditDescription}
                  maxLength={3000} editable={!editBusy} />
                <View style={{ backgroundColor: C.purpleSoft, borderRadius: 14, padding: 14, marginVertical: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ color: C.ink, fontWeight: "800", flex: 1 }}>📞 Telefon Numaramı Göster</Text>
                    <Switch value={editPhoneVisible} onValueChange={setEditPhoneVisible} disabled={editBusy} trackColor={{ true: C.purple }} />
                  </View>
                  <Text style={{ color: C.muted, fontSize: 12, marginTop: 7 }}>Profil iznin ve ilan iznin açık olduğunda yalnızca uygun kullanıcılara gösterilir.</Text>
                </View>
                <Text style={styles.profileEditLabel}>Kategori</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 18 }}>
                  {categories.filter((c) => c.label !== "Tümü").map((c) => (
                    <TouchableOpacity key={c.label} style={[
                      styles.editCategoryChip,
                      editCategory === c.label && styles.urgentChoiceActive]}
                      disabled={editBusy} onPress={() => setEditCategory(c.label)}>
                      <Text style={styles.urgentChoiceText}>{c.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <Text style={styles.profileEditLabel}>
                  Fotoğraflar ({editExistingPhotos.length + editNewPhotos.length}/{MAX_LISTING_PHOTOS})
                </Text>
                <Text style={{ color: C.muted, fontSize: 12, marginBottom: 12 }}>
                  En fazla 10 fotoğraf, fotoğraf başına 5 MB. Fotoğrafa dokunarak kapak seçebilirsin.
                </Text>
                <TouchableOpacity style={styles.photoPickerButton}
                  disabled={editBusy || editExistingPhotos.length + editNewPhotos.length >= MAX_LISTING_PHOTOS}
                  onPress={() => { void chooseEditListingPhotos(); }}>
                  <ImagePlus size={21} color={C.purple} />
                  <Text style={styles.photoPickerText}>Fotoğraf ekle / yenile</Text>
                  <Text style={styles.photoCounter}>
                    {editExistingPhotos.length + editNewPhotos.length}/{MAX_LISTING_PHOTOS}
                  </Text>
                </TouchableOpacity>
                {(editExistingPhotos.length + editNewPhotos.length) > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}
                    style={[styles.photoPreviewScroll, { marginBottom: 18 }]}>
                    {[
                      ...editExistingPhotos.map((uri) => ({ uri })),
                      ...editNewPhotos.map((photo) => ({ uri: photo.uri })),
                    ].map((photo, index) => (
                      <View key={`${photo.uri}-${index}`} style={styles.photoPreviewWrap}>
                        <Image source={{ uri: photo.uri }} style={styles.photoPreview as ImageStyle} />
                        {editCoverIndex === index && (
                          <View style={styles.photoCoverBadge}>
                            <Text style={styles.photoCoverBadgeText}>KAPAK</Text>
                          </View>
                        )}
                        <TouchableOpacity accessibilityLabel="Fotoğrafı kaldır"
                          style={styles.photoRemoveButton} disabled={editBusy}
                          onPress={() => removeEditPhoto(index)}>
                          <X size={15} color={C.white} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.photoCoverButton,
                            editCoverIndex === index && styles.photoCoverButtonActive]}
                          disabled={editBusy} onPress={() => setEditCoverIndex(index)}>
                          <Text style={[styles.photoCoverButtonText,
                            editCoverIndex === index && styles.photoCoverButtonTextActive]}>
                            {editCoverIndex === index ? "Kapak seçildi" : "Kapak yap"}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                ) : (
                  <Text style={{ color: C.muted, marginBottom: 18 }}>
                    Henüz fotoğraf yok. Galeriden fotoğraf ekleyebilirsin.
                  </Text>
                )}
                <TouchableOpacity style={styles.mapDirectionsButton}
                  disabled={editBusy} onPress={() => { void saveListingEdit(); }}>
                  <Save size={18} color={C.white} />
                  <Text style={styles.mapDirectionsText}>
                    {editBusy ? "Kaydediliyor..." : "Değişiklikleri kaydet"}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </Modal>
</SafeAreaView>
    );
  }

  // ===================================================
  // SOHBET EKRANI
  // ===================================================

  if (page === "publicProfile" && publicProfileId) {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar barStyle="dark-content" />
        <PageHeader title="Kullanıcı Profili" />
        <ScrollView contentContainerStyle={styles.pageContent}>
          {publicProfileBusy ? (
            <ActivityIndicator size="large" color={C.purple} style={{ marginTop: 45 }} />
          ) : publicProfileError ? (
            <View style={styles.profileEditCard}>
              <Text style={styles.profileEditTitle}>Profil yüklenemedi</Text>
              <Text style={styles.profileEditHint}>{publicProfileError}</Text>
            </View>
          ) : (
            <>
              <View style={styles.publicProfileCard}>
                <View style={styles.publicAvatar}>
                  {publicProfile?.profil_fotografi ? (
                    <Image source={{ uri: publicProfile.profil_fotografi }}
                      style={styles.publicAvatarImage as ImageStyle} />
                  ) : <UserRound size={40} color={C.purple} />}
                </View>
                <Text style={styles.publicName}>
                  {publicProfile?.gorunen_ad || "Paylaş Gitsin kullanıcısı"}
                </Text>
                <Text style={styles.publicCount}>
                  {publicListings.length} yayındaki ilan
                </Text>
                <TouchableOpacity style={styles.publicReportButton}
                  onPress={() => openSafetyReport("kullanici", publicProfileId)}>
                  <Flag size={16} color={C.red} />
                  <Text style={styles.moderationRed}>Kullanıcıyı şikâyet et</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.publicReportButton}
                  onPress={() => { void changeBlock(publicProfileId); }}
                  disabled={blockBusy || blockStatus?.loading ||
                    blockStatus?.user !== publicProfileId}>
                  <Ban size={16} color={C.purple} />
                  <Text style={styles.moderationText}>
                    {blockStatus?.blocked ? "Engeli kaldır" : "Kullanıcıyı engelle"}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.sectionTitle}>Kullanıcının ilanları</Text>
              {publicListings.length ? publicListings.map((item) => (
                <TouchableOpacity key={item.id} style={styles.rowCard}
                  onPress={() => openListing(item)}>
                  {photoOf(item) ? (
                    <Image source={{ uri: photoOf(item)! }} style={styles.publicListingImage as ImageStyle} />
                  ) : <Package size={26} color={C.purple} />}
                  <View style={styles.rowContent}>
                    <Text style={styles.rowTitle}>{item.baslik}</Text>
                    <Text style={styles.rowDescription}>{locationOf(item)}</Text>
                  </View>
                  <ChevronRight size={18} color={C.muted} />
                </TouchableOpacity>
              )) : (
                <EmptyState Icon={Package} title="Henüz yayında ilan yok"
                  description="Bu kullanıcının yayındaki ilanları burada görünecek." />
              )}
            </>
          )}
        </ScrollView>
                <Modal visible={!!safetyReport} transparent animationType="slide"
            onRequestClose={() => { if (!safetyBusy) setSafetyReport(null); }}>
            <View style={styles.reportBackdrop}>
              <View style={styles.reportSheet}>
                <View style={styles.reportHeader}>
                  <Text style={styles.reportTitle}>
                    {safetyReport?.tur === "mesaj" ? "Mesajı şikâyet et" : "Kullanıcıyı şikâyet et"}
                  </Text>
                  <TouchableOpacity onPress={() => { if (!safetyBusy) setSafetyReport(null); }}>
                    <X size={22} color={C.ink} />
                  </TouchableOpacity>
                </View>
                <ScrollView keyboardShouldPersistTaps="handled">
                  {!!safetyReport?.mesajMetni && (
                    <Text style={styles.reportHint} numberOfLines={3}>
                      Mesaj: {safetyReport.mesajMetni}
                    </Text>
                  )}
                  {[
                    ["hakaret", "Hakaret veya küfür"],
                    ["taciz", "Taciz veya tehdit"],
                    ["dolandiricilik", "Dolandırıcılık"],
                    ["spam", "Spam veya reklam"],
                    ["uygunsuz_icerik", "Uygunsuz içerik"],
                    ["diger", "Diğer"],
                  ].map(([value, label]) => (
                    <TouchableOpacity key={value}
                      style={[styles.reportReason, safetyReason === value && styles.reportReasonActive]}
                      onPress={() => setSafetyReason(value)}>
                      <Text style={styles.reportReasonText}>{label}</Text>
                      {safetyReason === value && <Check size={18} color={C.purple} />}
                    </TouchableOpacity>
                  ))}
                  <TextInput style={styles.reportInput} multiline maxLength={1000}
                    placeholder="Açıklama (isteğe bağlı)"
                    placeholderTextColor={C.muted}
                    value={safetyExplanation} onChangeText={setSafetyExplanation}
                    textAlignVertical="top" />
                  <ActionButton title={safetyBusy ? "Gönderiliyor..." : "Şikâyeti Gönder"}
                    Icon={Flag} kind="orange"
                    disabled={!safetyReason || safetyBusy}
                    onPress={() => { void submitSafetyReport(); }} />
                </ScrollView>
              </View>
            </View>
          </Modal>
</SafeAreaView>
    );
  }

  if (page === "chat" && selectedListing) {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar barStyle="dark-content" />

        <View style={styles.messageChatHeader}>
          <TouchableOpacity onPress={goBack} style={styles.messageBackButton} accessibilityLabel="Mesajlara dön">
            <ArrowLeft size={23} color={C.white} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.messageChatIdentity} onPress={() => { if (chatUserId) void openPublicProfile(chatUserId); }}>
            {chatUserId && chatProfiles[chatUserId]?.profil_fotografi ? (
              <Image source={{ uri: chatProfiles[chatUserId].profil_fotografi! }} style={styles.messageChatAvatar} />
            ) : (
              <View style={[styles.messageChatAvatar, styles.messageChatAvatarFallback]}><UserRound size={23} color={C.purple} /></View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.messageChatName} numberOfLines={1}>{deletedChatMode ? "Silinmiş Kullanıcı" : chatDisplayName(chatUserId ?? "")}</Text>
              <Text style={styles.messageChatSub}>Sohbet</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setChatOptionsOpen(true)} style={styles.messageOptionsButton} accessibilityLabel="Sohbet seçenekleri">
            <Text style={{ color: C.white, fontSize: 25, fontWeight: "800", marginTop: -9 }}>•••</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={chatOptionsOpen} transparent animationType="slide" onRequestClose={() => setChatOptionsOpen(false)}>
          <View style={styles.messageOptionsOverlay}>
            <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setChatOptionsOpen(false)} />
            <View style={styles.messageOptionsSheet}>
              <View style={styles.messageOptionsHandle} />
              <Text style={styles.messageOptionsTitle}>Sohbet Seçenekleri</Text>
              <TouchableOpacity style={styles.messageOptionRow} onPress={() => { setChatOptionsOpen(false); openListing(selectedListing); }}>
                <Package size={21} color={C.purple} /><Text style={styles.messageOptionText}>İlanı Görüntüle</Text><ChevronRight size={19} color={C.muted} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.messageOptionRow} onPress={() => { setChatOptionsOpen(false); if (chatUserId) void openPublicProfile(chatUserId); }}>
                <UserRound size={21} color={C.purple} /><Text style={styles.messageOptionText}>Kullanıcı Profili</Text><ChevronRight size={19} color={C.muted} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.messageOptionRow, styles.messageOptionDanger]} onPress={() => { setChatOptionsOpen(false); if (chatUserId) void changeBlock(chatUserId); }}>
                <Ban size={21} color={C.red} /><Text style={[styles.messageOptionText, { color: C.red }]}>Kullanıcıyı Engelle / Engeli Kaldır</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.messageOptionRow, styles.messageOptionDanger]} onPress={() => { setChatOptionsOpen(false); if (chatUserId) openSafetyReport("kullanici", chatUserId); }}>
                <Flag size={21} color={C.red} /><Text style={[styles.messageOptionText, { color: C.red }]}>Şikâyet Et</Text>
              </TouchableOpacity>
              {chatMessages.length > 0 && chatMessages[0]?.sohbet_id && (
                <TouchableOpacity
                  style={[styles.messageOptionRow, styles.messageOptionDanger]}
                  disabled={busy}
                  onPress={() => confirmDeleteConversation(chatMessages[0]?.sohbet_id)}
                >
                  <X size={21} color={C.red} />
                  <Text style={[styles.messageOptionText, { color: C.red }]}>
                    Sohbeti Sil
                  </Text>
                </TouchableOpacity>
              )}
<TouchableOpacity style={styles.messageOptionsCancel} onPress={() => setChatOptionsOpen(false)}><Text style={styles.messageOptionsCancelText}>İptal</Text></TouchableOpacity>
            </View>
          </View>
        </Modal>

        <TouchableOpacity style={styles.chatProduct} onPress={() => openListing(selectedListing)}>
          {photoOf(selectedListing) ? (
            <Image source={{ uri: photoOf(selectedListing)! }} style={{ width: 45, height: 45, borderRadius: 9 }} />
          ) : <Package size={20} color={C.purple} />}

          <Text
            style={styles.chatProductText}
            numberOfLines={1}
          >
            {selectedListing.baslik}{selectedListing.durum !== "aktif" ? " · Yayından kaldırıldı" : ""}
          </Text>
          <ChevronRight size={18} color={C.purple} />
        </TouchableOpacity>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={
            Platform.OS === "ios"
              ? "padding"
              : undefined
          }
        >
          <FlatList
            key={currentChatKey}
            ref={chatListRef}
            data={chatMessages}
            inverted={chatMessages.length > 0}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.chatList}
            renderItem={({ item }) => {
              const mine =
                item.gonderen_id === userId;

              return (
                <View
                  style={[
                    styles.chatBubble,
                    mine
                      ? styles.myBubble
                      : styles.otherBubble,
                  ]}
                >
                  {item.mesaj === "[PG_GORSEL_SILINDI]" ? (
                    <Text style={[styles.chatText, mine && { color: C.white }]}>
                      Bu görsel artık kullanılamıyor
                    </Text>
                  ) : item.mesaj.startsWith("[PG_FOTO]") ? (
                    item.mesaj.slice(9).startsWith("https://") ? (
                      // Eski sürümün public bucket'a kaydettiği mesajlarla uyumluluk.
                      <TouchableOpacity onPress={() => { void Linking.openURL(item.mesaj.slice(9)); }}>
                        <Image source={{ uri: item.mesaj.slice(9) }} style={{ width: 210, height: 210, borderRadius: 12 }} />
                        <Text style={{ color: mine ? C.white : C.purple }}>Fotoğrafı aç</Text>
                      </TouchableOpacity>
                    ) : (
                      <PrivateChatPhoto path={item.mesaj.slice(9)} />
                    )
                  ) : item.mesaj.startsWith("[PG_KONUM]") ? (
                    <TouchableOpacity onPress={() => {
                      const coords = item.mesaj.slice(10);
                      void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`);
                    }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                        <MapPin size={21} color={mine ? C.white : C.purple} />
                        <Text style={[styles.chatText, mine && { color: C.white }]}>Paylaşılan konumu haritada aç</Text>
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <Text style={[styles.chatText, mine && { color: C.white }]}>{item.mesaj}</Text>
                  )}

                  {!mine && (
                    <TouchableOpacity
                      style={styles.messageReportButton}
                      onPress={() => openSafetyReport(
                        "mesaj", item.gonderen_id, item.id, item.mesaj
                      )}
                      accessibilityLabel="Bu mesajı şikâyet et"
                    >
                      <Flag size={12} color={C.red} />
                      <Text style={styles.messageReportText}>Şikâyet et</Text>
                    </TouchableOpacity>
                  )}

                  <Text
                    style={[
                      styles.chatDate,
                      mine && {
                        color: "#E9D8FF",
                      },
                    ]}
                  >
                    {dateOf(
                      item.olusturulma_tarihi
                    )}
                  </Text>
                </View>
              );
            }}
            ListEmptyComponent={
              <EmptyState
                Icon={MessageCircle}
                title="Sohbeti başlat"
                description="İlan sahibine ilk mesajını gönder."
              />
            }
          />

          {deletedChatMode ? (
            <View style={{ padding: 16, alignItems: "center" }}>
              <Text style={{ color: C.muted, textAlign: "center" }}>
                Bu hesap silinmiş. Geçmiş mesajları görüntüleyebilirsin ancak yeni mesaj gönderemezsin.
              </Text>
            </View>
          ) : <View style={styles.chatComposer}>
            <TouchableOpacity style={styles.chatAttachmentButton} disabled={busy} onPress={() => { void sendChatPhoto(); }} accessibilityLabel="Fotoğraf gönder">
              <ImagePlus size={22} color={C.purple} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.chatAttachmentButton} disabled={busy} onPress={() => { void sendChatLocation(); }} accessibilityLabel="Konum gönder">
              <MapPin size={22} color={C.purple} />
            </TouchableOpacity>
            <TextInput
              value={messageDraft}
              onChangeText={setMessageDraft}
              placeholder="Mesajını yaz..."
              placeholderTextColor="#A298AD"
              multiline
              style={styles.chatInput}
            />

            <TouchableOpacity
              style={styles.sendButton}
              disabled={
                busy || !messageDraft.trim()
              }
              onPress={sendMessage}
            >
              <Send
                size={21}
                color={C.white}
              />
            </TouchableOpacity>
          </View>}
        </KeyboardAvoidingView>
                <Modal visible={!!safetyReport} transparent animationType="slide"
            onRequestClose={() => { if (!safetyBusy) setSafetyReport(null); }}>
            <View style={styles.reportBackdrop}>
              <View style={styles.reportSheet}>
                <View style={styles.reportHeader}>
                  <Text style={styles.reportTitle}>
                    {safetyReport?.tur === "mesaj" ? "Mesajı şikâyet et" : "Kullanıcıyı şikâyet et"}
                  </Text>
                  <TouchableOpacity onPress={() => { if (!safetyBusy) setSafetyReport(null); }}>
                    <X size={22} color={C.ink} />
                  </TouchableOpacity>
                </View>
                <ScrollView keyboardShouldPersistTaps="handled">
                  {!!safetyReport?.mesajMetni && (
                    <Text style={styles.reportHint} numberOfLines={3}>
                      Mesaj: {safetyReport.mesajMetni}
                    </Text>
                  )}
                  {[
                    ["hakaret", "Hakaret veya küfür"],
                    ["taciz", "Taciz veya tehdit"],
                    ["dolandiricilik", "Dolandırıcılık"],
                    ["spam", "Spam veya reklam"],
                    ["uygunsuz_icerik", "Uygunsuz içerik"],
                    ["diger", "Diğer"],
                  ].map(([value, label]) => (
                    <TouchableOpacity key={value}
                      style={[styles.reportReason, safetyReason === value && styles.reportReasonActive]}
                      onPress={() => setSafetyReason(value)}>
                      <Text style={styles.reportReasonText}>{label}</Text>
                      {safetyReason === value && <Check size={18} color={C.purple} />}
                    </TouchableOpacity>
                  ))}
                  <TextInput style={styles.reportInput} multiline maxLength={1000}
                    placeholder="Açıklama (isteğe bağlı)"
                    placeholderTextColor={C.muted}
                    value={safetyExplanation} onChangeText={setSafetyExplanation}
                    textAlignVertical="top" />
                  <ActionButton title={safetyBusy ? "Gönderiliyor..." : "Şikâyeti Gönder"}
                    Icon={Flag} kind="orange"
                    disabled={!safetyReason || safetyBusy}
                    onPress={() => { void submitSafetyReport(); }} />
                </ScrollView>
              </View>
            </View>
          </Modal>
</SafeAreaView>
    );
  }

  // ===================================================
  // BİLDİRİMLER
  // ===================================================

  if (page === "notifications") {
    return (
      <SafeAreaView style={styles.screen}>
        <PageHeader title="Bildirimlerim" />
        <TouchableOpacity style={styles.bulkAction}
          disabled={busy || unreadCount === 0}
          onPress={() => {void markAllNotificationsRead();}}>
          <CheckCircle2 size={17} color={C.purple}/>
          <Text style={styles.bulkActionText}>
            {unreadCount ? `${unreadCount} okunmamış • Tümünü okundu işaretle`
              : "Tüm bildirimler okundu"}
          </Text>
        </TouchableOpacity>

        <FlatList
          data={notifications}
          keyExtractor={(item) =>
            String(item.id)
          }
          contentContainerStyle={styles.pageContent}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                styles.rowCard,
                !item.okundu &&
                  styles.unreadCard,
              ]}
              onPress={() =>
                openNotification(item)
              }
            >
              <View style={styles.rowIcon}>
                <Bell
                  size={21}
                  color={C.purple}
                />
              </View>

              <View style={styles.rowContent}>
                <Text style={styles.rowTitle}>
                  {item.baslik}
                </Text>

                <Text style={styles.rowDescription}>
                  {item.icerik}
                </Text>

                <Text style={styles.rowDate}>
                  {dateOf(
                    item.olusturulma_tarihi
                  )}
                </Text>
              </View>

              {!item.okundu && (
                <View style={styles.unreadDot} />
              )}
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <EmptyState
              Icon={Bell}
              title="Henüz bildirim yok"
              description="Yeni mesaj ve taleplerle ilgili bildirimler burada görünecek."
            />
          }
        />
      </SafeAreaView>
    );
  }

  // ===================================================
  // TALEPLERİM
  // ===================================================

  if (page === "requests") {
    return (
      <SafeAreaView style={styles.screen}>
        <PageHeader title="Taleplerim" />
        <FlatList
          data={requests}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.pageContent}
          renderItem={({ item }) => {
            const listing = requestedListings.find((l) => l.id === item.ilan_id)
              || listings.find((l) => l.id === item.ilan_id)
              || myListings.find((l) => l.id === item.ilan_id);
            const photo = listing ? photoOf(listing) : null;
            return (
              <View style={styles.pgManageCard}>
                <View style={styles.pgCardTop}>
                  <View style={styles.pgThumb}>
                    {photo ? <Image source={{ uri: photo }} style={styles.pgThumbImage as ImageStyle} resizeMode="cover" />
                      : <Gift size={28} color={C.purple} />}
                  </View>
                  <View style={styles.pgCardInfo}>
                    <Text style={styles.pgCardTitle} numberOfLines={2}>{listing?.baslik || `İlan #${item.ilan_id}`}</Text>
                    <Text style={styles.pgCardMeta} numberOfLines={1}>{listing?.kategori || "Ürün talebi"}</Text>
                    <View style={styles.pgStatusPill}>
                      <Text style={styles.pgStatusLabel}>{requestStatus(item.durum)}</Text>
                    </View>
                    <Text style={styles.pgCardDate}>{dateOf(item.created_at)}</Text>
                  </View>
                </View>
                {listing && (
                  <TouchableOpacity style={styles.pgDetailAction} onPress={() => openListing(listing)}>
                    <Text style={styles.pgDetailActionText}>İlanı görüntüle</Text>
                    <ChevronRight size={17} color={C.purple} />
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
          ListEmptyComponent={<EmptyState Icon={Gift} title="Henüz talebin yok"
            description="Beğendiğin ücretsiz ürünleri talep ederek burada takip edebilirsin." />}
        />
      </SafeAreaView>
    );
  }

  if (page === "accountWarnings") {
    return (
      <SafeAreaView style={styles.screen}>
        <PageHeader title="Hesap Uyarılarım" />
        <FlatList
          data={accountWarnings}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.pageContent}
          ListHeaderComponent={
            <View style={styles.pgWarningsIntro}>
              <View style={styles.pgWarningIcon}><ShieldCheck size={24} color={C.orange} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pgWarningsHeading}>Hesap güvenliği</Text>
                <Text style={styles.pgCardMeta}>Yönetici uyarılarını ve geçerlilik sürelerini burada görebilirsin.</Text>
              </View>
              <TouchableOpacity onPress={() => { void loadAccountWarnings(); }} accessibilityLabel="Uyarıları yenile">
                <RefreshCw size={21} color={C.purple} />
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => {
            const active = new Date(item.gecerlilik_bitis_tarihi).getTime() > Date.now();
            return (
              <View style={styles.pgWarningCard}>
                <View style={styles.pgWarningHeadingRow}>
                  <Text style={styles.pgCardTitle}>Hesap Uyarısı #{item.id}</Text>
                  <View style={[styles.pgStatusPill, !active && styles.pgExpiredPill]}>
                    <Text style={[styles.pgStatusLabel, !active && styles.pgExpiredText]}>
                      {active ? "Aktif uyarı" : "Süresi doldu"}
                    </Text>
                  </View>
                </View>
                <Text style={styles.pgWarningLabel}>Uyarı gerekçesi</Text>
                <Text style={styles.pgWarningReason}>{item.sebep}</Text>
                <View style={styles.pgWarningDates}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pgCardMeta}>Uyarı tarihi</Text>
                    <Text style={styles.pgWarningDate}>{new Date(item.olusturulma_tarihi).toLocaleString("tr-TR")}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pgCardMeta}>Geçerlilik bitişi</Text>
                    <Text style={styles.pgWarningDate}>{new Date(item.gecerlilik_bitis_tarihi).toLocaleString("tr-TR")}</Text>
                  </View>
                </View>
                <Text style={styles.pgWarningFoot}>Bu uyarı tek başına mesajlaşmanı veya ilan vermeni kısıtlamaz.</Text>
              </View>
            );
          }}
          ListEmptyComponent={warningLoading
            ? <ActivityIndicator color={C.purple} style={{ marginTop: 35 }} />
            : warningError
              ? <Text style={styles.pgWarningError}>Uyarılar yüklenemedi: {warningError}</Text>
              : <EmptyState Icon={ShieldCheck} title="Hesap uyarın bulunmuyor"
                  description="Yönetici tarafından verilen uyarılar burada görüntülenecek." />}
        />
      </SafeAreaView>
    );
  }

  // ===================================================
  // İLANLARIM
  // ===================================================

  if (page === "myListings") {
    return (
      <SafeAreaView style={styles.screen}>
        <PageHeader title="İlanlarım" />

        <View style={{ flexDirection: "row", paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8, gap: 6 }}>
          {([
            { key: "all", label: "Tümü", count: myListings.length },
            { key: "aktif", label: "Yayında", count: myListings.filter((x) => x.durum === "aktif").length },
            { key: "teslim_edildi", label: "Teslim", count: myListings.filter((x) => x.durum === "teslim_edildi").length },
            { key: "onay_bekliyor", label: "Bekleyen", count: myListings.filter((x) => x.durum === "onay_bekliyor").length },
          ] as const).map((filter) => {
            const selected = myListingsFilter === filter.key;
            return (
              <TouchableOpacity
                key={filter.key}
                onPress={() => setMyListingsFilter(filter.key)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={{ flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 12, paddingVertical: 11, paddingHorizontal: 3, backgroundColor: selected ? C.purple : C.white, borderWidth: 1, borderColor: selected ? C.purple : C.border }}>
                <Text style={{ color: selected ? C.white : C.ink, fontWeight: "700", fontSize: 12 }}>{filter.label}</Text>
                <Text style={{ color: selected ? C.white : C.muted, fontWeight: "700", fontSize: 13, marginTop: 3 }}>{filter.count}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <FlatList
          data={myListingsFilter === "all" ? myListings : myListings.filter((item) => item.durum === myListingsFilter)}
          keyExtractor={(item) =>
            String(item.id)
          }
          contentContainerStyle={styles.pageContent}
          renderItem={({ item }) => {
            const photo = photoOf(item);
            return (
              <View style={styles.pgManageCard}>
                <TouchableOpacity style={styles.pgCardTop} onPress={() => openListing(item)}>
                  <View style={styles.pgThumb}>
                    {photo ? <Image source={{ uri: photo }} style={styles.pgThumbImage as ImageStyle} resizeMode="cover" />
                      : <Package size={28} color={C.purple} />}
                  </View>
                  <View style={styles.pgCardInfo}>
                    <Text style={styles.pgCardTitle} numberOfLines={2}>{item.baslik}</Text>
                    <Text style={styles.pgCardMeta} numberOfLines={1}>{item.kategori}</Text>
                    <View style={styles.pgStatusPill}>
                      <Text style={styles.pgStatusLabel}>{item.durum.replace(/_/g, " ")}</Text>
                    </View>
                    <Text style={styles.pgCardDate}>{dateOf(item.olusturulma_tarihi)}</Text>
                  </View>
                  <ChevronRight size={18} color={C.muted} />
                </TouchableOpacity>
                <View style={styles.pgManageActions}>
                  <TouchableOpacity style={styles.pgEditAction} onPress={() => beginEditListing(item)}>
                    <Text style={styles.pgEditActionText}>Düzenle</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.pgDeleteAction} onPress={() => confirmDeleteListing(item)} disabled={busy}>
                    <Text style={styles.pgDeleteActionText}>Sil</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              Icon={Package}
              title={myListingsFilter === "all" ? "Henüz ilanın yok" : "Bu durumda ilanın bulunmuyor"}
              description={myListingsFilter === "all" ? "Kullanmadığın eşyaları ücretsiz paylaşabilirsin." : "Diğer ilanlarını görmek için Tümü sekmesine dokun."}
            />
          }
        />
              <Modal visible={!!editingListing} transparent animationType="slide"
          onRequestClose={() => { if (!editBusy) setEditingListing(null); }}>
          <View style={styles.reportBackdrop}>
            <View style={[styles.reportSheet, { maxHeight: "93%" }]}>
              <View style={styles.reportHeader}>
                <Text style={styles.reportTitle}>İlanı düzenle</Text>
                <TouchableOpacity disabled={editBusy} onPress={() => setEditingListing(null)}>
                  <X size={22} color={C.ink} />
                </TouchableOpacity>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={styles.profileEditLabel}>İlan başlığı</Text>
                <TextInput style={styles.editInput} value={editTitle}
                  onChangeText={setEditTitle} maxLength={120} editable={!editBusy} />
                <Text style={styles.profileEditLabel}>Açıklama</Text>
                <TextInput style={[styles.editInput, { minHeight: 100 }]}
                  multiline value={editDescription} onChangeText={setEditDescription}
                  maxLength={3000} editable={!editBusy} />
                <Text style={styles.profileEditLabel}>Kategori</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 18 }}>
                  {categories.filter((c) => c.label !== "Tümü").map((c) => (
                    <TouchableOpacity key={c.label} style={[
                      styles.editCategoryChip,
                      editCategory === c.label && styles.urgentChoiceActive]}
                      disabled={editBusy} onPress={() => setEditCategory(c.label)}>
                      <Text style={styles.urgentChoiceText}>{c.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <Text style={styles.profileEditLabel}>
                  Fotoğraflar ({editExistingPhotos.length + editNewPhotos.length}/{MAX_LISTING_PHOTOS})
                </Text>
                <Text style={{ color: C.muted, fontSize: 12, marginBottom: 12 }}>
                  En fazla 10 fotoğraf, fotoğraf başına 5 MB. Fotoğrafa dokunarak kapak seçebilirsin.
                </Text>
                <TouchableOpacity style={styles.photoPickerButton}
                  disabled={editBusy || editExistingPhotos.length + editNewPhotos.length >= MAX_LISTING_PHOTOS}
                  onPress={() => { void chooseEditListingPhotos(); }}>
                  <ImagePlus size={21} color={C.purple} />
                  <Text style={styles.photoPickerText}>Fotoğraf ekle / yenile</Text>
                  <Text style={styles.photoCounter}>
                    {editExistingPhotos.length + editNewPhotos.length}/{MAX_LISTING_PHOTOS}
                  </Text>
                </TouchableOpacity>
                {(editExistingPhotos.length + editNewPhotos.length) > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}
                    style={[styles.photoPreviewScroll, { marginBottom: 18 }]}>
                    {[
                      ...editExistingPhotos.map((uri) => ({ uri })),
                      ...editNewPhotos.map((photo) => ({ uri: photo.uri })),
                    ].map((photo, index) => (
                      <View key={`${photo.uri}-${index}`} style={styles.photoPreviewWrap}>
                        <Image source={{ uri: photo.uri }} style={styles.photoPreview as ImageStyle} />
                        {editCoverIndex === index && (
                          <View style={styles.photoCoverBadge}>
                            <Text style={styles.photoCoverBadgeText}>KAPAK</Text>
                          </View>
                        )}
                        <TouchableOpacity accessibilityLabel="Fotoğrafı kaldır"
                          style={styles.photoRemoveButton} disabled={editBusy}
                          onPress={() => removeEditPhoto(index)}>
                          <X size={15} color={C.white} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.photoCoverButton,
                            editCoverIndex === index && styles.photoCoverButtonActive]}
                          disabled={editBusy} onPress={() => setEditCoverIndex(index)}>
                          <Text style={[styles.photoCoverButtonText,
                            editCoverIndex === index && styles.photoCoverButtonTextActive]}>
                            {editCoverIndex === index ? "Kapak seçildi" : "Kapak yap"}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                ) : (
                  <Text style={{ color: C.muted, marginBottom: 18 }}>
                    Henüz fotoğraf yok. Galeriden fotoğraf ekleyebilirsin.
                  </Text>
                )}
                <TouchableOpacity style={styles.mapDirectionsButton}
                  disabled={editBusy} onPress={() => { void saveListingEdit(); }}>
                  <Save size={18} color={C.white} />
                  <Text style={styles.mapDirectionsText}>
                    {editBusy ? "Kaydediliyor..." : "Değişiklikleri kaydet"}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </Modal>
</SafeAreaView>
    );
  }

  // ===================================================
  // ANA EKRAN
  // ===================================================

  return (
    <SafeAreaView style={[styles.screen, (tab === "kesfet" || tab === "favoriler") && styles.newFeedScreen]}>
      <StatusBar barStyle="dark-content" />

      <Modal visible={exploreFiltersOpen} transparent animationType="slide" onRequestClose={() => setExploreFiltersOpen(false)}>
        <View style={styles.exploreModalBackdrop}>
          <View style={styles.exploreModalSheet}>
            <View style={styles.exploreModalHeader}>
              <View style={{flexDirection: "row", alignItems: "center", gap: 10}}>
                <SlidersHorizontal size={23} color={C.purple} />
                <Text style={styles.exploreModalTitle}>Filtrele</Text>
              </View>
              <TouchableOpacity onPress={() => setExploreFiltersOpen(false)}><X size={25} color={C.ink}/></TouchableOpacity>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {tab === "favoriler" && (
                <View style={[styles.newFeedSearch, { marginBottom: 22 }]}>
                  <Search size={20} color={F.muted} />
                  <TextInput style={styles.newFeedSearchInput}
                    value={search} onChangeText={setSearch} placeholder="Favorilerimde ara..."
                    placeholderTextColor={F.muted} accessibilityLabel="Favorilerimde ara" />
                  {!!search && <TouchableOpacity onPress={() => setSearch("")} accessibilityLabel="Aramayı temizle"><X size={19} color={F.muted} /></TouchableOpacity>}
                </View>
              )}
              <Text style={styles.exploreModalLabel}>Kategori</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 24}}>
                {categories.map(({label}) => (
                  <TouchableOpacity key={label} onPress={() => setCategory(label)} style={[styles.exploreFilterChip, category === label && styles.exploreFilterChipSelected]}>
                    <Text style={[styles.exploreFilterChipText, category === label && {color: C.white}]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.exploreModalLabel}>Konum</Text>
              <View style={styles.locationFilters}>
                <View style={{flex: 1}}><CityDistrictPicker title="İl" value={citySearch} options={Object.keys(TURKIYE_IL_ILCELERI)} placeholder="Tüm iller" onChange={(city) => {setCitySearch(city); setDistrictSearch("");}} /></View>
                <View style={{flex: 1}}><CityDistrictPicker title="İlçe" value={districtSearch} options={TURKIYE_IL_ILCELERI[citySearch] || []} placeholder="Tüm ilçeler" disabled={!citySearch} onChange={setDistrictSearch} /></View>
              </View>
              <TouchableOpacity style={styles.exploreUrgentRow} onPress={() => setOnlyUrgent((v) => !v)}>
                <Zap size={21} color={C.orange} />
                <Text style={{flex: 1, color: C.ink, fontWeight: "700"}}>Sadece acil ilanlar</Text>
                <Switch value={onlyUrgent} onValueChange={setOnlyUrgent} trackColor={{true: C.purple}} />
              </TouchableOpacity>
            </ScrollView>
            <TouchableOpacity style={styles.exploreApplyButton} onPress={() => setExploreFiltersOpen(false)}>
              <Text style={styles.exploreApplyText}>Filtreleri Uygula · {visibleListings.length} ilan</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.exploreResetButton} onPress={() => {setSearch("");setCitySearch("");setDistrictSearch("");setCategory("Tümü");setOnlyUrgent(false);}}>
              <Text style={styles.exploreResetText}>Filtreleri Temizle</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ÜST BAR */}

      {tab !== "mesajlar" && tab !== "favoriler" && <View style={[styles.topBar, tab === "kesfet" && styles.newFeedTopBar]}>
        <View>
          <Text style={styles.brand}>
            Paylaş{" "}
            <Text style={styles.brandOrange}>
              Gitsin
            </Text>
          </Text>

          <Text style={styles.brandSubtitle}>
            Paylaşmanın dijital hali.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.notificationButton, tab === "kesfet" && styles.newFeedBell]}
          accessibilityRole="button"
          accessibilityLabel="Bildirimler"
          onPress={() => {
            if (requireLogin()) return;

            setPage("notifications");
            void markAllNotificationsRead()
              .then(() => loadUserData())
              .catch((error) => console.warn("Bildirim hatasi:", error));
          }}
        >
          <Bell
            size={23}
            color={C.purple}
            strokeWidth={2}
          />

          {unreadCount > 0 && (
            <View style={styles.notificationBadge}>
              <Text style={styles.notificationCount}>
                {unreadCount > 9
                  ? "9+"
                  : unreadCount}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>}

      {/* KEŞFET / FAVORİLER */}
      {tab === "kesfet" || tab === "favoriler" ? (
        <FlatList
          key={`listing-grid-${tab}`}
          data={feedRows}
          renderItem={({ item }) => {
            if (item.type === "ad") {
              return <SafeBannerAd context="AdMob banner:" feed />;
            }
            return (
              <View style={styles.newFeedRow}>
                {item.items.map((listing) => (
                  <ListingCard key={String(listing.id)} item={listing} />
                ))}
                {item.items.length === 1 && <View style={styles.newFeedCardSpacer} />}
              </View>
            );
          }}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.newFeedContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refreshAll} tintColor={F.purple} />
          }
          ListHeaderComponent={
            <>
              {tab === "favoriler" ? (
                <View style={styles.newFeedFavoriteHeader}>
                  <View style={styles.newFeedHeadingBody}>
                    <Text style={styles.newFeedFavoriteTitle}>Favoriler</Text>
                    <Text style={styles.newFeedFavoriteCount}>
                      {visibleListings.length} kayıtlı ilan
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.newFeedFilterButton, feedHasFilters && styles.newFeedFilterActive]}
                    accessibilityRole="button" accessibilityLabel="Favorileri ara ve filtrele"
                    onPress={() => setExploreFiltersOpen(true)}
                  >
                    <SlidersHorizontal size={21} color={F.purple} strokeWidth={1.9} />
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <View style={styles.newFeedLocationRow}>
                    <TouchableOpacity style={styles.newFeedLocationButton}
                      accessibilityRole="button" accessibilityLabel="İl ve ilçe seç"
                      onPress={() => setExploreFiltersOpen(true)}>
                      <MapPin size={21} color={F.purple} strokeWidth={1.9} />
                      <Text style={styles.newFeedLocationLabel} numberOfLines={1}>
                        {[citySearch, districtSearch].filter(Boolean).join(", ") || "Tüm iller"}
                      </Text>
                      <ChevronDown size={19} color={F.muted} strokeWidth={1.8} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.newFeedFilterButton, feedHasFilters && styles.newFeedFilterActive]}
                      accessibilityRole="button" accessibilityLabel="Keşfet filtrelerini aç"
                      onPress={() => setExploreFiltersOpen(true)}
                    >
                      <SlidersHorizontal size={21} color={F.ink} strokeWidth={1.9} />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.newFeedSearch}>
                    <Search size={21} color={F.muted} strokeWidth={1.8} />
                    <TextInput style={styles.newFeedSearchInput}
                      value={search} onChangeText={setSearch}
                      placeholder="Ne arıyorsun?" placeholderTextColor={F.muted}
                      accessibilityLabel="İlan ara" returnKeyType="search" />
                    {!!search && (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Aramayı temizle"
                        onPress={() => setSearch("")}>
                        <X size={19} color={F.muted} />
                      </TouchableOpacity>
                    )}
                  </View>

                  <View style={styles.newFeedUtilityLinks}>
                    <TouchableOpacity accessibilityRole="button"
                      onPress={async () => {
                        try {
                          await SozlesmeWebBrowser.openBrowserAsync("https://paylasgitsin.tr/destek");
                        } catch {
                          Alert.alert("Hata", "Destek sayfası açılamadı.");
                        }
                      }}>
                      <Text style={styles.newFeedUtilityText}>Destek ve İletişim</Text>
                    </TouchableOpacity>
                    {!IS_EXPO_GO && (
                      <TouchableOpacity accessibilityRole="button" onPress={openAdsPrivacyOptions}>
                        <Text style={styles.newFeedUtilityText}>Reklam Gizlilik Tercihleri</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {!IS_EXPO_GO && !loading && !loadError && visibleListings.length > 0 && (
                    <SafeBannerAd context="Ust banner:" feed />
                  )}

                  <View style={styles.newFeedSectionHeader}>
                    <Text style={styles.newFeedSectionTitle}>Kategoriler</Text>
                    <TouchableOpacity style={styles.newFeedTextAction}
                      accessibilityRole="button" accessibilityLabel="Tüm kategorileri gör"
                      onPress={() => setExploreFiltersOpen(true)}>
                      <Text style={styles.newFeedActionText}>Tümünü Gör</Text>
                      <ChevronRight size={15} color={F.purple} />
                    </TouchableOpacity>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.newFeedCategories}
                    style={styles.newFeedCategoryScroll}>
                    {categories.map(({ label, Icon }, index) => {
                      const active = category === label;
                      const colors = feedCategoryColors[index % feedCategoryColors.length];
                      const CategoryIcon = label === "Tümü" ? LayoutGrid : label === "Elektronik" ? Laptop : Icon;
                      return (
                        <TouchableOpacity key={label} activeOpacity={0.8}
                          accessibilityRole="button" accessibilityLabel={label}
                          accessibilityState={{ selected: active }}
                          style={[styles.newFeedCategory, { width: feedCategoryWidth }]}
                          onPress={() => setCategory(label)}>
                          <View style={[styles.newFeedCategoryTile, {
                            backgroundColor: colors[0],
                            width: Math.min(50, feedCategoryWidth),
                            height: Math.min(50, feedCategoryWidth),
                          }, active && { borderColor: colors[1] }]}>
                            <CategoryIcon size={25} color={colors[1]} strokeWidth={1.8} />
                          </View>
                          <Text style={[styles.newFeedCategoryLabel, active && { color: F.purple }]}
                            numberOfLines={2}>{feedShortCategoryLabels[label] || label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.newFeedSectionHeader}>
                    <Text style={styles.newFeedSectionTitle}>Son Eklenen İlanlar</Text>
                    <Text style={styles.newFeedCount}>{visibleListings.length} ilan</Text>
                  </View>
                </>
              )}

              {feedHasFilters && (
                <TouchableOpacity style={styles.newFeedClear}
                  accessibilityRole="button" onPress={resetFeedFilters}>
                  <X size={15} color={F.muted} />
                  <Text style={styles.newFeedClearText}>Filtreleri temizle</Text>
                </TouchableOpacity>
              )}
              {!!loadError && (
                <View style={styles.errorBox}>
                  <AlertCircle size={18} color={C.red} />
                  <Text style={styles.errorText}>{loadError}</Text>
                </View>
              )}
              {loading && (
                <ActivityIndicator color={F.purple} size="large" style={{ marginVertical: 25 }} />
              )}
            </>
          }
          ListEmptyComponent={!loading && !loadError ? (
            <View style={styles.newFeedEmpty}>
              {tab === "favoriler" ? (
                <Heart size={38} color={F.muted} strokeWidth={1.6} />
              ) : (
                <Search size={38} color={F.muted} strokeWidth={1.6} />
              )}
              <Text style={styles.newFeedEmptyTitle}>
                {feedHasFilters ? "İlan bulunamadı" : tab === "favoriler" ? "Henüz favorin yok" : "İlan bulunamadı"}
              </Text>
              <Text style={styles.newFeedEmptyText}>
                {feedHasFilters ? "Farklı bir arama veya kategori dene." :
                  tab === "favoriler" ? "Beğendiğin ilanın kalbine dokun, burada görünsün." :
                  "Şu anda gösterilecek ilan bulunmuyor."}
              </Text>
              {(feedHasFilters || tab === "favoriler") && (
                <TouchableOpacity style={styles.newFeedEmptyButton} accessibilityRole="button"
                  onPress={() => {
                    if (feedHasFilters) resetFeedFilters();
                    else openTab("kesfet");
                  }}>
                  <Text style={styles.newFeedEmptyButtonText}>
                    {feedHasFilters ? "Filtreleri temizle" : "İlanları keşfet"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : undefined}
        />
      ) : tab === "ilan" ? (
        // =================================================
        // İLAN VER
        // =================================================

        <ScrollView
          key={`ilan-ver-adim-${listingStep}`}
          contentContainerStyle={[styles.pageContent, { flexGrow: 1, paddingBottom: 40 }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={{ backgroundColor: C.purple, borderRadius: 22, padding: 18, marginBottom: 18 }}>
            <Text style={{ color: C.white, fontSize: 22, fontWeight: "800", textAlign: "center" }}>İlan Ver</Text>
            <View style={{ flexDirection: "row", justifyContent: "space-around", marginTop: 18 }}>
              {(["İlan Bilgileri", "Fotoğraflar", "Onay"] as const).map((label, index) => {
                const step = (index + 1) as 1 | 2 | 3;
                return (
                  <TouchableOpacity key={label} onPress={() => {
                    if (step === 1) { Keyboard.dismiss(); setListingStep(1); }
                    else if (newTitle.trim() && newDescription.trim() && newCity && newDistrict && newLocation) setListingStep(step);
                    else Alert.alert("Eksik bilgi", "Önce ilan bilgilerini ve harita konumunu tamamla.");
                  }} style={{ alignItems: "center", flex: 1 }}>
                    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: listingStep === step ? C.orange : C.white, alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontWeight: "800", color: listingStep === step ? C.white : C.purple }}>{step}</Text>
                    </View>
                    <Text style={{ color: C.white, fontSize: 11, marginTop: 7, textAlign: "center" }}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          {listingStep === 1 && (
          <>
          <FormField
            title="İlan Başlığı"
            value={newTitle}
            onChange={setNewTitle}
            placeholder="Örn: Çalışır durumda masa lambası"
          />

          <FormField
            title="Ürün Açıklaması"
            value={newDescription}
            onChange={setNewDescription}
            placeholder="Ürünün durumunu ve detaylarını anlat..."
            multiline
          />

          <View style={styles.urgentPanel}>
            <View style={styles.urgentHeading}>
              <Zap size={20} color={C.orange} />
              <Text style={styles.urgentTitle}>Paylaşım türü</Text>
            </View>
            <View style={styles.urgentChoiceRow}>
              <TouchableOpacity style={[styles.urgentChoice,
                !newUrgent && styles.urgentChoiceActive]}
                onPress={() => setNewUrgent(false)}>
                <Text style={styles.urgentChoiceText}>Normal İlan</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.urgentChoice,
                newUrgent && styles.urgentChoiceActive]}
                onPress={() => setNewUrgent(true)}>
                <Text style={styles.urgentChoiceText}>🚨 Acil İlan</Text>
              </TouchableOpacity>
            </View>
            {newUrgent && (
              <>
                <Text style={styles.profileEditLabel}>Acil ilan süresi</Text>
                <View style={styles.urgentChoiceRow}>
                  {([6, 12, 24, 48] as const).map((hours) => (
                    <TouchableOpacity key={hours}
                      onPress={() => setUrgentHours(hours)}
                      style={[styles.urgentHour, urgentHours === hours && styles.urgentChoiceActive]}>
                      <Text style={styles.urgentChoiceText}>{hours} sa.</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.profileEditHint}>
                  Süre bitince ilan silinmez, acil etiketi sona erer.
                </Text>
              </>
            )}
          </View>

          <View style={styles.categorySectionHeader}>
            <View style={styles.categorySectionTitleRow}>
              <View style={styles.categorySectionIcon}><Sparkles size={18} color={C.purple} /></View>
              <View>
                <Text style={styles.categorySectionTitle}>Kategori seç</Text>
                <Text style={styles.categorySectionSubtitle}>İlanına en uygun kategoriyi belirle</Text>
              </View>
            </View>
            <View style={styles.categorySwipeHint}>
              <Text style={styles.categorySwipeHintText}>Kaydır</Text>
              <ArrowRight size={14} color={C.purple} />
            </View>
          </View>
          <ScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.categoryScrollContent}
            style={styles.categoryScroll}
          >
            {Array.from({ length: Math.ceil((categories.length - 1) / 2) }, (_, column) => (
              <View key={column} style={styles.categoryColumn}>
                {categories.slice(1 + column * 2, 1 + column * 2 + 2).map(({ label, Icon }) => {
                  const selected = newCategory === label;
                  return (
                    <TouchableOpacity
                      key={label}
                      activeOpacity={0.82}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Kategori: ${label}`}
                      onPress={() => setNewCategory(label)}
                      style={[styles.categoryTile, selected && styles.categoryTileSelected]}
                    >
                      <View style={[styles.categoryTileIcon, selected && styles.categoryTileIconSelected]}>
                        <Icon size={19} color={selected ? C.white : C.purple} />
                      </View>
                      <Text numberOfLines={2} style={[styles.categoryTileText, selected && styles.categoryTileTextSelected]}>
                        {label}
                      </Text>
                      {selected && <CheckCircle2 size={16} color={C.orange} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </ScrollView>
          <View style={styles.categorySelectedRow}>
            <CheckCircle2 size={15} color={C.purple} />
            <Text style={styles.categorySelectedLabel}>Seçilen kategori: </Text>
            <Text style={styles.categorySelectedValue}>{newCategory || "Henüz seçilmedi"}</Text>
          </View>

          <CityDistrictPicker
            title="İl"
            value={newCity}
            options={Object.keys(TURKIYE_IL_ILCELERI)}
            placeholder="İl seçiniz"
            onChange={(city) => {
              setNewCity(city);
              setNewDistrict("");
              setNewAddress("");
              setNewLocation(null);
            }}
          />
          <CityDistrictPicker
            title="İlçe"
            value={newDistrict}
            options={TURKIYE_IL_ILCELERI[newCity] || []}
            placeholder={newCity ? "İlçe seçiniz" : "Önce il seçiniz"}
            disabled={!newCity}
            onChange={(district) => {
              setNewDistrict(district);
              setNewAddress("");
              setNewLocation(null);
            }}
          />

          <FormField
            title="Teslim noktası adresi / mahalle (isteğe bağlı)"
            value={newAddress}
            onChange={(text) => {
              setNewAddress(text);
              setNewLocation(null);
            }}
            placeholder="Örn: Küçükpark, Kazımdirik Mahallesi"
          />
          <Text style={styles.profileEditHint}>
            İl ve ilçe seçince harita otomatik yaklaşır. Adres veya mahalle yazarsan
            harita daha belirli bir konuma odaklanır; son noktayı haritadan işaretle.
          </Text>

          <View style={styles.deliverySection}>
            <Text style={styles.fieldTitle}>Teslim Noktası</Text>
            <Text style={styles.profileEditHint}>
              Güvenli bir buluşma noktası seç. Ev adresini işaretleme.
            </Text>
            <DeliveryMap value={newLocation} onChange={setNewLocation}
              city={newCity} district={newDistrict} address={newAddress} />
            <Text style={styles.mapCoordinates}>
              {newLocation ? "✓ Teslim noktası seçildi" : "Haritaya dokunarak nokta seç"}
            </Text>
          </View>

          <View style={{ backgroundColor: C.white, borderRadius: 18, padding: 16, marginVertical: 12, borderWidth: 1, borderColor: C.border }}>
            <Text style={{ fontSize: 17, fontWeight: "800", color: C.ink, marginBottom: 6 }}>Teslimat Yöntemi</Text>
            <Text style={{ color: C.muted, marginBottom: 14 }}>Eşyayı alıcıya nasıl teslim etmek istersin? Bir seçenek seç.</Text>
            <TouchableOpacity accessibilityRole="radio" accessibilityState={{ selected: !shippingAvailable }} onPress={() => setShippingAvailable(false)}
              style={{ borderWidth: 2, borderColor: !shippingAvailable ? C.purple : C.border, backgroundColor: !shippingAvailable ? C.purpleSoft : C.white, borderRadius: 14, padding: 14, marginBottom: 10, flexDirection: "row", alignItems: "center" }}>
              <Text style={{ fontSize: 24, marginRight: 12 }}>🤝</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.ink, fontWeight: "800", fontSize: 15 }}>Yalnızca elden teslim</Text>
                <Text style={{ color: C.muted, marginTop: 3, fontSize: 12 }}>Alıcıyla anlaşarak seçtiğin konumda teslim edersin.</Text>
              </View>
              <Text style={{ fontSize: 23, color: C.purple }}>{!shippingAvailable ? "◉" : "○"}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="radio" accessibilityState={{ selected: shippingAvailable }} onPress={() => setShippingAvailable(true)}
              style={{ borderWidth: 2, borderColor: shippingAvailable ? C.purple : C.border, backgroundColor: shippingAvailable ? C.purpleSoft : C.white, borderRadius: 14, padding: 14, flexDirection: "row", alignItems: "center" }}>
              <Text style={{ fontSize: 24, marginRight: 12 }}>📦</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.ink, fontWeight: "800", fontSize: 15 }}>Elden teslim veya kargo</Text>
                <Text style={{ color: C.muted, marginTop: 3, fontSize: 12 }}>İstersen kargoyla da gönderebilirsin.</Text>
              </View>
              <Text style={{ fontSize: 23, color: C.purple }}>{shippingAvailable ? "◉" : "○"}</Text>
            </TouchableOpacity>
            {shippingAvailable && (
              <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: C.orangeSoft }}>
                <Text style={{ color: C.ink, fontWeight: "800", marginBottom: 4 }}>Kargo nasıl işleyecek?</Text>
                <Text style={{ color: C.ink, fontSize: 12, lineHeight: 19 }}>Kargo ücretini kimin ödeyeceğini ve gönderim koşullarını alıcıyla mesajlaşarak kararlaştırırsın. Paylaş Gitsin şu anda kargo siparişi oluşturmaz veya ödeme almaz.</Text>
              </View>
            )}
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 12 }}>📍 Haritadan teslim noktası seçme özelliği her iki seçenekte de korunur.</Text>
          </View>
          <View style={{ backgroundColor: C.purpleSoft, borderRadius: 15, padding: 15, marginBottom: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ color: C.ink, fontWeight: "800", flex: 1 }}>📞 Telefon Numaramı Göster</Text>
              <Switch value={newPhoneVisible} onValueChange={setNewPhoneVisible} trackColor={{ true: C.purple }} />
            </View>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 8 }}>Yalnızca profil iznin de açıksa, bu ilan üzerinden mesajlaşmış ve engellenmemiş kullanıcılara gösterilir.</Text>
          </View>
          <TouchableOpacity onPress={() => {
            if (!newTitle.trim() || !newDescription.trim() || !newCategory || !newCity || !newDistrict || !newLocation) {
              Alert.alert("Eksik bilgi", "Başlık, açıklama, kategori, il/ilçe ve harita teslim noktasını tamamla.");
              return;
            }
            Keyboard.dismiss(); setListingStep(2);
          }} style={{ backgroundColor: C.purple, borderRadius: 16, padding: 17, alignItems: "center", marginTop: 12 }}>
            <Text style={{ color: C.white, fontWeight: "800", fontSize: 16 }}>Devam Et →</Text>
          </TouchableOpacity>
          </>
          )}
          {listingStep === 2 && (
          <>
          <Text style={{ color: C.ink, fontSize: 19, fontWeight: "800", marginBottom: 12 }}>Fotoğraflar ({newPhotos.length}/10)</Text>
          <View style={styles.photoSection}>
            <Text style={styles.fieldTitle}>Ürün Fotoğrafları (en fazla 10)</Text>
            <Text style={styles.galleryHelp}>JPG, PNG veya WebP önerilir. Her fotoğraf en fazla 5 MB. Kapak fotoğrafını seçebilirsin.</Text>
            <TouchableOpacity
              style={styles.photoPickerButton}
              onPress={chooseListingPhotos}
              disabled={busy || newPhotos.length >= MAX_LISTING_PHOTOS}
            >
              <ImagePlus size={22} color={C.purple} />
              <Text style={styles.photoPickerText}>
                {newPhotos.length ? "Başka fotoğraf ekle" : "Galeriden fotoğraf seç"}
              </Text>
              <Text style={styles.photoCounter}>{newPhotos.length}/{MAX_LISTING_PHOTOS}</Text>
            </TouchableOpacity>
            {newPhotos.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoPreviewScroll}>
                {newPhotos.map((photo, index) => (
                  <View key={`${photo.uri}-${index}`} style={styles.photoPreviewWrap}>
                    <Image source={{ uri: photo.uri }} style={styles.photoPreview as ImageStyle} />
                    {coverPhotoIndex === index && (
                      <View style={styles.photoCoverBadge}>
                        <Text style={styles.photoCoverBadgeText}>KAPAK</Text>
                      </View>
                    )}
                    <TouchableOpacity
                      accessibilityLabel="Fotoğrafı kaldır"
                      style={styles.photoRemoveButton}
                      disabled={busy}
                      onPress={() => {
                        setNewPhotos((old) => old.filter((_, i) => i !== index));
                        setCoverPhotoIndex((old) => old === index ? 0 : old > index ? old - 1 : old);
                      }}
                    >
                      <X size={15} color={C.white} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.photoCoverButton, coverPhotoIndex === index && styles.photoCoverButtonActive]}
                      disabled={busy}
                      onPress={() => setCoverPhotoIndex(index)}
                      accessibilityLabel={`${index + 1}. fotoğrafı kapak yap`}
                    >
                      <Text style={[styles.photoCoverButtonText, coverPhotoIndex === index && styles.photoCoverButtonTextActive]}>
                        {coverPhotoIndex === index ? "Kapak seçildi" : "Kapak yap"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>

          <View style={{ flexDirection: "row", gap: 10, marginTop: 18 }}>
            <TouchableOpacity onPress={() => setListingStep(1)} style={{ flex: 1, padding: 16, backgroundColor: C.purpleSoft, borderRadius: 14, alignItems: "center" }}>
              <Text style={{ color: C.purple, fontWeight: "800" }}>← Geri</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setListingStep(3)} style={{ flex: 2, padding: 16, backgroundColor: C.purple, borderRadius: 14, alignItems: "center" }}>
              <Text style={{ color: C.white, fontWeight: "800" }}>Devam Et →</Text>
            </TouchableOpacity>
          </View>
          </>
          )}
          {listingStep === 3 && (
          <>
          <View style={{ backgroundColor: C.white, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: C.border }}>
            <Text style={{ fontSize: 20, fontWeight: "800", color: C.ink, marginBottom: 12 }}>İlanını Kontrol Et</Text>
            <Text style={{ color: C.ink, fontSize: 17, fontWeight: "700" }}>{newTitle}</Text>
            <Text style={{ color: C.muted, marginTop: 7 }}>{newCategory} · {newCity}, {newDistrict}</Text>
            <Text style={{ color: C.muted, marginTop: 7 }}>{newDescription}</Text>
            <Text style={{ color: C.purple, marginTop: 12, fontWeight: "700" }}>📍 Harita teslim noktası: {newLocation ? "Seçildi" : "Seçilmedi"}</Text>
            <Text style={{ color: C.purple, marginTop: 7 }}>📷 {newPhotos.length} fotoğraf · {newPhotos.length ? `Kapak: ${coverPhotoIndex + 1}. fotoğraf` : "Fotoğraf eklenmedi"}</Text>
            <Text style={{ color: C.purple, marginTop: 7 }}>📦 {shippingAvailable ? "Elden teslim veya kargo (koşullar görüşülür)" : "Yalnızca elden teslim"}</Text>
            <View style={{ marginTop: 18, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <Text style={{ color: C.ink, fontSize: 16, fontWeight: "800" }}>Fotoğraflar ({newPhotos.length})</Text>
                <TouchableOpacity onPress={() => setListingStep(2)} accessibilityLabel="Fotoğrafları düzenle">
                  <Text style={{ color: C.purple, fontWeight: "700" }}>Düzenle</Text>
                </TouchableOpacity>
              </View>
              {newPhotos.length > 0 ? (
                <>
                  <Image source={{ uri: newPhotos[coverPhotoIndex]?.uri || newPhotos[0].uri }}
                    style={{ width: "100%", height: 185, borderRadius: 14, backgroundColor: C.purpleSoft }} resizeMode="cover" />
                  <View style={{ alignSelf: "flex-start", backgroundColor: C.purple, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 5, marginTop: -28, marginLeft: 10, marginBottom: 10 }}>
                    <Text style={{ color: C.white, fontWeight: "800", fontSize: 11 }}>★ Kapak fotoğrafı</Text>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                    {newPhotos.map((photo, index) => (
                      <View key={`review-${photo.uri}-${index}`} style={{ marginRight: 8, alignItems: "center" }}>
                        <Image source={{ uri: photo.uri }} style={{ width: 72, height: 72, borderRadius: 10, borderWidth: index === coverPhotoIndex ? 2 : 0, borderColor: C.purple }} />
                        {index === coverPhotoIndex && <Text style={{ color: C.purple, fontSize: 10, fontWeight: "800", marginTop: 3 }}>KAPAK</Text>}
                      </View>
                    ))}
                  </ScrollView>
                </>
              ) : (
                <TouchableOpacity onPress={() => setListingStep(2)} style={{ backgroundColor: C.purpleSoft, borderRadius: 12, padding: 16 }}>
                  <Text style={{ color: C.purple }}>Henüz fotoğraf eklenmedi. Fotoğraf eklemek için dokun.</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
          <View style={styles.noticeBox}>
            <Info size={20} color={C.purple} />
            <Text style={styles.noticeText}>
              Fotoğraflar ilanla birlikte yüklenir. İlanın yönetici onayından sonra yayımlanır.
            </Text>
          </View>

          <TouchableOpacity onPress={() => setListingStep(1)} style={{ padding: 15, alignItems: "center" }}>
            <Text style={{ color: C.purple, fontWeight: "800" }}>✎ İlan Bilgilerini Düzenle</Text>
          </TouchableOpacity>
          <ActionButton
            title={
              busy
                ? "Gönderiliyor..."
                : "İlanı Onaya Gönder"
            }
            Icon={CheckCircle2}
            kind="orange"
            disabled={busy}
            onPress={createListing}
          />
          </>
          )}
        </ScrollView>
      ) : tab === "mesajlar" ? (
        // =================================================
        // MESAJLAR
        // =================================================

        <FlatList
          key="messages-list"
          data={(unreadMessagesOnly
            ? conversations.filter((item) => messages.some((m) =>
                !!item.sohbet_id && m.sohbet_id === item.sohbet_id && m.alici_id === userId && !m.okundu))
            : conversations).filter((item) => {
              const term = messageSearch.trim().toLocaleLowerCase("tr-TR");
              if (!term) return true;
              const other = item.gonderen_id === userId ? item.alici_id : item.gonderen_id;
              const listing = chatListings[item.ilan_id] || listings.find(l => l.id === item.ilan_id) || myListings.find(l => l.id === item.ilan_id);
              return [chatDisplayName(other ?? ""), listing?.baslik || "", item.mesaj || ""].some(v => v.toLocaleLowerCase("tr-TR").includes(term));
            })}
          keyExtractor={(item) => {
            const other =
              item.gonderen_id === userId
                ? item.alici_id
                : item.gonderen_id;

            return item.sohbet_id ?? `${item.ilan_id}-${other}`;
          }}
          contentContainerStyle={styles.messageListContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.messageListHeader}>
              <View style={styles.messageHero}>
                <View style={styles.messageHeroGlow} />
                <View style={styles.messageListHeading}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.messageHeroEyebrow}>PAYLAŞ GİTSİN</Text>
                    <Text style={styles.messageHeroTitle}>Mesajlarım</Text>
                    <Text style={styles.messageHeroSubtitle}>
                      {unreadMessageCount > 0
                        ? `${unreadMessageCount} okunmamış mesajın var`
                        : "Paylaşmanın başladığı yer"}
                    </Text>
                  </View>
                  <TouchableOpacity style={styles.messageHeroSearch}
                    onPress={() => setMessageSearchOpen(v => !v)}
                    accessibilityLabel="Mesajlarda ara">
                    <Search size={23} color={C.white} />
                  </TouchableOpacity>
                </View>
              </View>
              {messageSearchOpen && (
                <TextInput style={styles.messageSearchInput} value={messageSearch}
                  onChangeText={setMessageSearch}
                  placeholder="Kişi, ilan veya mesaj ara..."
                  placeholderTextColor={C.muted} autoCapitalize="none" />
              )}
              <View style={styles.messageFilterRow}>
                <TouchableOpacity style={[styles.messageFilterChip, !unreadMessagesOnly && styles.messageFilterChipActive]}
                  onPress={() => setUnreadMessagesOnly(false)}>
                  <Text style={[styles.messageFilterText, !unreadMessagesOnly && styles.messageFilterTextActive]}>Tüm sohbetler</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.messageFilterChip, unreadMessagesOnly && styles.messageFilterChipActive]}
                  onPress={() => setUnreadMessagesOnly(true)}>
                  <Text style={[styles.messageFilterText, unreadMessagesOnly && styles.messageFilterTextActive]}>
                    Okunmamış {unreadMessageCount > 0 ? `(${unreadMessageCount})` : ""}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={styles.messageSectionRow}>
                <Text style={styles.messageSectionTitle}>Sohbetlerin</Text>
                <Text style={styles.messageSectionCount}>{conversations.length} konuşma</Text>
              </View>
            </View>
          }
          renderItem={({ item }) => {
            const listing = chatListings[item.ilan_id] ||
              listings.find((l) => l.id === item.ilan_id) ||
              myListings.find((l) => l.id === item.ilan_id);

            const other =
              item.gonderen_id === userId
                ? item.alici_id
                : item.gonderen_id;

            return (
              <TouchableOpacity
                style={styles.messageConversationRow}
                onLongPress={() => confirmDeleteConversation(item.sohbet_id)}
                delayLongPress={500}
                onPress={() => {
                  if (listing) {
                    openChat(listing, other, item.sohbet_id);
                  } else {
                    Alert.alert(
                      "Sohbet açılamadı",
                      "Bu sohbetin ilanı aktif listede bulunmuyor. Eski ilanlar için sohbet bilgisi bağlantısını ayrıca tamamlayacağız."
                    );
                  }
                }}
              >
                <View style={styles.messageThumb}>
                  {listing && photoOf(listing) ? (
                    <Image source={{ uri: photoOf(listing)! }} style={styles.messageThumbImage} resizeMode="cover" />
                  ) : <Package size={26} color={C.purple} />}
                </View>
                <View style={styles.messageRowBody}>
                  <View style={styles.messageRowTop}>
                    {chatProfiles[other ?? ""]?.profil_fotografi ? (
                      <Image source={{ uri: chatProfiles[other ?? ""].profil_fotografi! }} style={styles.messageMiniAvatar} />
                    ) : (
                      <View style={styles.messageMiniAvatarFallback}><UserRound size={13} color={C.purple} /></View>
                    )}
                    <Text style={styles.messageRowName} numberOfLines={1}>{chatDisplayName(other ?? "")}</Text>
                    <Text style={styles.messageRowTime}>{dateOf(item.olusturulma_tarihi)}</Text>
                  </View>
                  <Text style={styles.messageRowListing} numberOfLines={1}>
                    {listing?.baslik || `İlan #${item.ilan_id}`}
                  </Text>
                  <View style={styles.messageRowBottom}>
                    <Text style={styles.messageRowPreview} numberOfLines={1}>
                      {item.mesaj === "[PG_GORSEL_SILINDI]" ? "Bu görsel artık kullanılamıyor" : item.mesaj.startsWith("[PG_FOTO]") ? "📷 Fotoğraf" : item.mesaj.startsWith("[PG_KONUM]") ? "📍 Konum" : item.mesaj}
                    </Text>
                    {messages.some(m => !!item.sohbet_id && m.sohbet_id === item.sohbet_id && m.alici_id === userId && !m.okundu) && (
                      <View style={styles.messageUnreadDot} />
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              Icon={Inbox}
              title="Henüz mesajın yok"
              description="İlan sahiplerine mesaj gönderdiğinde görüşmelerin burada görünür."
            />
          }
        />
      ) : (
        // =================================================
        // PROFİL
        // =================================================

        <ScrollView
          contentContainerStyle={styles.pageContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.premiumProfileCard}>
            <View style={styles.premiumProfileGlow} />
            <View style={styles.premiumProfileIdentity}>
              <TouchableOpacity
                onPress={() => { void chooseProfilePhoto(); }}
                disabled={profilePhotoBusy || profileSaving}
                accessibilityLabel="Profil fotoğrafını değiştir"
                style={styles.profileAvatarAction}>
                <View style={[styles.avatar, styles.premiumAvatar]}>
                  {profile.profil_fotografi ? (
                    <Image source={{ uri: profile.profil_fotografi }}
                      style={styles.profileAvatarImage as ImageStyle} />
                  ) : (
                    <UserRound size={37} color={C.purple} strokeWidth={1.7} />
                  )}
                </View>
                <View style={styles.profileCameraBadge}>
                  {profilePhotoBusy ? <ActivityIndicator size="small" color={C.white} />
                    : <Camera size={17} color={C.white} />}
                </View>
              </TouchableOpacity>
              <View style={styles.premiumProfileNameArea}>
                <Text style={styles.premiumProfileName} numberOfLines={2}>
                  {profile.ad_soyad.trim() || profile.kullanici_adi.trim() || "Profilim"}
                </Text>
                <Text style={styles.premiumProfileEmail} numberOfLines={1}>
                  {session?.user.email || "Giriş yapılmadı"}
                </Text>
                <View style={styles.premiumSessionChip}>
                  <CheckCircle2 size={14} color="#FFFFFF" />
                  <Text style={styles.premiumSessionText}>Oturum açık</Text>
                </View>
              </View>
            </View>
            <View style={styles.premiumStatsBar}>
              {[
                { label: "İlanım", count: myListings.length, Icon: Package, filter: "all" },
                { label: "Yayında", count: myListings.filter((x) => x.durum === "aktif").length, Icon: CheckCircle2, filter: "aktif" },
                { label: "Teslim", count: myListings.filter((x) => x.durum === "teslim_edildi").length, Icon: Gift, filter: "teslim_edildi" },
                { label: "Bekleyen", count: myListings.filter((x) => x.durum === "onay_bekliyor").length, Icon: Clock3, filter: "onay_bekliyor" },
              ].map((stat) => (
                <TouchableOpacity key={stat.label} style={styles.premiumStat} accessibilityRole="button" onPress={() => { setMyListingsFilter(stat.filter as "all" | "aktif" | "teslim_edildi" | "onay_bekliyor"); setPage("myListings"); }}>
                  <stat.Icon size={19} color="#FFFFFF" strokeWidth={2} />
                  <Text style={styles.premiumStatValue}>{stat.count}</Text>
                  <Text style={styles.premiumStatLabel}>{stat.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.profileEditCard}>
            <Text style={styles.profileEditTitle}>Profil bilgilerim</Text>
            {profileLoading ? (
              <ActivityIndicator color={C.purple} style={{ marginVertical: 18 }} />
            ) : (
              <>
                {([
                  ["ad_soyad", "Ad soyad"],
                  ["kullanici_adi", "Kullanıcı adı"],
                  ["biyografi", "Biyografi"],
                  ["telefon", "Telefon"],
                ] as const).map(([field, label]) => (
                  <View key={field} style={styles.profileEditField}>
                    <Text style={styles.profileEditLabel}>{label}</Text>
                    <TextInput
                      style={[styles.profileEditInput,
                        field === "biyografi" && styles.profileEditBio]}
                      value={profile[field]}
                      onChangeText={(v) => setProfile((old) => ({ ...old, [field]: v }))}
                      placeholder={label}
                      placeholderTextColor={C.muted}
                      multiline={field === "biyografi"}
                      maxLength={field === "biyografi" ? 300 : 120}
                      keyboardType={field === "telefon" ? "phone-pad" : "default"}
                      textAlignVertical={field === "biyografi" ? "top" : "center"}
                    />
                  </View>
                ))}
                <View style={styles.profileSwitchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.profileEditLabel}>Telefon numaramı göster</Text>
                    <Text style={styles.profileEditHint}>
                      Açarsan diğer kullanıcılar numaranı görebilir.
                    </Text>
                  </View>
                  <Switch
                    value={profile.telefon_goster}
                    onValueChange={(v) => setProfile((old) => ({ ...old, telefon_goster: v }))}
                    trackColor={{ false: C.border, true: C.purple }}
                  />
                </View>
                <TouchableOpacity
                  style={[styles.premiumSaveButton, (profileSaving || profilePhotoBusy) && { opacity: 0.6 }]}
                  disabled={profileSaving || profilePhotoBusy}
                  onPress={() => { void saveProfile(); }}>
                  <View style={styles.premiumSaveShine} />
                  <Save size={22} color={C.white} strokeWidth={2.5} />
                  <Text style={styles.premiumSaveText}>
                    {profileSaving ? "Kaydediliyor..." : "Değişiklikleri Kaydet"}
                  </Text>
                  <ChevronRight size={21} color={C.white} />
                </TouchableOpacity>
              </>
            )}
          </View>

          <Text style={styles.profileSectionTitle}>
            Hesabım
          </Text>

          {[
            {
              title: "İlanlarım",
              subtitle:
                "Paylaştığım ürünler",
              Icon: Package,
              tone: "purple",
              target: "myListings" as Page,
            },
            {
              title: "Taleplerim",
              subtitle:
                "Talep ettiğim ürünler",
              Icon: Gift,
              tone: "orange",
              target: "requests" as Page,
            },
            {
              title: "Bildirimlerim",
              subtitle:
                "Hesap hareketleri",
              Icon: Bell,
              tone: "purple",
              target: "notifications" as Page,
            },
            {
              title: "Hesap Uyarılarım",
              subtitle: "Yönetici uyarıları ve geçerlilik süreleri",
              Icon: ShieldCheck,
              tone: "orange",
              target: "accountWarnings" as Page,
            },
          ].map((item) => (
            <TouchableOpacity
              key={item.target}
              style={styles.profileMenuItem}
              onPress={() => {
                loadUserData();
                if (item.target === "accountWarnings") void loadAccountWarnings();
                if (item.target === "myListings") setMyListingsFilter("all");
                setPage(item.target);
              }}
            >
              <View style={[styles.profileMenuIcon, item.tone === "orange" ? styles.profileMenuIconOrange : styles.profileMenuIconPurple]}>
                <View style={styles.profileMenuIconHighlight} />
                <item.Icon
                  size={24}
                  color={C.white}
                  strokeWidth={2.5}
                />
                <View style={[styles.profileMenuIconAccent, item.tone === "orange" ? styles.profileMenuAccentPurple : styles.profileMenuAccentOrange]} />
              </View>

              <View style={styles.rowContent}>
                <Text style={styles.profileMenuTitle}>
                  {item.title}
                </Text>

                <Text style={styles.profileMenuSubtitle}>
                  {item.subtitle}
                </Text>
              </View>

              <ChevronRight
                size={19}
                color={C.muted}
              />
            </TouchableOpacity>
          ))}

          <Text style={styles.profileSectionTitle}>
            Hesap İşlemleri
          </Text>

          <TouchableOpacity
            style={styles.profileMenuItem}
            onPress={refreshAll}
          >
            <View style={[styles.profileMenuIcon, styles.profileMenuIconPurple]}>
              <View style={styles.profileMenuIconHighlight} />
              <RefreshCw
                size={24}
                color={C.white}
                strokeWidth={2.5}
              />
              <View style={[styles.profileMenuIconAccent, styles.profileMenuAccentOrange]} />
            </View>

            <View style={styles.rowContent}>
              <Text style={styles.profileMenuTitle}>
                Bilgilerimi Yenile
              </Text>
            </View>

            <ChevronRight
              size={19}
              color={C.muted}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.profileMenuItem, { opacity: busy ? 0.5 : 1 }]}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Hesabımı kalıcı olarak sil"
            onPress={confirmDeleteAccount}
          >
            <View style={[styles.profileMenuIcon, { backgroundColor: C.red }]}>
              <LogOut size={24} color={C.white} strokeWidth={2.5} />
            </View>
            <View style={styles.rowContent}>
              <Text style={[styles.profileMenuTitle, { color: C.red }]}>Hesabımı Kalıcı Sil</Text>
              <Text style={styles.profileMenuSubtitle}>Bu işlem geri alınamaz</Text>
            </View>
            <ChevronRight size={19} color={C.muted} />
          </TouchableOpacity>

          <View style={styles.noticeBox}>
            <ShieldCheck
              size={20}
              color={C.purple}
            />

            <Text style={styles.noticeText}>
              İlan verme, mesajlaşma ve
              favori işlemleri mevcut
              kullanıcı sözleşmesi
              onayına tabidir. Onay
              verilmemişse işlem
              reddedilebilir.
            </Text>
          </View>

          {!IS_EXPO_GO && (
            <ActionButton
              title="Reklam Gizlilik Tercihleri"
              Icon={ShieldCheck}
              onPress={openAdsPrivacyOptions}
            />
          )}

          <ActionButton
            title="Destek ve İletişim"
            Icon={ShieldCheck}
            onPress={async () => {
              try {
                await SozlesmeWebBrowser.openBrowserAsync(
                  "https://paylasgitsin.tr/destek"
                );
              } catch {
                Alert.alert("Hata", "Destek sayfası açılamadı.");
              }
            }}
          />

          <ActionButton
            title="Güvenli Çıkış Yap"
            Icon={LogOut}
            kind="danger"
            disabled={busy}
            onPress={() => {
              Alert.alert(
                "Çıkış Yap",
                "Hesabından çıkış yapmak istiyor musun?",
                [
                  {
                    text: "Vazgeç",
                    style: "cancel",
                  },
                  {
                    text: "Çıkış Yap",
                    style: "destructive",
                    onPress: signOut,
                  },
                ]
              );
            }}
          />
        </ScrollView>
      )}

      {/* PROFESYONEL ALT NAVİGASYON */}

      <View style={styles.bottomNav}>
        {tabs.map(({ id, title, Icon }) => {
          const active = tab === id;
          const addButton = id === "ilan";

          return (
            <TouchableOpacity
              key={id}
              style={styles.navItem}
              onPress={() => openTab(id)}
              activeOpacity={0.8}
            >
              <View
                style={[
                  styles.navIcon,
                  active && !addButton && styles.navIconActive,
                  addButton && styles.navAddIcon,
                ]}
              >
                {addButton ? (
                  <View style={styles.navHeartButton}>
                    <Heart
                      size={66}
                      color={C.orange}
                      fill={C.orange}
                      strokeWidth={1.5}
                    />
                    <Plus
                      size={29}
                      color={C.white}
                      strokeWidth={3.2}
                      style={styles.navHeartPlus}
                    />
                  </View>
                ) : (
                  <Icon
                    size={22}
                    color={active ? C.purple : "#968BA4"}
                    strokeWidth={active ? 2.5 : 2}
                    fill={id === "favoriler" && active ? C.purple : "none"}
                  />
                )}
                {id === "mesajlar" && unreadMessageCount > 0 && (
                  <View style={styles.navUnreadBadge}>
                    <Text style={styles.navUnreadBadgeText}>
                      {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
                    </Text>
                  </View>
                )}
              </View>

              <Text
                style={[
                  styles.navLabel,
                  active &&
                    styles.navLabelActive,
                ]}
              >
                {title}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({
  // Yalnızca Keşfet ve Favoriler.
  newFeedScreen: { backgroundColor: F.white },
  newFeedTopBar: { borderBottomWidth: 0, paddingHorizontal: 16, paddingBottom: 9 },
  newFeedBell: { backgroundColor: F.white },
  newFeedContent: { paddingHorizontal: 14, paddingTop: 7, paddingBottom: 24, flexGrow: 1 },
  newFeedLocationRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  newFeedLocationButton: {
    flex: 1, flexDirection: "row", alignItems: "center", gap: 10,
    minHeight: 46, paddingHorizontal: 12, borderRadius: 12,
    borderWidth: 1, borderColor: F.border, backgroundColor: F.white,
  },
  newFeedLocationLabel: { flex: 1, color: F.ink, fontSize: 14, fontWeight: "700" },
  newFeedFilterButton: {
    width: 46, height: 46, borderRadius: 12, borderWidth: 1,
    borderColor: F.border, alignItems: "center", justifyContent: "center",
    backgroundColor: F.white,
  },
  newFeedFilterActive: { borderColor: F.purple, backgroundColor: "#F3ECFB" },
  newFeedSearch: {
    flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46,
    borderRadius: 12, backgroundColor: F.surface, paddingHorizontal: 13, marginBottom: 12,
  },
  newFeedSearchInput: { flex: 1, minWidth: 0, fontSize: 15, color: F.ink, paddingVertical: 10 },
  newFeedAd: {
    borderWidth: 1, borderColor: F.border, borderRadius: 14,
    marginTop: 2, marginBottom: 8, paddingVertical: 8,
  },
  newFeedSectionHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    gap: 7, marginTop: 15, marginBottom: 12,
  },
  newFeedSectionTitle: { flexShrink: 1, color: F.ink, fontSize: 19, fontWeight: "800", letterSpacing: -0.5 },
  newFeedTextAction: { flexDirection: "row", alignItems: "center", paddingVertical: 5, gap: 1 },
  newFeedActionText: { color: F.purple, fontSize: 12, fontWeight: "700" },
  newFeedCount: { color: F.muted, fontSize: 12, fontWeight: "600" },
  newFeedCategoryScroll: { flexGrow: 0, marginBottom: 5 },
  newFeedCategories: { gap: 7, paddingBottom: 5, paddingRight: 1 },
  newFeedCategory: { width: 54, alignItems: "center", gap: 6 },
  newFeedCategoryTile: {
    width: 50, height: 50, borderRadius: 14, borderWidth: 1.5,
    borderColor: "transparent", alignItems: "center", justifyContent: "center",
  },
  newFeedCategoryLabel: { textAlign: "center", color: F.ink, fontSize: 10, fontWeight: "700", lineHeight: 13 },
  newFeedRow: { flexDirection: "row", gap: 12, marginBottom: 12 },
  newFeedCard: {
    flex: 1, minWidth: 0, borderWidth: 1, borderColor: F.border, backgroundColor: F.white,
    borderRadius: 14, overflow: "hidden",
  },
  newFeedCardSpacer: { flex: 1, minWidth: 0 },
  newFeedCardTap: { flex: 1 },
  newFeedImage: { width: "100%", aspectRatio: 4 / 3, backgroundColor: F.surface, alignItems: "center", justifyContent: "center" },
  newFeedUrgentBadge: {
    position: "absolute", top: 8, left: 8, flexDirection: "row", alignItems: "center",
    gap: 3, backgroundColor: "#FFF0E3", borderRadius: 10, paddingHorizontal: 7, paddingVertical: 4,
  },
  newFeedUrgentText: { color: "#9A4100", fontSize: 10, fontWeight: "700" },
  newFeedFavorite: {
    position: "absolute", top: 7, right: 7, width: 36, height: 36,
    borderRadius: 18, backgroundColor: F.white, alignItems: "center", justifyContent: "center",
  },
  newFeedCardInfo: { paddingHorizontal: 10, paddingTop: 9, paddingBottom: 11 },
  newFeedCardTitle: { color: F.ink, fontSize: 13, fontWeight: "800", letterSpacing: -0.2 },
  newFeedFreeBadge: {
    alignSelf: "flex-start", borderRadius: 20, backgroundColor: F.purple,
    paddingHorizontal: 10, paddingVertical: 3, marginTop: 6, marginBottom: 7,
  },
  newFeedFreeText: { color: F.white, fontSize: 10, fontWeight: "700" },
  newFeedMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  newFeedLocation: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 3 },
  newFeedAge: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 },
  newFeedMetaText: { color: F.muted, fontSize: 10, fontWeight: "600", flexShrink: 1 },
  newFeedFavoriteHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    gap: 12, marginTop: 12, marginBottom: 18,
  },
  newFeedHeadingBody: { flex: 1, minWidth: 0 },
  newFeedFavoriteTitle: { color: F.ink, fontSize: 25, fontWeight: "800", letterSpacing: -0.7 },
  newFeedFavoriteCount: { color: F.muted, fontSize: 13, fontWeight: "600", marginTop: 5 },
  newFeedClear: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-end", paddingVertical: 7, marginBottom: 6 },
  newFeedClearText: { color: F.muted, fontSize: 12, fontWeight: "600" },
  newFeedEmpty: { alignItems: "center", paddingHorizontal: 20, paddingVertical: 46, gap: 9 },
  newFeedEmptyTitle: { color: F.ink, fontSize: 19, fontWeight: "800", textAlign: "center" },
  newFeedEmptyText: { color: F.muted, fontSize: 13, textAlign: "center", lineHeight: 20 },
  newFeedEmptyButton: { marginTop: 10, backgroundColor: F.purple, borderRadius: 12, paddingHorizontal: 19, paddingVertical: 13 },
  newFeedEmptyButtonText: { color: F.white, fontSize: 13, fontWeight: "700" },
  newFeedUtilityLinks: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12, marginTop: -7, marginBottom: 5 },
  newFeedUtilityText: { color: F.purple, fontSize: 11, fontWeight: "600", paddingVertical: 7 },

  pgManageCard: {
    backgroundColor: C.white, borderWidth: 1, borderColor: C.border,
    borderRadius: 20, padding: 14, marginBottom: 13,
  },
  pgCardTop: { flexDirection: "row", alignItems: "center", gap: 13 },
  pgThumb: {
    width: 88, height: 96, borderRadius: 14, backgroundColor: C.purpleSoft,
    alignItems: "center", justifyContent: "center", overflow: "hidden",
  },
  pgThumbImage: { width: "100%", height: "100%" },
  pgCardInfo: { flex: 1, gap: 5 },
  pgCardTitle: { color: C.ink, fontSize: 16, fontWeight: "800" },
  pgCardMeta: { color: C.muted, fontSize: 12, lineHeight: 18 },
  pgCardDate: { color: C.muted, fontSize: 11, marginTop: 2 },
  pgStatusPill: {
    alignSelf: "flex-start", borderRadius: 30, backgroundColor: C.purpleSoft,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  pgStatusLabel: { color: C.purpleDark, fontSize: 11, fontWeight: "800" },
  pgManageActions: {
    flexDirection: "row", gap: 10, marginTop: 14,
    paddingTop: 12, borderTopWidth: 1, borderTopColor: C.border,
  },
  pgEditAction: {
    flex: 1, backgroundColor: C.purpleSoft, borderRadius: 11,
    paddingVertical: 11, alignItems: "center",
  },
  pgEditActionText: { color: C.purple, fontSize: 13, fontWeight: "800" },
  pgDeleteAction: {
    minWidth: 75, backgroundColor: C.redSoft, borderRadius: 11,
    paddingVertical: 11, alignItems: "center",
  },
  pgDeleteActionText: { color: C.red, fontSize: 13, fontWeight: "800" },
  pgDetailAction: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.border,
  },
  pgDetailActionText: { color: C.purple, fontSize: 13, fontWeight: "800" },
  pgWarningsIntro: {
    flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18,
  },
  pgWarningIcon: {
    width: 48, height: 48, backgroundColor: C.orangeSoft,
    borderRadius: 14, justifyContent: "center", alignItems: "center",
  },
  pgWarningsHeading: { color: C.ink, fontSize: 16, fontWeight: "900" },
  pgWarningCard: {
    backgroundColor: "#FFF9F0", borderWidth: 1, borderColor: "#FFD8A4",
    borderRadius: 18, padding: 16, marginBottom: 14,
  },
  pgWarningHeadingRow: {
    flexDirection: "row", justifyContent: "space-between", gap: 8,
    alignItems: "center", marginBottom: 14,
  },
  pgWarningLabel: { color: C.ink, fontSize: 12, fontWeight: "800" },
  pgWarningReason: { color: C.ink, fontSize: 13, lineHeight: 20, marginTop: 6 },
  pgWarningDates: {
    flexDirection: "row", gap: 12, backgroundColor: C.white,
    borderRadius: 12, padding: 12, marginTop: 14,
  },
  pgWarningDate: { color: C.ink, fontSize: 11, fontWeight: "700", marginTop: 5 },
  pgWarningFoot: {
    backgroundColor: C.white, borderRadius: 10, padding: 11,
    color: C.muted, fontSize: 11, lineHeight: 17, marginTop: 10,
  },
  pgExpiredPill: { backgroundColor: "#EDE9F0" },
  pgExpiredText: { color: C.muted },
  pgWarningError: { color: C.red, marginTop: 24, lineHeight: 21 },
  ownerManageCard: {
    padding: 16, borderRadius: 16, borderWidth: 1,
    borderColor: C.border, backgroundColor: C.white, marginVertical: 14,
  },
  ownerManageHeading: {fontSize: 16, fontWeight: "900", color: C.ink},
  ownerManageSub: {fontSize: 12, color: C.muted, marginTop: 5},
  ownerManageRow: {flexDirection: "row", gap: 10, marginTop: 14},
  ownerEditButton: {
    flex: 1, backgroundColor: C.purple, padding: 13,
    alignItems: "center", borderRadius: 12,
  },
  ownerDeleteButton: {
    flex: 1, backgroundColor: C.purpleSoft, padding: 13,
    alignItems: "center", borderRadius: 12,
  },
  ownerEditText: {fontWeight: "800", color: C.white},
  ownerDeleteText: {fontWeight: "800", color: C.red},

  navUnreadBadge: {
    position: "absolute", top: -7, right: -13, minWidth: 19,
    height: 19, borderRadius: 10, backgroundColor: C.orange,
    justifyContent: "center", alignItems: "center", paddingHorizontal: 3,
  },
  navUnreadBadgeText: {color: C.white, fontSize: 10, fontWeight: "900"},
  bulkAction: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 7, padding: 12, backgroundColor: C.purpleSoft, borderRadius: 12,
    marginHorizontal: 14, marginVertical: 7,
  },
  bulkActionText: {fontSize: 12, fontWeight: "800", color: C.purple},
  listingManagementActions: {flexDirection: "row", gap: 14, marginTop: 9},
  listingManagementButton: {paddingVertical: 7, paddingHorizontal: 10,
    borderRadius: 9, backgroundColor: C.purpleSoft},
  listingManagementEdit: {color: C.purple, fontSize: 12, fontWeight: "800"},
  listingManagementDelete: {color: C.red, fontSize: 12, fontWeight: "800"},
  editInput: {
    borderWidth: 1, borderColor: C.border, borderRadius: 12,
    padding: 12, marginBottom: 14, color: C.ink, backgroundColor: C.white,
  },
  editCategoryChip: {
    borderWidth: 1, borderColor: C.border, paddingHorizontal: 12,
    paddingVertical: 10, borderRadius: 12, marginRight: 7,
  },
  searchExtras: {flexDirection: "row", alignItems: "center", gap: 8,
    flexWrap: "wrap", marginVertical: 8},
  clearFilters: {flexDirection: "row", alignItems: "center", gap: 5, padding: 9},
  clearFiltersText: {fontSize: 11, color: C.muted, fontWeight: "700"},

  cityPickerOuter: {marginBottom: 13},
  cityPickerButton: {
    flexDirection: "row", alignItems: "center", gap: 11,
    borderWidth: 1, borderColor: C.border, borderRadius: 14,
    backgroundColor: C.white, paddingHorizontal: 14, minHeight: 51,
  },
  cityPickerDisabled: {backgroundColor: C.background, opacity: 0.55},
  cityPickerValue: {flex: 1, fontSize: 14, fontWeight: "700", color: C.ink},
  cityPickerOverlay: {
    flex: 1, backgroundColor: "rgba(18,12,27,0.5)",
    justifyContent: "flex-end",
  },
  cityPickerSheet: {
    height: "82%", borderTopLeftRadius: 23, borderTopRightRadius: 23,
    backgroundColor: C.white, padding: 18,
  },
  cityPickerSearch: {
    borderWidth: 1, borderColor: C.border, backgroundColor: C.background,
    borderRadius: 12, padding: 12, marginBottom: 10, color: C.ink,
  },
  cityPickerOption: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingVertical: 15, paddingHorizontal: 10,
    borderBottomWidth: 1, borderBottomColor: C.border,
  },
  cityPickerOptionText: {fontSize: 15, color: C.ink, fontWeight: "600"},
  deliverySection: {
    borderRadius: 18, borderWidth: 1, borderColor: C.border,
    backgroundColor: C.white, padding: 14, marginTop: 14, marginBottom: 18,
  },
  deliveryMapContainer: {
    overflow: "hidden", borderRadius: 13, marginTop: 12,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.purpleSoft,
  },
  mapCoordinates: {color: C.muted, fontSize: 12, marginTop: 9, fontWeight: "700"},
  mapError: {color: C.red, fontSize: 12, padding: 8},
  mapDirectionsButton: {
    marginTop: 12, borderRadius: 12, backgroundColor: C.purple,
    padding: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  mapDirectionsText: {color: C.white, fontWeight: "800", fontSize: 14},
  urgentPanel: {
    backgroundColor: C.white, borderRadius: 18, padding: 15,
    borderWidth: 1, borderColor: C.border, marginBottom: 18,
  },
  urgentHeading: {flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 12},
  urgentTitle: {color: C.ink, fontSize: 16, fontWeight: "900"},
  urgentChoiceRow: {flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10},
  urgentChoice: {
    flex: 1, minWidth: 115, borderRadius: 11, padding: 12,
    borderWidth: 1, borderColor: C.border, alignItems: "center",
  },
  urgentChoiceActive: {borderColor: C.purple, backgroundColor: C.purpleSoft},
  urgentChoiceText: {color: C.purple, fontWeight: "800", fontSize: 12},
  urgentHour: {
    flex: 1, borderWidth: 1, borderColor: C.border,
    borderRadius: 10, paddingVertical: 10, alignItems: "center",
  },
  urgentActiveBanner: {
    backgroundColor: C.orangeSoft, borderRadius: 13, padding: 12,
    flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 12,
  },
  urgentActiveText: {color: C.orange, fontWeight: "900", fontSize: 13},
  publicProfileCard: {
    alignItems: "center", padding: 22, borderRadius: 20, backgroundColor: C.white,
    borderWidth: 1, borderColor: C.border, marginBottom: 20,
  },
  publicAvatar: {
    width: 88, height: 88, borderRadius: 44, backgroundColor: C.purpleSoft,
    alignItems: "center", justifyContent: "center", overflow: "hidden",
  },
  publicAvatarImage: { width: 88, height: 88, borderRadius: 44 },
  publicName: { fontSize: 21, fontWeight: "900", color: C.ink, marginTop: 13 },
  publicCount: { fontSize: 13, color: C.muted, marginTop: 6, marginBottom: 14 },
  publicReportButton: {
    flexDirection: "row", alignItems: "center", gap: 9,
    width: "100%", paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.border,
  },
  publicListingImage: { width: 64, height: 64, borderRadius: 12 },
  publicOwnerLink: {
    flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1,
    borderColor: C.border, borderRadius: 16, padding: 13,
    backgroundColor: C.white, marginVertical: 14,
  },
  publicOwnerIcon: {
    width: 43, height: 43, borderRadius: 22, backgroundColor: C.purpleSoft,
    alignItems: "center", justifyContent: "center",
  },
  publicOwnerTitle: { color: C.ink, fontSize: 14, fontWeight: "900" },
  publicOwnerSub: { color: C.muted, fontSize: 11, marginTop: 3 },
  chatActions: {
    flexDirection: "row", justifyContent: "space-around", padding: 10,
    backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border,
  },
  chatAction: { flexDirection: "row", alignItems: "center", gap: 7, padding: 6 },
  chatActionText: { color: C.purple, fontWeight: "700", fontSize: 12 },
  chatActionDanger: { color: C.red, fontWeight: "700", fontSize: 12 },
  messageReportButton: { flexDirection: "row", gap: 4, alignItems: "center", marginTop: 8 },
  messageReportText: { color: C.red, fontSize: 10, fontWeight: "700" },
  profileAvatarAction: { position: "relative" },
  profileAvatarImage: { width: 86, height: 86, borderRadius: 43 },
  profileCameraBadge: {
    position: "absolute", right: -3, bottom: 10,
    backgroundColor: C.orange, width: 31, height: 31, borderRadius: 16,
    alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: C.white,
  },
  profileStatsRow: {
    flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 18,
  },
  profileStat: {
    flexBasis: "47%", flexGrow: 1, backgroundColor: C.white,
    borderWidth: 1, borderColor: C.border, borderRadius: 15,
    alignItems: "center", padding: 14,
  },
  profileStatValue: { color: C.purple, fontSize: 23, fontWeight: "900" },
  profileStatLabel: { color: C.muted, fontSize: 11, marginTop: 5, fontWeight: "700" },
  profileEditCard: {
    backgroundColor: C.white, borderWidth: 1, borderColor: C.border,
    borderRadius: 20, padding: 18, marginBottom: 20,
  },
  profileEditTitle: { color: C.ink, fontSize: 18, fontWeight: "900", marginBottom: 14 },
  profileEditField: { marginBottom: 13 },
  profileEditLabel: { color: C.ink, fontSize: 13, fontWeight: "800", marginBottom: 6 },
  profileEditInput: {
    borderWidth: 1, borderColor: C.border, backgroundColor: C.background,
    borderRadius: 12, minHeight: 46, paddingHorizontal: 12, color: C.ink, fontSize: 14,
  },
  profileEditBio: { height: 92, paddingTop: 12 },
  profileSwitchRow: {
    flexDirection: "row", alignItems: "center", gap: 12,
    marginBottom: 18, marginTop: 5,
  },
  profileEditHint: { color: C.muted, fontSize: 11, lineHeight: 16 },

  moderationPanel: {
    borderWidth: 1, borderColor: C.border, borderRadius: 18,
    backgroundColor: C.white, padding: 14, marginTop: 18,
  },
  moderationTitle: { fontSize: 13, fontWeight: "900", color: C.ink, marginBottom: 6 },
  moderationButton: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border,
  },
  moderationText: { flex: 1, color: C.purple, fontWeight: "700", fontSize: 13 },
  moderationRed: { flex: 1, color: C.red, fontWeight: "700", fontSize: 13 },
  reportBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  reportSheet: {
    backgroundColor: C.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, maxHeight: "85%",
  },
  reportHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14,
  },
  reportTitle: { color: C.ink, fontSize: 19, fontWeight: "900" },
  reportHint: { color: C.muted, fontSize: 13, marginBottom: 10 },
  reportReason: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    padding: 13, borderRadius: 12, borderWidth: 1,
    borderColor: C.border, marginBottom: 8,
  },
  reportReasonActive: { borderColor: C.purple, backgroundColor: C.purpleSoft },
  reportReasonText: { color: C.ink, fontSize: 13, fontWeight: "700" },
  reportInput: {
    borderWidth: 1, borderColor: C.border, borderRadius: 12, minHeight: 88,
    padding: 12, marginTop: 8, marginBottom: 14, color: C.ink, fontSize: 14,
  },

  detailStatusPill: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: C.greenSoft, borderRadius: 99,
    paddingHorizontal: 12, paddingVertical: 8,
  },
  detailStatusText: { color: C.green, fontSize: 11, fontWeight: "900" },
  detailCategoryLine: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center",
    gap: 8, marginTop: 12, marginBottom: 5,
  },
  detailMetaRow: {
    flexDirection: "row", flexWrap: "wrap", gap: 14, marginTop: 12, marginBottom: 12,
  },
  detailMetaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  detailMetaText: { color: C.muted, fontSize: 12, fontWeight: "600" },
  detailShareButton: {
    alignSelf: "flex-start", flexDirection: "row", alignItems: "center",
    gap: 8, borderRadius: 12, borderWidth: 1, borderColor: C.border,
    backgroundColor: C.white, paddingHorizontal: 14, paddingVertical: 10, marginTop: 16,
  },
  detailShareText: { color: C.purple, fontWeight: "800", fontSize: 13 },
  detailFreeCard: {
    backgroundColor: C.white, borderColor: C.border, borderWidth: 1,
    borderRadius: 20, padding: 18, marginTop: 18, marginBottom: 16,
  },
  detailFreeEyebrow: {
    fontSize: 10, letterSpacing: 2, color: C.purple, fontWeight: "900",
  },
  detailFreeTitle: {
    fontSize: 19, color: C.ink, fontWeight: "900", marginTop: 8,
  },
  detailFreeSubtitle: {
    fontSize: 13, color: C.muted, lineHeight: 21, marginTop: 8,
  },
  detailSafetyTitle: {
    fontSize: 14, color: C.ink, fontWeight: "900", marginBottom: 6,
  },

  galleryFrame: {
    height: 280, borderRadius: 20, overflow: "hidden",
    backgroundColor: "#EEE6F7",
  },
  galleryImage: { width: "100%", height: "100%" },
  galleryCounter: {
    position: "absolute", bottom: 12, right: 12,
    backgroundColor: "rgba(33,22,48,0.76)",
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
  },
  galleryCounterText: { color: C.white, fontWeight: "800", fontSize: 12 },
  galleryExpand: {
    position: "absolute", top: 12, right: 12,
    width: 34, height: 34, backgroundColor: C.white,
    borderRadius: 17, alignItems: "center", justifyContent: "center",
  },
  galleryThumbRow: { gap: 9, paddingTop: 12, paddingBottom: 4 },
  galleryThumbBorder: {
    borderRadius: 10, borderWidth: 2, borderColor: C.border,
    overflow: "hidden", padding: 2,
  },
  galleryThumbActive: { borderColor: C.orange },
  galleryThumb: { width: 60, height: 60, borderRadius: 6 },
  galleryModal: { flex: 1, backgroundColor: "#110B19" },
  galleryModalHeader: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 18, paddingVertical: 12,
  },
  galleryModalTitle: { flex: 1, color: C.white, fontSize: 15, fontWeight: "700" },
  galleryModalClose: { padding: 8, marginLeft: 12 },
  galleryModalCount: {
    color: C.white, textAlign: "center", fontWeight: "800", paddingVertical: 10,
  },
  galleryModalThumbs: { gap: 8, paddingHorizontal: 12, paddingBottom: 16 },
  galleryHelp: { color: C.muted, fontSize: 12, marginBottom: 10, lineHeight: 18 },
  photoCoverBadge: {
    position: "absolute", top: 5, left: 5,
    backgroundColor: C.orange, borderRadius: 7, paddingHorizontal: 6, paddingVertical: 3,
  },
  photoCoverBadgeText: { color: C.white, fontSize: 9, fontWeight: "900" },
  photoCoverButton: {
    backgroundColor: C.purpleSoft, borderRadius: 7,
    marginTop: 5, paddingVertical: 7, alignItems: "center",
  },
  photoCoverButtonActive: { backgroundColor: C.orangeSoft },
  photoCoverButtonText: { color: C.purple, fontWeight: "800", fontSize: 10 },
  photoCoverButtonTextActive: { color: C.orange },

  screen: {
    flex: 1,
    backgroundColor: C.background,
  },

  messageListContent: { paddingHorizontal: 16, paddingBottom: 42, flexGrow: 1 },
  messageHero: { backgroundColor: C.purple, borderRadius: 24, padding: 21, overflow: "hidden", minHeight: 142, justifyContent: "center" },
  messageHeroGlow: { position: "absolute", width: 180, height: 180, borderRadius: 90, right: -45, top: -65, backgroundColor: C.orange, opacity: 0.3 },
  messageHeroEyebrow: { color: "#E9D6FF", fontSize: 10, fontWeight: "800", letterSpacing: 2, marginBottom: 7 },
  messageHeroTitle: { color: C.white, fontSize: 29, fontWeight: "900" },
  messageHeroSubtitle: { color: "#F4E9FF", fontSize: 12, marginTop: 6 },
  messageHeroSearch: { width: 43, height: 43, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" },
  messageSectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4, marginBottom: 2 },
  messageSectionTitle: { color: C.ink, fontSize: 17, fontWeight: "800" },
  messageSectionCount: { color: C.muted, fontSize: 12 },
  messageThumb: { width: 66, height: 66, borderRadius: 16, overflow: "hidden", backgroundColor: C.purpleSoft, alignItems: "center", justifyContent: "center" },
  messageThumbImage: { width: 66, height: 66 },
  messageRowBody: { flex: 1, minWidth: 0, justifyContent: "center", gap: 5 },
  messageRowTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  messageMiniAvatar: { width: 20, height: 20, borderRadius: 10 },
  messageMiniAvatarFallback: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.purpleSoft, alignItems: "center", justifyContent: "center" },
  messageRowName: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: "700", color: C.muted },
  messageRowListing: { fontSize: 15, fontWeight: "800", color: C.ink },
  messageRowBottom: { flexDirection: "row", alignItems: "center", gap: 6 },
  messageRowPreview: { flex: 1, fontSize: 12, color: C.muted },
  messageListHeader: { paddingTop: 14, paddingBottom: 15, gap: 14 },
  messageListHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  messageListTitle: { fontSize: 29, fontWeight: "900", color: C.ink },
  messageCountPill: { backgroundColor: C.purple, minWidth: 29, height: 29, paddingHorizontal: 7, borderRadius: 16, justifyContent: "center", alignItems: "center" },
  messageCountText: { color: C.white, fontWeight: "800", fontSize: 14 },
  messageSearchButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.border, backgroundColor: C.white, alignItems: "center", justifyContent: "center" },
  messageSearchInput: { backgroundColor: C.white, borderRadius: 14, borderWidth: 1, borderColor: C.border, paddingHorizontal: 15, paddingVertical: 12, color: C.ink, fontSize: 14 },
  messageFilterRow: { flexDirection: "row", gap: 9 },
  messageFilterChip: { paddingVertical: 11, paddingHorizontal: 17, borderRadius: 24, backgroundColor: C.purpleSoft },
  messageFilterChipActive: { backgroundColor: C.purple },
  messageFilterText: { color: C.ink, fontSize: 13, fontWeight: "700" },
  messageFilterTextActive: { color: C.white },
  messageConversationRow: { flexDirection: "row", alignItems: "center", backgroundColor: C.white, borderRadius: 18, marginBottom: 10, paddingVertical: 14, paddingHorizontal: 13, gap: 12, borderWidth: 1, borderColor: C.border },
  messageRowTime: { fontSize: 10, color: C.muted, fontWeight: "600" },
  messageUnreadDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.orange },
  messageChatHeader: { backgroundColor: C.purpleDark, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 12, gap: 10 },
  messageBackButton: { padding: 7 },
  messageChatIdentity: { flex: 1, flexDirection: "row", alignItems: "center", gap: 11 },
  messageChatAvatar: { width: 43, height: 43, borderRadius: 22 },
  messageChatAvatarFallback: { backgroundColor: C.purpleSoft, alignItems: "center", justifyContent: "center" },
  messageChatName: { color: C.white, fontSize: 17, fontWeight: "800" },
  messageChatSub: { color: "#D9C7F3", fontSize: 12, marginTop: 3 },
  messageOptionsButton: { padding: 10 },
  messageOptionsOverlay: { flex: 1, backgroundColor: "#150C2770", justifyContent: "flex-end" },
  messageOptionsSheet: { backgroundColor: C.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },
  messageOptionsHandle: { width: 48, height: 5, borderRadius: 3, backgroundColor: C.border, alignSelf: "center", marginBottom: 18 },
  messageOptionsTitle: { fontSize: 20, color: C.ink, fontWeight: "900", textAlign: "center", marginBottom: 19 },
  messageOptionRow: { flexDirection: "row", alignItems: "center", gap: 14, padding: 17, borderWidth: 1, borderColor: C.border, borderRadius: 17, marginBottom: 8 },
  messageOptionText: { flex: 1, fontSize: 15, color: C.ink, fontWeight: "700" },
  messageOptionDanger: { backgroundColor: C.redSoft, borderColor: C.redSoft },
  messageOptionsCancel: { marginTop: 12, backgroundColor: C.purpleSoft, borderRadius: 18, paddingVertical: 17, alignItems: "center" },
  messageOptionsCancelText: { color: C.ink, fontSize: 16, fontWeight: "800" },
  topBar: {
    backgroundColor: C.white,
    paddingHorizontal: 20,
    paddingTop: 13,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  brand: {
    fontSize: 26,
    fontWeight: "900",
    color: C.purple,
    letterSpacing: -1,
  },

  brandOrange: {
    color: C.orange,
  },

  brandSubtitle: {
    fontSize: 11,
    color: C.muted,
    marginTop: 3,
  },

  notificationButton: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: C.purpleSoft,
    alignItems: "center",
    justifyContent: "center",
  },

  notificationBadge: {
    position: "absolute",
    right: -4,
    top: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 3,
    backgroundColor: C.orange,
    alignItems: "center",
    justifyContent: "center",
  },

  notificationCount: {
    fontSize: 10,
    color: C.white,
    fontWeight: "900",
  },

  feedContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 40,
  },

  exploreHero: { backgroundColor: C.purpleDark, borderRadius: 24, padding: 22, marginBottom: 16, overflow: "hidden", minHeight: 218 },
  exploreHeroEyebrow: {flexDirection: "row", alignItems: "center", gap: 8},
  exploreHeroEyebrowText: {color: "#FFE0C4", fontSize: 11, fontWeight: "900", letterSpacing: 1},
  exploreHeroTitle: {color: C.white, fontSize: 25, lineHeight: 33, fontWeight: "900", marginTop: 13, maxWidth: 310},
  exploreHeroDescription: {color: "#EEE2FC", fontSize: 13, marginTop: 8},
  exploreHeroAction: {backgroundColor: C.orange, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 13, alignSelf: "flex-start", marginTop: 18, zIndex: 1},
  exploreHeroActionText: {color: C.white, fontWeight: "900", fontSize: 13},
  exploreHeroGlow: {position: "absolute", width: 180, height: 180, borderRadius: 100, backgroundColor: "#F47A3B", opacity: 0.27, right: -60, bottom: -95},
  exploreSearchRow: {flexDirection: "row", alignItems: "center", gap: 9},
  exploreFilterButton: {width: 56, height: 56, borderRadius: 18, backgroundColor: C.white, borderWidth: 1, borderColor: "#EADDFB", justifyContent: "center", alignItems: "center"},
  exploreModalBackdrop: {flex: 1, backgroundColor: "#1D102B99", justifyContent: "flex-end"},
  exploreModalSheet: {backgroundColor: C.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, height: "82%"},
  exploreModalHeader: {flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 24},
  exploreModalTitle: {fontSize: 23, fontWeight: "900", color: C.ink},
  exploreModalLabel: {fontSize: 16, fontWeight: "800", color: C.ink, marginBottom: 14},
  exploreFilterChip: {paddingVertical: 11, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: C.border, marginRight: 8, backgroundColor: C.white},
  exploreFilterChipSelected: {backgroundColor: C.purple, borderColor: C.purple},
  exploreFilterChipText: {fontSize: 13, color: C.ink, fontWeight: "700"},
  exploreUrgentRow: {flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 18, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.border},
  exploreApplyButton: {backgroundColor: C.purple, borderRadius: 16, paddingVertical: 17, alignItems: "center", marginTop: 12},
  exploreApplyText: {color: C.white, fontSize: 15, fontWeight: "900"},
  exploreResetButton: {backgroundColor: "#F5F2F9", borderRadius: 16, paddingVertical: 15, alignItems: "center", marginTop: 10},
  exploreResetText: {color: C.ink, fontSize: 14, fontWeight: "800"},

  hero: {
    backgroundColor: C.purpleDark,
    borderRadius: 24,
    padding: 23,
    marginBottom: 20,
    overflow: "hidden",
  },

  heroLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  heroLabelText: {
    color: "#FFD2AE",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
  },

  heroTitle: {
    color: C.white,
    fontSize: 31,
    lineHeight: 39,
    fontWeight: "900",
    marginTop: 18,
    letterSpacing: -0.7,
  },

  heroDescription: {
    color: "#E0CEEF",
    fontSize: 13,
    lineHeight: 21,
    marginTop: 12,
    maxWidth: 270,
  },

  heroButton: {
    backgroundColor: C.orange,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 13,
    alignSelf: "flex-start",
    marginTop: 22,
  },

  heroButtonText: {
    color: C.white,
    fontSize: 13,
    fontWeight: "900",
  },

  searchBox: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#EADDFB",
    borderRadius: 19,
    height: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    shadowColor: "#6923B8",
    shadowOpacity: 0.10,
    shadowRadius: 12,
    elevation: 4,
  },

  searchInput: {
    flex: 1,
    fontSize: 14,
    color: C.ink,
  },

  filterTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 20,
    marginBottom: 10,
  },

  filterTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: C.ink,
  },

  locationFilters: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 22,
  },

  locationFilterInput: {
    flex: 1,
    minWidth: 0,
    height: 47,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 13,
    color: C.ink,
  },

  sectionTitle: {
    fontSize: 19,
    fontWeight: "900",
    color: C.ink,
  },

  categoryScroller: {
    marginTop: 18,
    marginBottom: 19,
    flexGrow: 0,
  },

  categoryCard: {
    width: 78,
    minHeight: 82,
    borderRadius: 19,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#EFE5FC",
    marginRight: 9,
    alignItems: "center",
    justifyContent: "center",
    padding: 7,
    shadowColor: "#8A43C6",
    shadowOpacity: 0.10,
    shadowRadius: 8,
    elevation: 3,
  },

  activeCategory: {
    backgroundColor: "#A219E7",
    borderColor: "#A219E7",
  },

  categoryIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: "#F7F0FF",
    alignItems: "center",
    justifyContent: "center",
  },

  categoryText: {
    fontSize: 10,
    color: "#332245",
    fontWeight: "800",
    marginTop: 5,
    textAlign: "center",
  },

  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },

  listSubtitle: {
    color: C.muted,
    fontSize: 11,
    marginTop: 5,
  },

  countBadge: {
    backgroundColor: C.purpleSoft,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },

  countText: {
    color: C.purple,
    fontSize: 11,
    fontWeight: "900",
  },

  feedAdContainer: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.white,
    borderRadius: 14,
    paddingVertical: 12,
    marginBottom: 13,
    overflow: "hidden",
  },
  feedAdLabel: {
    alignSelf: "flex-start",
    marginLeft: 12,
    marginBottom: 6,
    fontSize: 10,
    fontWeight: "700",
    color: C.muted,
  },

  listingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 13,
  },

  listingCard: {
    width: "48.5%",
    backgroundColor: C.white,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    overflow: "hidden",
    shadowColor: "#7020A6",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },

  listingImageArea: {
    height: 147,
    backgroundColor: "#EFE8F8",
    alignItems: "center",
    justifyContent: "center",
  },

  listingImage: {
    width: "100%",
    height: "100%",
  },

  freeBadge: {
    position: "absolute",
    left: 8,
    top: 8,
    backgroundColor: "#B31AE3",
    borderRadius: 16,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },

  freeBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "900",
  },

  favoriteButton: {
    position: "absolute",
    right: 8,
    top: 8,
    width: 35,
    height: 35,
    backgroundColor: "#FFFFFFE8",
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },

  listingInfo: {
    padding: 12,
  },

  listingTitle: {
    fontSize: 14,
    color: C.ink,
    fontWeight: "800",
    minHeight: 36,
  },

  listingCategory: {
    color: C.purple,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 6,
  },

  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 10,
  },

  locationText: {
    color: C.muted,
    fontSize: 10,
    flex: 1,
  },

  pageHeader: {
    backgroundColor: C.white,
    paddingHorizontal: 17,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: C.purpleSoft,
    alignItems: "center",
    justifyContent: "center",
  },

  pageHeaderTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: C.ink,
  },

  detailContent: {
    padding: 18,
    paddingBottom: 45,
  },

  detailImageArea: {
    height: 280,
    borderRadius: 20,
    backgroundColor: "#EEE6F7",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },

  detailImage: {
    width: "100%",
    height: "100%",
  },

  detailBadges: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 19,
  },

  greenBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: C.greenSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },

  greenBadgeText: {
    color: C.green,
    fontSize: 11,
    fontWeight: "900",
  },

  detailHeart: {
    width: 42,
    height: 42,
    backgroundColor: C.white,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  detailTitle: {
    fontSize: 25,
    fontWeight: "900",
    color: C.ink,
    marginTop: 15,
  },

  detailLocation: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 13,
  },

  detailLocationText: {
    color: C.muted,
    fontSize: 13,
  },

  categoryPill: {
    alignSelf: "flex-start",
    backgroundColor: C.purpleSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 15,
  },

  categoryPillText: {
    color: C.purple,
    fontSize: 12,
    fontWeight: "800",
  },

  divider: {
    height: 1,
    backgroundColor: C.border,
    marginVertical: 24,
  },

  description: {
    fontSize: 14,
    lineHeight: 24,
    color: "#62576E",
    marginTop: 12,
    marginBottom: 15,
  },

  safetyBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    padding: 16,
    borderRadius: 14,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    marginTop: 8,
    marginBottom: 12,
  },

  safetyText: {
    flex: 1,
    color: "#665973",
    fontSize: 12,
    lineHeight: 20,
  },

  noticeBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    padding: 16,
    borderRadius: 14,
    backgroundColor: C.purpleSoft,
    marginVertical: 17,
  },

  noticeText: {
    flex: 1,
    color: "#645274",
    fontSize: 12,
    lineHeight: 20,
  },

  actionButton: {
    minHeight: 53,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 12,
  },

  actionText: {
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
  },

  emptyState: {
    paddingHorizontal: 20,
    paddingVertical: 42,
    alignItems: "center",
  },

  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 23,
    backgroundColor: C.purpleSoft,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyTitle: {
    color: C.ink,
    fontSize: 17,
    fontWeight: "900",
    marginTop: 17,
  },

  emptyDescription: {
    color: C.muted,
    fontSize: 13,
    lineHeight: 21,
    marginTop: 8,
    textAlign: "center",
  },

  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: C.redSoft,
    borderRadius: 12,
    padding: 14,
    marginBottom: 15,
  },

  errorText: {
    color: C.red,
    fontSize: 12,
    flex: 1,
  },

  pageContent: {
    padding: 20,
    paddingBottom: 45,
    flexGrow: 1,
  },

  favoriteHero: {
    backgroundColor: C.purple,
    borderRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 25,
    marginBottom: 20,
    overflow: "hidden",
    shadowColor: C.purpleDark,
    shadowOpacity: 0.15,
    shadowRadius: 15,
    elevation: 5,
  },
  favoriteHeroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  favoriteHeroIcon: {
    width: 48,
    height: 48,
    borderRadius: 17,
    backgroundColor: C.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  favoriteHeroCounter: {
    backgroundColor: "rgba(255,255,255,0.17)",
    borderRadius: 30,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  favoriteHeroCounterText: {
    color: C.white,
    fontSize: 12,
    fontWeight: "800",
  },
  favoriteHeroTitle: {
    color: C.white,
    fontSize: 29,
    fontWeight: "900",
    letterSpacing: -0.7,
  },
  favoriteHeroSubtitle: {
    color: "#F0E1FF",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
    maxWidth: 290,
  },
  favoriteHeroAccent: {
    width: 62,
    height: 5,
    backgroundColor: C.orange,
    borderRadius: 10,
    marginTop: 19,
  },

  sectionIntro: {
    alignItems: "center",
    paddingVertical: 22,
  },

  largeIcon: {
    width: 70,
    height: 70,
    backgroundColor: C.orangeSoft,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 15,
  },

  sectionIntroTitle: {
    fontSize: 24,
    fontWeight: "900",
    color: C.ink,
    marginTop: 10,
  },

  sectionIntroText: {
    fontSize: 13,
    color: C.muted,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 20,
  },

  fieldGroup: {
    marginTop: 18,
  },

  fieldTitle: {
    color: C.ink,
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 9,
  },

  fieldInput: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 13,
    minHeight: 53,
    paddingHorizontal: 15,
    paddingVertical: 13,
    color: C.ink,
    fontSize: 14,
  },

  multilineInput: {
    height: 120,
    textAlignVertical: "top",
  },

  photoSection: {
    marginTop: 24,
  },
  photoPickerButton: {
    minHeight: 66,
    backgroundColor: C.white,
    borderColor: C.purple,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 15,
    gap: 10,
  },
  photoPickerText: {
    color: C.purple,
    fontWeight: "800",
    fontSize: 13,
    flex: 1,
  },
  photoCounter: {
    color: C.muted,
    fontWeight: "700",
    fontSize: 12,
  },
  photoPreviewScroll: {
    marginTop: 12,
  },
  photoPreviewWrap: {
    width: 112,
    height: 142,
    marginRight: 10,
    position: "relative",
  },
  photoPreview: {
    width: 112,
    height: 102,
    borderRadius: 12,
    backgroundColor: C.purpleSoft,
  },
  photoRemoveButton: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 25,
    height: 25,
    borderRadius: 13,
    backgroundColor: C.red,
    alignItems: "center",
    justifyContent: "center",
  },
  categorySectionHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginTop: 12, marginBottom: 12, gap: 8,
  },
  categorySectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  categorySectionIcon: {
    width: 39, height: 39, borderRadius: 13, backgroundColor: C.purpleSoft,
    alignItems: "center", justifyContent: "center",
  },
  categorySectionTitle: { color: C.ink, fontSize: 16, fontWeight: "900" },
  categorySectionSubtitle: { color: C.muted, fontSize: 11, marginTop: 3 },
  categorySwipeHint: { flexDirection: "row", alignItems: "center", gap: 3, padding: 7 },
  categorySwipeHintText: { color: C.purple, fontSize: 11, fontWeight: "800" },
  categoryScroll: { marginBottom: 10 },
  categoryScrollContent: { paddingRight: 18, paddingVertical: 3, gap: 9 },
  categoryColumn: { gap: 9 },
  categoryTile: {
    width: 182, height: 65, borderRadius: 15, borderWidth: 1,
    borderColor: C.border, backgroundColor: C.white,
    flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 9,
  },
  categoryTileSelected: {
    borderColor: C.purple, borderWidth: 1.5, backgroundColor: C.purpleSoft,
  },
  categoryTileIcon: {
    width: 35, height: 35, borderRadius: 11, backgroundColor: C.purpleSoft,
    alignItems: "center", justifyContent: "center",
  },
  categoryTileIconSelected: { backgroundColor: C.purple },
  categoryTileText: { flex: 1, color: C.ink, fontSize: 11.5, fontWeight: "700" },
  categoryTileTextSelected: { color: C.purpleDark, fontWeight: "900" },
  categorySelectedRow: {
    flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4,
    backgroundColor: C.purpleSoft, paddingHorizontal: 12, paddingVertical: 10,
    borderRadius: 12, marginBottom: 17,
  },
  categorySelectedLabel: { color: C.muted, fontSize: 12, fontWeight: "600" },
  categorySelectedValue: { color: C.purpleDark, fontSize: 12, fontWeight: "900" },
  formCategories: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
    marginBottom: 8,
  },

  formCategory: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },

  formCategoryActive: {
    borderColor: C.purple,
    backgroundColor: C.purpleSoft,
  },

  formCategoryText: {
    color: C.ink,
    fontSize: 12,
    fontWeight: "700",
  },

  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    backgroundColor: C.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 12,
  },

  unreadCard: {
    backgroundColor: "#F3EAFF",
    borderColor: "#D8BDFB",
  },

  rowIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: C.purpleSoft,
    alignItems: "center",
    justifyContent: "center",
  },

  rowContent: {
    flex: 1,
  },

  rowTitle: {
    color: C.ink,
    fontSize: 14,
    fontWeight: "900",
  },

  rowDescription: {
    color: "#6C6177",
    fontSize: 12,
    lineHeight: 19,
    marginTop: 5,
  },

  rowDate: {
    color: "#9A90A5",
    fontSize: 10,
    marginTop: 8,
  },

  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: C.orange,
  },

  statusText: {
    color: C.purple,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 7,
  },

  chatProduct: {
    backgroundColor: C.purpleSoft,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 15,
  },

  chatProductText: {
    color: C.purple,
    fontSize: 13,
    fontWeight: "800",
    flex: 1,
  },

  chatList: {
    padding: 15,
  },

  chatBubble: {
    maxWidth: "84%",
    borderRadius: 16,
    padding: 13,
    marginBottom: 11,
  },

  myBubble: {
    backgroundColor: C.purple,
    alignSelf: "flex-end",
    borderBottomRightRadius: 5,
  },

  otherBubble: {
    backgroundColor: C.white,
    alignSelf: "flex-start",
    borderBottomLeftRadius: 5,
  },

  chatText: {
    color: C.ink,
    fontSize: 14,
    lineHeight: 21,
  },

  chatDate: {
    color: C.muted,
    fontSize: 10,
    textAlign: "right",
    marginTop: 7,
  },

  chatAttachmentButton: {
    width: 36, height: 45, alignItems: "center", justifyContent: "center",
  },
  chatComposer: {
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: C.white,
    padding: 12,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },

  chatInput: {
    flex: 1,
    minHeight: 45,
    maxHeight: 115,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
    color: C.ink,
  },

  sendButton: {
    width: 46,
    height: 46,
    backgroundColor: C.orange,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  premiumProfileCard: {
    backgroundColor: "#6515C8", borderRadius: 25, padding: 17,
    marginBottom: 18, overflow: "hidden", shadowColor: "#6D14C7",
    shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.25,
    shadowRadius: 15, elevation: 7,
  },
  premiumProfileGlow: {
    position: "absolute", right: -65, top: -70, width: 240, height: 260,
    borderRadius: 130, backgroundColor: "#9A239F", opacity: 0.7,
  },
  premiumProfileIdentity: {
    flexDirection: "row", alignItems: "center", gap: 15, marginBottom: 17,
  },
  premiumAvatar: {
    backgroundColor: "#F2E9FF", marginBottom: 0,
    borderWidth: 3, borderColor: "rgba(255,255,255,0.65)",
  },
  premiumProfileNameArea: { flex: 1, justifyContent: "center" },
  premiumProfileName: { color: "#FFFFFF", fontSize: 21, fontWeight: "900" },
  premiumProfileEmail: { color: "#F3DFFF", fontSize: 11, marginTop: 5 },
  premiumSessionChip: {
    flexDirection: "row", alignSelf: "flex-start", alignItems: "center",
    gap: 5, marginTop: 10, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: 14, backgroundColor: "rgba(255,255,255,0.18)",
  },
  premiumSessionText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  premiumStatsBar: {
    flexDirection: "row", backgroundColor: "rgba(255,255,255,0.19)",
    borderRadius: 18, paddingVertical: 13, paddingHorizontal: 4,
  },
  premiumStat: { flex: 1, alignItems: "center", gap: 3 },
  premiumStatValue: { color: "#FFFFFF", fontSize: 19, fontWeight: "900" },
  premiumStatLabel: { color: "#F4E6FF", fontSize: 10, fontWeight: "700" },
  premiumSaveButton: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 11, borderRadius: 17, paddingVertical: 17, paddingHorizontal: 13,
    backgroundColor: "#8500F5", overflow: "hidden", marginTop: 4,
    shadowColor: "#8200F5", shadowOpacity: 0.25,
    shadowOffset: { width: 0, height: 5 }, shadowRadius: 10, elevation: 4,
  },
  premiumSaveShine: {
    position: "absolute", right: -30, top: -55, width: 115, height: 155,
    borderRadius: 65, backgroundColor: "#FF761B",
  },
  premiumSaveText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900", flex: 1, textAlign: "center" },

  profileCard: {
    backgroundColor: C.white,
    borderRadius: 23,
    padding: 25,
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 23,
  },

  avatar: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: C.purpleSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },

  profileTitle: {
    color: C.ink,
    fontSize: 24,
    fontWeight: "900",
  },

  profileEmail: {
    color: C.muted,
    fontSize: 13,
    marginTop: 9,
    textAlign: "center",
  },

  activeStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 15,
    backgroundColor: C.greenSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },

  activeStatusText: {
    color: C.green,
    fontSize: 12,
    fontWeight: "800",
  },

  profileSectionTitle: {
    color: C.ink,
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 12,
    marginTop: 8,
  },

  profileMenuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.white,
    padding: 14,
    borderRadius: 15,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.border,
  },

  profileMenuIcon: {
    width: 52,
    height: 52,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.32)",
    shadowColor: C.purpleDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 7,
    elevation: 4,
  },
  profileMenuIconPurple: {
    backgroundColor: "#8527E8",
  },
  profileMenuIconOrange: {
    backgroundColor: "#FF832B",
  },
  profileMenuIconHighlight: {
    position: "absolute",
    width: 47,
    height: 27,
    borderRadius: 19,
    top: -12,
    left: -7,
    backgroundColor: "rgba(255,255,255,0.25)",
    transform: [{ rotate: "-20deg" }],
  },
  profileMenuIconAccent: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    right: 3,
    bottom: 3,
    borderWidth: 2,
    borderColor: C.white,
  },
  profileMenuAccentOrange: {
    backgroundColor: "#FFB443",
  },
  profileMenuAccentPurple: {
    backgroundColor: "#7B20DC",
  },

  profileMenuTitle: {
    color: C.ink,
    fontSize: 14,
    fontWeight: "800",
  },

  profileMenuSubtitle: {
    color: C.muted,
    fontSize: 11,
    marginTop: 4,
  },

  bottomNav: {
    backgroundColor: C.white,
    flexDirection: "row",
    paddingTop: 9,
    paddingBottom: 12,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },

  navItem: {
    flex: 1,
    alignItems: "center",
  },

  navIcon: {
    width: 46,
    height: 39,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },

  navIconActive: {
    backgroundColor: C.purpleSoft,
  },

  navAddIcon: {
    backgroundColor: "transparent",
    overflow: "visible",
  },

  navHeartButton: {
    width: 76,
    height: 68,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -27,
  },

  navHeartPlus: {
    position: "absolute",
    top: 18,
    left: 24,
  },

  navLabel: {
    color: "#94899F",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 5,
  },

  navLabelActive: {
    color: C.purple,
    fontWeight: "900",
  },
});



















