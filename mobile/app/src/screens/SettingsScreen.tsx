import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { deleteVoiceprint, pendingCount, ping, revokeToken, voiceprintStatus } from "../api";
import { Banner, Button, Card, ConfirmSheet, Field, Pill, Row, T, Title, Toggle } from "../components";
import EnrollScreen from "./EnrollScreen";
import { saveSettings } from "../storage";
import { OfflineStatus, downloadOfflineModel, offlineStatus } from "../stt";
import { colors } from "../theme";
import { Settings } from "../types";

/** "Nguyễn Thị Mai" -> "NM"; một từ -> chữ đầu. */
function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  if (w.length === 0) return "?";
  const first = w[0].charAt(0), last = w.length > 1 ? w[w.length - 1].charAt(0) : "";
  return (first + last).toUpperCase();
}

const Section = ({ title }: { title: string }) => <T size={14} weight={700}>{title}</T>;
const divider = { borderTopWidth: 1, borderColor: colors.divider } as const;

export default function SettingsScreen({ settings, onSaved, onLogout }: {
  settings: Settings; onSaved: (s: Settings) => void; onLogout: () => void;
}) {
  const [store, setStore] = useState(settings.store);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [enrolled, setEnrolled] = useState<boolean | null>(null);  // null: chưa biết (chưa kết nối server)
  const [enrolling, setEnrolling] = useState(false);
  const [offline, setOffline] = useState<OfflineStatus | null>(null);
  const [offlineMsg, setOfflineMsg] = useState("");
  const [dl, setDl] = useState(false);
  const [askRemoveVoice, setAskRemoveVoice] = useState(false);
  const [logoutMsg, setLogoutMsg] = useState<string | null>(null);   // có chữ = đang hỏi xác nhận đăng xuất

  const checkOffline = () => offlineStatus().then(setOffline);
  useEffect(() => { checkOffline(); }, []);

  async function toggleOffline(v: boolean) {
    const next = { ...settings, offlineStt: v };
    await saveSettings(next);
    onSaved(next);
  }

  async function setLarge(v: boolean) {
    const next = { ...settings, largeText: v };
    await saveSettings(next);
    onSaved(next);
  }

  async function getModel() {
    setDl(true);
    try { setOfflineMsg(await downloadOfflineModel()); } catch (e: any) { setOfflineMsg("Không tải được: " + String(e?.message || e)); }
    finally { setDl(false); checkOffline(); }
  }

  useEffect(() => {
    if (!settings.server || !settings.token) { setEnrolled(null); return; }
    voiceprintStatus(settings).then((r) => setEnrolled(r.enrolled)).catch(() => setEnrolled(null));
  }, [settings.server, settings.token, settings.saId]);

  function removeVoice() {
    setAskRemoveVoice(false);
    deleteVoiceprint(settings).then(() => setEnrolled(false)).catch((e) => Alert.alert("Lỗi", String(e?.message || e)));
  }

  async function confirmLogout() {
    const n = await pendingCount().catch(() => 0);
    setLogoutMsg(n > 0
      ? `Còn ${n} bản ghi chưa gửi. Chúng được giữ trên máy và tự gửi khi bạn đăng nhập lại.`
      : "Bạn sẽ cần nhập lại mật khẩu để vào app.");
  }

  async function doLogout() {
    setLogoutMsg(null);
    await revokeToken(settings);
    onLogout();
  }

  if (enrolling) {
    return <EnrollScreen settings={settings} alreadyEnrolled={!!enrolled}
      onClose={(ok) => { setEnrolling(false); if (ok) setEnrolled(true); }} />;
  }

  async function save() {
    setBusy(true);
    const next = { ...settings, store: store.trim() };
    await saveSettings(next);
    onSaved(next);
    try {
      const r = await ping(next);
      setStatus({ ok: true, text: `Đã lưu. Kết nối OK, server có ${r.skus} SKU.` });
    } catch (e: any) {
      setStatus({ ok: false, text: `Đã lưu, nhưng chưa kết nối được: ${String(e?.message || e)}` });
    } finally { setBusy(false); }
  }

  const displayName = settings.saName || settings.saId;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 16, paddingBottom: 28, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Title>Tài khoản và cài đặt</Title>

        <Card highlight style={{ gap: 14 }}>
          <Row gap={14}>
            <View style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: colors.orange, borderWidth: 2, borderColor: colors.brown, alignItems: "center", justifyContent: "center" }}>
              <T size={22} weight={800}>{initials(displayName)}</T>
            </View>
            <View style={{ flex: 1 }}>
              <T size={20} weight={800} numberOfLines={1}>{displayName}</T>
              <T size={13} color={colors.muted2}>Mã nhân viên {settings.saId}</T>
            </View>
          </Row>
          <View style={{ gap: 6, paddingTop: 12, borderTopWidth: 1.5, borderStyle: "dashed", borderColor: colors.brown }}>
            <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <T size={13} color={colors.muted2}>Điểm bán</T>
              <T size={13} weight={700} align="right" style={{ flex: 1 }}>{settings.store || "Chưa đặt"}</T>
            </Row>
            <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <T size={13} color={colors.muted2}>Server</T>
              <T size={13} weight={700} align="right" numberOfLines={1} style={{ flex: 1 }}>{settings.server.replace(/^https?:\/\//, "")}</T>
            </Row>
          </View>
        </Card>

        <View style={{ gap: 8 }}>
          <Section title="Điểm bán" />
          <Card style={{ gap: 12 }}>
            <Field label="Cửa hàng / điểm bán" value={store} onChangeText={setStore} autoCapitalize="words" />
            <Button label="Lưu và kiểm tra kết nối" onPress={save} loading={busy} />
            {status && <Banner tone={status.ok ? "ok" : "bad"} text={status.text} />}
          </Card>
        </View>

        <View style={{ gap: 8 }}>
          <Section title="Cài đặt" />
          <Card style={{ padding: 0 }}>
            <View style={{ padding: 16, gap: 10 }}>
              <T size={14} weight={600}>Cỡ chữ</T>
              <Row>
                <Button flex small label="Vừa" kind={settings.largeText ? "secondary" : "primary"} onPress={() => setLarge(false)} />
                <Button flex small label="Lớn" kind={settings.largeText ? "primary" : "secondary"} onPress={() => setLarge(true)} />
              </Row>
              <View style={{ padding: 10, borderRadius: 14, backgroundColor: colors.bg, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.dashed }}>
                <T size={14} weight={600}>Ví dụ: OMO 800g × 2 · 168.000đ</T>
              </View>
            </View>

            <View style={[{ padding: 16, gap: 8 }, divider]}>
              <Row>
                <View style={{ flex: 1 }}>
                  <T size={14} weight={600}>Nhận dạng offline trên máy</T>
                  <T size={12} color={colors.muted}>
                    {!offline ? "Đang kiểm tra..." : !offline.supported ? "Máy không hỗ trợ offline" : offline.installed ? "Đã cài gói tiếng Việt" : "Chưa cài gói tiếng Việt"}
                  </T>
                </View>
                <Toggle value={!!settings.offlineStt} onChange={toggleOffline} disabled={!offline?.installed} label="Nhận dạng offline" />
              </Row>
              <T size={12} color={colors.muted2}>
                Nhanh hơn, dùng được khi không có mạng và không gửi âm thanh cho Google/Apple. Cần tải gói tiếng Việt một lần (khoảng vài chục MB). Chất lượng có thể khác chế độ online.
              </T>
              {offline?.supported && !offline.installed && (
                <Button small kind="secondary" label="Tải gói tiếng Việt" onPress={getModel} loading={dl} />
              )}
              {!!offline?.reason && <T size={12} color={colors.muted}>Lý do: {offline.reason}.</T>}
              {!!offlineMsg && <Banner tone="info" text={offlineMsg} />}
            </View>
          </Card>
        </View>

        <View style={{ gap: 8 }}>
          <Section title="Giọng nói của bạn" />
          <Card style={{ gap: 10 }}>
            <Pill text={enrolled ? "Đã đăng ký" : enrolled === false ? "Chưa đăng ký" : "Chưa kiểm tra được"} tone={enrolled ? "ok" : "warn"} />
            <T size={13} color={colors.muted2}>
              Đăng ký giọng để hệ thống tách lời bạn và lời khách, giúp đọc đúng khách đồng ý hay từ chối.
            </T>
            <Button kind="secondary" label={enrolled ? "Đăng ký lại giọng" : "Đăng ký giọng nói"} disabled={!settings.server || !settings.token}
              onPress={() => setEnrolling(true)} />
            {enrolled && <Button kind="danger" label="Xoá dấu giọng" onPress={() => setAskRemoveVoice(true)} />}
          </Card>
        </View>

        <Button kind="danger" label="Đăng xuất" onPress={confirmLogout} />
      </ScrollView>

      <ConfirmSheet visible={askRemoveVoice} title="Xoá dấu giọng?"
        message="Hệ thống sẽ không còn phân biệt lời bạn và lời khách trong các cuộc tư vấn mới."
        confirmLabel="Xoá" danger onCancel={() => setAskRemoveVoice(false)} onConfirm={removeVoice} />
      <ConfirmSheet visible={logoutMsg !== null} title="Đăng xuất?" message={logoutMsg ?? ""}
        confirmLabel="Đăng xuất" danger onCancel={() => setLogoutMsg(null)} onConfirm={doLogout} />
    </KeyboardAvoidingView>
  );
}
