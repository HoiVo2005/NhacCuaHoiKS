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
  const [seekValue, setSeekValue] = useState(progress);
  const [isSeeking, setIsSeeking] = useState(false);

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
  const volumeMax = maxVolumeFor(current.sourceType);
  const canBoost = canBoostVolume(current.sourceType);
  const displayVolume = clampVolumeFor(current.sourceType, volume);

  function handleSeekChange(value: number): void {
    setIsSeeking(true);
    setSeekValue(value);
  }

  function handleSeekCommit(value: number): void {
    setIsSeeking(false);
    usePlayerStore.getState().requestSeekPosition(value);
  }

  return (
    <div
      data-playing={isPlaying ? "true" : "false"}
      className="player-enter fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#07152f] text-white [--foreground:#f8fafc]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_48%_42%,rgba(78,167,255,.20),transparent_24%),radial-gradient(circle_at_18%_82%,rgba(132,63,220,.16),transparent_28%),radial-gradient(circle_at_84%_18%,rgba(32,100,230,.14),transparent_30%),linear-gradient(135deg,#071d4e_0%,#09295d_45%,#06172f_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70 [background-image:radial-gradient(circle_at_12%_18%,rgba(255,255,255,.9)_0_1px,transparent_1.5px),radial-gradient(circle_at_72%_38%,rgba(255,255,255,.7)_0_1px,transparent_1.5px),radial-gradient(circle_at_88%_14%,rgba(255,255,255,.55)_0_1px,transparent_1.5px)] [background-size:93px_83px,137px_111px,181px_149px]"
      />

      <header className="safe-top relative z-20 flex items-center justify-between px-4 py-3 sm:px-7">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-lg font-black shadow-[0_8px_30px_rgba(37,99,235,.35)]">
            <span className="bg-gradient-to-br from-white to-[#78bfff] bg-clip-text text-transparent">♪</span>
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.16em]">Đang phát</p>
            <p className="truncate text-[10px] text-white/55">{SOURCE_LABELS[current.sourceType]}</p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-10 shrink-0 rounded-full border border-white/10 bg-white/10 text-white hover:bg-white/15 hover:text-white"
          onClick={() => usePlayerStore.getState().toggleFullPlayer()}
          title="Đóng trình phát (Esc)"
        >
          <ChevronDown />
        </Button>
      </header>

      <main className="safe-bottom relative z-10 flex min-h-0 flex-1 items-center overflow-y-auto px-3 pb-4 sm:px-6 md:px-8">
        <div className="mx-auto grid min-h-full w-full max-w-[1440px] grid-cols-1 items-center gap-y-3 py-2 md:min-h-0 md:grid-cols-[minmax(0,.92fr)_minmax(0,1.05fr)_minmax(0,1.08fr)] md:gap-4 md:py-0">
          <section className="relative z-20 order-2 mx-auto w-full max-w-[360px] text-center md:order-1 md:mx-0 md:text-left">
            {current.genre ? (
              <p className="mb-3 hidden text-xs font-bold uppercase tracking-[0.22em] text-[#a6dcff] md:block">
                {current.genre.name}
              </p>
            ) : null}
            <h1 className="mx-auto line-clamp-3 text-balance text-2xl font-black uppercase leading-[1.05] tracking-tight text-[#8be2ff] drop-shadow-[0_8px_24px_rgba(50,170,255,.3)] sm:text-4xl md:mx-0 md:text-3xl xl:text-5xl">
              {current.title}
            </h1>
            <p className="mt-3 line-clamp-1 text-sm font-semibold text-white/85 sm:text-lg">
              {current.artist || "Không rõ nghệ sĩ"}
            </p>
            {current.playCount > 0 ? (
              <p className="mt-2 hidden text-xs text-white/65 md:block">
                {formatNumber(current.playCount)} lượt nghe
              </p>
            ) : null}
          </section>

          <section className="relative order-1 flex min-h-0 items-center justify-center md:order-2">
            <div className="relative aspect-square w-[min(40vh,330px)] max-w-[74vw] md:w-[min(42vh,30vw,390px)] md:max-w-full">
              <div
                aria-hidden="true"
                className="player-art-glow absolute inset-[9%] rounded-full border border-[#74d6ff]/55 shadow-[0_0_50px_rgba(80,181,255,.2),inset_0_0_40px_rgba(122,201,255,.16)]"
              />
              <div
                aria-hidden="true"
                className="player-art-orbit absolute -inset-[2%] rounded-[44%] border border-t-[#e6a8ff]/80 border-r-[#61a8ff]/30 border-b-[#61a8ff]/65 border-l-[#72cfff]/55"
              />
              <div aria-hidden="true" className="player-orbit-dot absolute inset-0">
                <span className="absolute left-1/2 top-[1%] size-3 -translate-x-1/2 rounded-full bg-[#a2f4ff] shadow-[0_0_16px_5px_rgba(89,215,255,.75)]" />
              </div>
              <div
                aria-hidden="true"
                className="absolute left-[4%] right-[4%] top-1/2 h-[18%] rotate-[18deg] rounded-[50%] border-t border-[#d0efff]/75 blur-[1px]"
              />
              <div className="absolute left-1/2 top-1/2 size-[62%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25 bg-[#091b55]/80 p-[7%] shadow-[0_18px_70px_rgba(27,111,238,.48),inset_0_0_35px_rgba(100,180,255,.28)]">
                <div
                  className="player-record size-full overflow-hidden rounded-full border border-white/20 shadow-[0_0_35px_rgba(82,163,255,.7)]"
                  style={{ animationPlayState: isPlaying ? "running" : "paused" }}
                >
                  <Artwork
                    src={null}
                    forceDefault
                    alt={current.title}
                    loading="eager"
                    className="size-full object-cover"
                  />
                </div>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="rounded-full border border-white/15 bg-[#07164b]/85 px-2.5 py-1 text-[10px] font-black italic text-white shadow-[0_8px_24px_rgba(0,0,0,.35)] sm:text-xs">
                    <span className="mr-1 text-sm">♪</span>NhacCuaHoiKS
                  </span>
                </div>
              </div>
              <div className="absolute bottom-[8%] left-1/2 z-30 w-[48%] -translate-x-1/2 [&_[data-slot=now-playing-visualizer-status]]:hidden">
                <NowPlayingVisualizer />
              </div>
            </div>
          </section>

          <section className="relative z-20 order-3 mx-auto w-full max-w-[520px] md:mx-0 md:max-w-none">
            <div className="mx-auto w-full md:max-w-[420px]">
              <div className="mb-4 hidden items-center justify-end gap-2 md:flex">
                <FavoriteButton
                  songId={current.id}
                  initialFavorite={current.isFavorite}
                  size="icon"
                  className="player-action rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20"
                />
                <AddToPlaylistDialog songId={current.id}>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="player-action rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20"
                    title="Thêm vào playlist"
                  >
                    <ListPlus />
                  </Button>
                </AddToPlaylistDialog>
              </div>

              <div className="mb-3 flex items-center gap-2">
                <span className="w-10 text-right text-xs tabular-nums text-white/75">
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
                <span className="w-10 text-xs tabular-nums text-white/75">
                  {formatDuration(totalDuration)}
                </span>
              </div>

              <div className="flex items-center justify-center gap-2 sm:gap-3">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => usePlayerStore.getState().toggleShuffle()}
                  className={cn("player-action size-10 rounded-full border border-white/20 bg-white/10 text-white", shuffle && "border-[#75d6ff]/70 bg-[#1688d4]/30 text-[#9be7ff] shadow-[0_0_18px_rgba(117,214,255,.25)]")}
                  title="Phát ngẫu nhiên"
                >
                  <Shuffle />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => usePlayerStore.getState().previous()}
                  className="player-action size-11 rounded-full text-white hover:bg-white/15"
                  title="Bài trước"
                >
                  <SkipBack />
                </Button>
                <Button
                  size="icon-lg"
                  className={cn(
                    "player-action size-16 rounded-full bg-gradient-to-br from-[#39bfff] to-[#4558ff] text-white shadow-[0_12px_36px_rgba(58,130,246,.55)] hover:shadow-[0_16px_44px_rgba(58,130,246,.75)] sm:size-[72px]",
                    isPlaying && "player-playing-glow",
                  )}
                  onClick={() => usePlayerStore.getState().togglePlay()}
                  title={isPlaying ? "Tạm dừng" : "Phát"}
                >
                  {isPlaying ? <Pause className="size-7" /> : <Play className="ml-1 size-7" />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => usePlayerStore.getState().next()}
                  className="player-action size-11 rounded-full text-white hover:bg-white/15"
                  title="Bài tiếp theo"
                >
                  <SkipForward />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => usePlayerStore.getState().cycleRepeat()}
                  className={cn("player-action size-10 rounded-full border border-white/20 bg-white/10 text-white", repeat !== "off" && "border-[#75d6ff]/70 bg-[#1688d4]/30 text-[#9be7ff] shadow-[0_0_18px_rgba(117,214,255,.25)]")}
                  title="Chế độ lặp lại"
                >
                  {repeat === "one" ? <Repeat1 /> : <Repeat />}
                </Button>
              </div>

              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="player-action h-10 rounded-full border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:border-white/50 hover:bg-white/20"
                  onClick={() => usePlayerStore.getState().addToQueue(current, true)}
                >
                  <ListPlus /> Phát tiếp theo
                </Button>
                <MixButton
                  variant="labeled"
                  className="player-action h-10 rounded-full border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:border-white/50 hover:bg-white/20"
                />
                <SoundProfileMenu className="player-action size-10 rounded-full border border-white/25 bg-white/10 text-white hover:border-white/50 hover:bg-white/20" />
                <Button
                  variant={lyricsOpen ? "gradient" : "ghost"}
                  size="sm"
                  className={cn("player-action h-10 rounded-full border border-white/25 px-3 text-xs font-semibold", lyricsOpen ? "bg-[#1688d4]/40 text-white" : "bg-white/10 text-white hover:bg-white/20")}
                  onClick={() => {
                    const store = usePlayerStore.getState();
                    if (store.lyricsOpen) store.setLyricsOpen(false);
                    else store.showLyrics();
                  }}
                  title="Lời bài hát (Y)"
                >
                  <MicVocal /> Lời bài hát
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="player-action h-10 rounded-full border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20"
                  onClick={() => usePlayerStore.getState().toggleQueue()}
                >
                  <ListMusic /> Hàng chờ
                </Button>
              </div>

              <div className="mt-3 flex justify-center">
                <div className="flex w-44 items-center gap-2 rounded-full border border-white/10 bg-white/[0.08] px-2">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="player-action text-white hover:bg-white/15 hover:text-white"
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
                  <span className="w-9 shrink-0 text-right text-[10px] font-semibold tabular-nums text-white/80">
                    {formatVolumePercent(muted ? 0 : displayVolume)}
                  </span>
                </div>
              </div>

              {!capabilities.canSeek || !capabilities.canSetVolume ? (
                <p className="mt-2 text-center text-[10px] text-amber-100">{capabilities.note}</p>
              ) : null}
              {isBoosted(displayVolume) ? (
                <button
                  type="button"
                  className="player-action mx-auto mt-2 block rounded-full border border-[#75d6ff]/40 bg-[#1688d4]/20 px-3 py-1 text-[10px] font-semibold text-[#b8edff] hover:bg-[#1688d4]/35"
                  onClick={() => usePlayerStore.getState().setVolume(1)}
                >
                  Khuếch đại trên 100% · về 100%
                </button>
              ) : null}
            </div>
          </section>
        </div>
      </main>

      {lyricsOpen ? (
        <aside className="absolute inset-x-3 bottom-4 z-[70] max-h-[58vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#081b3c]/95 p-2 shadow-2xl backdrop-blur-xl [--border:rgba(255,255,255,.18)] [--muted-foreground:#bfd0eb] [--primary:#75d6ff] [--surface:#0b1c3c] [--surface-hover:#142a50] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[min(520px,calc(100vw-3rem))] sm:max-h-[72vh]">
          <LyricsPanel />
        </aside>
      ) : null}
    </div>
  );
}
