"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, Settings } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useArtworkSettings } from "@/components/ui/artwork-settings";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_SONG_ARTWORK } from "@/lib/music/default-artwork";

interface AppSettingsState {
  siteName: string;
  allowEmployeePlaylists: boolean;
  maxUploadMb: number;
  announcement: string | null;
  defaultArtworkUrl: string;
}

export function SettingsForm() {
  const { setDefaultArtworkUrl } = useArtworkSettings();
  const [settings, setSettings] = useState<AppSettingsState | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadingArtwork, setUploadingArtwork] = useState(false);

  useEffect(() => {
    let active = true;

    fetch("/api/admin/settings")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: AppSettingsState | null) => {
        if (active && data) {
          setSettings(data);
          setDefaultArtworkUrl(data.defaultArtworkUrl);
        }
      })
      .catch(() => toast.error("Không tải được cấu hình hệ thống."))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [setDefaultArtworkUrl]);

  async function save() {
    if (!settings) return;
    setSaving(true);

    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          siteName: settings.siteName,
          allowEmployeePlaylists: settings.allowEmployeePlaylists,
          maxUploadMb: settings.maxUploadMb,
          announcement: settings.announcement ?? "",
          defaultArtworkUrl: settings.defaultArtworkUrl,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        toast.error(data?.error ?? "Không lưu được cấu hình.");
        return;
      }

      const savedSettings = data as AppSettingsState;
      setSettings(savedSettings);
      setDefaultArtworkUrl(savedSettings.defaultArtworkUrl);
      toast.success("Đã lưu cấu hình hệ thống.");
    } catch {
      toast.error("Không lưu được cấu hình.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadArtwork(file: File) {
    setUploadingArtwork(true);

    try {
      const body = new FormData();
      body.append("file", file);
      body.append("kind", "image");

      const response = await fetch("/api/upload", { method: "POST", body });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        toast.error(data?.error ?? "Tải ảnh bìa thất bại.");
        return;
      }

      if (typeof data?.url !== "string") {
        toast.error("Máy chủ không trả về đường dẫn ảnh.");
        return;
      }

      setSettings((current) =>
        current ? { ...current, defaultArtworkUrl: data.url } : current,
      );
      toast.success("Đã tải ảnh lên. Nhấn Lưu cấu hình để áp dụng.");
    } catch {
      toast.error("Không tải được ảnh bìa.");
    } finally {
      setUploadingArtwork(false);
    }
  }

  if (loading || !settings) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Đang tải cấu hình...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center gap-2">
        <Settings className="size-5 text-primary" />
        <div>
          <h1 className="text-xl font-semibold">Cài đặt hệ thống</h1>
          <p className="text-sm text-muted-foreground">
            Cấu hình chung được lưu trong bảng app_settings
          </p>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Ảnh bìa mặc định</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-0">
            <p className="text-sm text-muted-foreground">
              Ảnh này sẽ thay ảnh riêng của tất cả bài hát. Ảnh bìa playlist vẫn được giữ nguyên.
            </p>
            <div className="flex items-center gap-4">
              <img
                src={settings.defaultArtworkUrl || DEFAULT_SONG_ARTWORK}
                alt="Ảnh bìa mặc định"
                className="size-24 rounded-xl border border-border object-cover"
              />
              <div className="flex flex-wrap gap-2">
                <Label
                  htmlFor="default-artwork-file"
                  className="inline-flex h-9 cursor-pointer items-center justify-center rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-surface-hover"
                >
                  {uploadingArtwork ? "Đang tải ảnh..." : "Tải ảnh lên"}
                </Label>
                <Input
                  id="default-artwork-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  disabled={uploadingArtwork}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadArtwork(file);
                    event.currentTarget.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSettings({ ...settings, defaultArtworkUrl: DEFAULT_SONG_ARTWORK })
                  }
                >
                  Dùng ảnh mặc định
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="default-artwork-url">Đường dẫn ảnh</Label>
              <Input
                id="default-artwork-url"
                value={settings.defaultArtworkUrl}
                onChange={(event) =>
                  setSettings({ ...settings, defaultArtworkUrl: event.target.value })
                }
                placeholder={DEFAULT_SONG_ARTWORK}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Thông tin chung</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-0">
            <div className="space-y-2">
              <Label htmlFor="site-name">Tên hệ thống</Label>
              <Input
                id="site-name"
                value={settings.siteName}
                onChange={(event) =>
                  setSettings({ ...settings, siteName: event.target.value })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="announcement">Thông báo trên trang chủ</Label>
              <Textarea
                id="announcement"
                value={settings.announcement ?? ""}
                onChange={(event) =>
                  setSettings({ ...settings, announcement: event.target.value })
                }
                placeholder="Ví dụ: Tuần này thư viện có thêm nhạc mới!"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Quyền và giới hạn</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-0">
            <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
              <div>
                <p className="text-sm">Cho phép nhân viên tạo playlist</p>
                <p className="text-[11px] text-muted-foreground">
                  Nếu tắt, chỉ quản trị viên tạo được danh sách phát
                </p>
              </div>
              <Switch
                checked={settings.allowEmployeePlaylists}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, allowEmployeePlaylists: checked })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="max-upload">Giới hạn dung lượng tải lên (MB)</Label>
              <Input
                id="max-upload"
                type="number"
                min={1}
                max={2048}
                value={settings.maxUploadMb}
                onChange={(event) =>
                  setSettings({ ...settings, maxUploadMb: Number(event.target.value) })
                }
              />
              <p className="text-[11px] text-muted-foreground">
                Giá trị này áp dụng cho giao diện quản trị; giới hạn thực tế của máy chủ nằm ở biến
                UPLOAD_MAX_BYTES trong file .env.
              </p>
            </div>

            <Button variant="gradient" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Save />}
              {saving ? "Đang lưu..." : "Lưu cấu hình"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
