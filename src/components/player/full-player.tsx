"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ListMusic,
  ListPlus,
  MicVocal,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";

import { AddToPlaylistDialog } from "@/components/music/add-to-playlist-dialog";
import { FavoriteButton } from "@/components/music/favorite-button";
import { LyricsPanel } from "@/components/player/lyrics-panel";
import { MixButton } from "@/components/player/mix-button";
import { NowPlayingVisualizer } from "@/components/player/now-playing-visualizer";
import { RangeInput } from "@/components/player/range-input";
import { SoundProfileMenu } from "@/components/player/sound-profile-menu";
import { Artwork } from "@/components/ui/artwork";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PLAYER_CAPABILITIES, SOURCE_LABELS } from "@/lib/constants";
import { formatDuration, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  canBoostVolume,
  clampVolumeFor,
  formatVolumePercent,
  isBoosted,
  maxVolumeFor,
  VOLUME_MARKER_PERCENT,
  VOLUME_STEP,
} from "@/lib/volume";
import { usePlayerStore } from "@/store/player-store";

const WAVEFORM_BARS = Array.from({ length: 76 }, (_, index) =>
  Math.round(
    18 +
      ((Math.sin(index * 2.13) + 1) / 2) * 55 +
      ((Math.cos(index * 0.41) + 1) / 2) * 18,
  ),
);

export function FullPlayer() {
  const open = usePlayerStore((state) => state.fullPlayerOpen);
  const current = usePlayerStore((state) => state.current);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const progress = usePlayerStore((state) => state.progress);
  const duration = usePlayerStore((state) => state.duration);
  const volume = usePlayerStore((state) => state.volume);
  const muted = usePlayerStore((state) => state.muted);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const repeat = usePlayerStore((state) => state.repeat);
  const lyricsOpen = usePlayerStore((state) => state.lyricsOpen);

  // Trong luc keo, thanh thoi gian lay gia tri nguoi dung dang keo; hai state duoc dat
  // cung luc (mot batch) nen khong bi nhay ve vi tri cu khi dong co bao tien do xen vao.
  const [seekValue, setSeekValue] = useState(progress);
  const [isSeeking, setIsSeeking] = useState(false);

  // Khi dong trinh phat day du: cho phep dong bang phim Esc
  useEffect(() => {
    if (!open) return;

    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") usePlayerStore.getState().toggleFullPlayer();
    };

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [open]);

  if (!open || !current) return null;

  const capabilities = PLAYER_CAPABILITIES[current.sourceType];
  const totalDuration = duration > 0 ? duration : current.durationSeconds;
  const seekBarValue = isSeeking ? seekValue : progress;
  const waveformProgress =
    totalDuration > 0 ? Math.min((seekBarValue / totalDuration) * 100, 100) : 0;

  /**
   * Am luong hien thi/keo: chi toi muc toi da THUC TE cua nguon dang phat.
   * Nguon nhung (YouTube/SoundCloud/TikTok) bi nen tang chan o 100%, nen thanh truot
   * khong con dai 0..200% (doan 100%..200% truoc day keo ma khong to hon -> tuong loi).
   */
  const volumeMax = maxVolumeFor(current.sourceType);
  const canBoost = canBoostVolume(current.sourceType);
  const displayVolume = clampVolumeFor(current.sourceType, volume);

  function handleSeekChange(value: number): void {
    setIsSeeking(true);
    setSeekValue(value);
  }

  /** Tha thanh truot -> ghi y dinh tua vao store; dong co phat thuc hien */
  function handleSeekCommit(value: number): void {
    setIsSeeking(false);
    usePlayerStore.getState().requestSeekPosition(value);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background/95 text-foreground backdrop-blur-xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_75%_5%,rgba(58,128,246,0.12),transparent_38%),radial-gradient(ellipse_at_10%_90%,rgba(58,128,246,0.06),transparent_34%)]"
      />
      <header className="safe-top relative z-10 flex items-center justify-between px-4 py-3 sm:px-7">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-black text-primary-foreground">
            ♪
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-primary">
              Đang phát
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {current.genre?.name ?? SOURCE_LABELS[current.sourceType]}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-10 shrink-0 rounded-full border border-border bg-card text-foreground hover:bg-surface-hover"
          onClick={() => usePlayerStore.getState().toggleFullPlayer()}
          title="Đóng trình phát (Esc)"
        >
          <ChevronDown />
        </Button>
      </header>

      <div
        className="scrollbar-thin safe-bottom relative z-10 flex-1 overflow-y-auto px-3 pb-36 sm:px-6 sm:pb-40"
      >
        <div className="mx-auto flex min-h-full max-w-6xl items-center py-4 sm:py-8">
          <div className="grid w-full gap-6 rounded-[28px] border border-border/80 bg-card/95 p-4 shadow-card backdrop-blur-2xl sm:gap-9 sm:p-8 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-center lg:p-10">
            <div className="mx-auto flex aspect-square max-h-[42vh] w-full max-w-[440px] items-center justify-center overflow-hidden rounded-[24px] border border-border-strong bg-surface shadow-float lg:max-h-none">
              <Artwork
                src={null}
                forceDefault
                alt={current.title}
                className="size-full object-cover"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-5 sm:gap-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="border-0 bg-primary font-semibold text-primary-foreground hover:bg-primary">
                    {SOURCE_LABELS[current.sourceType]}
                  </Badge>
                  {current.genre ? (
                    <Badge variant="outline" className="border-border bg-surface text-foreground">
                      {current.genre.name}
                    </Badge>
                  ) : null}
                  {current.playCount > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {formatNumber(current.playCount)} lượt nghe
                    </span>
                  ) : null}
                </div>
                <div>
                  <h2 className="line-clamp-2 text-balance text-2xl font-black leading-tight tracking-tight text-foreground sm:text-4xl">
                    {current.title}
                  </h2>
                  <p className="mt-2 truncate text-base font-medium text-muted-foreground sm:text-lg">
                    {current.artist || "Không rõ nghệ sĩ"}
                  </p>
                  {current.album ? (
                    <p className="mt-1 truncate text-sm text-muted-foreground/75">{current.album}</p>
                  ) : null}
                </div>
              </div>

              <NowPlayingVisualizer />

              <div className="space-y-1">
                <div
                  aria-hidden="true"
                  className="flex h-14 items-center gap-[2px] overflow-hidden rounded-xl border border-border/70 bg-muted/50 px-2 sm:h-[72px] sm:gap-[3px]"
                >
                  {WAVEFORM_BARS.map((height, index) => (
                    <span
                      key={index}
                      className={cn(
                        "min-w-0 flex-1 rounded-full transition-colors duration-300",
                        (index / WAVEFORM_BARS.length) * 100 <= waveformProgress
                          ? "bg-primary"
                          : "bg-foreground/10",
                      )}
                      style={{ height: `${height}%` }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-10 text-right text-[11px] tabular-nums text-muted-foreground">
                    {formatDuration(seekBarValue)}
                  </span>
                  <div className="flex-1">
                    <RangeInput
                      value={seekBarValue}
                      max={totalDuration}
                      disabled={totalDuration <= 0 || !capabilities.canSeek}
                      onChange={handleSeekChange}
                      onCommit={handleSeekCommit}
                      title="Tua bài hát"
                    />
                  </div>
                  <span className="w-10 text-[11px] tabular-nums text-muted-foreground">
                    {formatDuration(totalDuration)}
                  </span>
                </div>
                {!capabilities.canSeek || !capabilities.canSetVolume ? (
                  <p className="pt-1 text-center text-[11px] text-warning">
                    {capabilities.note}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-center gap-3 sm:gap-5">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => usePlayerStore.getState().toggleShuffle()}
                  className={cn(
                    "rounded-full text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                    shuffle && "text-primary",
                  )}
                  title="Phát ngẫu nhiên"
                >
                  <Shuffle />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => usePlayerStore.getState().previous()}
                  className="rounded-full text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  title="Bài trước"
                >
                  <SkipBack />
                </Button>
                <Button
                  size="icon-lg"
                  className="size-16 rounded-full bg-primary text-primary-foreground shadow-brand hover:bg-primary/90 sm:size-[72px]"
                  onClick={() => usePlayerStore.getState().togglePlay()}
                  title={isPlaying ? "Tạm dừng" : "Phát"}
                >
                  {isPlaying ? <Pause className="size-7" /> : <Play className="size-7" />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => usePlayerStore.getState().next()}
                  className="rounded-full text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  title="Bài tiếp theo"
                >
                  <SkipForward />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => usePlayerStore.getState().cycleRepeat()}
                  className={cn(
                    "rounded-full text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                    repeat !== "off" && "text-primary",
                  )}
                  title="Chế độ lặp lại"
                >
                  {repeat === "one" ? <Repeat1 /> : <Repeat />}
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <FavoriteButton songId={current.id} initialFavorite={current.isFavorite} size="icon" />
                <AddToPlaylistDialog songId={current.id}>
                  <Button variant="outline" size="sm" className="border-border bg-surface/70 text-foreground hover:bg-surface-hover">
                    <ListPlus /> Thêm vào playlist
                  </Button>
                </AddToPlaylistDialog>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-border bg-surface/70 text-foreground hover:bg-surface-hover"
                  onClick={() => usePlayerStore.getState().addToQueue(current, true)}
                >
                  Phát tiếp theo
                </Button>
                <MixButton variant="labeled" />
                <SoundProfileMenu />
                <Button
                  variant="outline"
                  size="sm"
                  className="border-border bg-surface/70 text-foreground hover:bg-surface-hover"
                  onClick={() => usePlayerStore.getState().toggleQueue()}
                >
                  <ListMusic /> Hàng chờ
                </Button>
                <Button
                  variant={lyricsOpen ? "gradient" : "outline"}
                  size="sm"
                  className={cn(
                    "border-border bg-surface/70 text-foreground hover:bg-surface-hover",
                    lyricsOpen && "border-primary/30 bg-primary-soft text-primary-soft-foreground",
                  )}
                  onClick={() => {
                    const store = usePlayerStore.getState();
                    if (store.lyricsOpen) store.setLyricsOpen(false);
                    else store.showLyrics();
                  }}
                  title="Lời bài hát (Y)"
                >
                  <MicVocal /> Lời bài hát
                </Button>
                <LyricsPanel />

                <div className="flex w-44 items-center gap-2 rounded-full border border-border bg-surface/70 px-2">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                    onClick={() => usePlayerStore.getState().toggleMute()}
                    title={muted ? "Bật tiếng" : "Tắt tiếng"}
                  >
                    {muted || displayVolume === 0 ? <VolumeX /> : <Volume2 />}
                  </Button>
                  <RangeInput
                    value={muted ? 0 : displayVolume}
                    max={volumeMax}
                    step={VOLUME_STEP}
                    markerPercent={canBoost ? VOLUME_MARKER_PERCENT : undefined}
                    boostFromPercent={canBoost ? VOLUME_MARKER_PERCENT : undefined}
                    title={`Âm lượng ${formatVolumePercent(muted ? 0 : displayVolume)} (tối đa ${formatVolumePercent(volumeMax)})`}
                    onChange={(value) => usePlayerStore.getState().setVolume(value)}
                  />
                  <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
                    {formatVolumePercent(muted ? 0 : displayVolume)}
                  </span>
                </div>
              </div>

              {isBoosted(displayVolume) ? (
                <div className="flex w-full flex-wrap items-center justify-center gap-2 text-[10px] text-muted-foreground">
                  <span className="rounded-full bg-brand/15 px-2 py-0.5 font-medium text-primary">
                    Đang khuếch đại trên 100%
                  </span>
                  <span>Tăng quá cao có thể bị méo tiếng — limiter đã bật để giảm vỡ tiếng.</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-5 px-2 text-[10px]"
                    onClick={() => usePlayerStore.getState().setVolume(1)}
                  >
                    Về 100%
                  </Button>
                </div>
              ) : null}

              {canBoost ? null : (
                <p className="text-center text-[11px] text-muted-foreground">
                  Nguồn nhúng (YouTube/SoundCloud/TikTok) tối đa 100% — chỉ file tải lên mới khuếch đại quá 100%.
                </p>
              )}

              {capabilities.canSetVolume ? null : (
                <p className="text-center text-[11px] text-amber-300/80">
                  Nguồn TikTok: thanh trượt chỉ bật/tắt tiếng (0% = tắt tiếng) — bấm nút loa trong khung video để chỉnh mức nhỏ/lớn.
                </p>
              )}

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}