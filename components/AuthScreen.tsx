
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { supabase } from "../lib/supabase";
import WebView from "react-native-webview";
import type { WebViewNavigation } from "react-native-webview";

WebBrowser.maybeCompleteAuthSession();

type Props = {
  onClose: () => void;
};

const MOR = "#6D28D9";
const TURUNCU = "#F97316";
const CAPTCHA_URL = "https://paylasgitsin.tr/mobil-captcha";

export default function AuthScreen({ onClose }: Props) {
  const [mod, setMod] = useState<"giris" | "kayit">("giris");
  const [email, setEmail] = useState("");
  const [sifre, setSifre] = useState("");
  const [sozlesmeOnay, setSozlesmeOnay] = useState(false);
  const [yasOnayi, setYasOnayi] = useState(false);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [googleYukleniyor, setGoogleYukleniyor] = useState(false);
  const [appleYukleniyor, setAppleYukleniyor] = useState(false);
  const [mesaj, setMesaj] = useState("");
  const [captchaCalisiyor, setCaptchaCalisiyor] = useState(false);
  const [captchaAcik, setCaptchaAcik] = useState(false);
  const [captchaUrl, setCaptchaUrl] = useState("");
  const [captchaState, setCaptchaState] = useState("");

  async function devamEt() {
    if (yukleniyor || googleYukleniyor || appleYukleniyor || captchaCalisiyor) return;
    setMesaj("");
    const temizEmail = email.trim();
    if (!temizEmail || !sifre) { setMesaj("E-posta ve şifreni doldurmalısın."); return; }
    if (mod === "kayit" && sifre.length < 8) { setMesaj("Şifre en az 8 karakter olmalı."); return; }
    if (mod === "kayit" && !yasOnayi) { setMesaj("Üye olmak için 18 yaşını doldurmuş olmalısın."); return; }
    if (mod === "kayit" && (!sozlesmeOnay || !yasOnayi)) { setMesaj("Kullanıcı Sözleşmesi'ni kabul etmelisin."); return; }
    try {
      const bytes = await Crypto.getRandomBytesAsync(24);
      const state = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
      setCaptchaState(state);
      const result = await WebBrowser.openAuthSessionAsync(
        CAPTCHA_URL + "?state=" + encodeURIComponent(state),
        "paylasgitsin://captcha/callback"
      );

      if (result.type !== "success") {
        setMesaj("Guvenlik dogrulamasi tamamlanmadi.");
        return;
      }

      const callback = new URL(result.url);

      if (
        callback.protocol !== "paylasgitsin:" ||
        callback.hostname !== "captcha" ||
        callback.pathname !== "/callback"
      ) {
        throw new Error("Gecersiz donus adresi.");
      }

      const params = new URLSearchParams(callback.hash.replace(/^#/, ""));
      const token = params.get("token");

      if (params.get("state") !== state || !token || token.length < 20) {
        throw new Error("Guvenlik dogrulamasi eslesmedi.");
      }

      await kimlikDogrula(token);
      
    } catch {
      setMesaj("Güvenlik doğrulaması başlatılamadı.");
    }
  }

  function captchaYonlendirme(url: string): boolean {
    if (!url.startsWith("paylasgitsin://")) return true;
    try {
      const callback = new URL(url);
      if (callback.protocol !== "paylasgitsin:" || callback.hostname !== "captcha" || callback.pathname !== "/callback") {
        throw new Error("Doğrulama dönüş adresi geçersiz.");
      }
      const params = new URLSearchParams(callback.hash.replace(/^#/, ""));
      if (params.get("state") !== captchaState) throw new Error("Doğrulama isteği eşleşmedi.");
      const token = params.get("token");
      if (!token || token.length < 20) throw new Error("Doğrulama kodu alınamadı.");
      setCaptchaAcik(false);
      setCaptchaUrl("");
      void kimlikDogrula(token);
    } catch (error) {
      setCaptchaAcik(false);
      setCaptchaUrl("");
      setMesaj(error instanceof Error ? error.message : "Güvenlik doğrulaması başarısız.");
    }
    return false;
  }

  async function kimlikDogrula(token: string) {
    if (captchaCalisiyor || yukleniyor) return;
    setCaptchaCalisiyor(true);
    try {
      const temizEmail = email.trim();
      setYukleniyor(true);
      if (mod === "giris") {
        const { error } = await supabase.auth.signInWithPassword({
          email: temizEmail, password: sifre, options: { captchaToken: token },
        });
        if (error) {
  const hata = error.message.toLowerCase();

  if (hata.includes("invalid login credentials")) {
    setMesaj("E-posta adresi veya şifre hatalı.");
  } else if (hata.includes("email not confirmed")) {
    setMesaj("Giriş yapmadan önce e-posta adresini doğrulamalısın.");
  } else if (hata.includes("captcha")) {
    setMesaj("Güvenlik doğrulaması başarısız. Lütfen tekrar dene.");
  } else if (hata.includes("rate limit")) {
    setMesaj("Çok fazla deneme yaptın. Lütfen biraz bekle.");
  } else {
    setMesaj("Giriş yapılamadı: " + error.message);
  }
}
        else { Alert.alert("Hoş geldin!", "Başarıyla giriş yaptın."); onClose(); }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: temizEmail, password: sifre, options: { captchaToken: token },
        });
        if (error) setMesaj("Kayıt yapılamadı: " + error.message);
        else if (data.session) { Alert.alert("Başarılı", "Hesabın oluşturuldu."); onClose(); }
        else {
          Alert.alert("E-posta doğrulaması", "E-posta adresine gönderilen doğrulama bağlantısını aç. Ardından uygulamadan giriş yap.");
          setMod("giris"); setSifre("");
        }
      }
    } catch (error) {
      setMesaj("Güvenlik veya giriş hatası: " + (error instanceof Error ? error.message : "Bilinmeyen hata"));
    } finally {
      setCaptchaCalisiyor(false);
      setYukleniyor(false);
    }
  }

  // GOOGLE İLE GİRİŞ

  async function googleIleGiris() {
    if (googleYukleniyor || yukleniyor) return;

    if (mod === "kayit" && !yasOnayi) { setMesaj("Üye olmak için 18 yaşını doldurmuş olmalısın."); return; }
    if (mod === "kayit" && (!sozlesmeOnay || !yasOnayi)) {
      setMesaj(
        "Üye olmak için önce Kullanıcı Sözleşmesi'ni kabul etmelisin."
      );
      return;
    }

    setMesaj("");
    setGoogleYukleniyor(true);

    try {
      const redirectTo =
        Linking.createURL("auth/callback");

      const { data, error } =
        await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo,
            skipBrowserRedirect: true,
            queryParams: {
              prompt: "select_account",
            },
          },
        });

      if (error) {
        throw error;
      }

      if (!data.url) {
        throw new Error(
          "Google giriş bağlantısı oluşturulamadı."
        );
      }

      const sonuc =
        await WebBrowser.openAuthSessionAsync(
          data.url,
          redirectTo
        );

      if (sonuc.type !== "success") {
        if (sonuc.type !== "cancel") {
          setMesaj(
            "Google giriş işlemi tamamlanmadı."
          );
        }
        return;
      }

      const gelenUrl = new URL(sonuc.url);

      const hata =
        gelenUrl.searchParams.get(
          "error_description"
        ) ||
        gelenUrl.searchParams.get("error");

      if (hata) {
        throw new Error(hata);
      }

      const kod =
        gelenUrl.searchParams.get("code");

      if (kod) {
        const { error: oturumHatasi } =
          await supabase.auth.exchangeCodeForSession(
            kod
          );

        if (oturumHatasi) {
          throw oturumHatasi;
        }
      } else {
        const fragment =
          sonuc.url.split("#")[1] || "";

        const parametreler =
          new URLSearchParams(fragment);

        const accessToken =
          parametreler.get("access_token");

        const refreshToken =
          parametreler.get("refresh_token");

        if (!accessToken || !refreshToken) {
          throw new Error(
            "Google oturum bilgileri alınamadı."
          );
        }

        const { error: oturumHatasi } =
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

        if (oturumHatasi) {
          throw oturumHatasi;
        }
      }

      Alert.alert(
        "Hoş geldin!",
        "Google hesabınla giriş yaptın."
      );

      onClose();
    } catch (error) {
      const hataMesaji =
        error instanceof Error
          ? error.message
          : "Bilinmeyen bir hata oluştu.";

      setMesaj(
        "Google ile giriş yapılamadı: " +
          hataMesaji
      );
    } finally {
      setGoogleYukleniyor(false);
    }
  }

  // iOS native Apple Sign In: raw nonce is sent to Supabase, SHA-256 nonce to Apple.
  async function appleIleGiris() {
    if (Platform.OS !== "ios" || yukleniyor || googleYukleniyor || appleYukleniyor) return;
    if (mod === "kayit" && !yasOnayi) { setMesaj("Üye olmak için 18 yaşını doldurmuş olmalısın."); return; }
    if (mod === "kayit" && (!sozlesmeOnay || !yasOnayi)) {
      setMesaj("Üye olmak için önce Kullanıcı Sözleşmesi'ni kabul etmelisin.");
      return;
    }
    setMesaj("");
    setAppleYukleniyor(true);
    try {
      const available = await AppleAuthentication.isAvailableAsync();
      if (!available) throw new Error("Bu cihazda Apple ile Giriş Yap kullanılamıyor.");
      const randomBytes = await Crypto.getRandomBytesAsync(32);
      const nonce = Array.from(randomBytes, b => b.toString(16).padStart(2, "0")).join("");
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });
      if (!credential.identityToken) throw new Error("Apple kimlik doğrulama bilgisi alınamadı.");
      
const { error } = await supabase.auth.signInWithIdToken({
  provider: "apple",
  token: credential.identityToken,
  nonce,
});

if (error) throw error;

const appleFullName = [
  credential.fullName?.givenName,
  credential.fullName?.middleName,
  credential.fullName?.familyName,
]
  .filter(Boolean)
  .join(" ")
  .trim();

if (appleFullName) {
  const { error: metadataError } =
    await supabase.auth.updateUser({
      data: {
        apple_full_name: appleFullName,
      },
    });

  if (metadataError) {
    console.warn(
      "Apple isim bilgisi kaydedilemedi:",
      metadataError.message
    );
  }
}

onClose();

    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ERR_REQUEST_CANCELED") return;
      setMesaj("Apple ile giriş yapılamadı: " + (error instanceof Error ? error.message : "Bilinmeyen hata"));
    } finally {
      setAppleYukleniyor(false);
    }
  }

  function modDegistir() {
    setMod(
      mod === "giris" ? "kayit" : "giris"
    );
    setMesaj("");
    setSifre("");
  }

  async function linkAc(yol: string) {
  try {
    await WebBrowser.openBrowserAsync(
      "https://paylasgitsin.tr" + yol
    );
  } catch {
    Alert.alert(
      "Bağlantı açılamadı",
      "Lütfen tekrar dene."
    );
  }
}

  const islemVar =
    yukleniyor || googleYukleniyor || appleYukleniyor || captchaCalisiyor;

  return (
    <KeyboardAvoidingView
      style={styles.ekran}
      behavior={
        Platform.OS === "ios"
          ? "padding"
          : undefined
      }
    >
      <Modal visible={captchaAcik} transparent animationType="fade" onRequestClose={() => { setCaptchaAcik(false); setCaptchaUrl(""); }}>
        <View style={styles.captchaArkaPlan}>
          <View style={styles.captchaKutu}>
            <Text style={styles.captchaBaslik}>Güvenlik doğrulaması</Text>
            <Text style={styles.captchaAciklama}>Devam etmek için doğrulamayı tamamla.</Text>
            {captchaUrl ? (
              <WebView
                key={captchaUrl}
                source={{ uri: captchaUrl }}
                style={styles.captchaWeb}
                originWhitelist={["https://*", "paylasgitsin://*"]}
                onShouldStartLoadWithRequest={(request) => captchaYonlendirme(request.url)}
                onNavigationStateChange={(nav: WebViewNavigation): void => {
  if (nav.url.startsWith("paylasgitsin://")) {
    captchaYonlendirme(nav.url);
  }
}}
                onError={() => setMesaj("Doğrulama sayfası yüklenemedi. İnternet bağlantını kontrol et.")}
                javaScriptEnabled
                domStorageEnabled
                sharedCookiesEnabled
              />
            ) : null}
            <TouchableOpacity style={styles.captchaVazgec} onPress={() => { setCaptchaAcik(false); setCaptchaUrl(""); }}>
              <Text style={styles.link}>Vazgeç</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <ScrollView
        contentContainerStyle={styles.icerik}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity
          onPress={onClose}
          style={styles.geri}
        >
          <Text style={styles.geriYazi}>
            ← Keşfet'e dön
          </Text>
        </TouchableOpacity>

        <View style={styles.logoAlan}>
          <Text style={styles.logo}>
            Paylaş{" "}
            <Text style={styles.logoTuruncu}>
              Gitsin.
            </Text>
          </Text>

          <Text style={styles.slogan}>
            Paylaşmak güzeldir 💜
          </Text>
        </View>

        <View style={styles.kart}>
          <Text style={styles.baslik}>
            {mod === "giris"
              ? "Tekrar Hoş Geldin!"
              : "Ücretsiz Üye Ol"}
          </Text>

          <Text style={styles.aciklama}>
            {mod === "giris"
              ? "Paylaşmaya kaldığın yerden devam et."
              : "Paylaş Gitsin ailesine katıl!"}
          </Text>

          <Text style={styles.etiket}>
            E-posta
          </Text>

          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="ornek@mail.com"
            placeholderTextColor="#9CA3AF"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            editable={!islemVar}
          />

          <Text style={styles.etiket}>
            Şifre
          </Text>

          <TextInput
            style={styles.input}
            value={sifre}
            onChangeText={setSifre}
            placeholder={
              mod === "kayit"
                ? "En az 8 karakter"
                : "Şifreni gir"
            }
            placeholderTextColor="#9CA3AF"
            secureTextEntry
            autoCapitalize="none"
            editable={!islemVar}
          />

          {mod === "giris" ? (
            <TouchableOpacity
              style={styles.sifreUnuttum}
              onPress={() =>
                linkAc("/sifremi-unuttum")
              }
            >
              <Text style={styles.link}>
                Şifremi Unuttum?
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.sozlesmeKutu}>
              <TouchableOpacity
                style={styles.sozlesmeSatir}
                disabled={islemVar}
                onPress={() => setYasOnayi(v => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: yasOnayi }}
              >
                <View style={[
                  styles.checkbox,
                  yasOnayi && styles.checkboxAktif
                ]}>
                  {yasOnayi && (
                    <Text style={styles.checkIsareti}>✓</Text>
                  )}
                </View>
                <Text style={styles.sozlesmeYazi}>
                  18 yaşımı doldurduğumu beyan ediyorum.
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.sozlesmeSatir}
                onPress={() =>
                  setSozlesmeOnay(
                    !sozlesmeOnay
                  )
                }
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: sozlesmeOnay,
                }}
              >
                <View
                  style={[
                    styles.checkbox,
                    sozlesmeOnay &&
                      styles.checkboxAktif,
                  ]}
                >
                  {sozlesmeOnay && (
                    <Text
                      style={
                        styles.checkIsareti
                      }
                    >
                      ✓
                    </Text>
                  )}
                </View>

                <Text
                  style={
                    styles.sozlesmeYazi
                  }
                >
                  Kullanıcı Sözleşmesi'ni
                  okudum ve kabul ediyorum.
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  linkAc(
                    "/hukuki/2026-12-05/kullanici-sozlesmesi"
                  )
                }
              >
                <Text
                  style={
                    styles.sozlesmeLink
                  }
                >
                  Kullanıcı Sözleşmesi'ni
                  oku
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  linkAc(
                    "/hukuki/2026-12-05/gizlilik-politikasi"
                  )
                }
              >
                <Text
                  style={
                    styles.sozlesmeLink
                  }
                >
                  Gizlilik Politikası
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  linkAc("/hukuki/2026-12-05/kvkk")
                }
              >
                <Text
                  style={
                    styles.sozlesmeLink
                  }
                >
                  KVKK Aydınlatma Metni
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {!!mesaj && (
            <Text
              style={styles.hataMesaji}
            >
              {mesaj}
            </Text>
          )}

          <TouchableOpacity
            style={[
              styles.anaButon,
              (islemVar ||
                (mod === "kayit" &&
                  (!sozlesmeOnay || !yasOnayi))) &&
                styles.pasifButon,
            ]}
            onPress={devamEt}
            disabled={
              islemVar ||
              (mod === "kayit" &&
                (!sozlesmeOnay || !yasOnayi))
            }
          >
            {yukleniyor || captchaCalisiyor ? (
              <ActivityIndicator
                color="#FFFFFF"
              />
            ) : (
              <Text
                style={
                  styles.anaButonYazi
                }
              >
                {mod === "giris"
                  ? "Giriş Yap"
                  : "E-posta ile Üye Ol"}
              </Text>
            )}
          </TouchableOpacity>

          <View style={styles.ayirici}>
            <View
              style={styles.cizgi}
            />

            <Text style={styles.veya}>
              veya
            </Text>

            <View
              style={styles.cizgi}
            />
          </View>

          <TouchableOpacity
            style={[
              styles.googleButon,
              islemVar &&
                styles.pasifButon,
            ]}
            onPress={googleIleGiris}
            disabled={islemVar}
          >
            {googleYukleniyor ? (
              <ActivityIndicator
                color={MOR}
              />
            ) : (
              <>
                <Text
                  style={
                    styles.googleIkon
                  }
                >
                  G
                </Text>

                <Text
                  style={
                    styles.googleYazi
                  }
                >
                  Google ile devam et
                </Text>
              </>
            )}
          </TouchableOpacity>

          {Platform.OS === "ios" && (
            <View style={{ marginTop: 12, minHeight: 48 }}>
              {appleYukleniyor ? (
                <ActivityIndicator color={MOR} style={{ height: 48 }} />
              ) : (
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                  buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                  cornerRadius={12}
                  style={{ width: "100%", height: 48, opacity: islemVar ? 0.55 : 1 }}
                  onPress={appleIleGiris}
                />
              )}
            </View>
          )}

          <TouchableOpacity
            style={styles.modButon}
            onPress={modDegistir}
            disabled={islemVar}
          >
            <Text
              style={styles.modYazi}
            >
              {mod === "giris"
                ? "Henüz hesabın yok mu? "
                : "Zaten hesabın var mı? "}

              <Text
                style={styles.link}
              >
                {mod === "giris"
                  ? "Ücretsiz Üye Ol"
                  : "Giriş Yap"}
              </Text>
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  captchaArkaPlan: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", paddingHorizontal: 18 },
  captchaKutu: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18, minHeight: 340 },
  captchaBaslik: { color: MOR, fontSize: 19, fontWeight: "800", textAlign: "center" },
  captchaAciklama: { color: "#746A80", fontSize: 13, textAlign: "center", marginTop: 8, marginBottom: 12 },
  captchaWeb: { flex: 1, minHeight: 220, backgroundColor: "#FFFFFF" },
  captchaVazgec: { alignItems: "center", paddingVertical: 14 },
  ekran: {
    flex: 1,
    backgroundColor: "#FAF7FF",
  },

  icerik: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 56,
    paddingBottom: 40,
  },

  geri: {
    alignSelf: "flex-start",
    paddingVertical: 10,
  },

  geriYazi: {
    color: MOR,
    fontWeight: "700",
    fontSize: 14,
  },

  logoAlan: {
    alignItems: "center",
    marginTop: 25,
    marginBottom: 30,
  },

  logo: {
    fontSize: 32,
    fontWeight: "900",
    color: MOR,
  },

  logoTuruncu: {
    color: TURUNCU,
  },

  slogan: {
    color: "#7C728B",
    fontSize: 14,
    marginTop: 8,
  },

  kart: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: "#EDE5FF",
    shadowColor: "#6D28D9",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: {
      width: 0,
      height: 6,
    },
    elevation: 3,
  },

  baslik: {
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
    color: "#20172E",
  },

  aciklama: {
    fontSize: 13,
    color: "#82778E",
    textAlign: "center",
    marginTop: 9,
    marginBottom: 28,
  },

  etiket: {
    fontSize: 13,
    fontWeight: "700",
    color: "#352846",
    marginBottom: 9,
  },

  input: {
    borderWidth: 1,
    borderColor: "#E5DEEF",
    backgroundColor: "#FFFFFF",
    borderRadius: 13,
    paddingHorizontal: 15,
    height: 52,
    fontSize: 15,
    color: "#20172E",
    marginBottom: 20,
  },

  sifreUnuttum: {
    alignSelf: "flex-end",
    marginTop: -7,
    marginBottom: 18,
  },

  link: {
    color: MOR,
    fontWeight: "800",
  },

  sozlesmeKutu: {
    borderRadius: 14,
    backgroundColor: "#F6F0FF",
    borderWidth: 1,
    borderColor: "#E9DDFD",
    padding: 15,
    marginBottom: 19,
  },

  sozlesmeSatir: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
  },

  checkbox: {
    width: 21,
    height: 21,
    borderWidth: 2,
    borderColor: MOR,
    borderRadius: 5,
    marginRight: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  checkboxAktif: {
    backgroundColor: MOR,
  },

  checkIsareti: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900",
  },

  sozlesmeYazi: {
    flex: 1,
    fontSize: 13,
    lineHeight: 20,
    color: "#4B3B5F",
  },

  sozlesmeLink: {
    color: MOR,
    fontSize: 12,
    fontWeight: "700",
    textDecorationLine: "underline",
    marginTop: 8,
    marginLeft: 31,
  },

  hataMesaji: {
    color: "#DC2626",
    fontSize: 13,
    textAlign: "center",
    marginBottom: 15,
  },

  anaButon: {
    backgroundColor: MOR,
    height: 52,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },

  pasifButon: {
    opacity: 0.5,
  },

  anaButonYazi: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },

  ayirici: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 23,
  },

  cizgi: {
    flex: 1,
    height: 1,
    backgroundColor: "#E8E3EF",
  },

  veya: {
    color: "#9B92A5",
    marginHorizontal: 12,
    fontSize: 12,
  },

  googleButon: {
    height: 52,
    borderWidth: 1,
    borderColor: "#E4DDEB",
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },

  googleIkon: {
    fontSize: 21,
    fontWeight: "900",
    color: "#4285F4",
  },

  googleYazi: {
    color: "#352846",
    fontSize: 14,
    fontWeight: "700",
  },

  modButon: {
    marginTop: 26,
    alignItems: "center",
  },

  modYazi: {
    color: "#746A80",
    fontSize: 13,
  },
});
